import {describe,expect,it} from 'vitest'
import {Rules} from './rules'
import {Pinball,STEP} from './physics'
import {CORE} from './table'
const tick=(g:Pinball,s:number)=>{for(let i=0;i<s/STEP;i++)g.step()}
const melt=(r:Rules)=>{for(let i=0;i<3;i++)r.hit('target',0,0,i);r.hit('core',CORE.x,CORE.y);r.tick(.2,false);r.hit('core',CORE.x,CORE.y)}

describe('v5 防线状态机',()=>{
  it('保球越线前不扣秒，外道盾从不随时间消失',()=>{
    const r=new Rules();r.launch();r.tick(20,false)
    expect(r.save).toBe(10);expect(r.kickbacks).toEqual([true,false])
    r.enter();r.tick(4);expect(r.save).toBe(6)
    r.shield();r.tick(100);expect(r.kickbacks).toEqual([true,true])
    r.hit('kickback',0,4,0);expect(r.kickbacks).toEqual([false,true])
  })
  it('每球自带一次，进攻最多再充一次；复活保留倍率、装甲和战役',()=>{
    const r=new Rules();r.multiplier=2;r.targets[0]=true;r.progress=2
    expect(r.revive()).toBe(true);expect(r.save).toBe(5);expect(r.entryPost).toBe(6)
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
  it('3 甲 + 2 击才启动，单次碰撞不会重复伤害',()=>{
    const r=new Rules();r.hit('core',0,0);expect(r.coreHits).toBe(0)
    for(let i=0;i<3;i++)r.hit('target',0,0,i)
    r.tick(.2,false);r.hit('core',0,0);r.hit('core',0,0)
    expect(r.coreHits).toBe(1);expect(r.multiball).toBe(false)
    r.tick(.2,false);r.hit('core',0,0);expect(r.countdown).toBe(1.2);expect(r.multiRequest).toBe(3)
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
    melt(r);expect(r.multiball).toBe(true);expect(r.progress).toBe(2)
    r.tick(.2,false);r.hit('core',0,0);expect(r.stage).toBe(2);expect(r.multiball).toBe(true)
    r.hit('bumper',0,0);expect(r.meteorPool).toBeGreaterThan(0)
    r.tick(21);r.hit('ramp',0,0);expect(r.stage).toBe(3);expect(r.gravity).toBe(true)
    for(const shot of ['orbit','scoop','ramp'] as const)r.hit(shot,0,0)
    expect(r.medals).toBe(15);expect(r.extraBalls).toBe(1);expect(r.wizard).toBe(45)
    for(const shot of ['orbit','ramp','core','scoop'] as const){r.tick(.2,false);r.hit(shot,0,0)}
    expect(r.events.some(e=>e.headline==='MEGA SUPERNOVA!')).toBe(true)
  })
  it('真实多球释放、同帧全漏保球、Tilt 取消待释放且绝不死锁',()=>{
    for(const tiltAt of [.3,1.8]){
      const g=new Pinball();g.start();melt(g.rules)
      tick(g,tiltAt)
      expect(g.ballBudget).toBeLessThanOrEqual(3)
      if(tiltAt>1)g.balls.slice(1).forEach(b=>{b.y=.4;b.mode='play'})
      g.step()
      g.balls[0].mode='play'
      for(let i=0;i<4;i++)g.nudge()
      g.step();expect(g.pendingSpawns).toBe(0);expect(g.rules.countdown).toBe(0)
      for(const b of g.balls){b.y=.4;b.mode='play'}
      g.step();expect(g.ballBudget).toBe(1);expect(g.rules.ball).toBe(2)
    }
  })
  it('真实漏球应急自动弹射，全程恰好一颗球',()=>{
    const g=new Pinball();g.start();g.balls[0].mode='play';g.balls[0].y=.4
    g.step();expect(g.balls[0].mode).toBe('revive');expect(g.rules.totalRevives).toBe(1)
    for(let i=0;i<4000;i++){g.step();expect(g.ballBudget).toBe(1)}
    expect(g.launches).toBeGreaterThan(0);expect(g.rules.ball).toBe(1)
  })
})

it('流星雨把机关基础得分精确乘三，并独立累计奖池',()=>{
  for(const kind of ['bumper','spinner','target'] as const){
    const normal=new Rules(),meteor=new Rules();meteor.stage=2;meteor.stageTime=30
    normal.hit(kind,0,0,kind==='target'?3:0);meteor.hit(kind,0,0,kind==='target'?3:0)
    expect(meteor.score).toBe(normal.score*3);expect(meteor.meteorPool).toBe(600)
  }
})

it('Tilt 中止三球倒数后，下一球仍能再次击破星核',()=>{
  const g=new Pinball();g.start();melt(g.rules);tick(g,.3)
  g.balls[0].mode='play'
  for(let i=0;i<4;i++)g.nudge()
  g.step();expect(g.rules.multiball).toBe(false);expect(g.pendingSpawns).toBe(0)
  Object.assign(g.balls[0],{mode:'play',x:0,y:.4});g.step()
  tick(g,.01);expect(g.rules.ball).toBe(2);expect(g.rules.coreHits).toBe(0)
  melt(g.rules);expect(g.rules.countdown).toBe(1.2);expect(g.rules.multiball).toBe(true)
})

it('多球同帧全漏只补回三球，终极战在已有多球中补齐预算',()=>{
  const g=new Pinball();g.start();melt(g.rules);tick(g,2.1)
  expect(g.ballBudget).toBe(3);expect(g.balls.length).toBe(3)
  g.balls.forEach(b=>Object.assign(b,{mode:'play',y:.4}));g.step()
  expect(g.ballBudget).toBe(3);expect(g.rules.totalRevives).toBe(0)
  tick(g,1.3);expect(g.ballBudget).toBe(3);expect(g.balls.length).toBe(3)
  g.rules.save=0;Object.assign(g.balls[0],{mode:'play',y:.4});g.step()
  expect(g.ballBudget).toBe(2);expect(g.rules.multiball).toBe(true)
  g.rules.startMultiball(15);g.step();expect(g.ballBudget).toBe(3)
  let released=false
  for(let i=0;i<1200;i++){g.step();expect(g.ballBudget).toBe(3);released ||= g.balls.length===3}
  expect(released).toBe(true);expect(g.rules.save).toBeGreaterThan(12)
})


it('青靶需要两颗不同靶位，重复擦同一靶不补满外盾',()=>{
  const r=new Rules();r.kickbacks.fill(false)
  r.hit('target',0,0,3);r.tick(.2);r.hit('target',0,0,3)
  expect(r.kickbacks).toEqual([false,false]);expect(r.postRequested).toBe(0)
  r.hit('target',0,0,4);expect(r.kickbacks).toEqual([true,true]);expect(r.postRequested).toBe(12)
  expect(r.shieldMask).toBe(0)
})

describe('独立复核边界回归',()=>{
  it.each([12,15])('%i 秒多球倒数中漏球，释放序列仍补齐三球且不消耗复活',protection=>{
    const g=new Pinball();g.start();g.rules.startMultiball(protection)
    tick(g,.3);expect(g.pendingSpawns).toBe(2)
    Object.assign(g.balls[0],{mode:'play',x:0,y:.4,vx:0,vy:0})
    g.step();expect(g.balls).toHaveLength(0);expect(g.pendingSpawns).toBe(3)
    expect(g.rules.ball).toBe(1);expect(g.rules.totalRevives).toBe(0)
    while(g.rules.countdown>0){g.step();expect(g.ballBudget).toBe(3)}
    expect(g.rules.save).toBeCloseTo(protection)
    tick(g,.8);expect(g.balls).toHaveLength(3);expect(g.pendingSpawns).toBe(0)
    expect(g.rules.totalMultiballs).toBe(1)
  })
  it.each([[12,15],[15,12]])('倒数期间叠加 %i / %i 秒保球取大值，释放不重复', (first,second)=>{
    const g=new Pinball();g.start();g.rules.startMultiball(first);tick(g,.3)
    const countdown=g.rules.countdown
    g.rules.startMultiball(second)
    expect(g.rules.multiProtection).toBe(15);expect(g.rules.countdown).toBe(countdown)
    while(g.rules.countdown>0)g.step()
    expect(g.rules.save).toBeCloseTo(15)
    tick(g,.5);expect(g.balls).toHaveLength(3);expect(g.ballBudget).toBe(3)
    expect(g.rules.totalMultiballs).toBe(1)
  })
  it('释放倒数结束不会缩短已有更长保球',()=>{
    const g=new Pinball();g.rules.startMultiball();g.rules.save=20
    tick(g,1.3);expect(g.rules.save).toBeCloseTo(18.7)
  })
  it('待发及约束轨道中摇台不扣 Tilt，进入自由场才响应',()=>{
    const g=new Pinball();g.start()
    for(const mode of ['ready','shooter','orbit','ramp','scoop','revive'] as const){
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
    expect(r.entryPending).toBe(false);expect(r.events).toHaveLength(0)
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
