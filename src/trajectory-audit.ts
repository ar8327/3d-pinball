import { Pinball, STEP, MAX_SPEED, GRAVITY, batPose } from './physics'
import type { Ball, Contact } from './physics'
import { BATS, RADIUS, RAILS } from './table'
import { closest } from './collision'

export function catchable(g:Pinball){
  return g.balls.some(b=>b.mode==='play'&&b.vy<0&&[0,1].some(i=>{
    for(let k=0;k<=8;k++){
      const pose=batPose(i as 0|1,BATS[i].rest+(BATS[i].up-BATS[i].rest)*k/8)
      const q=closest(b.x,b.y,pose.a.x,pose.a.y,pose.b.x,pose.b.y)
      if(Math.hypot(b.x-q.x,b.y-q.y)<RADIUS+BATS[i].radius+.18)return true
    }
    return false
  }))
}
export const percentile=(values:number[],p:number)=>{
  if(!values.length)return 0
  const ordered=values.slice().sort((a,b)=>a-b)
  return ordered[Math.min(ordered.length-1,Math.ceil(p*ordered.length)-1)]
}

// Human input: samples the live scene at 100 Hz, then incurs 180 ms reaction latency with deterministic ±35 ms jitter.
// It never moves a ball, changes a velocity, grants a hit, or reads future trajectories.
export class Pilot {
  private pending=[-1,-1]
  private release=[0,0]
  private last=[-1,-1]
  private randomState:number
  constructor(readonly seed:number,readonly latency=.18,readonly jitter=.035,readonly strategy:'intercept'|'height'='intercept'){this.randomState=(seed+1)>>>0}
  private reaction(){
    this.randomState=(Math.imul(this.randomState,1664525)+1013904223)>>>0
    return this.latency+(this.randomState/4294967296*2-1)*this.jitter
  }
  update(g:Pinball){
    if(g.balls.some(b=>b.mode==='ready')&&!g.charging){g.plunger(true);g.charge=.35+.6*((this.seed*17+g.launches*13)%51)/50;g.plunger(false)}
    for(const side of [0,1] as const){
      const d=BATS[side]
      if(this.pending[side]>=0&&g.time>=this.pending[side]){
        this.pending[side]=-1;this.release[side]=g.time+.10;this.last[side]=g.time
      }
      g.flip(side,g.time<this.release[side])
      if(this.pending[side]>=0||g.time<this.last[side]+.24)continue
      const height=4.35+((this.seed*7+g.flips[side])%7)*.12
      const seen=g.balls.some(b=>{
        if(b.mode!=='play'||b.vy>=-.5)return false
        const relative=(b.x-d.x)*d.dir
        // Estimate arrival using only the observed velocity and gravity. The
        // intended contact is halfway through the 38 ms flipper upswing.
        const lead=this.latency+.025
        const aimX=b.x+b.vx*lead,aimY=b.y+b.vy*lead-.5*GRAVITY*lead*lead
        const reach=(aimX-d.x)*d.dir
        const lower=this.strategy==='height'
          ?b.y<height&&b.y>2.2&&relative>-.4&&relative<2.25
          :aimY>d.y+.20&&aimY<d.y+.65&&reach>-.15&&reach<2.15
        const upper=side===1&&b.x>2.5&&b.x<4.2&&b.y>10.65&&b.y<12.5
        return lower||upper
      })
      if(seen)this.pending[side]=g.time+this.reaction()
    }
  }
}
type AuditOptions={active?:boolean;defenses?:boolean;full?:boolean;seconds?:number;seed?:number;path?:boolean;strategy?:'intercept'|'height'}
export function auditFlight(power:number,options:AuditOptions={}){
  const {active=false,defenses=false,full=false,seconds=full||active?600:120,seed=0,path:keepPath=false}=options
  const g=new Pinball(),pilot=new Pilot(seed,.18,.035,options.strategy)
  g.plunger(true);g.charge=power;g.plunger(false)
  const disable=()=>{if(!defenses){const r=g.rules;r.save=r.post=r.postRequested=r.reviveCharges=0;g.launchProtection=false;r.kickbacks.fill(false)}}
  disable()
  let firstChance:number|null=null,maxUpper=0,maxSlings=0,maxScoops=0,batHits=0,upperHits=0,steps=0
  const upper=new Map<number,number>(),slings=new Map<number,number>(),lastSling=new Map<number,number>(),scoops=new Map<number,number>()
  const hits:Record<string,number>={},speeds:number[]=[],lowerSpeeds:number[]=[],path:number[][]=[]
  const outgoing:Record<string,number[]>={bumper:[],sling:[],rubber:[],bat:[]}
  const playSpeeds:number[]=[],playLowerSpeeds:number[]=[]
  let effectiveStrokes=0,lastStroke=-1,effectiveMainStrokes=0,lastMainStroke=-1,advances=0
  let contacts=0,capSamples=0,movingSamples=0
  const internal=g as unknown as {respond:(b:Ball,h:Contact)=>void}
  const respond=internal.respond.bind(g)
  internal.respond=(b,h)=>{
    const vx=b.vx,vy=b.vy
    respond(b,h)
    if(Math.hypot(b.vx-vx,b.vy-vy)<.5)return
    const type=h.type==='rail'&&RAILS[h.i]?.kind==='sling'?'sling':h.type
    if(outgoing[type])outgoing[type].push(Math.hypot(b.vx,b.vy))
    contacts++
    if(type==='sling'){
      const side=RAILS[h.i].index!
      const n=lastSling.get(b.id)!==side?(slings.get(b.id)??0)+1:1
      lastSling.set(b.id,side);slings.set(b.id,n);maxSlings=Math.max(maxSlings,n)
    }else if(['bat','bumper','core','target'].includes(type)){slings.set(b.id,0);lastSling.delete(b.id)}
    if(type==='bat'){
      if(h.i===2)upperHits++;else batHits++
      if(vy<0&&b.vy>0&&g.time-lastStroke>.35){effectiveStrokes++;lastStroke=g.time}
      if(h.i<2&&vy<0&&b.vy>0&&g.time-lastMainStroke>.35){effectiveMainStrokes++;lastMainStroke=g.time}
    }
  }
  for(;steps<seconds/STEP;steps++){
    if(g.paused||g.rules.over||!full&&g.rules.ball>1)break
    if(!active&&g.balls[0]?.mode==='ready'&&g.director.current?.reason==='normal')break
    if(catchable(g)&&firstChance===null)firstChance=g.time
    if(active&&steps%6===0)pilot.update(g)
    for(const b of g.balls){
      if(b.y<=6.5){upper.set(b.id,0);scoops.set(b.id,0)}
      else if(!['ready','shooter','orbit','revive'].includes(b.mode))upper.set(b.id,(upper.get(b.id)??0)+STEP)
      maxUpper=Math.max(maxUpper,upper.get(b.id)??0)
      if(b.y<3.8)slings.set(b.id,0)
      if(steps%6===0&&!['ready','revive'].includes(b.mode)){
        const speed=Math.hypot(b.vx,b.vy)
        speeds.push(speed);if(b.y<6.5)lowerSpeeds.push(speed)

      }
      if(steps%10===0&&b.mode==='play'){
        const speed=Math.hypot(b.vx,b.vy);playSpeeds.push(speed)
        if(b.y<6.5)playLowerSpeeds.push(speed)
        movingSamples++;if(speed>=MAX_SPEED-.01)capSamples++
      }
    }
    const b=g.balls[0]
    if(keepPath&&steps%60===0&&b)path.push([Number(g.time.toFixed(2)),Number(b.x.toFixed(3)),Number(b.y.toFixed(3))])
    const beforeModes=new Map(g.balls.map(b=>[b.id,b.mode]))
    const previousProgress=g.rules.progress,previousWins=g.rules.campaignWins
    g.step();disable()
    if(g.rules.progress>previousProgress||g.rules.campaignWins>previousWins)advances++
    for(const ball of g.balls)if(ball.mode==='scoop'&&beforeModes.get(ball.id)!=='scoop'){
      const n=(scoops.get(ball.id)??0)+1;scoops.set(ball.id,n);maxScoops=Math.max(maxScoops,n)
    }
    for(const e of g.rules.events){
      hits[e.cue]=(hits[e.cue]??0)+1
    }
    g.rules.events.length=0
    if(g.ballBudget>(g.rules.multiball?3:1)||!g.rules.over&&g.ballBudget<1||g.balls.some(b=>![b.x,b.y,b.vx,b.vy].every(Number.isFinite)))throw Error('球数或数值非法')
  }
  return {power,time:g.time,fault:g.fault,transportRecoveries:g.director.recoveries,receiverReturns:g.director.log.filter(e=>e.event==='receiver_return').length,returns:g.returns.map(r=>({id:r.id,ballId:r.ballId,serveId:r.serveId,state:r.state,firstEntry:r.firstEntry,handoff:r.handoffTime,deadline:r.deadline,endSave:r.endSave,endPost:r.endPost,retries:r.retries,engagements:r.engagements,trace:r.trace})),firstChance,drained:full?g.rules.over:g.rules.ball>1,timeout:steps>=seconds/STEP,
    maxUpper,maxSlings,maxScoops,idleKicks:g.idleKicks,recoveries:g.boundaryRecoveries,batHits,upperHits,contacts,
    revives:g.rules.totalRevives,multiballs:g.rules.totalMultiballs,campaigns:g.rules.campaignWins,strokes:g.flips[0]+g.flips[1],
    hits,path,speeds,lowerSpeeds,playSpeeds,playLowerSpeeds,effectiveStrokes,effectiveMainStrokes,advances,outgoing,capSamples,movingSamples}
}
function summarize(rows:ReturnType<typeof auditFlight>[]){
  const speed=rows.flatMap(r=>r.playSpeeds),lower=rows.flatMap(r=>r.playLowerSpeeds)
  const total=(key:'revives'|'multiballs'|'campaigns'|'idleKicks'|'recoveries'|'upperHits')=>rows.reduce((s,r)=>s+r[key],0)
  const hit=(cue:string)=>rows.reduce((s,r)=>s+(r.hits[cue]??0),0)
  return {receiverReturns:rows.reduce((n,r)=>n+r.receiverReturns,0),faults:rows.filter(r=>r.fault).map(r=>({power:r.power,fault:r.fault,time:r.time})),transportRecoveries:rows.reduce((n,r)=>n+r.transportRecoveries,0),samples:rows.length,catchRate:rows.filter(r=>r.firstChance!==null).length/rows.length,
    deaths:rows.filter(r=>r.drained).length,timeouts:rows.filter(r=>r.timeout).length,
    noChanceDeaths:rows.filter(r=>r.drained&&r.firstChance===null).length,
    hyperNoChanceDeaths:rows.filter(r=>r.power>=.88&&r.drained&&r.firstChance===null).length,
    deaths10:rows.filter(r=>r.drained&&r.time<10).length,deaths20:rows.filter(r=>r.drained&&r.time<20).length,
    medianTime:percentile(rows.map(r=>r.time),.5),meanTime:rows.reduce((s,r)=>s+r.time,0)/rows.length,
    effectiveStrokeMedian:percentile(rows.map(r=>r.effectiveStrokes),.5),effectiveMainStrokeMedian:percentile(rows.map(r=>r.effectiveMainStrokes),.5),campaignAdvances:rows.reduce((s,r)=>s+r.advances,0),
    motionSpeedP50:percentile(rows.flatMap(r=>r.speeds),.5),motionSpeedP95:percentile(rows.flatMap(r=>r.speeds),.95),
    speedP50:percentile(speed,.5),speedP95:percentile(speed,.95),lowerSpeedP95:percentile(lower,.95),
    collisionP90:Object.fromEntries(['bumper','sling','rubber','bat'].map(k=>[k,percentile(rows.flatMap(r=>r.outgoing[k]),.9)])),
    capRatio:rows.reduce((s,r)=>s+r.capSamples,0)/Math.max(1,rows.reduce((s,r)=>s+r.movingSamples,0)),
    maxUpper:Math.max(...rows.map(r=>r.maxUpper)),longUpperLoops:rows.filter(r=>r.maxUpper>20).length,
    maxSlings:Math.max(...rows.map(r=>r.maxSlings)),maxScoops:Math.max(...rows.map(r=>r.maxScoops)),
    idleKicks:total('idleKicks'),recoveries:total('recoveries'),revives:total('revives'),multiballs:total('multiballs'),campaigns:total('campaigns'),
    gamesWithRevive:rows.filter(r=>r.revives>0).length,gamesWithMultiball:rows.filter(r=>r.multiballs>0).length,gamesWithCampaign:rows.filter(r=>r.campaigns>0).length,
    totalRamp:hit('ramp'),totalOrbit:hit('orbit'),totalCore:hit('core')+hit('armor'),totalScoop:hit('scoop'),upperHits:total('upperHits')}
}
export function runAudit(holdout=false){
  const power=(i:number)=>.15+.85*(holdout?(i+.5)/100:i/99)
  const scan=Array.from({length:100},(_,i)=>auditFlight(power(i),{seconds:40,path:true}))
  const active=Array.from({length:50},(_,i)=>auditFlight(power((i*37)%100),{active:true,defenses:true,seed:i+(holdout?50:0)}))
  const handsOff=Array.from({length:100},(_,i)=>auditFlight(power(i),{defenses:true,seconds:180}))
  const full=Array.from({length:50},(_,i)=>auditFlight(power((i*23)%100),{active:true,defenses:true,full:true,seed:i+(holdout?50:0)}))
  const compact=(r:ReturnType<typeof auditFlight>)=>{const {speeds,lowerSpeeds,playSpeeds,playLowerSpeeds,outgoing,...rest}=r;return {...rest,motionSpeedP50:percentile(speeds,.5),motionSpeedP95:percentile(speeds,.95),speedP50:percentile(playSpeeds,.5),speedP95:percentile(playSpeeds,.95),lowerSpeedP95:percentile(playLowerSpeeds,.95),collisionP90:Object.fromEntries(Object.entries(outgoing).map(([k,v])=>[k,percentile(v,.9)]))}}
  return {scan:summarize(scan),active:summarize(active),handsOff:summarize(handsOff),full:summarize(full),flights:{scan:scan.map(compact),active:active.map(compact),handsOff:handsOff.map(compact),full:full.map(compact)}}
}
export function auditFailures(result:ReturnType<typeof runAudit>){
  const {scan:a,active:b,handsOff:c,full:d}=result,errors:string[]=[]
  if(a.catchRate<.92||a.hyperNoChanceDeaths||a.timeouts)errors.push('纯几何可接率/高能发球')
  for(const [name,s] of [['发球',a],['主动',b],['放手',c],['完整对局',d]] as const){
    if(s.faults.length||s.transportRecoveries)errors.push(name+'运输/交接故障')
    if(s.longUpperLoops||s.maxSlings>=4||s.maxScoops>=3||s.idleKicks||s.recoveries)errors.push(name+'循环/防卡')
  }
  // v6 explicitly specifies upper-tail speed gates; P50 stays visible in the report.
  for(const [name,s] of [['主动',b],['完整对局',d]] as const){
    if(s.speedP95>19||s.lowerSpeedP95>21||s.capRatio>=.01)errors.push(name+'球速分布')
    for(const [kind,cap] of Object.entries({bumper:14.5,sling:12.5,rubber:11,bat:25.5}))
      if(s.collisionP90[kind]>cap+1e-9)errors.push(name+kind+'碰后速度')
    if(s.deaths10)errors.push(name+'10秒耗球')
  }
  if(b.medianTime<45||b.medianTime>95||b.effectiveStrokeMedian<12)errors.push('首球时长/有效回击')
  if(b.deaths10||b.deaths20/50>.02||b.noChanceDeaths/50>.04||b.timeouts)errors.push('首球存活')
  if(!b.totalRamp||!b.totalCore||!b.totalOrbit||!b.upperHits||!b.totalScoop)errors.push('真实进攻覆盖')
  if(c.deaths!==100||c.gamesWithRevive!==100)errors.push('放手防永生')
  if(d.deaths!==50||d.medianTime<150||d.medianTime>300||d.gamesWithRevive!==50||d.gamesWithMultiball<25||d.campaignAdvances<50)errors.push('拟人完整对局节奏/高潮')
  return errors
}
