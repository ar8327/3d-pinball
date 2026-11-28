import { closest, sweepArc, sweepCapsule, sweepCircle } from './collision'
import type { Hit } from './collision'
import { Rules, MULTI_SAVE } from './rules'
import { ARCS, BATS, BUMPERS, DRAIN_LINE, EXTRA_BALL_FEEDS, GRAVITY_POST, KICKOUT, LANES, LANE_LINE,
  LEFT_ORBIT, LOWER, ORBIT_GATE, OUTLANE_LINE, PLUNGER, POSTS, RADIUS, RAILS, RAMP_END,
  RAMP_ENTRY_HALF, RAMP_MOUTH, SPINNER, TARGET_FACE, TARGETS, WORM, SHOOTER_ARC_START,
  targetFace, DIVERTER_T, FUEL_PASSAGE, KICK_EXIT, LOCK_VAULT, WELL, WORMS, leftOrbitAt, rampAt, shooterAt, laneForCharge } from './table'

export const STEP = 1/600
const GRAVITY = 11.15, MAX_SPEED = 42
const FLIP_RATE = 33, RETURN_RATE = 17
const lerp = (a: number,b: number,t: number) => a+(b-a)*t
export type Mode = 'ready' | 'shooter' | 'orbit' | 'play' | 'ramp' | 'worm' | 'kickout' | 'leftOrbit' | 'lock' | 'eject'
export type Ball = { id: number; x: number; y: number; z: number; vx: number; vy: number; mode: Mode; t: number; duration: number; cooldown: number; lane: number; idle: number; cradle: number; rampEntry:number; source:number; pathSpeed:number; fuelMask:number; well:boolean; hyper:boolean; diverted:boolean; wormCooldown:number; slingRally:number; lastSling:number; jets:number }
type Contact = Hit & { type: 'rail' | 'arc' | 'bumper' | 'bat' | 'target' | 'post' | 'rubber'; i: number }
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
  private nudgeDir = 1

  constructor(best = 0) { this.rules = new Rules(best); this.serve() }

  private ball(x: number,y: number,vx: number,vy: number,mode: Mode = 'play'): Ball {
    return { id: this.nextId++, x,y,vx,vy, z: 0,mode,t:0,duration:0,cooldown:0,lane:1,idle:0,cradle:0,rampEntry:0,source:0,pathSpeed:0,fuelMask:0,well:false,hyper:false,diverted:false,wormCooldown:0,slingRally:0,lastSling:-1,jets:0 }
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
      b.mode = 'shooter'; b.vy = Math.min(42,16 + 27*power); b.lane = laneForCharge(power); b.hyper=power>=.98
      this.charge = 0; this.launches++
      this.rules.launch(b.hyper)
      this.rules.emit('launch',undefined,b.x,b.y,undefined,power)
    }
  }
  nudge() {
    if (!this.started || this.paused || !this.rules.nudge()) return
    this.nudges++; this.nudgeDir *= -1
    for (const b of this.balls) if (b.mode === 'play') { b.vx += this.nudgeDir*1.9; b.vy += 1.55; b.idle = 0 }
  }
  update(dt: number) {
    if (this.paused || !this.started || this.rules.over) return
    this.accumulator += Math.min(.24,Math.max(0,dt))
    while (this.accumulator + 1e-10 >= STEP) { this.step(); this.accumulator -= STEP }
  }
  step() {
    this.time += STEP
    if(this.rules.over)return
    this.rules.tick(STEP,this.balls.some(b=>b.mode!=='ready'))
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
      const clear=TARGETS.slice(0,4).every(p=>!this.balls.some(b=>{
        if(b.z>.8)return false
        const {a,b:tip}=targetFace(p)
        const q=closest(b.x,b.y,a.x,a.y,tip.x,tip.y)
        return Math.hypot(b.x-q.x,b.y-q.y)<TARGET_FACE.r+RADIUS+.18
      }))
      if(clear){this.rules.targets.fill(false,0,4);this.rules.targetReset=0}
    }
  }
  private capture(b:Ball) {
    if(!this.rules.lockBall())return false
    b.mode='lock';b.t=0;b.vx=b.vy=0
    if(this.rules.multiball){this.spare=2;this.spareDelay=1.2}
    return true
  }
  private releaseSequence() {
    const r=this.rules
    if(r.tilted){
      this.spare=0;r.countdown=0;r.save=0;r.lockReady=false
      for(const b of this.balls)if(b.mode==='lock'){
        Object.assign(b,{...EXTRA_BALL_FEEDS[0],z:0,mode:'play',cooldown:.7});r.lock=0
      }
      // Already released balls remain physical balls until they drain.
      r.multiball=this.balls.length>1
      if(!this.balls.length){r.settle();if(!r.over)this.serve()}
      return
    }
    if(r.countdown>0){
      r.countdown=Math.max(0,r.countdown-STEP)
      if(r.countdown===0){
        const b=this.balls.find(b=>b.mode==='lock')!
        const p=EXTRA_BALL_FEEDS[0]
        Object.assign(b,{...p,z:0,mode:'play',cooldown:.7})
        r.save=MULTI_SAVE;r.lock=0
        r.emit('multiball','超空间多球启动！3 球出击',p.x,p.y)
        this.spareDelay=.36
      }
      return
    }
    if(this.spare>0&&(this.spareDelay-=STEP)<=0){
      // Fixed, visible outlets. Wait for clearance instead of inventing a new location.
      const p=EXTRA_BALL_FEEDS[this.spare===2?1:0]
      if(this.balls.every(b=>b.z>RADIUS*2||Math.hypot(p.x-b.x,p.y-b.y)>RADIUS*2+.18)){
        const b=this.ball(p.x,p.y,p.vx,p.vy);b.cooldown=.8
        if(p===EXTRA_BALL_FEEDS[1]){b.mode='eject';b.duration=.79}
        this.balls.push(b);this.spare--;this.spareDelay=.36
        r.emit('kickFire',undefined,p.x,p.y)
      }
    }
  }
  private move(b: Ball) {
    b.cooldown = Math.max(0,b.cooldown-STEP)
    b.wormCooldown=Math.max(0,b.wormCooldown-STEP)
    if(b.y<6.5)b.jets=0
    if(b.y<3.8){b.slingRally=0;b.lastSling=-1}
    if (b.mode === 'ready') return
    if(b.mode==='lock'){
      b.t+=STEP;b.z=-Math.min(.5,b.t*2)
      if(!this.rules.multiball&&b.t>=.3)Object.assign(b,this.ball(PLUNGER.x,PLUNGER.y,0,0,'ready'))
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
      if(b.pathSpeed<=0&&t>.085){b.mode='play';b.vx=0;b.vy=-.2;return}
      if(t===0&&b.pathSpeed<0){b.mode='shooter';b.vy=b.pathSpeed;return}
      if(t===1){b.mode='play';b.vx=0;b.vy=-Math.max(6.9,b.pathSpeed)}
      return
    }
    if (b.mode === 'leftOrbit') {
      const t=b.t=Math.min(1,b.t+STEP/b.duration), p=leftOrbitAt(t)
      b.x=p.x+b.rampEntry*(1-Math.min(1,t/.06))**2; b.y=p.y
      if(t===1){
        b.mode='play'; b.vx=0; b.vy=-11
        this.rules.hit('orbit',LEFT_ORBIT.x,LEFT_ORBIT.y)
      }
      return
    }
    if (b.mode === 'kickout') {
      const t=b.t+=STEP
      b.x=lerp(b.x,KICKOUT.x,.087);b.y=lerp(b.y,KICKOUT.y,.087);b.z=-Math.min(.21,t*1.8)
      if(t>=.48) {
        b.x=KICKOUT.x-.21;b.y=KICKOUT.y-.22;b.z=0
        const flight=.79
        b.mode='eject';b.t=0;b.duration=flight;b.vx=(KICK_EXIT.x-b.x)/flight;b.vy=(KICK_EXIT.y-b.y+.5*GRAVITY*flight*flight)/flight;b.cooldown=.8
        this.rules.emit('kickFire',undefined,b.x,b.y)
      }
      return
    }
    if(b.mode==='eject'){
      b.t=Math.min(b.duration,b.t+STEP)
      b.x+=b.vx*STEP;b.y+=b.vy*STEP;b.vy-=GRAVITY*STEP
      const t=b.t/b.duration;b.z=4*1.25*t*(1-t)
      if(t===1){b.z=0;b.mode='play'}
      return
    }
    if (b.mode === 'ramp') {
      const beforeY=b.y
      const p = rampAt(b.t = Math.min(1,b.t+STEP/b.duration))
      if(beforeY<SPINNER.y && p.y>=SPINNER.y && b.t<.25) this.spinRate=Math.max(this.spinRate,Math.min(92,14+b.vy*2.9))
      const feed=Math.min(1,b.t/.075)
      b.x = p.x+b.rampEntry*(1-feed)*(1-feed); b.y = p.y; b.z = p.z
      if(b.t>=DIVERTER_T&&this.rules.lockLit)b.diverted=true
      if(b.diverted){
        const k=Math.min(1,(b.t-DIVERTER_T)/.13), gate=rampAt(DIVERTER_T)
        b.x=lerp(gate.x,LOCK_VAULT.x,k);b.y=lerp(gate.y,LOCK_VAULT.y,k);b.z=lerp(gate.z,0,k)
        if(k===1&&!this.capture(b))Object.assign(b,{...EXTRA_BALL_FEEDS[0],z:0,mode:'play',cooldown:.7})
        return
      }
      if (b.t === 1) {
        b.mode = 'play'; b.z = 0; b.x = RAMP_END.x; b.y = RAMP_END.y; b.vx = 5.8; b.vy = -6.9; b.cooldown = .5
      }
      return
    }
    if (b.mode === 'worm') {
      const t=b.t+=STEP, source=WORMS[b.source]
      b.x=lerp(b.x,source.x,.055);b.y=lerp(b.y,source.y,.055);b.z=-Math.min(.49,t*1.9)
      if(t>=.45){
        const dest=WORMS[(b.source+1)%WORMS.length]
        // Outlets point into open playfield, never into the roof or a lane divider.
        const velocities=[{vx:3.6,vy:-6},{vx:.25,vy:-10},{vx:-5.5,vy:-8.5}]
        const speed=velocities[(b.source+1)%WORMS.length]
        Object.assign(b,{mode:'play',x:dest.x,y:dest.y,z:0,...speed,cooldown:.8,wormCooldown:2.6})
        this.rules.emit('teleport',undefined,b.x,b.y)
      }
      return
    }

    const beforeX = b.x, beforeY = b.y
    if(this.rules.gravity>0&&!this.rules.tilted){
      const dx=b.x-WELL.x,dy=b.y-WELL.y,d=Math.hypot(dx,dy)
      if(d<WELL.r){
        const nx=d>.01?dx/d:0,ny=d>.01?dy/d:1,falloff=1-d/WELL.r
        // Tangential spin plus positive radial acceleration: no attractive equilibrium.
        b.vx+=(nx*32-ny*10)*falloff*STEP
        b.vy+=(ny*32+nx*10)*falloff*STEP
        if(d<WELL.r*.85)b.well=true
      }else if(b.well){this.rules.hit('gravity',b.x,b.y);b.well=false}
    }else b.well=false
    b.vy -= GRAVITY*STEP
    b.vx *= 1-STEP*.095; b.vy *= 1-STEP*.075
    this.cap(b)
    this.integrate(b)
    this.sensors(b,beforeX,beforeY)
    if (b.mode !== 'play') return

    let onHeldBat = false
    this.bats.forEach((bat,i)=>{
      const def=BATS[i]
      if (i===2 || !bat.held || bat.angle < def.up-.008 || b.y < def.y+.24 || Math.hypot(b.vx,b.vy) > 2.2) return
      const {a,b:tip,dir} = batPose(i as BatIndex,bat.angle)
      const p = closest(b.x,b.y,a.x,a.y,tip.x,tip.y)
      if (p.t < .30 && Math.hypot(b.x-p.x,b.y-p.y) < RADIUS+def.radius+.075) {
        onHeldBat = true; b.cradle += STEP
        // A held bat and its adjacent guide form a shallow pocket at the heel.
        if (b.cradle > .045) {
          b.x = lerp(b.x,a.x+.18*dir,.11); b.y = lerp(b.y,a.y+.565,.11)
          b.vx = 0; b.vy = 0
        }
      }
    })
    if (!onHeldBat) b.cradle = 0
    // Recover a stationary wedge, not a deliberately trapped ball.
    b.idle = !onHeldBat && Math.hypot(b.vx,b.vy) < .85 ? b.idle+STEP : 0
    if (b.idle > 1.45) { b.vx = b.x < 0 ? 3.4 : -3.4; b.vy = 5.8; b.idle = 0 }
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
    let surfaceX = 0, surfaceY = 0, bounce = .78, boost = 0
    if (h.type === 'bat') {
      const bat = this.bats[h.i], {a,b:tip,dir} = batPose(h.i as BatIndex,bat.angle)
      const p = closest(b.x,b.y,a.x,a.y,tip.x,tip.y)
      const w = bat.omega*dir
      surfaceX = -(p.y-a.y)*w; surfaceY = (p.x-a.x)*w
      if (bat.omega > 0) {
        // The local bat velocity scales with lever arm; normalize only at the table safety cap.
        const transmission = .66
        surfaceX *= transmission; surfaceY *= transmission
      }
      bounce = bat.omega > 0 ? .63 : .36
    }
    if(h.type==='rail')bounce=RAILS[h.i]?.restitution??bounce
    const speed = (b.vx-surfaceX)*h.nx+(b.vy-surfaceY)*h.ny
    if (speed >= -.005) return
    if (h.type === 'bumper') {
      if (!this.rules.tilted) boost = 10.8+.35*(this.rules.bumperTier-1)+.15*Math.min(3,this.rules.bumpChain)
      b.jets++
      // A pop bumper's capacitor recovers between rallies; repeated upper hits
      // dissipate energy rather than pumping a closed orbit indefinitely.
      boost*=Math.max(0,1-.25*Math.max(0,b.jets-2))
      bounce = .42
      if (speed < -1.1 && b.cooldown < .12) { this.rules.hit('bumper',b.x,b.y,h.i); b.cooldown = .16 }
    } else if (h.type === 'post') {
      bounce=.88
      if(speed<-2){boost=9;this.rules.hit('post',b.x,b.y)}
    } else if (h.type === 'rubber') {
      bounce=.93
      if(speed<-1.5){this.rules.hit('rubber',b.x,b.y,h.i);boost=2.3}
    } else if (h.type === 'target') {
      bounce = .62
      if (speed < -1.25) this.rules.hit('target',b.x,b.y,h.i)
    } else if (h.type === 'rail' && RAILS[h.i]?.kind === 'sling' && speed < -1.1 && !this.rules.tilted) {
      this.rules.hit('sling',b.x,b.y,RAILS[h.i].index)
      const side=RAILS[h.i].index!
      b.slingRally=side!==b.lastSling?b.slingRally+1:1;b.lastSling=side
      boost = 6.9/(1+.22*Math.max(0,b.slingRally-1))
      bounce=.56
    }
    if(h.type==='rail'&&h.i===-1)bounce=.22
    const impulse = Math.max(-(1+bounce)*speed,boost-speed)
    b.vx += h.nx*impulse; b.vy += h.ny*impulse
    if(h.type==='bumper'&&boost>0){
      const tangential=.8*Math.sin(this.time*3.7+h.i*2.1)
      b.vx-=h.ny*tangential;b.vy+=h.nx*tangential
    }
    if(h.type==='rail'&&RAILS[h.i]?.kind==='sling'&&b.slingRally>=3){
      // Coil recovery and rubber friction absorb a repeated cross-table rally.
      b.vx*=.34;b.vy=Math.min(-1.2,b.vy*.15)
    }
    this.cap(b)
  }
  private cap(b: Ball) {
    const speed = Math.hypot(b.vx,b.vy)
    if (speed > MAX_SPEED) { b.vx *= MAX_SPEED/speed; b.vy *= MAX_SPEED/speed }
  }
  private sensors(b: Ball, x: number, y: number) {
    const dx = b.x-x,dy = b.y-y
    if (b.cooldown <= 0 && y < RAMP_MOUTH.y && b.y >= RAMP_MOUTH.y && Math.abs(lerp(x,b.x,(RAMP_MOUTH.y-y)/dy)-RAMP_MOUTH.x) < RAMP_ENTRY_HALF && b.vy > 7 && b.vx > -b.vy*.65 && b.vx < b.vy*.95) {
      b.mode = 'ramp'; b.t = 0; b.diverted=false; b.rampEntry=b.x-RAMP_MOUTH.x
      b.duration = Math.max(2.3,Math.min(3.4,3.65-b.vy*.056))
      this.rules.hit('ramp',RAMP_MOUTH.x,RAMP_MOUTH.y)
      return
    }
    if(b.cooldown<=0 && y<LEFT_ORBIT.y && b.y>=LEFT_ORBIT.y && Math.abs(lerp(x,b.x,(LEFT_ORBIT.y-y)/dy)-LEFT_ORBIT.mouthX)<LEFT_ORBIT.half && b.vy>8 && Math.abs(b.vx)<b.vy*.58){
      b.mode='leftOrbit'; b.t=0;b.rampEntry=b.x-LEFT_ORBIT.mouthX; b.duration=Math.max(.93,Math.min(1.63,2.07-b.vy*.038))
      return
    }
    if(b.cooldown<=0 && !this.rules.tilted && !this.balls.some(q=>q.mode==='kickout') && sweepCircle(x,y,dx,dy,KICKOUT.x,KICKOUT.y,KICKOUT.r)){
      b.mode='kickout';b.t=0;this.rules.hit('kick',KICKOUT.x,KICKOUT.y);return
    }
    if(b.cooldown<=0&&!this.rules.tilted){
      const source=WORMS.findIndex(p=>sweepCircle(x,y,dx,dy,p.x,p.y,p.r))
      if(source>=0){
        if(this.capture(b))return
        if(b.wormCooldown>0)return
        b.mode='worm';b.source=source;b.t=0;this.rules.hit('worm',b.x,b.y);return
      }
    }
    if(Math.abs(b.x-FUEL_PASSAGE[0].x)>.8)b.fuelMask=0
    for(const [i,p] of FUEL_PASSAGE.entries()){
      if(!(b.fuelMask&(1<<i))&&sweepCircle(x,y,dx,dy,p.x,p.y,.29)){
        b.fuelMask|=1<<i;this.rules.fuelTrail=1.2
        this.rules.emit('fuel',undefined,p.x,p.y,undefined,i)
        if(b.fuelMask===63)this.rules.hit('passage',p.x,p.y)
      }
    }
    if (b.cooldown <= 0 && y > LANE_LINE && b.y <= LANE_LINE) {
      const i = LANES.findIndex(l=>Math.abs(b.x-l)<.58)
      if (i >= 0) { this.rules.hit('lane',b.x,LANE_LINE,i); b.cooldown = .55 }
    }
    if (y>OUTLANE_LINE && b.y<=OUTLANE_LINE && b.vy<-1.2 && !this.rules.tilted) {
      for(const [index,{side,guides}] of LOWER.entries()){
        if(!this.rules.kickbacks[index] || (b.x-guides[0].a.x)*side<RADIUS+.04)continue
        b.vx=-side*2.35; b.vy=21
        this.rules.hit('kickback',b.x,b.y,index)
        break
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
  private manageDrains() {
    const wasMultiball = this.rules.multiball
    if(wasMultiball&&this.rules.countdown===0&&this.balls.length===1&&!this.spare)this.rules.multiball=false
    const drained = this.balls.filter(b=>b.y < DRAIN_LINE)
    if (!drained.length) return
    this.balls = this.balls.filter(b=>b.y >= DRAIN_LINE)
    if (this.rules.save > 0 && !this.rules.tilted) {
      this.rules.emit('save','保球生效')
      if (wasMultiball) {
        this.spare = Math.min(3-this.balls.length,this.spare+drained.length); this.spareDelay = .34
      } else {
        this.rules.save = 0; this.rules.skill = 0; this.serve()
      }
      return
    }
    if (this.balls.length <= 1 && !this.spare) this.rules.multiball = false
    if (!this.balls.length && !this.spare) {
      this.rules.settle()
      if (!this.rules.over) this.serve()
    }
  }
}
