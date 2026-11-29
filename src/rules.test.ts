import {describe,expect,it} from 'vitest'
import {Rules} from './rules'
import {Pinball,STEP} from './physics'
import {CORE} from './table'
const tick=(g:Pinball,s:number)=>{for(let i=0;i<s/STEP;i++)g.step()}
const stripArmor=(r:Rules)=>{for(let i=0;i<3;i++)r.hit('target',0,0,i)}
const chargeCore=(r:Rules,n:number)=>{for(let i=0;i<n;i++){r.tick(.45,false);r.hit('core',CORE.x,CORE.y)}}

describe('v5 防线状态机',()=>{
  it('保球越线前不扣秒，外道盾从不随时间消失',()=>{
    const g=new Pinball(),r=g.rules;g.plunger(true);g.charge=.6;g.plunger(false)
    g.step();expect(g.launchProtection).toBe(true);expect(r.save).toBe(0)
    while(g.launchProtection)g.step()
    expect(r.kickbacks).toEqual([true,false]);r.tick(4);expect(r.save).toBeCloseTo(6)
    r.shield();r.tick(100);expect(r.kickbacks).toEqual([true,true])
    r.hit('kickback',0,4,0);expect(r.kickbacks).toEqual([false,true])
  })
  it('每球自带一次，进攻最多再充一次；复活保留倍率、装甲和战役',()=>{
    const r=new Rules();r.multiplier=2;r.targets[0]=true;r.progress=2
    expect(r.revive()).toBe(true);expect(r.save).toBe(0)
    expect(r.revive()).toBe(false);r.chargeRevive(100);expect(r.revive()).toBe(true)
    r.chargeRevive(1000);expect(r.revive()).toBe(false);expect(r.revivesUsed).toBe(2)
    expect([r.multiplier,r.progress,r.targets[0]]).toEqual([2,2,true])
    r.settle();expect(r.reviveCharges).toBe(1);expect(r.progress).toBe(2);expect(r.targets[0]).toBe(true)
  })
  it('3 次缓冲器、2 颗青靶与 3 滚道都可升柱',()=>{
    for(const kind of ['bumper','target','lane'] as const){
      const r=new Rules();const count=kind==='target'?2:3
      for(let i=0;i<count;i++)r.hit(kind,0,0,kind==='target'?i+3:i)
      expect(r.postRequested).toBe(12)
    }
  })
  it('第 4 次连续摇台才 Tilt，并禁用复活、保球、得分',()=>{
    const r=new Rules();for(let i=0;i<3;i++)expect(r.nudge()).toBe(true)
    expect(r.nudge()).toBe(false);expect(r.tilted).toBe(true);expect(r.revive()).toBe(false)
    r.hit('bumper',0,0);expect(r.score).toBe(0);expect(r.save).toBe(0)
  })
  it('Extra Ball 使用中标识持久，下一常规球恢复',()=>{
    const r=new Rules();r.extraBalls=1;r.settle();expect(r.ball).toBe(1);expect(r.onExtraBall).toBe(true)
    r.tick(20);expect(r.onExtraBall).toBe(true);r.settle();expect(r.ball).toBe(2);expect(r.onExtraBall).toBe(false)
  })
})
describe('星核与叠加战役',()=>{
  it('三甲破完后同球四击才开三球，核心有独立的 .45 秒冷却',()=>{
    const r=new Rules();r.hit('core',0,0);expect(r.coreHits).toBe(0)
    stripArmor(r);chargeCore(r,1)
    r.tick(.449,false);r.hit('core',0,0);expect(r.coreHits).toBe(1)
    r.tick(.0011,false);r.hit('core',0,0);expect(r.coreHits).toBe(2)
    chargeCore(r,1);expect(r.multiball).toBe(false)
    expect(r.events.filter(e=>e.cue==='core'&&e.headline).map(e=>e.headline)).toEqual(['星核充能 1/4','星核充能 2/4','星核充能 3/4'])
    chargeCore(r,1);expect(r.countdown).toBe(1.2);expect(r.intents).toContainEqual({kind:'multiball'})
  })
  it('换球保留破甲，但未引爆的星核充能归零',()=>{
    const r=new Rules();stripArmor(r);chargeCore(r,3);r.settle()
    expect(r.armorLeft).toBe(0);expect(r.coreHits).toBe(0)
    chargeCore(r,1);expect(r.coreHits).toBe(1);expect(r.multiball).toBe(false)
  })
  it('关闭多球时过载另奖 25,000、15 秒双倍与双盾防漏柱，不占第二颗球',()=>{
    const g=new Pinball(),r=g.rules;r.multiballEnabled=false;stripArmor(r);chargeCore(r,3)
    const before=r.score;const hit=1200*r.scoringFactor
    chargeCore(r,1);expect(r.score-before).toBe(25000+hit);expect(r.overdrive).toBe(15)
    expect(r.coreHits).toBe(0);expect(r.countdown).toBe(0);expect(r.postRequested).toBe(12)
    expect(r.kickbacks).toEqual([true,true]);expect(r.events.at(-1)?.headline).toContain('星核过载')
    g.step();expect(r.armorLeft).toBe(3);expect(r.post).toBe(12);expect(g.ballBudget).toBe(1)
    r.hit('orbit',0,0);expect(r.overdrive).toBeGreaterThan(14)
    g.reset();expect(g.rules.multiballEnabled).toBe(false)
  })
  it('单球第四幕仍奖额外球、12 秒双盾柱与 45 秒四路线超级大奖',()=>{
    const g=new Pinball(),r=g.rules;r.multiballEnabled=false;r.stage=3;r.progress=2
    r.hit('ramp',0,0);g.step()
    expect(r.extraBalls).toBe(1);expect(r.wizard).toBe(45);expect(g.ballBudget).toBe(1)
    expect(r.multiball).toBe(false);expect(r.post).toBe(12);expect(r.kickbacks).toEqual([true,true])
    stripArmor(r);for(const route of ['core','scoop','orbit','ramp'] as const)r.hit(route,0,0)
    expect(r.events.some(e=>e.headline==='MEGA SUPERNOVA!')).toBe(true)
    expect(g.pendingSpawns).toBe(0)
  })
  it('跨路线 Combo、超频与飞轮续窗',()=>{
    const r=new Rules();r.hit('orbit',0,0);r.hit('ramp',0,0)
    expect(r.combo).toBe(3);expect(r.overdrive).toBe(12)
    r.hit('spinner',0,0);r.tick(2);const before=r.comboWindow;r.hit('spinner',0,0)
    expect(r.comboWindow).toBe(before+2)
    r.tick(20);expect(r.combo).toBe(0)
  })
  it('四幕各有独立条件，多球不打断战役，第四幕必得额外球与终极战',()=>{
    const r=new Rules()
    for(const shot of ['orbit','ramp','orbit','rightOrbit'] as const)r.hit(shot,0,0)
    expect(r.stage).toBe(1);expect(r.stageTime).toBe(35)
    stripArmor(r);chargeCore(r,3);expect(r.stage).toBe(2);expect(r.multiball).toBe(false)
    chargeCore(r,1);expect(r.multiball).toBe(true)
    r.hit('bumper',0,0);expect(r.meteorPool).toBeGreaterThan(0)
    r.tick(21);r.hit('ramp',0,0);expect(r.stage).toBe(3);expect(r.gravity).toBe(true)
    for(const shot of ['orbit','scoop','ramp'] as const)r.hit(shot,0,0)
    expect(r.medals).toBe(15);expect(r.extraBalls).toBe(1);expect(r.wizard).toBe(45)
    for(const shot of ['orbit','ramp','core','scoop'] as const){r.tick(.2,false);r.hit(shot,0,0)}
    expect(r.events.some(e=>e.headline==='MEGA SUPERNOVA!')).toBe(true)
  })

})

