import { MISSIONS, MULTIPLIERS, POST_UP, TARGET_BANKS, TARGETS } from './table'
import type { Insert } from './table'

export type Lamp = 'off' | 'gold' | 'cyan' | 'red'
export const LAUNCH_SAVE = 4.5, MULTI_SAVE = 8
const FUEL_PER_SECOND = 1/82, SHIELDS=TARGET_BANKS[0].targets.length
export type Cue = 'flip' | 'release' | 'charge' | 'launch' | 'bumper' | 'sling' | 'spinner' | 'target' | 'clear' | 'lane' | 'skill' | 'ramp' | 'worm' | 'save' | 'nudge' | 'tilt' | 'drain' | 'mission' | 'multiball' | 'jackpot' | 'orbit' | 'rubber' | 'fuel' | 'boost' | 'kickCharge' | 'kickFire'
export type Event = { cue: Cue; headline?: string; x?: number; y?: number; index?: number; level?: number }
export type RuleHit = 'bumper' | 'sling' | 'spinner' | 'target' | 'lane' | 'ramp' | 'worm' | 'kickback' | 'post' | 'orbit' | 'rubber' | 'kick'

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
  targets = TARGETS.map(()=>false)
  boostLamps = [false,false,false]
  boostTime = 0
  fuel = 1
  hyper = 0
  post = 0
  targetReset = 0
  lock = 0
  kickbacks = [false,false]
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
  get fuelLow() { return this.fuel<=.25 }
  get fuelCells() { return Math.ceil(this.fuel*5) }
  get postActive() { return this.post>0&&!this.tilted }
  get postWarning() { return this.postActive&&this.post<1.8 }
  get scoringFactor() { return this.factor*(this.boostTime>0?2:1) }
  get objective() {
    const stage=this.mission%MISSIONS.length, m=this.missionInfo, step=`任务 ${stage+1}/4：`
    if(this.tilted)return '摇台过量，本球挡板已停用。'
    if(this.fuel<=0)return step+'去打红色燃料靶或滚过顶部通道，任务才会继续。'
    if(this.multiball) {
      if(stage===3)return step+`打金色箭头，走曲速斜坡赢 Jackpot（${this.progress}/${m.total}）。`
      return step+`${m.hint}（${this.progress}/${m.total}）。`
    }
    if(this.lockLit)return step+`沿青色箭头射入虫洞，开启三球。`
    if(stage===3)return step+'先沿黄色箭头射入虫洞锁球，再入一次开启三球。'
    return step+`${m.hint}（${this.progress}/${m.total}）。`
  }
  get guidance(): Record<Insert,Lamp> {
    const state:Record<Insert,Lamp>={attack:'off',warp:'off',orbit:'off',worm:'off',shield:'off',fuel:'off',boost:'off',kick:'off'}
    if(this.tilted||this.over)return state
    if(this.fuel>0){
      switch(this.mission%MISSIONS.length){
        case 0: state.attack='gold';break
        case 1: state.warp=state.orbit='gold';break
        case 2: state.shield='gold';break
        case 3: if(!this.multiball)state.worm='gold';break
      }
    }
    if(this.multiball)state.warp='gold'
    else if(this.lockLit)state.worm='cyan'
    if(this.fuelLow)state.fuel='red'
    if(this.hyper>0)state.kick='cyan'
    if(this.boostLamps.some(Boolean))state.boost='cyan'
    return state
  }
  get tilted() { return this.tilt > 0 }
  get lockLit() { return this.lock > 0 }

  emit(cue: Cue, headline?: string, x?: number, y?: number, index?: number, level?: number) {
    this.events.push({ cue, headline, x, y, index, level })
  }
  award(base: number, multiplied = true) {
    if (this.tilted) return
    this.score += base * (multiplied ? this.scoringFactor : 1)
    this.best = Math.max(this.score, this.best)
  }
  tick(dt: number, live = true) {
    if(live&&!this.tilted)this.fuel=Math.max(0,this.fuel-dt*FUEL_PER_SECOND)
    this.boostTime=Math.max(0,this.boostTime-dt)
    this.post=Math.max(0,this.post-dt)
    this.save = Math.max(0,this.save-dt)
    this.skill = Math.max(0,this.skill-dt)
    this.tiltMeter = Math.max(0,this.tiltMeter-dt*.26)
    if (this.targetReset && (this.targetReset -= dt) <= 0) { this.targets.fill(false,0,SHIELDS); this.targetReset = 0 }
    if (this.bumpWindow && (this.bumpWindow -= dt) <= 0) { this.bumpChain = 0; this.bumpWindow = 0 }
    if (this.comboWindow && (this.comboWindow -= dt) <= 0) { this.combo = 0; this.comboWindow = 0 }
  }
  laneChange(dir: number) {
    if (this.tilted || this.over) return
    if (dir > 0) this.lanes.unshift(this.lanes.pop()!)
    else this.lanes.push(this.lanes.shift()!)
    if (!this.skill) this.skillLane = (this.skillLane+dir+3)%3
  }
  launch() { if (!this.multiball) { this.save = LAUNCH_SAVE; this.skill = 9 } }

  hit(kind: RuleHit, x: number, y: number, index = 0) {
    if (this.tilted || this.over) return
    this.ballHits++
    switch (kind) {
      case 'bumper': {
        const level = ++this.bumpChain
        this.bumpWindow = 2.3
        this.award(350+100*Math.min(8,level-1))
        this.emit('bumper', level === 4 || level === 8 ? `缓冲器连击 ×${level}` : undefined,x,y,index,level)
        this.advance('bumper')
        break
      }
      case 'sling': this.award(125); this.emit('sling',undefined,x,y,index); break
      case 'spinner':
        this.award(180); this.emit('spinner',undefined,x,y)
        break
      case 'target':
        const kind=TARGETS[index].kind
        if(kind==='fuel'){
          this.fuel=Math.min(1,this.fuel+.48)
          this.award(700);this.emit('fuel',undefined,x,y,index)
          break
        }
        if(kind==='boost'){
          this.award(900);this.emit('boost',undefined,x,y,index)
          this.boostLamps[TARGETS[index].slot]=true
          if(this.boostLamps.every(Boolean)){
            this.boostLamps.fill(false)
            this.boostTime=14
            this.award(2500,false);this.emit('clear','增压就绪 · 14 秒双倍得分',x,y)
          }
          break
        }
        if (this.targets[index]) break
        this.targets[index] = true
        this.award(800); this.emit('target',undefined,x,y,index)
        this.advance('drop')
        if (this.targets.slice(0,SHIELDS).every(Boolean)) {
          this.targetReset = 2.2
          this.kickbacks.fill(true)
          this.post = POST_UP
          this.lock = Math.min(2,this.lock+1)
          this.award(4000); this.emit('clear','护盾已充能 · 防漏柱升起',x,y)
          if (this.lock >= 2) this.startMultiball()
        }
        break
      case 'lane': {
        this.fuel=Math.min(1,this.fuel+.23)
        if (this.skill && index === this.skillLane) {
          this.award(7500); this.emit('skill','技巧球 +7,500',x,y,index)
        } else this.emit('lane',undefined,x,y,index)
        this.skill = 0
        if (!this.lanes[index]) this.award(650)
        this.lanes[index] = true
        if (this.lanes.every(Boolean)) {
          this.lanes.fill(false)
          this.multiplier = Math.min(MULTIPLIERS.length-1,this.multiplier+1)
          this.emit('clear',`得分倍率 ×${this.factor}`,x,y)
        }
        break
      }
      case 'ramp': {
        this.combo++
        this.comboWindow = 12
        this.award(2500*this.combo)
        this.emit('ramp',this.combo > 1 ? `曲速连射 ×${this.combo}` : '曲速斜坡',x,y,0,this.combo)
        this.advance('warp')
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
        this.award(3800); this.emit('worm',this.lockLit ? '已锁球' : '进入虫洞',x,y)
        if (!this.multiball && ++this.lock >= 2) this.startMultiball()
        break
      case 'orbit':
        this.award(2600);this.emit('orbit','左环道 +2,600',x,y)
        this.advance('warp')
        break
      case 'rubber':
        this.award(85);this.emit('rubber',undefined,x,y,index)
        break
      case 'kick':
        this.hyper=this.hyper%5+1
        this.award(this.hyper*1600)
        if(this.hyper===5)this.post=POST_UP
        this.emit('kickCharge',`超空间弹射 ${this.hyper}/5`,x,y,undefined,this.hyper)
        break
      case 'post':
        this.emit('save','中央防漏柱救球',x,y)
        break
      case 'kickback':
        if (this.kickbacks[index]) {
          this.kickbacks[index]=false;this.award(500)
          this.emit('save',index===0?'左外道护盾救球':'右外道护盾救球',x,y)
        }
        break
    }
  }
  advance(event: typeof MISSIONS[number]['event'], n = 1) {
    const m = this.missionInfo
    if (m.event !== event || this.fuel<=0) return
    this.progress += n
    if (this.progress < m.total) return
    this.award(m.award); this.progress = 0; this.mission++
    this.rank = Math.min(5,this.rank+1)
    this.emit('mission',`任务完成 · +${(m.award*this.scoringFactor).toLocaleString('en-US')}`)
    if (event === 'hyperspace') this.startMultiball()
  }
  startMultiball() {
    if (this.multiball || this.over || this.tilted) return
    this.multiball = true; this.serveExtras = true; this.lock = 0; this.jackpot = 0
    this.save = Math.max(MULTI_SAVE,this.save)
    this.emit('multiball','超空间三球')
  }
  nudge() {
    if (this.tilted || this.over) return false
    this.tiltMeter += .39
    if (this.tiltMeter >= 1) {
      this.tilt = 1; this.save = 0; this.skill = 0; this.post=0
      this.emit('tilt','TILT · 挡板停用')
      return false
    }
    this.emit('nudge', this.tiltMeter > .65 ? '摇台警告' : undefined)
    return true
  }
  settle() {
    this.lastBonus = this.tilted ? 0 : this.ballHits*120*this.factor
    this.award(this.lastBonus,false)
    this.lastBallPoints = this.score-this.ballStart
    this.ballStart = this.score; this.ballHits = 0
    this.tilt = 0; this.tiltMeter = 0; this.save = 0; this.skill = 0
    this.multiball = false; this.serveExtras = false
    this.fuel=1; this.post=0; this.boostTime=0
    this.over = this.ball === 3
    if (!this.over) this.ball++
    this.emit('drain',this.over ? '本局结束' : `上球奖励 +${this.lastBonus.toLocaleString('en-US')}`)
  }
}
