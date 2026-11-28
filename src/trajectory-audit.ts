import { Pinball, STEP, batPose } from './physics'
import { BATS, LOWER_CENTER, RADIUS } from './table'
import { closest } from './collision'

// A chance means a descending ball reaches the swept main-flipper envelope,
// not merely that it crosses the lower half of the table.
export function catchable(g:Pinball) {
  return g.balls.some(b=>b.mode==='play'&&b.vy<0&&[0,1].some(i=>{
    for(let k=0;k<=8;k++){
      const pose=batPose(i as 0|1,BATS[i].rest+(BATS[i].up-BATS[i].rest)*k/8)
      const q=closest(b.x,b.y,pose.a.x,pose.a.y,pose.b.x,pose.b.y)
      if(Math.hypot(b.x-q.x,b.y-q.y)<RADIUS+BATS[i].radius+.18)return true
    }
    return false
  }))
}
export function auditFlight(power:number, active=false, seed=0, seconds=active?120:35) {
  const g=new Pinball();g.plunger(true);g.charge=power;g.plunger(false)
  g.rules.save=0
  let firstChance:number|null=null,upper=0,maxUpper=0,slings=0,worms=0,lastSling=-1
  let maxSlings=0,maxWorms=0,idleKicks=0,batHits=0,upperHits=0,steps=0
  const hits:Record<string,number>={}
  const path:number[][]=[]
  // Observe physical collisions without granting hits or changing the trajectory.
  const internal=g as unknown as {respond:(b:unknown,h:{type:string;i:number})=>void}
  const respond=internal.respond.bind(g)
  internal.respond=(b,h)=>{
    const ball=b as {vx:number;vy:number},vx=ball.vx,vy=ball.vy
    respond(b,h)
    if(h.type==='bat'&&Math.hypot(ball.vx-vx,ball.vy-vy)>1){
      if(h.i===2)upperHits++;else batHits++
    }
  }
  const heldUntil=[0,0]
  for(;steps<seconds/STEP;steps++){
    const b=g.balls[0]
    if(!b||g.rules.ball>1||b.mode==='ready')break
    if(catchable(g)&&firstChance===null)firstChance=steps*STEP
    if(b.mode!=='shooter'&&b.mode!=='orbit'&&b.y>6.5)upper+=STEP
    else if(b.y<=6.5){upper=0;worms=0}
    maxUpper=Math.max(maxUpper,upper)
    if(active&&steps%6===0){
      for(const side of [0,1] as const){
        const def=BATS[side],relative=(b.x-def.x)*def.dir
        // Vary reaction height and tip timing deterministically, release after a short stroke.
        const trigger=2.65+((seed*17+Math.floor(g.time*3))%11)*.065
        if(g.time>heldUntil[side]+.13&&b.mode==='play'&&b.vy<0&&b.y<trigger&&b.y>1.7&&relative>-.35&&relative<2.3)heldUntil[side]=g.time+.09
        const upperShot=side===1&&b.mode==='play'&&b.y>10.2&&b.y<11.8&&b.x>2.2&&b.vy<0
        g.flip(side,g.time<heldUntil[side]||upperShot)
      }
    }
    if(steps%60===0)path.push([Number((steps*STEP).toFixed(2)),Number(b.x.toFixed(3)),Number(b.y.toFixed(3))])
    const idle=b.idle
    g.step()
    if(idle>1.4&&b.idle===0&&b.vy===5.8)idleKicks++
    for(const e of g.rules.events){
      hits[e.cue]=(hits[e.cue]??0)+1
      if(e.cue==='sling'){
        slings=e.index!==lastSling?slings+1:1;lastSling=e.index??-1
        maxSlings=Math.max(maxSlings,slings)
      }else if(['bumper','target','ramp','orbit','worm','kickCharge'].includes(e.cue)){slings=0;lastSling=-1}
      if(e.cue==='worm'){worms++;maxWorms=Math.max(maxWorms,worms)}
    }
    // A return to flippers ends a sling rally, even without a scoring event.
    if(b.y<3.8){slings=0;lastSling=-1}
    g.rules.events.length=0
    g.rules.save=0
    if(g.ballBudget>(g.rules.multiball?3:1)||g.balls.some(b=>![b.x,b.y,b.vx,b.vy].every(Number.isFinite)))throw Error('球数或数值非法')
  }
  return {power,firstChance,time:steps*STEP,drained:g.rules.ball>1,maxUpper,maxSlings,maxWorms,idleKicks,batHits,upperHits,hits,path,strokes:g.flips[0]+g.flips[1],locked:g.rules.lock>0&&g.balls[0]?.mode==='ready',recoveries:g.boundaryRecoveries}
}
export function runAudit(holdout=false){
  const scan=Array.from({length:100},(_,i)=>auditFlight(.15+.85*(holdout?(i+.5)/100:i/99)))
  const active=Array.from({length:50},(_,i)=>auditFlight(.15+.85*((holdout?i*23+11:i*37)%50)/49,true,holdout?i+50:i))
  const summary=(rows:typeof scan)=>({
    samples:rows.length,catchRate:rows.filter(r=>r.firstChance!==null).length/rows.length,
    noChanceDeaths:rows.filter(r=>r.drained&&r.firstChance===null).length,
    hyperNoChanceDeaths:rows.filter(r=>r.power>=.88&&r.drained&&r.firstChance===null).length,
    meanFirstChance:rows.reduce((s,r)=>s+(r.firstChance??0),0)/rows.filter(r=>r.firstChance!==null).length,
    longUpperLoops:rows.filter(r=>r.maxUpper>(rows===scan?14:15)).length,
    maxUpper:Math.max(...rows.map(r=>r.maxUpper)),
    maxConsecSlings:Math.max(...rows.map(r=>r.maxSlings)),maxConsecWorms:Math.max(...rows.map(r=>r.maxWorms)),
    slingPingPong:rows.filter(r=>r.maxSlings>=4).length,wormChains:rows.filter(r=>r.maxWorms>=3).length,
    deaths:rows.filter(r=>r.drained).length,locks:rows.filter(r=>r.locked).length,timeouts:rows.filter(r=>!r.drained&&!r.locked).length,zeroBatDeaths:rows.filter(r=>r.drained&&r.batHits===0).length,zeroStrokeDeaths:rows.filter(r=>r.drained&&r.strokes===0).length,
    meanLifetime:rows.reduce((s,r)=>s+r.time,0)/rows.length,
    totalRamp:rows.reduce((s,r)=>s+(r.hits.ramp??0),0),totalOrbit:rows.reduce((s,r)=>s+(r.hits.orbit??0),0),
    totalHyper:rows.reduce((s,r)=>s+(r.hits.kickCharge??0),0),totalTargets:rows.reduce((s,r)=>s+(r.hits.target??0),0),
    upperHits:rows.reduce((s,r)=>s+r.upperHits,0),idleKicks:rows.reduce((s,r)=>s+r.idleKicks,0),recoveries:rows.reduce((s,r)=>s+r.recoveries,0)
  })
  return {scan:summary(scan),active:summary(active),flights:{scan,active}}
}


export function auditFailures(result:ReturnType<typeof runAudit>){
  const a=result.scan,b=result.active,errors:string[]=[]
  if(a.catchRate<.9||a.noChanceDeaths>10||a.hyperNoChanceDeaths)errors.push('发球可接率')
  if(a.longUpperLoops||a.maxConsecSlings>3||a.maxConsecWorms>2)errors.push('发球循环')
  if(a.meanFirstChance<2.5||a.meanFirstChance>7.5)errors.push('首接耗时')
  if(b.noChanceDeaths/Math.max(1,b.deaths)>.08||b.zeroStrokeDeaths/Math.max(1,b.deaths)>.08)errors.push('主动实玩无机会死亡')
  if(b.longUpperLoops||b.slingPingPong||b.wormChains)errors.push('主动实玩循环')
  if(!b.deaths||!b.totalRamp||!b.totalOrbit||!b.totalHyper||!b.totalTargets||!b.upperHits)errors.push('真实漏球与击球覆盖')
  if(a.recoveries+b.recoveries||a.idleKicks+b.idleKicks>2)errors.push('回收或卡球')
  return errors
}
