import { closest, sweepArc, sweepCapsule, sweepCircle } from './collision'
import type { Hit } from './collision'
import { Rules } from './rules'
import { ARCS, BAT, BUMPERS, EXTRA_BALL_FEEDS, LANES, LANE_LINE, LOWER_CENTER, PLUNGER, RADIUS, RAILS, RAMP_END, RAMP_MOUTH, SPINNER, TARGETS, WORM, SHOOTER_ARC_START, rampAt, shooterAt, laneForCharge } from './table'

export const STEP = 1/600
const GRAVITY = 9.8, MAX_SPEED = 41
const FLIP_RATE = 33, RETURN_RATE = 17
const lerp = (a: number,b: number,t: number) => a+(b-a)*t
export type Mode = 'ready' | 'shooter' | 'orbit' | 'play' | 'ramp' | 'worm'
export type Ball = { id: number; x: number; y: number; z: number; vx: number; vy: number; mode: Mode; t: number; duration: number; cooldown: number; lane: number; idle: number; cradle: number; rampEntry:number }
type Contact = Hit & { type: 'rail' | 'arc' | 'bumper' | 'bat' | 'target'; i: number }
type Side = 0 | 1
type Paddle = { angle: number; omega: number; held: boolean }
const apron = { x: 5.97, y: 20 }

export function batPose(side: Side, angle: number) {
  const dir = side === 0 ? 1 : -1
  const a = { x: LOWER_CENTER-BAT.x*dir, y: BAT.y }
  return { a, b: { x: a.x + Math.cos(angle)*BAT.length*dir, y: a.y + Math.sin(angle)*BAT.length }, dir }
}

export class Pinball {
  readonly rules: Rules
  readonly bats: [Paddle,Paddle] = [
    { angle: BAT.rest, omega: 0, held: false }, { angle: BAT.rest, omega: 0, held: false },
  ]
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
  private accumulator = 0
  private clicks = 0
  private nextId = 1
  private spare = 0
  private spareDelay = 0
  private nudgeDir = 1

  constructor(best = 0) { this.rules = new Rules(best); this.serve() }

