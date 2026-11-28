import { MISSIONS, MULTIPLIERS, POST_UP, RANKS, TARGET_BANKS, TARGETS } from './table'
import type { Insert } from './table'

export type Lamp = 'off' | 'gold' | 'cyan' | 'red'
export const LAUNCH_SAVE = 4.5, MULTI_SAVE = 8
const FUEL_PER_SECOND = 1/82, SHIELDS=TARGET_BANKS[0].targets.length
export type Cue = 'flip' | 'release' | 'charge' | 'launch' | 'bumper' | 'sling' | 'spinner' | 'target' | 'clear' | 'lane' | 'skill' | 'ramp' | 'worm' | 'save' | 'nudge' | 'tilt' | 'drain' | 'mission' | 'multiball' | 'jackpot' | 'orbit' | 'rubber' | 'fuel' | 'boost' | 'kickCharge' | 'kickFire' | 'hyperLaunch' | 'teleport' | 'gravity' | 'lock' | 'countdown' | 'extra' | 'lowFuel'
export type Event = { cue: Cue; headline?: string; x?: number; y?: number; index?: number; level?: number }
export type RuleHit = 'bumper' | 'sling' | 'spinner' | 'target' | 'lane' | 'ramp' | 'worm' | 'kickback' | 'post' | 'orbit' | 'rubber' | 'kick' | 'passage' | 'gravity'