it('流星雨把机关基础得分精确乘三，并独立累计奖池',()=>{
  for(const kind of ['bumper','spinner','target'] as const){
    const normal=new Rules(),meteor=new Rules();meteor.stage=2;meteor.stageTime=30
    normal.hit(kind,0,0,kind==='target'?3:0);meteor.hit(kind,0,0,kind==='target'?3:0)
    expect(meteor.score).toBe(normal.score*3);expect(meteor.meteorPool).toBe(600)
  }
})

it('青靶需要两颗不同靶位，重复擦同一靶不补满外盾',()=>{
  const r=new Rules();r.kickbacks.fill(false)
  r.hit('target',0,0,3);r.tick(.2);r.hit('target',0,0,3)
  expect(r.kickbacks).toEqual([false,false]);expect(r.postRequested).toBe(0)
  r.hit('target',0,0,4);expect(r.kickbacks).toEqual([true,true]);expect(r.postRequested).toBe(12)
  expect(r.shieldMask).toBe(0)
})

describe('独立复核边界回归',()=>{
  it('待发及约束轨道中摇台不扣 Tilt，进入自由场才响应',()=>{
    const g=new Pinball();g.start()
    for(const mode of ['ready','shooter','orbit','ramp','scoop'] as const){
      g.balls[0].mode=mode
      for(let i=0;i<5;i++)g.nudge()
      expect(g.rules.tiltMeter).toBe(0);expect(g.rules.tilted).toBe(false)
    }
    expect(g.nudges).toBe(0);expect(g.rules.events).toHaveLength(0)
    g.balls[0].mode='play';g.nudge();expect(g.rules.tiltMeter).toBe(1)
  })
  it.each(['tilt','over'] as const)('%s 状态下普通与高能发射均不修改规则',state=>{
    const r=new Rules();if(state==='tilt')r.tilt=1;else r.over=true
    r.launch();r.launch(true)
    expect([r.save,r.skill,r.combo,r.maxCombo,r.comboWindow,r.score]).toEqual([0,0,0,0,0,0])
    expect(r.intents).toHaveLength(0);expect(r.events).toHaveLength(0)
  })
  it('飞轮每圈独立升调，续窗不涨 Combo，窗口结束和结算重置音阶',()=>{
    const r=new Rules()
    for(let i=0;i<7;i++)r.hit('spinner',0,0)
    expect(r.events.filter(e=>e.cue==='spinner').map(e=>e.level)).toEqual([1,2,3,4,5,6,7])
    expect(r.combo).toBe(1);expect(r.spinNote).toBe(7)
    r.tick(13);expect(r.spinNote).toBe(0)
    r.hit('spinner',0,0);expect(r.spinNote).toBe(1)
    r.settle();expect(r.spinNote).toBe(0)
  })
  it('Hub 终极战四格使用不同路线数，重复命中不推进，大奖清零',()=>{
    const r=new Rules();r.progress=3;expect(r.missionProgress).toBe(3)
    r.wizard=45;r.targets.fill(true);expect(r.missionInfo.total).toBe(4)
    expect(r.missionProgress).toBe(0)
    r.hit('orbit',0,0);r.hit('orbit',0,0);expect(r.missionProgress).toBe(1)
    r.hit('ramp',0,0);expect(r.missionProgress).toBe(2)
    r.hit('core',0,0);expect(r.missionProgress).toBe(3)
    r.hit('scoop',0,0);expect(r.missionProgress).toBe(0)
    expect(r.events.some(e=>e.headline==='MEGA SUPERNOVA!')).toBe(true)
    r.wizard=0;expect(r.missionProgress).toBe(3)
  })
})
