import { CAMPAIGNS, CORE, MULTIPLIERS, POST_UP, RANKS, TARGETS } from './table'
import type { Insert } from './table'

export type Lamp = 'off' | 'gold' | 'cyan' | 'red'
export const LAUNCH_SAVE = 10, MULTI_SAVE = 0, CORE_HITS_FOR_MULTIBALL = 4
export type Cue = 'flip' | 'release' | 'charge' | 'launch' | 'bumper' | 'sling' | 'spinner' | 'target' | 'armor' | 'core' | 'clear' | 'lane' | 'skill' | 'ramp' | 'scoop' | 'save' | 'closeSave' | 'revive' | 'combo' | 'nudge' | 'tilt' | 'drain' | 'mission' | 'multiball' | 'jackpot' | 'orbit' | 'rubber' | 'kickFire' | 'hyperLaunch' | 'gravity' | 'countdown' | 'extra' | 'satellite' | 'star' | 'leftSpinner' | 'island' | 'rail'
export type Event = {cue:Cue;headline?:string;x?:number;y?:number;index?:number;level?:number;reward?:boolean}
export type Route = 'orbit' | 'rightOrbit' | 'ramp' | 'core' | 'scoop' | 'spinner'
export type RuleHit = Route | 'satellite' | 'star' | 'leftSpinner' | 'bumper' | 'sling' | 'target' | 'lane' | 'kickback' | 'post' | 'rubber'

// Rules submit business intents; BallDirector alone owns physical inventory and service.
export class Rules {
  score=0
  best:number
  readonly startingBest:number
  ball=1
  multiplier=0
  rank=0
  lanes=[false,false,false]
  skillLane=1
  skill=0
  targets=TARGETS.map(()=>false)
  targetCooldown=TARGETS.map(()=>0)
  targetReset=0
  coreHits=0
  coreCooldown=0
  stage=0
  progress=0
  stageTime=0
  medals=0
  meteorPool=0
  wizard=0
  wizardRoutes=new Set<Route>()
  campaignWins=0
  combo=0
  maxCombo=0
  starMask=0
  islandMask=0
  rampBoost=0
  spinNote=0
  comboWindow=0
  lastRoute:Route|null=null
  overdrive=0
  kickbacks=[true,false]
  shieldMask=0
  bumperHits=0
  bumpChain=0
  bumpWindow=0
  post=0
  postRequested=0
  save=0
  reviveCharges=1
  reviveEnergy=0
  revivesUsed=0
  rechargeEarned=false
  totalRevives=0
  closeSaves=0
  closeCooldown=0
  multiball=false
  countdown=0
  readonly intents:({kind:'multiball'}|{kind:'launch';hyper:boolean})[]=[]
  multiballEnabled=true
  jackpot=0
  totalMultiballs=0
  extraBalls=0
  onExtraBall=false
  tilt=0
  tiltMeter=0
  over=false
  lastBonus=0
  lastBallPoints=0
  ballStart=0
  ballHits=0
  readonly events:Event[]=[]