// Scoring and lamps only. Physical capture/replacement/release belongs to Pinball.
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
  targetCooldown = TARGETS.map(()=>0)
  boostLamps = [false,false,false]
  boostTime = 0
  bumperTier = 1
  fuel = 1
  fuelTrail = 0
  hyper = 0
  gravity = 0
  post = 0
  postRequested = 0
  shieldTime = 0
  targetReset = 0
  lock = 0
  lockReady = false
  countdown = 0
  wormMultiplier = 1
  extraBalls = 0
  onExtraBall = false
  extrasAwarded = 0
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
  readonly events: Event[] = []

  constructor(best = 0) { this.best = best }
  get factor() { return MULTIPLIERS[this.multiplier] }
  get missionInfo() { return MISSIONS[this.mission % MISSIONS.length] }
  get hotMusic() { return this.multiball || this.progress === this.missionInfo.total-1 }
  get fuelLow() { return this.fuel<=.2 }
  get fuelCells() { return Math.ceil(this.fuel*5) }
  get postActive() { return this.post>0&&!this.tilted }
  get postWarning() { return this.postActive&&this.post<1.8 }
  get scoringFactor() { return this.factor*(this.boostTime>0?2:1) }
  get tilted() { return this.tilt > 0 }
  get lockLit() { return this.lockReady&&!this.multiball&&!this.tilted }
  get objective() {
    const step=`任务 ${this.mission%MISSIONS.length+1}/6：`, m=this.missionInfo
    if(this.tilted)return '摇台过量，本球挡板已停用。'
    if(this.countdown>0)return '超空间多球启动！3 球出击'
    if(this.fuel<=0)return step+'打红色燃料靶或穿过左上补给通道，恢复任务。'
    if(this.multiball)return step+'打金色斜坡，赢取 Jackpot！'
    if(this.lockLit)return `LOCK 已亮 · 射入虫洞或斜坡锁球（${this.lock}/2）`
    return step+`${m.hint}（${this.progress}/${m.total}）。`
  }
  get guidance(): Record<Insert,Lamp> {
    const s:Record<Insert,Lamp>={attack:'off',warp:'off',orbit:'off',worm:'off',shield:'off',fuel:'off',boost:'off',kick:'off'}
    if(this.tilted||this.over)return s
    if(this.fuel>0){
      switch(this.mission%MISSIONS.length){
        case 0:case 3:s.attack='gold';break
        case 1:s.fuel=s.orbit='gold';break
        case 2:s.worm='gold';break
        case 4:s.kick='gold';break
        case 5:s.shield='gold';break
      }
    }
    if(this.multiball)s.warp='gold'
    else if(this.lockLit)s.worm=s.warp='cyan'
    if(this.fuelLow)s.fuel='red'
    if(this.hyper>0&&s.kick==='off')s.kick='cyan'
    if(this.boostLamps.some(Boolean))s.boost='cyan'
    return s
  }
  emit(cue: Cue, headline?: string, x?: number, y?: number, index?: number, level?: number) {
    this.events.push({ cue, headline, x, y, index, level })
  }
  award(base: number, multiplied = true) {
    if (this.tilted) return
    this.score += base * (multiplied ? this.scoringFactor : 1)
    this.best = Math.max(this.score, this.best)
  }
  tick(dt: number, live = true) {
    const low=this.fuelLow
    if(live&&!this.tilted)this.fuel=Math.max(0,this.fuel-dt*FUEL_PER_SECOND)
    if(!low&&this.fuelLow)this.emit('lowFuel','燃料告急 · 寻找红色补给箭头')
    for(const key of ['boostTime','post','save','skill','gravity','fuelTrail'] as const)this[key]=Math.max(0,this[key]-dt)
    if(this.shieldTime>0&&(this.shieldTime=Math.max(0,this.shieldTime-dt))===0)this.kickbacks.fill(false)
    this.tiltMeter = Math.max(0,this.tiltMeter-dt*.26)
    this.targetCooldown=this.targetCooldown.map(t=>Math.max(0,t-dt))
    // Keep the expired reset request until physics confirms every face is clear.
    if(this.targetReset>0)this.targetReset=Math.max(Number.EPSILON,this.targetReset-dt)
    if (this.bumpWindow && (this.bumpWindow -= dt) <= 0) { this.bumpChain = 0; this.bumpWindow = 0 }
    if (this.comboWindow && (this.comboWindow -= dt) <= 0) { this.combo = 0; this.comboWindow = 0 }
  }
  laneChange(dir: number) {
    if (this.tilted || this.over) return
    if (dir > 0) this.lanes.unshift(this.lanes.pop()!)
    else this.lanes.push(this.lanes.shift()!)
    if (!this.skill) this.skillLane = (this.skillLane+dir+3)%3
  }
  launch(hyper=false) {
    if (!this.multiball) { this.save = LAUNCH_SAVE; this.skill = 9 }
    if(hyper){this.boostLamps[0]=true;this.award(3000);this.emit('hyperLaunch','高能超载发射！推进器预充',5.1,2)}
  }
  refuel(x:number,y:number,index?:number) {
    this.fuel=1;this.fuelTrail=1.2
    this.award(700);this.advance('fuel');this.emit('fuel','燃料补给完成',x,y,index)
  }
  upgradeBumpers() { this.bumperTier=Math.min(4,this.bumperTier+1) }
  shield(duration=POST_UP) {
    this.kickbacks.fill(true);this.shieldTime=duration;this.postRequested=duration
  }
  lightLock() {
    if(!this.multiball){this.lockReady=true;this.emit('clear','LOCK 已亮 · 虫洞 / 曲速斜坡锁球')}
  }
  // Only called after a real ball enters an eligible capture geometry.
  lockBall() {
    if(!this.lockLit||this.tilted||this.over)return false
    this.lockReady=false;this.lock++
    this.emit('lock',`锁球 ${this.lock}/2${this.lock===1?' · 准备发射下一球':''}`)
    if(this.lock===2){
      this.multiball=true;this.countdown=1.2;this.jackpot=0
      this.emit('countdown','超空间多球启动！3 球出击')
    }
    return true
  }
  hit(kind: RuleHit, x: number, y: number, index = 0) {
    if (this.tilted || this.over) return
    if(kind==='target'){
      if(this.targetCooldown[index]>0||this.targets[index])return
      this.targetCooldown[index]=.18
    }
    this.ballHits++
    switch (kind) {
      case 'bumper': {
        const level = ++this.bumpChain
        this.bumpWindow = 2.3
        this.award((350+100*Math.min(8,level-1))*this.bumperTier)
        this.emit('bumper',level===4||level===8?`缓冲器连击 ×${level}`:undefined,x,y,index,this.bumperTier)
        this.advance('bumper');if(level>=3)this.advance('storm')
        break
      }
      case 'sling':this.award(125);this.emit('sling',undefined,x,y,index);break
      case 'spinner':this.award(180);this.emit('spinner',undefined,x,y);break
      case 'target': {
        const target=TARGETS[index]
        if(target.kind==='mission'){
          this.mission=(this.mission+1)%MISSIONS.length;this.progress=0
          this.emit('mission','任务切换 · '+this.missionInfo.title,x,y);break
        }
        if(target.kind==='fuel'){this.refuel(x,y,index);break}
        if(target.kind==='boost'){
          this.award(900);this.emit('boost',undefined,x,y,index)
          this.boostLamps[target.slot]=true
          if(this.boostLamps.every(Boolean)){
            this.boostLamps.fill(false);this.boostTime=14;this.upgradeBumpers()
            this.award(2500,false);this.emit('clear',`缓冲器 Lv.${this.bumperTier} · 14 秒双倍得分`,x,y)
          }
          break
        }
        this.targets[index]=true;this.award(800);this.emit('target',undefined,x,y,index)
        if(this.targets.slice(0,SHIELDS).every(Boolean)){
          this.targetReset=2.2;this.shield();this.lightLock();this.award(4000)
        }
        break
      }
      case 'passage':this.refuel(x,y);break
      case 'lane':
        this.fuel=Math.min(1,this.fuel+.23)
        if(this.skill&&index===this.skillLane){this.award(7500);this.emit('skill','技巧球 +7,500',x,y,index)}
        else this.emit('lane',undefined,x,y,index)
        this.skill=0
        if(!this.lanes[index])this.award(650)
        this.lanes[index]=true
        if(this.lanes.every(Boolean)){
          this.lanes.fill(false);this.multiplier=Math.min(MULTIPLIERS.length-1,this.multiplier+1);this.upgradeBumpers()
          this.emit('clear',`得分倍率 ×${this.factor} · 缓冲器 Lv.${this.bumperTier}`,x,y)
        }
        break
      case 'ramp':
        this.combo++;this.comboWindow=12;this.award(2500*this.combo)
        this.emit('ramp',this.combo>1?`曲速连射 ×${this.combo}`:'曲速斜坡',x,y,0,this.combo)
        if(this.multiball&&this.countdown===0){
          this.jackpot++;const superPrize=this.jackpot%3===0
          this.award(superPrize?50000:20000);this.emit('jackpot',superPrize?'SUPER JACKPOT!':'JACKPOT!',x,y,0,superPrize?2:1)
          this.advance('hyperspace')
        }
        break
      case 'worm':
        this.award(3800*this.wormMultiplier);this.advance('worm')
        this.wormMultiplier=Math.min(3,this.wormMultiplier+1)
        this.emit('worm',`量子跃迁 ×${this.wormMultiplier}`,x,y);break
      case 'gravity':this.award(1800);this.advance('gravity');break
      case 'orbit':this.award(2600);this.emit('orbit','左环道 +2,600',x,y);break
      case 'rubber':this.award(85);this.emit('rubber',undefined,x,y,index);break
      case 'kick': {
        this.hyper=this.hyper%5+1
        const rewards=['+5,000 · 燃料 +2','Super Jets · 缓冲器升级','引力井涡流 · 12 秒','全能防御护盾 · 10 秒','超空间跃迁大奖']
        this.award(this.hyper===1?5000:this.hyper*5000)
        if(this.hyper===1)this.fuel=Math.min(1,this.fuel+.4)
        if(this.hyper===2)this.upgradeBumpers()
        if(this.hyper===3){this.gravity=12;this.emit('gravity','引力井启动 · 借力横扫上区',x,y)}
        if(this.hyper===4)this.shield(10)
        this.emit('kickCharge',`超空间 Lv.${this.hyper} · ${rewards[this.hyper-1]}`,x,y,undefined,this.hyper)
        if(this.hyper===5){
          this.lightLock()
          if(this.extrasAwarded<2){this.extraBalls++;this.extrasAwarded++;this.emit('extra','额外球已获得！',x,y)}
        }
        break
      }
      case 'post':this.emit('save','中央防漏柱救球',x,y);break
      case 'kickback':
        if(this.kickbacks[index]){
          this.kickbacks[index]=false;this.award(500);this.emit('save',index===0?'左外道护盾救球':'右外道护盾救球',x,y)
        }
        break
    }
  }
  advance(event: typeof MISSIONS[number]['event'], n = 1) {
    const m=this.missionInfo
    if(m.event!==event||this.fuel<=0)return
    this.progress+=n
    if(this.progress<m.total)return
    this.award(m.award);this.progress=0;this.mission=(this.mission+1)%MISSIONS.length
    this.rank=Math.min(RANKS.length-1,this.rank+1)
    this.emit('mission',`任务完成 · ${RANKS[this.rank]} · +${(m.award*this.scoringFactor).toLocaleString('en-US')}`)
  }
  nudge() {
    if(this.tilted||this.over)return false
    this.tiltMeter+=.39
    if(this.tiltMeter>=1){
      this.tilt=1;this.save=0;this.skill=0;this.post=this.postRequested=0
      this.emit('tilt','TILT · 挡板停用');return false
    }
    this.emit('nudge',this.tiltMeter>.65?'摇台警告':undefined);return true
  }
  settle() {
    this.lastBonus=this.tilted?0:this.ballHits*120*this.factor;this.award(this.lastBonus,false)
    this.lastBallPoints=this.score-this.ballStart;this.ballStart=this.score;this.ballHits=0
    this.tilt=0;this.tiltMeter=0;this.save=0;this.skill=0;this.multiball=false;this.countdown=0
    this.fuel=1;this.post=this.postRequested=0;this.boostTime=0;this.gravity=0
    if(this.extraBalls>0){this.extraBalls--;this.onExtraBall=true;this.emit('extra','额外球出击 · 不消耗本球');return}
    this.onExtraBall=false
    this.over=this.ball===3
    if(!this.over)this.ball++
    this.emit('drain',this.over?'本局结束':`上球奖励 +${this.lastBonus.toLocaleString('en-US')}`)
  }
}
