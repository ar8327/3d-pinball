import { closest, sweepArc, sweepCapsule, sweepCircle } from './collision'
import type { Hit } from './collision'
import { Rules } from './rules'
import { ARCS, BATS, BUMPERS, CORE, DRAIN_LINE, EXTRA_BALL_FEEDS, GRAVITY_POST, LANES, LANE_LINE,
  LEFT_ORBIT, RIGHT_ORBIT, LOWER, LOWER_CENTER, ORBIT_GATE, OUTLANE_LINE, PLUNGER, POSTS, RADIUS, RAILS, RAMP_END,
  RAMP_ENTRY_HALF, RAMP_MOUTH, SPINNER, TARGET_FACE, TARGETS, SHOOTER_ARC_START,
  targetFace, SCOOP, WELL, leftOrbitAt, rightOrbitAt, rampAt, shooterAt, laneForCharge } from './table'

export const STEP = 1/600
export const GRAVITY = 8.80, MAX_SPEED = 28.0
export const FLIP_RATE = 22.5, RETURN_RATE = 14.0
const lerp = (a: number,b: number,t: number) => a+(b-a)*t
export type Mode = 'ready' | 'shooter' | 'orbit' | 'play' | 'ramp' | 'scoop' | 'leftOrbit' | 'rightOrbit' | 'revive'
export type Ball = { id:number;x:number;y:number;z:number;vx:number;vy:number;mode:Mode;t:number;duration:number;cooldown:number;lane:number;idle:number;cradle:number;rampEntry:number;pathSpeed:number;hyper:boolean;slingRally:number;lastSling:number }
export type Contact = Hit & {type:'rail'|'arc'|'bumper'|'bat'|'target'|'post'|'rubber'|'core';i:number}
type Side = 0 | 1
type BatIndex = 0 | 1 | 2
type Paddle = { angle: number; omega: number; held: boolean }
const apron = { x: 5.97, y: 20 }

export function batPose(index:BatIndex,angle:number) {
  const {x,y,dir,length}=BATS[index], a={x,y}
  return {a,b:{x:x+Math.cos(angle)*length*dir,y:y+Math.sin(angle)*length},dir}
}

export class Pinball {
  readonly rules: Rules
  readonly bats: Paddle[] = BATS.map(b=>({angle:b.rest,omega:0,held:false}))
  balls: Ball[] = []
  started = false
  paused = false
  charging = false
  charge = 0
  spinner = 0
  spinRate = 0
  launches = 0
  nudges = 0
  flips = [0,0]
  time = 0
  boundaryRecoveries = 0
  private accumulator = 0
  private clicks = 0
  private nextId = 1
  private spare = 0
  private spareDelay = 0
  idleKicks = 0
  reviveFlash = 0

  constructor(best = 0) { this.rules = new Rules(best); this.serve() }

