import { closest, sweepArc, sweepCapsule, sweepCircle } from './collision'
import type { Hit } from './collision'
import { Rules, LAUNCH_SAVE } from './rules'
import { BallDirector } from './ball-director'
import type { Ball, Mode, Serve } from './ball-director'
import { arcPath } from './path'
import { ReturnGuarantee } from './return-guarantee'
export type { Ball, Mode } from './ball-director'
import { ARCS, BATS, BUMPERS, SATELLITES, satelliteFacet, STARS, STAR_RADIUS, LEFT_SPINNER, CORE, DRAIN_LINE, GRAVITY_POST, LANES, LANE_LINE,
  LEFT_ORBIT, RIGHT_ORBIT, OUTLANE_RIGHT_WALL, LOWER, LOWER_CENTER, ORBIT_GATE, SHOOTER_GATE, OUTLANE_LINE, PLUNGER, POSTS, RADIUS, RAILS, RAMP_END,
  RAMP_ENTRY_HALF, RAMP_MOUTH, SPINNER, TARGET_FACE, TARGETS, SHOOTER_ARC_START,
  targetFace, SCOOP, WELL, leftOrbitAt, rightOrbitAt, rampAt, shooterAt, laneForCharge } from './table'

export const STEP = 1/600
export const GRAVITY = 8.80, MAX_SPEED = 28.0
export const FLIP_RATE = 22.5, RETURN_RATE = 14.0
const lerp = (a: number,b: number,t: number) => a+(b-a)*t
export type Contact = Hit & {type:'rail'|'arc'|'bumper'|'bat'|'target'|'post'|'rubber'|'core'|'satellite';i:number}
type Side = 0 | 1
type BatIndex = 0 | 1 | 2
type Paddle = { angle: number; omega: number; held: boolean }
const rampPath=arcPath(rampAt),leftPath=arcPath(leftOrbitAt),rightPath=arcPath(rightOrbitAt)
const apron = { x: 5.97, y: 20 }

export function batPose(index:BatIndex,angle:number) {
  const {x,y,dir,length}=BATS[index], a={x,y}
  return {a,b:{x:x+Math.cos(angle)*length*dir,y:y+Math.sin(angle)*length},dir}
}

export class Pinball {
  rules: Rules
  readonly bats: Paddle[] = BATS.map(b=>({angle:b.rest,omega:0,held:false}))
  readonly director=new BallDirector()
  guarantee?:ReturnGuarantee
  readonly returns:ReturnGuarantee[]=[]
  launchProtection=false
  fault=''
  private returnSerial=0
  get balls(){return this.director.balls}
  started = false
  paused = false
  charging = false
  charge = 0
  spinner = 0
  spinRate = 0
  leftSpinner=0
  leftSpinRate=0
  launches = 0
  nudges = 0
  flips = [0,0]
  time = 0
  boundaryRecoveries = 0
  private accumulator = 0
  private clicks = 0
  idleKicks = 0
  reviveFlash = 0