  constructor(best=0){this.best=best;this.startingBest=best}
  get factor(){return MULTIPLIERS[this.multiplier]}
  get scoringFactor(){return this.factor*(this.overdrive>0?2:1)}
  get tilted(){return this.tilt>0}
  get postActive(){return this.post>0&&!this.tilted}
  get postWarning(){return this.postActive&&this.post<2}
  get armorLeft(){return this.targets.slice(0,3).filter(v=>!v).length}
  get bumperTier(){return Math.min(4,1+this.multiplier+(this.multiball?1:0))}
  get gravity(){return this.stage===3&&!this.tilted&&!this.over&&!this.wizard}
  get musicTier(){return this.wizard?3:this.multiball||this.armorLeft===0?2:this.combo>=2||this.stage>0?1:0}
  get missionProgress(){return this.wizard?this.wizardRoutes.size:this.progress}
  get missionInfo(){return this.wizard?{title:'星核决战',total:4}:CAMPAIGNS[this.stage]}
  get objective(){
    if(this.tilted)return 'TILT · 本球挡板停用'
    if(this.countdown>0)return '星核超新星 · 三球即将出击'
    if(this.wizard)return `四条金色主航道 · 超级大奖 ${Math.ceil(this.wizard)}s`
    switch(this.stage){
      case 0:return `打${this.progress%2?'左翼斜坡或右环':'左环'} · 钟摆突围 ${this.progress}/4`
      case 1:return `破甲后重击星核 ${this.progress}/3 · ${Math.ceil(this.stageTime)}s`
      case 2:return this.stageTime>10?`刷缓冲器与飞轮 · 陨石奖池 ${this.meteorPool}`:`打左翼斜坡，双倍兑现 · ${Math.ceil(this.stageTime)}s`
      default:return `切断引力锚链 ${this.progress}/3 · 打${['左环','捕球井','左翼斜坡'][this.progress]}`
    }
  }
  get guidance():Record<Insert,Lamp>{
    const s:Record<Insert,Lamp>={core:'off',warp:'off',orbit:'off',scoop:'off',shield:'off',spinner:'off',rightOrbit:'off'}
    if(this.tilted||this.over)return s
    s.core=this.armorLeft?'gold':'red';s.shield='cyan'
    if(this.wizard){s.core=s.warp=s.orbit=s.scoop='gold';return s}
    if(this.stage===0){if(this.progress%2)s.warp=s.rightOrbit='gold';else s.orbit='gold'}
    if(this.stage===2)s[this.stageTime<=10?'warp':'spinner']='gold'
    if(this.stage===3)s[(['orbit','scoop','warp'] as const)[this.progress]]='gold'
    if(this.multiball)s.core=s.warp='gold'
    if(this.rampBoost)s.warp='gold'
    return s
  }
  emit(cue:Cue,headline?:string,x?:number,y?:number,index?:number,level?:number){this.events.push({cue,headline,x,y,index,level})}
  award(base:number,multiplied=true){
    if(this.tilted||this.over)return
    this.score+=Math.round(base*(multiplied?this.scoringFactor:1));this.best=Math.max(this.best,this.score)
  }
  tick(dt:number,live=true){
    for(const key of ['post','skill','overdrive','coreCooldown','closeCooldown','rampBoost'] as const)this[key]=Math.max(0,this[key]-dt)
    this.save=Math.max(0,this.save-dt)
    this.targetCooldown=this.targetCooldown.map(t=>Math.max(0,t-dt))
    if(this.targetReset)this.targetReset=Math.max(Number.EPSILON,this.targetReset-dt)
    this.tiltMeter=Math.max(0,this.tiltMeter-dt*.26)
    if(this.bumpWindow&&(this.bumpWindow=Math.max(0,this.bumpWindow-dt))===0)this.bumpChain=0
    if(this.comboWindow&&(this.comboWindow=Math.max(0,this.comboWindow-dt))===0){this.combo=this.spinNote=0;this.lastRoute=null}
    if(live&&!this.tilted){
      if(this.wizard>0){
        this.wizard=Math.max(0,this.wizard-dt)
        if(!this.wizard){this.stage=0;this.progress=0;this.medals=0;this.wizardRoutes.clear();this.emit('mission','星核决战结束 · 新一轮远征')}
      }else if(this.stageTime>0){
        this.stageTime=Math.max(0,this.stageTime-dt)
        if(!this.stageTime){
          if(this.stage===2){this.award(this.meteorPool);this.completeStage()}
          else {this.progress=0;this.stageTime=35;this.emit('mission','核心破袭 · 重新集结')}
        }
      }
    }
  }
  laneChange(dir:number){
    if(this.tilted||this.over)return
    if(dir>0)this.lanes.unshift(this.lanes.pop()!);else this.lanes.push(this.lanes.shift()!)
    if(!this.skill)this.skillLane=(this.skillLane+dir+3)%3
  }
  launch(hyper=false){
    if(this.tilted||this.over)return
    if(!this.multiball)this.skill=12
    this.intents.push({kind:'launch',hyper})
    if(hyper){this.combo=Math.max(2,this.combo);this.maxCombo=Math.max(this.maxCombo,this.combo);this.comboWindow=8;this.award(3000);this.emit('hyperLaunch','高能发射 · COMBO ×2',5.1,2)}
  }
  chargeRevive(amount:number){
    if(this.reviveCharges||this.rechargeEarned||this.revivesUsed===0||this.revivesUsed>=2||this.tilted)return
    this.reviveEnergy=Math.min(100,this.reviveEnergy+amount)
    if(this.reviveEnergy===100){this.reviveCharges=1;this.rechargeEarned=true;this.emit('clear','应急核心充满 · 再一次翻盘')}
  }
  revive(){
    if(this.tilted||this.multiball||!this.reviveCharges||this.revivesUsed>=2||this.over)return false
    this.reviveCharges--;this.revivesUsed++;this.totalRevives++;this.reviveEnergy=0
    this.emit('revive','应急复活 · 双盾全开',CORE.x,3.5)
    return true
  }
  closeSave(x:number,y:number){
    if(this.closeCooldown||this.tilted)return
    this.closeCooldown=.8;this.closeSaves++;this.chargeRevive(15);this.award(650);this.emit('closeSave','CLOSE SAVE! 险救',x,y)
  }
  shield(){this.kickbacks.fill(true);this.postRequested=POST_UP}
  private reward(cue:Cue,headline:string){this.events.push({cue,headline,x:CORE.x,y:CORE.y,reward:true})}
  private get multiTitle(){return this.wizard?'★ 终极奖励 · 星核决战三球':'★ 奖励模式 · 超新星三球（3 球同场 · 大奖开启）'}
  startMultiball(){
    if(!this.multiballEnabled||this.tilted||this.over||this.multiball)return
    this.multiball=true;this.countdown=1.2;this.intents.push({kind:'multiball'});this.jackpot=0
    this.reward('countdown',this.multiTitle)
  }
  deployMultiball(){
    this.totalMultiballs++;this.save=MULTI_SAVE
    if(this.wizard)this.shield()
    else this.postRequested=Math.max(this.postRequested,this.post,8)
    this.reward('multiball',this.multiTitle)
  }
  private overload(){
    this.award(25000,false);this.overdrive=Math.max(this.overdrive,15);this.shield()
    this.coreHits=0;this.targetReset=.001
    this.reward('clear','★ 星核过载 · +25,000 · 15s 双倍＋双盾防漏柱')
  }
  endMultiball(){
    this.multiball=false;this.coreHits=0;this.targetReset=.001
  }
  private route(route:Route,x:number,y:number){
    this.combo+=this.lastRoute&&this.lastRoute!==route?2:1
    this.comboWindow=8;this.lastRoute=route;this.maxCombo=Math.max(this.maxCombo,this.combo)
    if(this.combo>=3)this.overdrive=Math.max(this.overdrive,12)
    if(this.combo>=5)this.chargeRevive(20)
    this.emit('combo',this.combo>=3?`FLOW COMBO ×${this.combo}`:undefined,x,y,undefined,this.combo)
    if(this.wizard){
      if(['orbit','ramp','core','scoop'].includes(route)){
        this.prize(x,y,true);this.wizardRoutes.add(route)
        if(this.wizardRoutes.size===4){this.award(250000);this.wizardRoutes.clear();this.emit('jackpot','MEGA SUPERNOVA!',x,y,undefined,2)}
      }
      return
    }
    if(this.multiball&&!this.countdown&&(route==='core'||route==='ramp'))this.prize(x,y)
    if(this.stage===0&&(this.progress%2?route==='ramp'||route==='rightOrbit':route==='orbit')){
      if(++this.progress===4)this.completeStage()
    }else if(this.stage===3&&route===(['orbit','scoop','ramp'] as const)[this.progress]){
      if(++this.progress===3)this.completeStage()
    }else if(this.stage===2&&route==='ramp'&&this.stageTime<=10){this.award(this.meteorPool*2);this.completeStage()}
  }
  private prize(x:number,y:number,superPrize=false){
    this.jackpot++;superPrize ||= this.jackpot%3===0
    this.award(superPrize?75000:25000);this.emit('jackpot',superPrize?'SUPER JACKPOT!':'JACKPOT!',x,y,undefined,superPrize?2:1)
  }
  private completeStage(){
    this.award(CAMPAIGNS[this.stage].award);this.medals|=1<<this.stage;this.campaignWins++
    this.rank=Math.min(RANKS.length-1,this.rank+1);this.chargeRevive(40)
    this.emit('mission',CAMPAIGNS[this.stage].title+' · 完成！',CORE.x,CORE.y)
    this.progress=0;this.meteorPool=0
    if(this.stage===3){this.extraBalls++;this.emit('extra','额外球已获得！');this.wizard=45;this.stageTime=0
      if(!this.multiballEnabled&&!this.multiball){this.shield();this.reward('mission','★ 终极奖励 · 单球星核决战')}
      else if(this.multiball){this.shield();this.reward('mission',this.multiTitle)}
      else this.startMultiball()
    }
    else {this.stage++;this.stageTime=this.stage===1?35:this.stage===2?30:0}
  }
  hit(kind:RuleHit,x:number,y:number,index=0){
    if(this.tilted||this.over)return
    if(kind==='target'){
      if(this.targetCooldown[index]>0||this.targets[index])return
      this.targetCooldown[index]=.18
    }
    if(kind==='core'){if(this.coreCooldown)return;this.coreCooldown=.45}
    this.ballHits++
    const meteor=this.stage===2&&!this.wizard&&['bumper','spinner','target','satellite','star','leftSpinner'].includes(kind)
    if(meteor)this.meteorPool+=600
    const award=(base:number)=>this.award(base*(meteor?3:1))
    switch(kind){
      case 'satellite':case 'star':case 'leftSpinner':
        award(kind==='satellite'?350:kind==='star'?250:180)
        this.comboWindow=Math.min(12,this.comboWindow+1.5)
        if(kind==='star'){
          this.starMask|=1<<index
          if(this.starMask===31){this.starMask=0;this.award(2500);this.multiplier=Math.min(MULTIPLIERS.length-1,this.multiplier+1)}
        }
        this.emit(kind,undefined,x,y,index);break
      case 'bumper':
        this.bumpChain++;this.bumpWindow=2.3;award((350+100*Math.min(8,this.bumpChain-1))*this.bumperTier)
        this.chargeRevive(5);if(++this.bumperHits%3===0)this.postRequested=POST_UP
        this.emit('bumper',undefined,x,y,index,this.bumperTier);break
      case 'sling':award(125);this.emit('sling',undefined,x,y,index);break
      case 'rubber':award(85);this.emit('rubber',undefined,x,y,index);break
      case 'target':{
        const p=TARGETS[index]
        if(p.kind==='armor'){
          this.targets[index]=true;award(1500);this.chargeRevive(40);this.route('core',x,y)
          this.emit('armor',this.armorLeft?'装甲击碎！':'核心暴露 · 本球内重击四次',x,y,index)
        }else if(p.kind==='island'){
          award(500);this.islandMask|=1<<p.slot
          if(this.islandMask===3){if(!this.rampBoost)this.rampBoost=12;this.islandMask=0}
          this.emit('island',undefined,x,y,p.slot)
        }else{
          award(650);this.chargeRevive(20)
          this.shieldMask|=1<<p.slot
          if(this.shieldMask&(this.shieldMask-1)){this.shieldMask=0;this.shield()}
          this.emit('target',undefined,x,y,index)
        }
        break
      }
      case 'core':
        award(1200)
        const charging=!this.armorLeft&&!this.multiball&&!this.targetReset
        if(charging)this.coreHits++
        this.emit('core',charging?`星核充能 ${this.coreHits}/${CORE_HITS_FOR_MULTIBALL}`:undefined,x,y)
        if(this.armorLeft===0){
          this.route('core',x,y)
          if(this.stage===1&&!this.wizard){this.stageTime+=5;if(++this.progress===3)this.completeStage()}
          if(charging&&this.coreHits===CORE_HITS_FOR_MULTIBALL){
            if(this.multiballEnabled)this.startMultiball();else this.overload()
          }
        }
        break
      case 'lane':
        if(this.skill&&index===this.skillLane){award(10000);this.chargeRevive(20);this.emit('skill','技巧球 +10,000',x,y,index)}
        else this.emit('lane',undefined,x,y,index)
        this.skill=0;if(!this.lanes[index])award(650);this.lanes[index]=true
        if(this.lanes.every(Boolean)){
          this.lanes.fill(false);this.multiplier=Math.min(MULTIPLIERS.length-1,this.multiplier+1);this.postRequested=POST_UP
          this.emit('clear',`倍率 ×${this.factor} · 防漏柱就绪`,x,y)
        }
        break
      case 'spinner':
        award(180)
        if(this.lastRoute!=='spinner')this.route('spinner',x,y)
        else this.comboWindow=Math.min(12,this.comboWindow+2)
        this.emit('spinner',undefined,x,y,undefined,++this.spinNote);break
      case 'ramp':award(this.rampBoost?5000:2500);this.rampBoost=0;this.kickbacks.fill(true);this.chargeRevive(35);this.route(kind,x,y);this.emit('ramp','左翼曲速',x,y);break
      case 'orbit':case 'rightOrbit':award(2600);this.route(kind,x,y);this.emit('orbit',kind==='orbit'?'左环':'右环',x,y,index);break
      case 'scoop':award(2000);this.chargeRevive(25);this.route(kind,x,y);this.emit('scoop','捕球井 · 稳定回球',x,y);break
      case 'post':this.closeSave(x,y);break
      case 'kickback':if(this.kickbacks[index]){this.kickbacks[index]=false;this.closeSave(x,y)}break
    }
  }
  nudge(){
    if(this.tilted||this.over)return false
    this.tiltMeter+=1
    if(this.tiltMeter>=3.9){
      this.tilt=1;this.save=this.post=this.postRequested=0
      this.emit('tilt','TILT · 挡板停用');return false
    }
    this.emit('nudge',`摇台警告 ${Math.ceil(this.tiltMeter)}/3`);return true
  }
  settle(){
    this.lastBonus=this.tilted?0:this.ballHits*120*this.factor;this.award(this.lastBonus,false)
    this.lastBallPoints=this.score-this.ballStart;this.ballStart=this.score;this.ballHits=this.coreHits=this.coreCooldown=0
    this.tilt=this.tiltMeter=this.save=this.post=this.postRequested=this.skill=0
    if(this.multiball)this.endMultiball()
    this.countdown=0;this.intents.length=0;this.overdrive=this.combo=this.comboWindow=this.spinNote=0;this.lastRoute=null
    this.reviveCharges=1;this.reviveEnergy=this.revivesUsed=0;this.rechargeEarned=false
    this.kickbacks=[true,false];this.shieldMask=this.bumperHits=this.starMask=this.islandMask=this.rampBoost=0
    if(this.extraBalls){this.extraBalls--;this.onExtraBall=true;this.emit('extra','额外球出击');return}
    this.onExtraBall=false;this.over=this.ball===3
    if(!this.over)this.ball++
    this.emit('drain',this.over?'本局结束':`下一球 · 装甲与战役进度保留`)
  }
}