  private ball(x: number,y: number,vx: number,vy: number,mode: Mode = 'play'): Ball {
    return { id: this.nextId++, x,y,vx,vy, z: 0,mode,t:0,duration:0,cooldown:0,lane:1,idle:0,cradle:0,rampEntry:0,pathSpeed:0,hyper:false,slingRally:0,lastSling:-1 }
  }
  private serve() {
    this.balls.push(this.ball(PLUNGER.x,PLUNGER.y,0,0,'ready'))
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
      if (!this.balls.some(b=>b.mode === 'ready') || this.charging || this.paused) return
      this.start(); this.charging = true; this.charge = 0; this.clicks = 0
      this.rules.emit('charge')
    } else {
      if (!this.charging) return
      this.charging = false
      const b = this.balls.find(b=>b.mode === 'ready')
      if (!b || this.paused) { this.charge = 0; return }
      const power = this.charge
      b.mode = 'shooter'; b.vy = Math.min(29.5,16.8 + 12.7*power); b.lane = laneForCharge(power); b.hyper=power>=.98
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
    this.time += STEP
    if(this.rules.over)return
    this.rules.tick(STEP,this.balls.some(b=>['play','ramp','scoop','leftOrbit','rightOrbit'].includes(b.mode)))
    this.safeMechanisms()
    this.releaseSequence()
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
    const previous = this.balls.map(b=>({ x:b.x,y:b.y,free:b.mode === 'play' }))
    for (const b of this.balls) this.move(b)
    this.pairs(previous)
    this.manageDrains()
  }
  get pendingSpawns() { return this.spare }
  get ballBudget() { return this.balls.length+this.spare }
  private safeMechanisms() {
    const occupied=(x:number,y:number,r:number)=>this.balls.some(b=>b.z<.8&&Math.hypot(b.x-x,b.y-y)<r+RADIUS+.18)
    if(this.rules.postRequested&&!occupied(GRAVITY_POST.x,GRAVITY_POST.y,GRAVITY_POST.r)){
      this.rules.post=this.rules.postRequested;this.rules.postRequested=0
    }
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
  private autoLaunch(b:Ball){
    b.mode='shooter';b.t=0;b.vy=25.5;b.lane=1;this.launches++
    this.rules.emit('launch',undefined,b.x,b.y)
  }
  private releaseSequence(){
    const r=this.rules
    if(r.tilted){
      this.spare=0;r.countdown=r.multiRequest=r.save=0
      if(r.multiball&&this.balls.length<=1)r.endMultiball()
      else r.multiball=this.balls.length>1
      if(!this.balls.length){r.settle();if(!r.over)this.serve()}
      return
    }
    if(r.multiRequest){this.spare=Math.max(0,3-this.balls.length);r.multiRequest=0;this.spareDelay=r.countdown>0?1.2:.36}
    if(r.countdown>0){
      r.countdown=Math.max(0,r.countdown-STEP)
      if(r.countdown===0){
        r.save=Math.max(r.save,r.multiProtection);r.entryPending=false;r.totalMultiballs++
        r.emit('multiball','超新星三球 · 星核与斜坡双大奖',CORE.x,CORE.y)
        this.spareDelay=0
      }
      return
    }
    if(this.spare>0&&(this.spareDelay-=STEP)<=0){
      const p=EXTRA_BALL_FEEDS[this.spare%2]
      if(this.balls.every(b=>b.z>RADIUS*2||Math.hypot(p.x-b.x,p.y-b.y)>RADIUS*2+.18)){
        const b=this.ball(p.x,p.y,p.vx,p.vy);b.cooldown=.8
        this.balls.push(b);this.spare--;this.spareDelay=.36
        r.emit('kickFire',undefined,p.x,p.y)
      }
    }
  }
  private move(b: Ball) {
    b.cooldown = Math.max(0,b.cooldown-STEP)
    if(b.y<3.8){b.slingRally=0;b.lastSling=-1}
    if (b.mode === 'ready') return
    if(b.mode==='revive'){
      b.t+=STEP
      if(b.t>=.22)this.autoLaunch(b)
      return
    }
    if (b.mode === 'shooter') {
      b.vy-=GRAVITY*STEP;b.y+=b.vy*STEP
      if(b.y<=PLUNGER.y&&b.vy<0){b.y=PLUNGER.y;b.vy=0;b.mode='ready';this.rules.skill=this.rules.save=0}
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
      const right=b.mode==='rightOrbit',t=b.t=Math.min(1,b.t+STEP/b.duration)
      const p=right?rightOrbitAt(t):leftOrbitAt(t)
      const offset=b.rampEntry*(1-Math.min(1,t/.06))**2
      b.vx=(p.x+offset-b.x)/STEP;b.vy=(p.y-b.y)/STEP;b.x=p.x+offset;b.y=p.y
      if(t===1){b.mode='play';b.vx=0;b.vy=right?-5.8:-8.0;this.rules.hit(right?'rightOrbit':'orbit',p.x,p.y)}
      return
    }
    if(b.mode==='scoop'){
      b.t+=STEP
      if(b.t<.45){b.z=-Math.min(.35,b.t);return}
      // The scoop's ejector returns the captured ball to the open playfield.
      b.z=0;b.mode='play';b.vx=2.8;b.vy=-5.8;b.cooldown=.8
      return
    }
    if(b.mode==='ramp'){
      const p=rampAt(b.t=Math.min(1,b.t+STEP/b.duration))
      const feed=Math.min(1,b.t/.075),x=p.x+b.rampEntry*(1-feed)**2
      b.vx=(x-b.x)/STEP;b.vy=(p.y-b.y)/STEP;b.x=x;b.y=p.y;b.z=p.z
      if(b.t===1){
        const exit=5.5+Math.min(1,Math.max(0,(b.pathSpeed-6)/18))
        b.mode='play';b.z=0;b.x=RAMP_END.x;b.y=RAMP_END.y;b.vx=exit*.85;b.vy=-exit*Math.sqrt(1-.85**2);b.cooldown=.5
        this.rules.hit('ramp',RAMP_MOUTH.x,RAMP_MOUTH.y)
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
        }
      }
    })
    if (!onHeldBat) b.cradle = 0
    // Recover a stationary wedge, not a deliberately trapped ball.
    b.idle = !onHeldBat && Math.hypot(b.vx,b.vy) < .85 ? b.idle+STEP : 0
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
      RAILS.forEach(({a,b:tip,r},i)=>add(sweepCapsule(b.x,b.y,dx,dy,a,tip,RADIUS+r),'rail',i))
      if(dy<0)add(sweepCapsule(b.x,b.y,dx,dy,ORBIT_GATE.a,ORBIT_GATE.b,RADIUS+ORBIT_GATE.r),'rail',-1)
      if(this.rules.postActive)add(sweepCircle(b.x,b.y,dx,dy,GRAVITY_POST.x,GRAVITY_POST.y,RADIUS+GRAVITY_POST.r),'post',0)
      POSTS.forEach((p,i)=>add(sweepCircle(b.x,b.y,dx,dy,p.x,p.y,RADIUS+p.r),'rubber',i))
      ARCS.forEach((arc,i)=>add(sweepArc(b.x,b.y,dx,dy,arc,RADIUS+.075),'arc',i))
      BUMPERS.forEach((p,i)=>add(sweepCircle(b.x,b.y,dx,dy,p.x,p.y,RADIUS+p.r),'bumper',i))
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
    if (h.type === 'bumper') {
      if (!this.rules.tilted&&speed<-1.1) boost = 8.2+.25*(this.rules.bumperTier-1)+.12*Math.min(3,this.rules.bumpChain)
      bounce = .30
      if (speed < -1.1 && b.cooldown < .12) { this.rules.hit('bumper',b.x,b.y,h.i); b.cooldown = .16 }
    } else if (h.type === 'post') {
      bounce=.55;boost=5.8
      if(speed<-2)this.rules.hit('post',b.x,b.y)
    } else if (h.type === 'rubber') {
      bounce=.65
      if(speed<-1.5){this.rules.hit('rubber',b.x,b.y,h.i)}
    } else if(h.type==='core'){
      bounce=.44;boost=6.5
      if(speed<-1.25)this.rules.hit('core',b.x,b.y)
    } else if (h.type === 'target') {
      bounce = .44
      if (speed < -1.25) this.rules.hit('target',b.x,b.y,h.i)
    } else if (h.type === 'rail' && RAILS[h.i]?.kind === 'sling' && speed < -1.1 && !this.rules.tilted) {
      this.rules.hit('sling',b.x,b.y,RAILS[h.i].index)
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
      const drift=boost>0?.65*Math.sin(this.time*3.7+h.i*2.1):0
      b.vx=normal*h.nx-(tangent*.76+drift)*h.ny;b.vy=normal*h.ny+(tangent*.76+drift)*h.nx
    }
    if(h.type==='core'||h.type==='target'){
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
    this.cap(b,h.type==='bumper'?15:sling?12.4:h.type==='rubber'?14.5:h.type==='core'?13.5:MAX_SPEED)
  }
  private cap(b:Ball,limit=MAX_SPEED){
    const speed=Math.hypot(b.vx,b.vy)
    if(speed>limit){b.vx*=limit/speed;b.vy*=limit/speed}
  }
  private sensors(b:Ball,x:number,y:number){
    const dx=b.x-x,dy=b.y-y
    const crosses=(line:number)=>y<line&&b.y>=line
    const crossingX=(line:number)=>lerp(x,b.x,(line-y)/dy)
    if(b.cooldown<=0&&crosses(RAMP_MOUTH.y)&&Math.abs(crossingX(RAMP_MOUTH.y)-RAMP_MOUTH.x)<RAMP_ENTRY_HALF&&b.vy>5.8&&Math.abs(b.vx)<b.vy*1.2){
      b.mode='ramp';b.t=0;b.rampEntry=b.x-RAMP_MOUTH.x;b.pathSpeed=Math.hypot(b.vx,b.vy);b.duration=3.65;return
    }
    for(const [index,gate] of [LEFT_ORBIT,RIGHT_ORBIT].entries()){
      const center=index===0?LEFT_ORBIT.mouthX:RIGHT_ORBIT.x
      if(b.cooldown<=0&&crosses(gate.y)&&Math.abs(crossingX(gate.y)-center)<gate.half&&b.vy>6.2&&Math.abs(b.vx)<b.vy*.75){
        b.mode=index===0?'leftOrbit':'rightOrbit';b.t=0;b.rampEntry=b.x-center;b.duration=index===0?2.1:1.8;return
      }
    }
    if(b.cooldown<=0&&!this.rules.tilted&&sweepCircle(x,y,dx,dy,SCOOP.x,SCOOP.y,SCOOP.r)){
      b.mode='scoop';b.t=0;b.x=SCOOP.x;b.y=SCOOP.y;b.vx=b.vy=0;this.rules.hit('scoop',b.x,b.y);return
    }
    if(b.cooldown<=0&&y<SPINNER.y&&b.y>=SPINNER.y&&Math.abs(crossingX(SPINNER.y)-SPINNER.x)<.55){
      this.spinRate=Math.max(this.spinRate,Math.min(55,10+Math.abs(b.vy)*2));b.cooldown=.18
    }
    if(y>LANE_LINE&&b.y<=LANE_LINE){
      this.rules.enter()
      if(b.cooldown<=0){
        const i=LANES.findIndex(l=>Math.abs(b.x-l)<.58)
        if(i>=0){this.rules.hit('lane',b.x,LANE_LINE,i);b.cooldown=.55}
      }
    }
    if(y>OUTLANE_LINE&&b.y<=OUTLANE_LINE&&b.vy<-1.2&&!this.rules.tilted){
      for(const [index,{side,guides}] of LOWER.entries()){
        if(!this.rules.kickbacks[index]||(b.x-guides[0].a.x)*side<RADIUS+.04)continue
        b.vx=-side*1.85;b.vy=16;this.rules.hit('kickback',b.x,b.y,index);break
      }
    }
  }
  private pairs(previous: {x:number;y:number;free:boolean}[]) {
    for (let i=0;i<this.balls.length;i++) for (let j=i+1;j<this.balls.length;j++) {
      const a = this.balls[i], b = this.balls[j], pa = previous[i], pb = previous[j]
      if (a.mode !== 'play' || b.mode !== 'play' || !pa.free || !pb.free) continue
      const dx = a.x-b.x, dy = a.y-b.y
      const hit = sweepCircle(pa.x-pb.x,pa.y-pb.y,dx-(pa.x-pb.x),dy-(pa.y-pb.y),0,0,RADIUS*2)
      const length = Math.hypot(dx,dy)
      if (!hit && length >= RADIUS*2) continue
      const nx = hit?.nx ?? (dx/(length||1)), ny = hit?.ny ?? (dy/(length||1))
      const speed = (a.vx-b.vx)*nx+(a.vy-b.vy)*ny
      if (hit && hit.t > 0) {
        a.x = lerp(pa.x,a.x,hit.t); a.y = lerp(pa.y,a.y,hit.t)
        b.x = lerp(pb.x,b.x,hit.t); b.y = lerp(pb.y,b.y,hit.t)
      }
      const correction = Math.max(0,(RADIUS*2-((a.x-b.x)*nx+(a.y-b.y)*ny))*.5)+.001
      a.x += nx*correction; a.y += ny*correction; b.x -= nx*correction; b.y -= ny*correction
      if (speed < 0) {
        const impulse = -speed*.94
        a.vx += nx*impulse; a.vy += ny*impulse; b.vx -= nx*impulse; b.vy -= ny*impulse
      }
    }
  }
  private manageDrains(){
    const r=this.rules,wasMulti=r.multiball
    const drained=this.balls.filter(b=>b.y<DRAIN_LINE)
    if(!drained.length){
      if(wasMulti&&!r.countdown&&!r.multiRequest&&this.balls.length===1&&!this.spare)r.endMultiball()
      return
    }
    this.balls=this.balls.filter(b=>b.y>=DRAIN_LINE)
    if((r.save>0||r.countdown>0)&&!r.tilted){
      r.emit('save','保球生效')
      if(wasMulti){this.spare=Math.min(3-this.balls.length,this.spare+drained.length);this.spareDelay=.34}
      else {const b=this.ball(PLUNGER.x,PLUNGER.y,0,0,'revive');this.balls.push(b);r.entryPending=true}
      return
    }
    if(wasMulti&&this.balls.length<=1&&!this.spare&&!r.multiRequest)r.endMultiball()
    if(!this.balls.length&&!this.spare&&!r.multiRequest){
      if(!wasMulti&&r.revive()){
        this.balls.push(this.ball(PLUNGER.x,PLUNGER.y,0,0,'revive'));this.reviveFlash=.22
      }else {r.settle();if(!r.over)this.serve()}
    }
  }
}