  constructor(best = 0) { this.rules = new Rules(best) }
  reset(best=0){
    this.guarantee?.cancel('GAME_RESET',this.time);this.director.reset();const enabled=this.rules.multiballEnabled
    this.rules=new Rules(best);this.rules.multiballEnabled=enabled
    this.guarantee=undefined;this.returns.length=0;this.launchProtection=false;this.fault=''
    this.started=this.paused=this.charging=false;this.charge=this.launches=this.nudges=this.time=0
    this.accumulator=this.clicks=this.idleKicks=this.boundaryRecoveries=this.reviveFlash=this.spinner=this.spinRate=this.leftSpinner=this.leftSpinRate=0
    this.returnPostActive=this.returnPostRequested=false;this.flips=[0,0];this.bats.forEach((b,i)=>{b.angle=BATS[i].rest;b.omega=0;b.held=false})
  }
  private serve(){
    const b=this.director.inventory.find(b=>b.mode==='trough')!
    this.director.request(b,'normal',this.time)
  }
  start() { this.started = true; this.paused = false }
  flip(side: Side, down: boolean) {
    if (down && !this.started && !this.paused && !this.rules.over) this.start()
    const flip = this.bats[side]
    if (flip.held === down) return
    flip.held = down
    if(side===1)this.bats[2].held=down
    if (!this.started || this.paused || this.rules.tilted || this.rules.over) return
    if (down) { this.flips[side]++; this.rules.laneChange(side === 0 ? -1 : 1) }
    this.rules.emit(down ? 'flip' : 'release', undefined, BATS[side].x, BATS[side].y, side)
  }
  plunger(down: boolean) {
    if (down) {
      if (!this.balls.some(b=>b.mode === 'ready') || this.director.current?.reason!=='normal' || this.charging || this.paused || this.rules.tilted) return
      this.start(); this.charging = true; this.charge = 0; this.clicks = 0
      this.rules.emit('charge')
    } else {
      if (!this.charging) return
      this.charging = false
      const b = this.balls.find(b=>b.mode === 'ready')
      if (!b || this.paused) { this.charge = 0; return }
      const power = this.charge
      if(!this.director.fire(this.time,power)){this.charge=0;return}
      b.lane = laneForCharge(power); b.hyper=power>=.98
      this.charge = 0; this.launches++
      this.rules.launch(b.hyper)
      this.rules.emit('launch',undefined,b.x,b.y,undefined,power)
    }
  }
  nudge(direction?:-1|1) {
    if (!this.started || this.paused || !this.balls.some(b=>b.mode==='play') || !this.rules.nudge()) return
    this.nudges++
    for (const b of this.balls) if (b.mode === 'play') {
      const push=direction ?? (Math.abs(b.x-LOWER_CENTER)>2.7?(b.x<LOWER_CENTER?1:-1):0)
      b.vx+=push*1.45;b.vy+=1.35;b.idle=0
    }
  }
  update(dt: number) {
    if (this.paused || !this.started || this.rules.over) return
    this.reviveFlash=Math.max(0,this.reviveFlash-dt)
    this.accumulator += Math.min(.24,Math.max(0,dt))*(this.reviveFlash>0?.38:1)
    while (this.accumulator + 1e-10 >= STEP) { this.step(); this.accumulator -= STEP }
  }
  step() {
    if(this.paused||this.rules.over)return
    this.time += STEP
    this.rules.tick(STEP,this.balls.some(b=>['play','ramp','scoop','leftOrbit','rightOrbit'].includes(b.mode)))
    this.releaseSequence()
    this.returnProtection()
    this.safeMechanisms()
    if (this.charging) {
      this.charge = Math.min(1,this.charge+STEP/1.14)
      const detent = Math.floor(this.charge*7)
      if (detent !== this.clicks) { this.clicks = detent; this.rules.emit('charge',undefined,undefined,undefined,undefined,this.charge) }
    }
    this.bats.forEach((bat,i)=>{
      const active = bat.held && !this.rules.tilted
      const goal = active ? BATS[i].up : BATS[i].rest, before = bat.angle
      const rate = active ? FLIP_RATE : RETURN_RATE
      bat.angle += Math.sign(goal-before)*Math.min(Math.abs(goal-before),rate*STEP)
      bat.omega = (bat.angle-before)/STEP
    })
    if (this.spinRate > 0) {
      const turn = Math.floor(this.spinner/(2*Math.PI))
      this.spinner += this.spinRate*STEP; this.spinRate = Math.max(0,this.spinRate - STEP*(8+this.spinRate*.56))
      if (Math.floor(this.spinner/(2*Math.PI)) > turn) this.rules.hit('spinner', SPINNER.x, SPINNER.y)
    }
    this.leftSpinner+=this.leftSpinRate*STEP;this.leftSpinRate=Math.max(0,this.leftSpinRate-STEP*(8+this.leftSpinRate*.56))
    const previous = new Map(this.balls.map(b=>[b.id,{x:b.x,y:b.y,z:b.z}]))
    for (const b of this.balls) this.move(b)
    this.pairs(previous)
    this.manageDrains()
    if(this.director.fault||this.guarantee?.state==='DEVICE_FAULT'){
      this.fault=this.director.fault||'return_guarantee: handoff_failed';this.paused=true
    }
    this.director.assert(this.rules.multiball,this.rules.over)
  }
  get pendingSpawns() { return this.director.pending }
  get ballBudget() { return this.director.budget }
  private safeMechanisms() {
    const occupied=(x:number,y:number,r:number)=>this.balls.some(b=>b.z<.8&&Math.hypot(b.x-x,b.y-y)<r+RADIUS+.18)
    if(this.rules.postRequested&&!occupied(GRAVITY_POST.x,GRAVITY_POST.y,GRAVITY_POST.r)){
      this.rules.post=this.rules.postRequested;this.rules.postRequested=0
    }
    if(this.returnPostRemaining<=0)this.returnPostActive=this.returnPostRequested=false
    if(this.returnPostRequested&&!occupied(GRAVITY_POST.x,GRAVITY_POST.y,GRAVITY_POST.r)){this.returnPostActive=true;this.returnPostRequested=false}
    if(this.rules.targetReset>0&&this.rules.targetReset<=STEP){
      const clear=TARGETS.slice(0,3).every(p=>!this.balls.some(b=>{
        if(b.z>.8)return false
        const {a,b:tip}=targetFace(p)
        const q=closest(b.x,b.y,a.x,a.y,tip.x,tip.y)
        return Math.hypot(b.x-q.x,b.y-q.y)<TARGET_FACE.r+RADIUS+.18
      }))
      if(clear){this.rules.targets.fill(false,0,3);this.rules.targetReset=0}
    }
  }
  private autoLaunch(b:Ball,s:Serve){
    this.launches++;this.rules.emit('launch',undefined,b.x,b.y)
    if(this.guarantee?.serveId===s.id)this.guarantee.fired(this.time)
  }
  private releaseSequence(){
    const r=this.rules
    for(const intent of r.intents.splice(0)){
      if(intent.kind==='launch')this.launchProtection=!r.multiball
      else this.director.fill('reinforcement',r.countdown>0?Infinity:this.time)
    }
    if(r.tilted){
      if(this.director.queue.length||this.director.current&&['RESERVED','LOADING','SEATED'].includes(this.director.lane))this.director.cancel(this.time)
      this.guarantee?.cancel('TILT_CANCELLED',this.time);this.launchProtection=false
      r.countdown=r.save=0
      if(r.multiball&&this.ballBudget<=1)r.endMultiball()
      if(!this.ballBudget){r.settle();if(!r.over)this.serve()}
    }
    if(r.countdown>0){
      r.countdown=Math.max(0,r.countdown-STEP)
      if(r.countdown===0){
        this.launchProtection=false;r.deployMultiball()
        for(const service of [...this.director.queue,...(this.director.current?[this.director.current]:[])])if(service.notBefore===Infinity)service.notBefore=this.time
      }
    }
    this.director.tick(STEP,this.time,(b,s)=>this.autoLaunch(b,s))
  }
  private returnProtection(){
    const g=this.guarantee
    if(!g)return
    g.tick(this.time)
    if(!g.active)return
    const b=this.director.inventory[g.ballId]
    if(b.mode==='play'&&b.vy<0&&b.y<6.5&&b.y>3.1){
      const lead=(Math.sqrt(b.vy*b.vy+2*GRAVITY*(b.y-3.1))+b.vy)/GRAVITY
      const x=b.x+b.vx*lead
      const reachable=BATS.slice(0,2).some(d=>{
        const along=(x-d.x)*d.dir
        return along>-.15&&along<d.length+.15
      })
      if(lead>=.215&&reachable)g.handoff(this.time,'catch_envelope: warning>=0.215s')
    }
    const remaining=g.handoffTime===null?Math.min(15,g.deadline-this.time):g.endPost-this.time
    if(remaining>0&&!this.returnPostActive)this.returnPostRequested=true
  }
  returnPostActive=false
  private returnPostRequested=false
  get returnPostRemaining(){
    const g=this.guarantee
    return g?.active?Math.max(0,(g.handoffTime===null?g.deadline:g.endPost)-this.time):0
  }
  get postActive(){return (this.rules.postActive||this.returnPostActive)&&!this.rules.tilted}
  shieldActive(index:number){return !this.rules.tilted&&(this.rules.kickbacks[index]||!!this.guarantee?.active&&this.guarantee.shields[index])}
  private contact(b:Ball,key:string,x:number,y:number,r:number){
    if(b.contacts.has(key))return false
    b.contacts.set(key,{x,y,r});return true
  }
  private hit(b:Ball,kind:Parameters<Rules['hit']>[0],x:number,y:number,index=0){
    const before=this.rules.score
    this.rules.hit(kind,x,y,index)
    if(kind!=='lane'&&kind!=='rubber'&&kind!=='kickback'&&kind!=='post'&&this.rules.score>before&&this.guarantee?.ballId===b.id&&this.guarantee.serveId===b.serveId)
      this.guarantee.hit(this.time,kind+':'+index)
  }
  private move(b: Ball) {
    for(const [key,p] of b.contacts)if(Math.hypot(b.x-p.x,b.y-p.y)>p.r)b.contacts.delete(key)
    if(b.y<3.8){b.slingRally=0;b.lastSling=-1}
    if (b.mode === 'ready') return
    if (b.mode === 'shooter') {
      b.vy-=GRAVITY*STEP;b.y+=b.vy*STEP
      if(b.y<=PLUNGER.y&&b.vy<0){
        b.y=PLUNGER.y;b.vy=0;b.mode='ready'
        if(this.director.current?.reason==='normal'){this.rules.skill=0;this.launchProtection=false}
      }
      if(b.y>=SHOOTER_ARC_START){b.y=SHOOTER_ARC_START;b.mode='orbit';b.t=0;b.pathSpeed=b.vy}
      return
    }
    if (b.mode === 'orbit') {
      // Constrained rolling: advance by arc length, preserving kinetic + potential energy.
      const p=shooterAt(b.t,b.lane), q=shooterAt(Math.min(1,b.t+.0001),b.lane)
      const length=Math.hypot(q.x-p.x,q.y-p.y)||.0001
      b.pathSpeed-=GRAVITY*(q.y-p.y)/length*STEP
      const t=b.t=Math.max(0,Math.min(1,b.t+STEP*b.pathSpeed/(length/.0001)))
      const next=shooterAt(t,b.lane)
      b.vx=(next.x-b.x)/STEP;b.vy=(next.y-b.y)/STEP;b.x=next.x;b.y=next.y
      // Gravity acts on the tangent, including the crest. The one-way return gate is solid in play mode.
      if(t===0&&b.pathSpeed<0){b.mode='shooter';b.vy=b.pathSpeed;return}
      if(t===1){b.mode='play';b.vx=0;b.vy=-Math.min(11.5,Math.max(6.9,b.pathSpeed))}
      return
    }
    if(b.mode==='leftOrbit'||b.mode==='rightOrbit'){
      const right=b.mode==='rightOrbit',path=right?rightPath:leftPath
      const previousY=b.y,p=path.at(path.distance(b.t)+STEP*path.length/b.duration),t=b.t=p.t
      if(!right&&previousY<LEFT_SPINNER.y&&p.y>=LEFT_SPINNER.y){this.hit(b,'leftSpinner',LEFT_SPINNER.x,LEFT_SPINNER.y);this.leftSpinRate=35}
      const offset=b.rampEntry*(1-Math.min(1,t/.06))**2
      b.vx=(p.x+offset-b.x)/STEP;b.vy=(p.y-b.y)/STEP;b.x=p.x+offset;b.y=p.y
      if(t===1){b.mode='play';b.vx=0;b.vy=right?-5.8:-8.0;this.rules.hit(right?'rightOrbit':'orbit',p.x,p.y)}
      return
    }
    if(b.mode==='scoop'){
      b.t+=STEP
      if(b.t<.30){b.z=-Math.min(.35,b.t*2);return}
      if(b.t<.45){b.z=-.35*(.45-b.t)/.15;return}
      if(b.t<.45+STEP*1.1){
        if(this.balls.some(other=>other!==b&&other.z<.45&&Math.hypot(other.x-SCOOP.x,other.y-SCOOP.y)<2*RADIUS+.12)){b.t=.45-STEP;return}
        b.z=0;b.vx=2.8;b.vy=-5.8
      }
      // Retain ownership while the same ball is in the mouth/ejector envelope.
      b.vy-=GRAVITY*STEP;b.x+=b.vx*STEP;b.y+=b.vy*STEP
      if(Math.hypot(b.x-SCOOP.x,b.y-SCOOP.y)>SCOOP.r+RADIUS+.10){b.mode='play';b.scoopUntil=this.time+.8}
      return
    }
    if(b.mode==='ramp'){
      const d=rampPath.distance(b.t),a=rampPath.at(Math.max(0,d-.015)),c=rampPath.at(d+.015)
      const ds=Math.hypot(c.x-a.x,c.y-a.y,c.z-a.z)||1
      b.pathSpeed-=(GRAVITY*(c.y-a.y)+9.8*(c.z-a.z))/ds*STEP
      const distance=d+b.pathSpeed*STEP,p=rampPath.at(distance)
      b.t=p.t
      const feed=Math.min(1,b.t/.075),x=p.x+b.rampEntry*(1-feed)**2
      b.vx=(x-b.x)/STEP;b.vy=(p.y-b.y)/STEP;b.x=x;b.y=p.y;b.z=p.z
      if(distance<=0&&b.pathSpeed<0){
        const tangent=rampPath.at(.02)
        const scale=b.pathSpeed/Math.hypot(tangent.x-p.x,tangent.y-p.y)
        b.mode='play';b.z=0;b.vx=(tangent.x-p.x)*scale;b.vy=(tangent.y-p.y)*scale;b.rampUntil=this.time+.5
      }else if(distance>=rampPath.length){
        const exit=5.5+Math.min(1,Math.max(0,(b.pathSpeed-6)/18))
        b.mode='play';b.z=0;b.x=RAMP_END.x;b.y=RAMP_END.y;b.vx=exit*.85;b.vy=-exit*Math.sqrt(1-.85**2);b.rampUntil=this.time+.5
        this.hit(b,'ramp',RAMP_MOUTH.x,RAMP_MOUTH.y)
      }
      return
    }

    const beforeX = b.x, beforeY = b.y
    if(this.rules.gravity){
      const dx=b.x-WELL.x,dy=b.y-WELL.y,d=Math.hypot(dx,dy)
      if(d>CORE.r+RADIUS&&d<WELL.r){
        const f=(1-d/WELL.r)*STEP
        b.vx+=(dx*.65-dy*1.5)*f;b.vy+=(dy*.65+dx*1.5)*f
      }
    }
    b.vy -= GRAVITY*STEP
    b.vx *= 1-STEP*.135; b.vy *= 1-STEP*.115
    const fast=Math.max(0,Math.hypot(b.vx,b.vy)-18.5)
    b.vx*=Math.exp(-fast*.35*STEP);b.vy*=Math.exp(-fast*.35*STEP)
    if(b.y>2.6&&b.y<6.8&&b.vy<-5.5&&Math.abs(b.x-LOWER_CENTER)>2.7){
      b.vy*=Math.exp(-1.75*STEP);b.vx*=Math.exp(-1.35*STEP)
    }
    this.cap(b)
    this.integrate(b)
    this.sensors(b,beforeX,beforeY)
    if (b.mode !== 'play') return
    if(b.vy<0&&b.y<=PLUNGER.y&&b.x>OUTLANE_RIGHT_WALL.a.x+OUTLANE_RIGHT_WALL.r+RADIUS&&b.x<5.70-RADIUS){
      const service=this.director.returnToLane(b,this.time)
      if(this.guarantee?.active&&this.guarantee.ballId===b.id)this.guarantee.queued(service.id,this.time)
      return
    }

    let onHeldBat = false
    this.bats.forEach((bat,i)=>{
      const def=BATS[i]
      if (i===2 || !bat.held || bat.angle < def.up-.008 || b.y < def.y+.24 || Math.hypot(b.vx,b.vy) > 3.8) return
      const {a,b:tip,dir} = batPose(i as BatIndex,bat.angle)
      const p = closest(b.x,b.y,a.x,a.y,tip.x,tip.y)
      if (p.t < .38 && Math.hypot(b.x-p.x,b.y-p.y) < RADIUS+def.radius+.075) {
        onHeldBat = true; b.cradle += STEP
        // A held bat and its adjacent guide form a shallow pocket at the heel.
        if (b.cradle > .03) {
          b.x = lerp(b.x,a.x+.18*dir,.11); b.y = lerp(b.y,a.y+.565,.11)
          b.vx = 0; b.vy = 0
          if(this.guarantee?.ballId===b.id&&this.guarantee.serveId===b.serveId)this.guarantee.handoff(this.time,'main_flipper_cradle')
        }
      }
    })
    if (!onHeldBat) b.cradle = 0
    // Recover a stationary wedge, not a deliberately trapped ball.
    const still=!onHeldBat&&Math.hypot(b.vx,b.vy)<.85&&Math.hypot(b.x-b.idleX,b.y-b.idleY)<.08
    if(still)b.idle+=STEP
    else {b.idle=0;b.idleX=b.x;b.idleY=b.y}
    if (b.idle > 1.45) { this.idleKicks++; b.vx = b.x < 0 ? 3.4 : -3.4; b.vy = 5.8; b.idle = 0 }
    if (b.y > apron.y || Math.abs(b.x) > apron.x) {
      this.boundaryRecoveries++
      b.x = Math.max(-5.26,Math.min(5.26,b.x)); b.y = Math.min(19.31,b.y)
      b.vx = b.x > 0 ? -5 : 5; b.vy = -4
    }
  }

