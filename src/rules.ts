import { MISSIONS, MULTIPLIERS } from './table'

export type Cue = 'flip' | 'release' | 'charge' | 'launch' | 'bumper' | 'sling' | 'spinner' | 'target' | 'clear' | 'lane' | 'skill' | 'ramp' | 'worm' | 'save' | 'nudge' | 'tilt' | 'drain' | 'mission' | 'multiball' | 'jackpot'
export type Event = { cue: Cue; headline?: string; x?: number; y?: number; index?: number; level?: number }
export type RuleHit = 'bumper' | 'sling' | 'spinner' | 'target' | 'lane' | 'ramp' | 'worm' | 'kickback'

export class Rules {
  score = 0
  best: number
  ball = 1
  multiplier = 0
  mission = 0
  progress = 0
  rank = 0
  lanes = [false, false, false]
  skillLane = 1
  skill = 0
  targets = [false, false, false, false]
  targetReset = 0
  lock = 0
  kickback = false
  save = 0
  bumpChain = 0
  bumpWindow = 0
  combo = 0
  comboWindow = 0
  multiball = false
  jackpot = 0
  tilt = 0
  tiltMeter = 0
  over = false
  lastBonus = 0
  lastBallPoints = 0
  ballStart = 0
  ballHits = 0
  serveExtras = false
  readonly events: Event[] = []

  constructor(best = 0) { this.best = best }
  get factor() { return MULTIPLIERS[this.multiplier] }
  get missionInfo() { return MISSIONS[this.mission % MISSIONS.length] }
  get hotMusic() { return this.multiball || (this.mission > 0 && this.progress === this.missionInfo.total-1) }
  get tilted() { return this.tilt > 0 }
  get lockLit() { return this.lock > 0 }

  emit(cue: Cue, headline?: string, x?: number, y?: number, index?: number, level?: number) {
    this.events.push({ cue, headline, x, y, index, level })
  }
  award(base: number, multiplied = true) {
    if (this.tilted) return
    this.score += base * (multiplied ? this.factor : 1)
    this.best = Math.max(this.score, this.best)
  }
  tick(dt: number) {
    this.save = Math.max(0,this.save-dt)
    this.skill = Math.max(0,this.skill-dt)
    this.tiltMeter = Math.max(0,this.tiltMeter-dt*.26)
    if (this.targetReset && (this.targetReset -= dt) <= 0) { this.targets.fill(false); this.targetReset = 0 }
    if (this.bumpWindow && (this.bumpWindow -= dt) <= 0) { this.bumpChain = 0; this.bumpWindow = 0 }
    if (this.comboWindow && (this.comboWindow -= dt) <= 0) { this.combo = 0; this.comboWindow = 0 }
  }
  laneChange(dir: number) {
    if (this.tilted || this.over) return
    if (dir > 0) this.lanes.unshift(this.lanes.pop()!)
    else this.lanes.push(this.lanes.shift()!)
    if (!this.skill) this.skillLane = (this.skillLane+dir+3)%3
  }
  launch() { if (!this.multiball) { this.save = 12; this.skill = 9 } }