  private ball(x: number,y: number,vx: number,vy: number,mode: Mode = 'play'): Ball {
    return { id: this.nextId++, x,y,vx,vy, z: 0,mode,t:0,duration:0,cooldown:0,lane:1,idle:0,cradle:0,rampEntry:0 }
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
    if (!this.started || this.paused || this.rules.tilted || this.rules.over) return
    if (down) { this.flips[side]++; this.rules.laneChange(side === 0 ? -1 : 1) }
    this.rules.emit(down ? 'flip' : 'release', undefined, batPose(side,flip.angle).a.x, BAT.y, side)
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
      b.mode = 'shooter'; b.vy = 23 + 17*power; b.lane = laneForCharge(power)
      this.charge = 0; this.launches++
      this.rules.launch()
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
    this.rules.tick(STEP)
    if (this.charging) {
      this.charge = Math.min(1,this.charge+STEP/1.14)
      const detent = Math.floor(this.charge*7)
      if (detent !== this.clicks) { this.clicks = detent; this.rules.emit('charge',undefined,undefined,undefined,undefined,this.charge) }
    }
    this.bats.forEach(bat=>{
      const active = bat.held && !this.rules.tilted
      const goal = active ? BAT.up : BAT.rest, before = bat.angle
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
    if (this.rules.serveExtras) {
      this.rules.serveExtras = false; this.spare = Math.max(0,3-this.balls.length); this.spareDelay = .16
    }
    if (this.spare > 0 && (this.spareDelay -= STEP) <= 0) {
      const preferred = this.spare === 2 ? 0 : 1
      const p = [EXTRA_BALL_FEEDS[preferred],EXTRA_BALL_FEEDS[1-preferred],EXTRA_BALL_FEEDS[2]]
        .find(p=>this.balls.every(b=>b.z>RADIUS*2 || Math.hypot(p.x-b.x,p.y-b.y)>RADIUS*2+.16))
      if(p) {
        this.balls.push(this.ball(p.x,p.y,p.vx,p.vy)); this.spare--; this.spareDelay = .36
      } else this.spareDelay = .065
    }
  }
  private move(b: Ball) {
    b.cooldown = Math.max(0,b.cooldown-STEP)
    if (b.mode === 'ready') return
    if (b.mode === 'shooter') {
      b.y += b.vy*STEP
      if (b.y >= SHOOTER_ARC_START) { b.y=SHOOTER_ARC_START; b.mode = 'orbit'; b.t = 0; b.duration = .38+.105*(2-b.lane) }
      return
    }
    if (b.mode === 'orbit') {
      const t = b.t = Math.min(1,b.t+STEP/b.duration)
      const p=shooterAt(t,b.lane)
      b.x=p.x; b.y=p.y
      if (t === 1) { b.mode = 'play'; b.vx = 0; b.vy = -6.9 }
      return
    }
    if (b.mode === 'ramp') {
      const beforeY=b.y
      const p = rampAt(b.t = Math.min(1,b.t+STEP/b.duration))
      if(beforeY<SPINNER.y && p.y>=SPINNER.y && b.t<.25) this.spinRate=Math.max(this.spinRate,Math.min(92,14+b.vy*2.9))
      const feed=Math.min(1,b.t/.075)
      b.x = p.x+b.rampEntry*(1-feed)*(1-feed); b.y = p.y; b.z = p.z
      if (b.t === 1) {
        b.mode = 'play'; b.z = 0; b.x = RAMP_END.x; b.y = RAMP_END.y; b.vx = 5.8; b.vy = -6.9; b.cooldown = .5
      }
      return
    }
    if (b.mode === 'worm') {
      const t = b.t += STEP
      b.x = lerp(b.x,WORM.x,.055); b.y = lerp(b.y,WORM.y,.055); b.z = -Math.min(.49,t*1.9)
      if (t > .63) {
        b.mode = 'play'; b.x = WORM.x + .44; b.y = WORM.y-.42; b.z = 0; b.vx = 8.7; b.vy = 7.1; b.cooldown = .68
        this.rules.emit('launch',undefined,b.x,b.y)
      }
      return
    }

    const beforeX = b.x, beforeY = b.y
    b.vy -= GRAVITY*STEP
    b.vx *= 1-STEP*.095; b.vy *= 1-STEP*.075
    this.cap(b)
    this.integrate(b)
    this.sensors(b,beforeX,beforeY)
    if (b.mode !== 'play') return

    let onHeldBat = false
    this.bats.forEach((bat,i)=>{
      if (!bat.held || bat.angle < BAT.up-.008 || b.y < BAT.y+.24 || Math.hypot(b.vx,b.vy) > 2.2) return
      const {a,b:tip,dir} = batPose(i as Side,bat.angle)
      const p = closest(b.x,b.y,a.x,a.y,tip.x,tip.y)
      if (p.t < .30 && Math.hypot(b.x-p.x,b.y-p.y) < RADIUS+BAT.radius+.075) {
        onHeldBat = true; b.cradle += STEP
        // A held bat and its adjacent guide form a shallow pocket at the heel.
        if (b.cradle > .045) {
          b.x = lerp(b.x,a.x+.18*dir,.11); b.y = lerp(b.y,a.y+.66,.11)
          b.vx = 0; b.vy = 0
        }
      }
    })
    if (!onHeldBat) b.cradle = 0
    // Recover a stationary wedge, not a deliberately trapped ball.
    b.idle = !onHeldBat && Math.hypot(b.vx,b.vy) < .85 ? b.idle+STEP : 0
    if (b.idle > 1.45) { b.vx = b.x < 0 ? 3.4 : -3.4; b.vy = 5.8; b.idle = 0 }
    if (b.y > apron.y || Math.abs(b.x) > apron.x) {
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
      ARCS.forEach((arc,i)=>add(sweepArc(b.x,b.y,dx,dy,arc,RADIUS+.075),'arc',i))
      BUMPERS.forEach((p,i)=>add(sweepCircle(b.x,b.y,dx,dy,p.x,p.y,RADIUS+p.r),'bumper',i))
      TARGETS.forEach((p,i)=>{
        if (!this.rules.targets[i]) add(sweepCapsule(b.x,b.y,dx,dy,{x:p.x-.21,y:p.y},{x:p.x+.21,y:p.y+.085},RADIUS+.07),'target',i)
      })
      this.bats.forEach(({angle,omega},i)=>{
        const {a,b:tip} = batPose(i as Side,angle)
        // Relative sweep against the moving local patch of the rotating capsule.
        const p = closest(b.x,b.y,a.x,a.y,tip.x,tip.y)
        const w = omega*(i === 0 ? 1 : -1)
        const wx = -(p.y-a.y)*w, wy = (p.x-a.x)*w
        const hit = sweepCapsule(b.x,b.y,dx-wx*remaining,dy-wy*remaining,a,tip,RADIUS+BAT.radius)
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
    let surfaceX = 0, surfaceY = 0, bounce = .76, boost = 0
    if (h.type === 'bat') {
      const bat = this.bats[h.i], {a,b:tip,dir} = batPose(h.i as Side,bat.angle)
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
    const speed = (b.vx-surfaceX)*h.nx+(b.vy-surfaceY)*h.ny
    if (speed >= -.005) return
    if (h.type === 'bumper') {
      if (!this.rules.tilted) boost = 12.8+1.25*Math.min(4,this.rules.bumpChain)
      bounce = .87
      if (speed < -1.1 && b.cooldown < .12) { this.rules.hit('bumper',b.x,b.y,h.i); b.cooldown = .16 }
    } else if (h.type === 'target') {
      bounce = .62
      if (speed < -1.25) this.rules.hit('target',b.x,b.y,h.i)
    } else if (h.type === 'rail' && RAILS[h.i]?.kind === 'sling' && speed < -1.1 && !this.rules.tilted) {
      this.rules.hit('sling',b.x,b.y,RAILS[h.i].index)
      boost = 8.5
    }
    const impulse = Math.max(-(1+bounce)*speed,boost-speed)
    b.vx += h.nx*impulse; b.vy += h.ny*impulse
    this.cap(b)
  }
  private cap(b: Ball) {
    const speed = Math.hypot(b.vx,b.vy)
    if (speed > MAX_SPEED) { b.vx *= MAX_SPEED/speed; b.vy *= MAX_SPEED/speed }
  }
  private sensors(b: Ball, x: number, y: number) {
    const dx = b.x-x,dy = b.y-y
    if (b.cooldown <= 0 && y < RAMP_MOUTH.y && b.y >= RAMP_MOUTH.y && Math.abs(lerp(x,b.x,(RAMP_MOUTH.y-y)/dy)-RAMP_MOUTH.x) < .85 && b.vy > 7 && b.vx > -b.vy*.65 && b.vx < b.vy*.95) {
      b.mode = 'ramp'; b.t = 0; b.rampEntry=b.x-RAMP_MOUTH.x
      b.duration = Math.max(2.3,Math.min(3.4,3.65-b.vy*.056))
      this.rules.hit('ramp',RAMP_MOUTH.x,RAMP_MOUTH.y)
      return
    }
    if (b.cooldown <= 0 && !this.rules.tilted && sweepCircle(x,y,dx,dy,WORM.x,WORM.y,.46)) {
      b.mode = 'worm'; b.t = 0; this.rules.hit('worm',WORM.x,WORM.y); return
    }
    if (b.cooldown <= 0 && y > LANE_LINE && b.y <= LANE_LINE) {
      const i = LANES.findIndex(l=>Math.abs(b.x-l)<.58)
      if (i >= 0) { this.rules.hit('lane',b.x,LANE_LINE,i); b.cooldown = .55 }
    }
    if (this.rules.kickback && b.x < -4.90 && b.y < 4.45 && b.vy < -1.2 && !this.rules.tilted) {
      b.vx = 2.25; b.vy = 19.5; this.rules.hit('kickback',b.x,b.y)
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
    const drained = this.balls.filter(b=>b.y < -.93)
    if (!drained.length) return
    this.balls = this.balls.filter(b=>b.y >= -.93)
    if (this.rules.save > 0 && !this.rules.tilted) {
      this.rules.emit('save','BALL SAVED')
      if (this.balls.length || this.spare || wasMultiball) {
        this.spare += drained.length; this.spareDelay = .34
      } else {
        this.rules.save = 0; this.rules.skill = 0; this.serve()
      }
      return
    }
    if (this.balls.length <= 1 && !this.spare && !this.rules.serveExtras) this.rules.multiball = false
    if (!this.balls.length && !this.spare && !this.rules.serveExtras) {
      this.rules.settle()
      if (!this.rules.over) this.serve()
    }
  }
}