  private integrate(b: Ball) {
    let remaining = STEP
    for (let loop = 0; loop < 6 && remaining > 1e-7; loop++) {
      const dx = b.vx*remaining, dy = b.vy*remaining
      let best: Contact | undefined
      const add = (hit: Hit | undefined,type: Contact['type'],i: number) => {
        if (hit && (!best || hit.t < best.t || (hit.t === best.t && hit.depth > best.depth))) best = { ...hit,type,i }
      }
      RAILS.forEach((rail,i)=>{
        if(rail===SHOOTER_GATE){
          const gate=this.director.gateCollider(b.z+RADIUS+.026)
          if(gate)add(sweepCapsule(b.x,b.y,dx,dy,gate.a,gate.b,RADIUS+rail.r),'rail',i)
        }else add(sweepCapsule(b.x,b.y,dx,dy,rail.a,rail.b,RADIUS+rail.r),'rail',i)
      })
      if(dy<0)add(sweepCapsule(b.x,b.y,dx,dy,ORBIT_GATE.a,ORBIT_GATE.b,RADIUS+ORBIT_GATE.r),'rail',-1)
      if(this.postActive)add(sweepCircle(b.x,b.y,dx,dy,GRAVITY_POST.x,GRAVITY_POST.y,RADIUS+GRAVITY_POST.r),'post',0)
      POSTS.forEach((p,i)=>add(sweepCircle(b.x,b.y,dx,dy,p.x,p.y,RADIUS+p.r),'rubber',i))
      ARCS.forEach((arc,i)=>add(sweepArc(b.x,b.y,dx,dy,arc,RADIUS+.075),'arc',i))
      SATELLITES.forEach((p,i)=>{
        const f=satelliteFacet(p),hit=sweepCircle(b.x,b.y,dx,dy,p.x,p.y,RADIUS+p.r)
        if(hit){
          const x=b.x+dx*hit.t-hit.nx*RADIUS-p.x,y=b.y+dy*hit.t-hit.ny*RADIUS-p.y
          if(x*f.nx+y*f.ny<=f.offset+.001)add(hit,'satellite',i)
        }
        add(sweepCapsule(b.x,b.y,dx,dy,f.a,f.b,RADIUS),'satellite',i)
      })
      BUMPERS.forEach((p,i)=>add(sweepCircle(b.x,b.y,dx,dy,p.x,p.y,RADIUS+p.r),'bumper',i))
      if(this.director.owner('scoop')!==undefined)add(sweepCircle(b.x,b.y,dx,dy,SCOOP.x,SCOOP.y,SCOOP.r+RADIUS),'rail',-2)
      add(sweepCircle(b.x,b.y,dx,dy,CORE.x,CORE.y,RADIUS+CORE.r),'core',0)
      TARGETS.forEach((p,i)=>{
        const {a,b:tip}=targetFace(p)
        if (!this.rules.targets[i]) add(sweepCapsule(b.x,b.y,dx,dy,a,tip,RADIUS+TARGET_FACE.r),'target',i)
      })
      this.bats.forEach(({angle,omega},i)=>{
        const {a,b:tip} = batPose(i as BatIndex,angle)
        // Relative sweep against the moving local patch of the rotating capsule.
        const p = closest(b.x,b.y,a.x,a.y,tip.x,tip.y)
        const w = omega*BATS[i].dir
        const wx = -(p.y-a.y)*w, wy = (p.x-a.x)*w
        const hit = sweepCapsule(b.x,b.y,dx-wx*remaining,dy-wy*remaining,a,tip,RADIUS+BATS[i].radius)
        add(hit,'bat',i)
      })
      if (!best) { b.x += dx; b.y += dy; break }
      const h = best as Contact
      b.x += dx*h.t+h.nx*(h.depth+.002)
      b.y += dy*h.t+h.ny*(h.depth+.002)
      remaining *= (1-h.t)*.999
      this.respond(b,h)
    }
  }