  hit(kind: RuleHit, x: number, y: number, index = 0) {
    if (this.tilted || this.over) return
    this.ballHits++
    switch (kind) {
      case 'bumper': {
        const level = ++this.bumpChain
        this.bumpWindow = 2.3
        this.award(350+100*Math.min(8,level-1))
        this.emit('bumper', level === 4 || level === 8 ? `NEBULA CHAIN ×${level}` : undefined,x,y,index,level)
        this.advance('bumper')
        break
      }
      case 'sling': this.award(125); this.emit('sling',undefined,x,y,index); break
      case 'spinner':
        this.award(180); this.emit('spinner',undefined,x,y)
        this.advance('warp')
        break
      case 'target':
        if (this.targets[index]) break
        this.targets[index] = true
        this.award(800); this.emit('target',undefined,x,y,index)
        this.advance('drop')
        if (this.targets.every(Boolean)) {
          this.targetReset = 2.2
          this.kickback = true
          this.lock = Math.min(2,this.lock+1)
          this.award(4000); this.emit('clear','BANK CLEAR · LOCK LIT',x,y)
          if (this.lock >= 2) this.startMultiball()
        }
        break
      case 'lane': {
        if (this.skill && index === this.skillLane) {
          this.award(7500); this.emit('skill','SKILL SHOT! +7,500',x,y,index)
        } else this.emit('lane',undefined,x,y,index)
        this.skill = 0
        if (!this.lanes[index]) this.award(650)
        this.lanes[index] = true
        if (this.lanes.every(Boolean)) {
          this.lanes.fill(false)
          this.multiplier = Math.min(MULTIPLIERS.length-1,this.multiplier+1)
          this.emit('clear',`SCORE MULTIPLIER ×${this.factor}`,x,y)
        }
        break
      }
      case 'ramp': {
        this.combo++
        this.comboWindow = 12
        this.award(2500*this.combo)
        this.emit('ramp',this.combo > 1 ? `WARP COMBO ×${this.combo}` : 'WARP RAMP',x,y,0,this.combo)
        this.advance('warp',3)
        if (this.multiball) {
          this.jackpot++
          const superPrize = this.jackpot % 3 === 0
          this.award(superPrize ? 50000 : 20000)
          this.emit('jackpot',superPrize ? 'SUPER JACKPOT!' : 'JACKPOT!',x,y,0,superPrize ? 2 : 1)
          this.advance('hyperspace')
        }
        break
      }
      case 'worm':
        this.award(3800); this.emit('worm',this.lockLit ? 'LOCK CONFIRMED' : 'WORMHOLE CAPTURE',x,y)
        this.advance('hyperspace')
        if (!this.multiball && ++this.lock >= 2) this.startMultiball()
        break
      case 'kickback':
        if (this.kickback) { this.kickback = false; this.award(500); this.emit('save','SHIELD KICKBACK',x,y) }
        break
    }
  }
  advance(event: typeof MISSIONS[number]['event'], n = 1) {
    const m = this.missionInfo
    if (m.event !== event) return
    this.progress += n
    if (this.progress < m.total) return
    this.award(m.award); this.progress = 0; this.mission++
    this.rank = Math.min(5,this.rank+1)
    this.emit('mission',`MISSION COMPLETE · +${(m.award*this.factor).toLocaleString('en-US')}`)
    if (event === 'hyperspace') this.startMultiball()
  }
  startMultiball() {
    if (this.multiball || this.over || this.tilted) return
    this.multiball = true; this.serveExtras = true; this.lock = 0; this.jackpot = 0
    this.save = Math.max(15,this.save)
    this.emit('multiball','HYPERSPACE MULTIBALL')
  }
  nudge() {
    if (this.tilted || this.over) return false
    this.tiltMeter += .39
    if (this.tiltMeter >= 1) {
      this.tilt = 1; this.save = 0; this.skill = 0
      this.emit('tilt','TILT · FLIPPERS OFF')
      return false
    }
    this.emit('nudge', this.tiltMeter > .65 ? 'TILT WARNING' : undefined)
    return true
  }
  settle() {
    this.lastBonus = this.tilted ? 0 : this.ballHits*120*this.factor
    this.award(this.lastBonus,false)
    this.lastBallPoints = this.score-this.ballStart
    this.ballStart = this.score; this.ballHits = 0
    this.tilt = 0; this.tiltMeter = 0; this.save = 0; this.skill = 0
    this.multiball = false; this.serveExtras = false
    this.over = this.ball === 3
    if (!this.over) this.ball++
    this.emit('drain',this.over ? 'FLIGHT COMPLETE' : `BALL BONUS +${this.lastBonus.toLocaleString('en-US')}`)
  }
}
