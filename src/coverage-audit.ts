import {Pinball,STEP,batPose} from './physics'
import type {Ball,Contact} from './physics'
import {BATS,RADIUS,SATELLITES,ISLAND,RAILS,LOWER_CENTER} from './table'
import {closest} from './collision'
import {catchable,percentile} from './trajectory-audit'

// Five aim fans at the middle-field entrance (y=7.2), determined before evaluating hits.
// Capability uses the same gravity/drag as free flight; fast horizontal skims are weak shots.
export const SECTOR_EDGES=[-Infinity,-3.42,-1.14,1.14,3.42,Infinity] as const
export function midfieldAim(outgoing:{x:number;y:number;vx:number;vy:number}){
  let {x,y,vx,vy}=outgoing
  for(let i=0;i<2/STEP&&vy>0;i++){
    vy-=8.8*STEP;vx*=1-STEP*.135;vy*=1-STEP*.115
    const fast=Math.max(0,Math.hypot(vx,vy)-18.5),drag=Math.exp(-fast*.35*STEP);vx*=drag;vy*=drag
    x+=vx*STEP;y+=vy*STEP
    if(y>=7.2)return x
  }
  return null
}
export type ShotInput={side:0|1;angle:number;contact:number;vx:number;vy:number}
function generator(seed:number){let x=seed>>>0;return ()=>((x=(Math.imul(x,1664525)+1013904223)>>>0)/4294967296)}
function disable(g:Pinball){const r=g.rules;r.save=r.post=r.postRequested=r.reviveCharges=0;r.kickbacks.fill(false);g.launchProtection=false}
export function shot(input:ShotInput){
  const g=new Pinball(),b=g.balls[0],{side,angle,contact,vx,vy}=input,d=RADIUS+BATS[side].radius+.025,{a,b:tip,dir}=batPose(side,angle)
  g.start();disable(g)
  Object.assign(b,{mode:'play',x:a.x+(tip.x-a.x)*contact-dir*Math.sin(angle)*d,y:a.y+(tip.y-a.y)*contact+Math.cos(angle)*d,vx,vy})
  g.bats[side].angle=angle;g.flip(side,true)
  let struck=false
  const respond=g['respond'].bind(g)
  g['respond']=(ball:Ball,h:Contact)=>{
    const vy=ball.vy;respond(ball,h)
    if(h.type==='bat'&&h.i===side&&vy<0&&ball.vy>0)struck=true
  }
  // The sample starts at physical separation from the struck flipper, before any downstream contact.
  // Holding the key during separation keeps the real powered stroke intact.
  for(let i=0;i<60;i++){
    g.step();disable(g)
    const pose=batPose(side,g.bats[side].angle),q=closest(b.x,b.y,pose.a.x,pose.a.y,pose.b.x,pose.b.y)
    if(struck&&Math.hypot(b.x-q.x,b.y-q.y)>RADIUS+BATS[side].radius+.003)break
  }
  const speed=Math.hypot(b.vx,b.vy),degrees=Math.atan2(b.vx,b.vy)*180/Math.PI
  const outgoing={x:b.x,y:b.y,vx:b.vx,vy:b.vy,speed,degrees}
  g.flip(side,false);g.rules.events.length=0
  return {g,b,struck,outgoing}
}
function feedback(g:Pinball,b:Ball){
  const before=g.time
  for(let i=0;i<2/STEP;i++){
    if(g.rules.ball>1||g.paused)return {hit:false,device:'drain',time:g.time-before}
    if(i>1&&catchable(g))return {hit:false,device:'next_catch',time:g.time-before}
    g.step();disable(g)
    const e=g.rules.events.find(e=>['rail','island','bumper','satellite','star','leftSpinner','spinner','target','armor','core','scoop','sling','rubber','lane'].includes(e.cue))
    if(e)return {hit:true,device:e.cue,time:g.time-before}
    if(['ramp','leftOrbit','rightOrbit','scoop'].includes(b.mode))return {hit:true,device:b.mode,time:g.time-before}
  }
  return {hit:false,device:'none',time:g.time-before}
}
export function wilson(hits:number,n:number){
  if(!n)return 0
  const z=1.96,p=hits/n
  return (p+z*z/(2*n)-z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n)))/(1+z*z/n)
}
export function coverageAudit(holdout=false,samples=500){
  const random=generator(holdout?921731:179591),sectors=Array.from({length:5},()=>[] as {input:ShotInput;outgoing:ReturnType<typeof shot>['outgoing'];hit:boolean;device:string;time:number}[])
  const weak:typeof sectors[number]=[]
  let attempts=0,invalid=0
  while((sectors.some(rows=>rows.length<samples)||weak.length<500)&&attempts<90000){
    attempts++
    const input:ShotInput={side:random()<.5?0:1,angle:-.36+random()*.79,contact:.20+random()*.75,vx:(random()*2-1)*5,vy:-4-random()*8}
    const {g,b,struck,outgoing}=shot(input)
    if(!struck||b.mode!=='play'||outgoing.vy<=0){invalid++;continue}
    const aim=midfieldAim(outgoing)
    const sector=aim===null?-1:SECTOR_EDGES.findIndex((a,i)=>i<5&&aim>=a&&aim<SECTOR_EDGES[i+1])
    if(aim===null){if(weak.length<500)weak.push({input,outgoing,...feedback(g,b)});continue}
    if(sector<0||sectors[sector].length>=samples)continue
    sectors[sector].push({input,outgoing,...feedback(g,b)})
  }
  const summarize=(rows:typeof weak)=>({samples:rows.length,hits:rows.filter(r=>r.hit).length,rate:rows.filter(r=>r.hit).length/(rows.length||1),lower95:wilson(rows.filter(r=>r.hit).length,rows.length),speedP50:percentile(rows.map(r=>r.outgoing.speed),.5),devices:Object.fromEntries([...new Set(rows.map(r=>r.device))].map(device=>[device,rows.filter(r=>r.device===device).length]))})
  return {seed:holdout?921731:179591,attempts,invalid,strongCriterion:'free-flight ascent reaches y=7.2 within 2s, with live gravity/drag; no hit-based filtering',sectorEdges:SECTOR_EDGES.map(n=>Number.isFinite(n)?n:String(n)),sectors:sectors.map((rows,i)=>({sector:i,...summarize(rows),rows})),weak:{...summarize(weak),rows:weak}}
}