  private respond(b: Ball,h: Contact) {
    const incomingY=b.vy
    let surfaceX = 0, surfaceY = 0, bounce = .64, boost = 0
    if (h.type === 'bat') {
      const bat = this.bats[h.i], {a,b:tip,dir} = batPose(h.i as BatIndex,bat.angle)
      const p = closest(b.x,b.y,a.x,a.y,tip.x,tip.y)
      const w = bat.omega*dir
      surfaceX = -(p.y-a.y)*w; surfaceY = (p.x-a.x)*w
      // Both directions pass through the same compliant rubber. An unscaled
      // return stroke would hit harder than the powered upswing.
      const transmission = .48
      surfaceX *= transmission; surfaceY *= transmission
      bounce = bat.omega > 0 ? .40 : .16
    }
    if(h.type==='rail')bounce=RAILS[h.i]?.restitution??bounce
    const speed = (b.vx-surfaceX)*h.nx+(b.vy-surfaceY)*h.ny
    if (speed >= -.005) return
    if(h.type==='rail'&&RAILS[h.i]?.kind!=='sling'&&speed<-1.5&&this.contact(b,'rail:'+h.i,b.x,b.y,.24))
      this.rules.emit('rail',undefined,b.x,b.y,h.i,Math.min(1,-speed/15))
    if (h.type === 'bumper') {
      if (!this.rules.tilted&&speed<-1.1) boost = 8.2+.25*(this.rules.bumperTier-1)+.12*Math.min(3,this.rules.bumpChain)
      bounce = .30
      if(speed<-1.1&&this.contact(b,'bumper:'+h.i,BUMPERS[h.i].x,BUMPERS[h.i].y,BUMPERS[h.i].r+RADIUS+.04))this.hit(b,'bumper',b.x,b.y,h.i)
    } else if(h.type==='satellite'){
      const p=SATELLITES[h.i];bounce=.30
      if(!this.rules.tilted&&speed<-1.1)boost=7.5
      if(speed<-1.1&&this.contact(b,'satellite:'+h.i,p.x,p.y,p.r+RADIUS+.04))this.hit(b,'satellite',b.x,b.y,h.i)
    } else if (h.type === 'post') {
      bounce=.55;boost=5.8
      if(speed<-2)this.rules.hit('post',b.x,b.y)
    } else if (h.type === 'rubber') {
      bounce=.65
      if(speed<-1.5){this.rules.hit('rubber',b.x,b.y,h.i)}
    } else if(h.type==='core'){
      bounce=.44;boost=6.5
      if(speed<-1.25)this.hit(b,'core',b.x,b.y)
    } else if (h.type === 'target') {
      bounce = .44
      if (speed < -1.25) this.hit(b,'target',b.x,b.y,h.i)
    } else if (h.type === 'rail' && RAILS[h.i]?.kind === 'sling' && speed < -1.1 && !this.rules.tilted) {
      this.hit(b,'sling',b.x,b.y,RAILS[h.i].index)
      const side=RAILS[h.i].index!
      b.slingRally=side!==b.lastSling?b.slingRally+1:1;b.lastSling=side
      boost = 5.4/(1+.28*Math.max(0,b.slingRally-1))
      bounce=.40
    }
    if(h.type==='rail'&&h.i===-1)bounce=.20
    const impulse = Math.max(-(1+bounce)*speed,boost-speed)
    b.vx += h.nx*impulse; b.vy += h.ny*impulse
    if(h.type==='bumper'&&speed<-1.1){
      const tangent=-b.vx*h.ny+b.vy*h.nx,normal=b.vx*h.nx+b.vy*h.ny
      b.vx=normal*h.nx-tangent*.76*h.ny;b.vy=normal*h.ny+tangent*.76*h.nx
    }
    if(h.type==='core'||h.type==='target'&&TARGETS[h.i].kind!=='island'){
      // Deflect a downward hit away from the center drain, without steering other shots.
      const toDrain=Math.atan2(LOWER_CENTER-b.x,b.y-1.5),angle=Math.atan2(b.vx,-b.vy)
      if(b.vy<0&&Math.abs(angle-toDrain)<.22){
        const turn=(b.x<LOWER_CENTER?-1:1)*(h.type==='core'?12:5)*Math.PI/180
        const vx=b.vx;b.vx=vx*Math.cos(turn)-b.vy*Math.sin(turn);b.vy=vx*Math.sin(turn)+b.vy*Math.cos(turn)
      }
    }
    if(h.type==='post'&&boost>0)b.vx+=(b.x<LOWER_CENTER?-1:1)*1.2
    const sling=h.type==='rail'&&RAILS[h.i]?.kind==='sling'
    if(sling&&boost>0){
      if(b.slingRally<3)b.vy=Math.max(1.5,b.vy)
      else {b.vx*=.34;b.vy=Math.min(-1.2,b.vy*.15)}
    }
    if(h.type==='bat'&&h.i<2&&this.bats[h.i].held&&incomingY<0&&b.vy>0&&this.guarantee?.ballId===b.id&&this.guarantee.serveId===b.serveId){
      this.guarantee.hit(this.time,'main_flipper');this.guarantee.handoff(this.time,'main_flipper')
    }
    if(h.type==='bat'&&h.i<2&&b.y<2.25&&incomingY<-2&&b.vy>3)this.rules.closeSave(b.x,b.y)
    if(h.type==='bat'){
      // Rubber compression rounds off the strongest tip shots while keeping
      // heel and mid-blade impulses linear and their aiming direction intact.
      const speed=Math.hypot(b.vx,b.vy)
      if(speed>24){
        const softened=24+1.5*Math.tanh((speed-24)/1.5)
        b.vx*=softened/speed;b.vy*=softened/speed
      }
    }
    this.cap(b,h.type==='satellite'?12:h.type==='bumper'?15:sling?12.4:h.type==='rubber'?11:h.type==='core'?13.5:MAX_SPEED)
  }
  private cap(b:Ball,limit=MAX_SPEED){
    const speed=Math.hypot(b.vx,b.vy)
    if(speed>limit){b.vx*=limit/speed;b.vy*=limit/speed}
  }
  private sensors(b:Ball,x:number,y:number){
    const dx=b.x-x,dy=b.y-y
    const crosses=(line:number)=>y<line&&b.y>=line
    const crossingX=(line:number)=>lerp(x,b.x,(line-y)/dy)
    if(this.time>=b.rampUntil&&this.director.owner('ramp')===undefined&&crosses(RAMP_MOUTH.y)&&Math.abs(crossingX(RAMP_MOUTH.y)-RAMP_MOUTH.x)<RAMP_ENTRY_HALF&&b.vy>5.8&&Math.abs(b.vx)<b.vy*1.2){
      b.mode='ramp';b.t=0;b.rampEntry=b.x-RAMP_MOUTH.x;b.pathSpeed=Math.hypot(b.vx,b.vy);b.duration=3.65;return
    }
    for(const [index,gate] of [LEFT_ORBIT,RIGHT_ORBIT].entries()){
      const center=index===0?LEFT_ORBIT.mouthX:RIGHT_ORBIT.x
      if(this.director.owner(index===0?'leftOrbit':'rightOrbit')===undefined&&crosses(gate.y)&&Math.abs(crossingX(gate.y)-center)<gate.half&&b.vy>6.2&&Math.abs(b.vx)<b.vy*.75){
        b.mode=index===0?'leftOrbit':'rightOrbit';b.t=0;b.rampEntry=b.x-center;b.duration=index===0?2.1:1.8;return
      }
    }
    if(this.time>=b.scoopUntil&&!this.rules.tilted&&sweepCircle(x,y,dx,dy,SCOOP.x,SCOOP.y,SCOOP.r)){
      if(this.director.claim(b,'scoop')){
        b.t=0;b.x=SCOOP.x;b.y=SCOOP.y;b.vx=b.vy=0;this.hit(b,'scoop',b.x,b.y);return
      }
      // The occupied scoop's physical mouth guard deflects the arriving ball.
      const h=sweepCircle(x,y,dx,dy,SCOOP.x,SCOOP.y,SCOOP.r+RADIUS)!
      if(h){
        b.x=x+dx*h.t+h.nx*(h.depth+.002);b.y=y+dy*h.t+h.ny*(h.depth+.002)
        const vn=b.vx*h.nx+b.vy*h.ny
        if(vn<0){b.vx-=1.55*vn*h.nx;b.vy-=1.55*vn*h.ny}
      }
    }
    if(y<SPINNER.y&&b.y>=SPINNER.y&&Math.abs(crossingX(SPINNER.y)-SPINNER.x)<.55){
      this.spinRate=Math.max(this.spinRate,Math.min(55,10+Math.abs(b.vy)*2))
      this.hit(b,'spinner',SPINNER.x,SPINNER.y)
    }
    for(const [i,p] of STARS.entries()){
      if(sweepCircle(x,y,dx,dy,p.x,p.y,STAR_RADIUS)&&this.contact(b,'star:'+i,p.x,p.y,STAR_RADIUS+.06))this.hit(b,'star',p.x,p.y,i)
    }
    if(y<LEFT_SPINNER.y&&b.y>=LEFT_SPINNER.y&&Math.abs(crossingX(LEFT_SPINNER.y)-LEFT_SPINNER.x)<LEFT_SPINNER.half){
      this.hit(b,'leftSpinner',LEFT_SPINNER.x,LEFT_SPINNER.y);this.leftSpinRate=35
    }
    if(y>LANE_LINE&&b.y<=LANE_LINE){
      if(this.launchProtection){this.launchProtection=false;this.rules.save=LAUNCH_SAVE;this.rules.postRequested=Math.max(this.rules.postRequested,LAUNCH_SAVE)}
      if(this.guarantee?.ballId===b.id&&this.guarantee.serveId===b.serveId&&this.guarantee.state==='IN_TRANSPORT')this.guarantee.enter(this.time)
      const i=LANES.findIndex(l=>Math.abs(b.x-l)<.58)
      if(i>=0)this.rules.hit('lane',b.x,LANE_LINE,i)
    }
    if(y>OUTLANE_LINE&&b.y<=OUTLANE_LINE&&b.vy<-1.2&&!this.rules.tilted){
      for(const [index,{side,guides}] of LOWER.entries()){
        const divider=guides.find(g=>OUTLANE_LINE>=Math.min(g.a.y,g.b.y)&&OUTLANE_LINE<=Math.max(g.a.y,g.b.y))!
        const edgeX=lerp(divider.a.x,divider.b.x,(OUTLANE_LINE-divider.a.y)/(divider.b.y-divider.a.y))
        if(!this.shieldActive(index)||(b.x-edgeX)*side<RADIUS+.04)continue
        b.vx=-side*1.85;b.vy=16
        if(this.guarantee?.active)this.guarantee.shields[index]=false
        this.rules.kickbacks[index]=false;this.rules.emit('kickFire',undefined,b.x,b.y,index)
        this.rules.closeSave(b.x,b.y);break
      }
    }
  }
  private pairs(previous: Map<number,{x:number;y:number;z:number}>) {
    for (let i=0;i<this.balls.length;i++) for (let j=i+1;j<this.balls.length;j++) {
      const a = this.balls[i], b = this.balls[j], pa = previous.get(a.id)!, pb = previous.get(b.id)!
      const freeA=a.mode==='play',freeB=b.mode==='play'
      if((!freeA&&!freeB)||!pa||!pb||Math.abs(a.z-b.z)>=RADIUS*2)continue
      const dx = a.x-b.x, dy = a.y-b.y
      const hit = sweepCircle(pa.x-pb.x,pa.y-pb.y,dx-(pa.x-pb.x),dy-(pa.y-pb.y),0,0,RADIUS*2)
      const length = Math.hypot(dx,dy)
      if (!hit && length >= RADIUS*2) continue
      const nx = hit?.nx ?? (length?dx/length:1), ny = hit?.ny ?? (length?dy/length:0)
      const speed = (a.vx-b.vx)*nx+(a.vy-b.vy)*ny
      if (hit && hit.t > 0) {
        if(freeA){a.x=lerp(pa.x,a.x,hit.t);a.y=lerp(pa.y,a.y,hit.t)}
        if(freeB){b.x=lerp(pb.x,b.x,hit.t);b.y=lerp(pb.y,b.y,hit.t)}
      }
      // Only free bodies share the separation and the relative normal impulse.
      const share=freeA && freeB ? .5 : 1
      const correction=(Math.max(0,RADIUS*2-((a.x-b.x)*nx+(a.y-b.y)*ny))+.002)*share
      if(freeA){a.x+=nx*correction;a.y+=ny*correction}
      if(freeB){b.x-=nx*correction;b.y-=ny*correction}
      if(speed<0){
        const impulse=-speed*1.88*share
        if(freeA){a.vx+=nx*impulse;a.vy+=ny*impulse;this.cap(a)}
        if(freeB){b.vx-=nx*impulse;b.vy-=ny*impulse;this.cap(b)}
        for(const ball of [a,b])if(['orbit','leftOrbit','rightOrbit'].includes(ball.mode))ball.mode='play'
      }
    }
  }
  private manageDrains(){
    const r=this.rules,wasMulti=r.multiball
    const drained=this.balls.filter(b=>b.y<DRAIN_LINE)
    for(const b of drained){
      const g=this.guarantee?.ballId===b.id?this.guarantee:undefined
      if(wasMulti&&!r.countdown)g?.finish(this.time)
      const action=g?.drain(this.time)
      if(action==='fault')continue
      this.director.retire(b)
      if(!r.tilted&&(r.countdown>0||!wasMulti&&(action==='retry'||action==='save'||r.save>0))){
        const service=this.director.request(b,action==='retry'?'revive':'save',r.countdown>0?Infinity:this.time)
        if(g?.active)g.queued(service.id,this.time)
        r.emit('save','保球生效');continue
      }
      g?.finish(this.time)
      if(!wasMulti&&r.revive()){
        const service=this.director.request(b,'revive',this.time)
        this.guarantee=new ReturnGuarantee(++this.returnSerial,this.director.epoch,b.id,service.id,this.time)
        this.guarantee.queued(service.id,this.time);this.returns.push(this.guarantee)
        this.returnPostRequested=true;this.reviveFlash=.22
      }
    }
    if(wasMulti&&!r.countdown&&this.ballBudget===1)r.endMultiball()
    if(!this.ballBudget){r.settle();if(!r.over)this.serve()}
  }
}