// Radial incidence is generated outside each real surface. Follow both the immediate
// outgoing segment and the later full trajectory; a later wall ricochet is reported separately.
export function coneAudit(holdout=false){
  const rows:{device:string;input:{x:number;y:number;nx:number;ny:number};angle:number;speed:number;outgoing:number[];struck:boolean;next:string|null;directDrain:boolean;drained:boolean;chance:boolean;idle:number;recovery:number;maxUpper:number;penetration:boolean}[]=[]
  const test=(device:string,x:number,y:number,nx:number,ny:number,angle:number,speed:number)=>{
    const g=new Pinball(),b=g.balls[0];g.start();disable(g)
    Object.assign(b,{mode:'play',x,y,vx:-nx*speed,vy:-ny*speed})
    let chance=false,maxUpper=0,upper=0,struck=false,next:string|null=null,outgoing:number[]=[],penetration=false
    const respond=g['respond'].bind(g)
    g['respond']=(ball:Ball,h:Contact)=>{
      const before=[ball.vx,ball.vy];respond(ball,h)
      if(Math.hypot(ball.vx-before[0],ball.vy-before[1])<1.5)return
      const name=h.type+':'+h.i
      if(!struck){struck=true;outgoing=[ball.vx,ball.vy]}
      else if(next===null)next=name
    }
    for(let i=0;i<25/STEP&&g.rules.ball===1;i++){
      g.step();disable(g);chance ||= catchable(g)
      if(b.mode!=='play'&&next===null)next=b.mode
      upper=b.y>6.5?upper+STEP:0;maxUpper=Math.max(maxUpper,upper)
      if(b.mode==='play'&&b.z<.1){
        const inside=ISLAND.every((a,j)=>{const c=ISLAND[(j+1)%ISLAND.length];return (c[0]-a[0])*(b.y-a[1])-(c[1]-a[1])*(b.x-a[0])<-.001})
        penetration ||= inside
      }
    }
    rows.push({device,input:{x,y,nx,ny},angle,speed,outgoing,struck,next,directDrain:g.rules.ball>1&&!chance&&next===null,drained:g.rules.ball>1,chance,idle:g.idleKicks,recovery:g.boundaryRecoveries,maxUpper,penetration})
  }
  for(const [index,p] of SATELLITES.entries())for(let j=0;j<72;j++)for(const speed of [6,10,14,18]){
    const angle=(j+(holdout?.5:0))*Math.PI/36,nx=Math.cos(angle),ny=Math.sin(angle),distance=p.r+RADIUS+.035
    test('satellite:'+index,p.x+nx*distance,p.y+ny*distance,nx,ny,angle,speed)
  }
  for(let i=0;i<ISLAND.length;i++){
    const a=ISLAND[i],b=ISLAND[(i+1)%ISLAND.length],dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy),nx=-dy/length,ny=dx/length,r=i===4?.066:.082
    for(let j=0;j<24;j++)for(const speed of [6,10,14,18]){
      const t=(j+(holdout?.75:.25))/24
      test('island:edge:'+i,a[0]+dx*t+nx*(r+RADIUS+.035),a[1]+dy*t+ny*(r+RADIUS+.035),nx,ny,Math.atan2(ny,nx),speed)
    }
  }
  // Exposed right semicircles of the rounded tips; the other halves are inside the island union.
  for(const y of [8.30,9.65])for(let j=0;j<36;j++)for(const speed of [6,10,14,18]){
    const a=-Math.PI/2+(j+(holdout?.75:.25))*Math.PI/36,nx=Math.cos(a),ny=Math.sin(a),d=.13+RADIUS+.035
    test('island:tip:'+y,-3.55+nx*d,y+ny*d,nx,ny,a,speed)
  }
  return {rows,directDrains:rows.filter(r=>r.directDrain).length,drainsWithoutChance:rows.filter(r=>r.drained&&!r.chance).length,
    idle:rows.reduce((n,r)=>n+r.idle,0),recoveries:rows.reduce((n,r)=>n+r.recovery,0),penetrations:rows.filter(r=>r.penetration).length,longLoops:rows.filter(r=>r.maxUpper>20).length}
}
