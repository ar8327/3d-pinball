import {expect,it} from 'vitest'
import {ReturnGuarantee} from './return-guarantee'
import {Pinball,STEP} from './physics'
it('复活全状态、两次交战、可接交接以及 6/8 秒与绝对 15 秒上限',()=>{
  const r=new ReturnGuarantee(1,1,0,1,0)
  r.queued(1,0);r.fired(1);r.enter(3);expect(r.deadline).toBe(18)
  r.hit(3.1,'bumper:0');expect(r.state).toBe('AWAIT_ENGAGEMENT')
  r.hit(3.3,'bumper:1');expect(r.state).toBe('ENGAGED')
  r.handoff(5,'main_flipper');expect(r.endSave).toBe(11);expect(r.endPost).toBe(13)
  r.tick(18);expect(r.state).toBe('EXPIRED')
  const late=new ReturnGuarantee(2,1,0,1,0);late.enter(1);late.handoff(14,'catch_envelope')
  expect(late.endSave).toBe(16);expect(late.endPost).toBe(16)
})
it('可接窗早于两次计分也确认交接，放手不会等待输入而永生',()=>{
  const r=new ReturnGuarantee(1,1,0,1,0);r.enter(2);r.handoff(3,'catch_envelope')
  expect(r.engagements).toBe(0);expect(r.state).toBe('TIMED_PROTECTION')
  expect(r.drain(10)).toBe('drain')
})
it('交接前最多重发一次，D 不延期，重复失败及无交接到期具名故障',()=>{
  const r=new ReturnGuarantee(1,1,0,1,0);r.enter(2)
  expect(r.drain(3)).toBe('retry');r.shields[0]=false;r.queued(2,3);r.fired(4);r.enter(5)
  expect(r.deadline).toBe(17);expect(r.shields).toEqual([false,true])
  expect(r.drain(6)).toBe('fault');expect(r.state).toBe('DEVICE_FAULT')
  const late=new ReturnGuarantee(2,1,0,1,0);late.enter(2);late.tick(17)
  expect(late.state).toBe('DEVICE_FAULT')
})
it('临时双盾不覆写永久盾，救球消费合并单次盾，Tilt 立即撤销租约',()=>{
  const g=new Pinball(),b=g.balls[0]
  Object.assign(b,{mode:'play',x:0,y:.4});g.step();expect(g.rules.kickbacks).toEqual([true,false])
  expect([g.shieldActive(0),g.shieldActive(1)]).toEqual([true,true])
  g.guarantee!.enter(g.time);g.guarantee!.handoff(g.time,'test');g.guarantee!.tick(g.time+15)
  expect([g.shieldActive(0),g.shieldActive(1)]).toEqual([true,false])
  g.reset();Object.assign(g.balls[0],{mode:'play',x:0,y:.4});g.step()
  g.rules.tilt=1;expect([g.shieldActive(0),g.shieldActive(1)]).toEqual([false,false])
  g.step();expect(g.guarantee!.state).toBe('TILT_CANCELLED')
  expect(g.rules.ball).toBe(2);expect(g.rules.kickbacks).toEqual([true,false])
})
it('保护柱压球时等净空，等待不会延长 D',()=>{
  const g=new Pinball(),b=g.balls[0]
  Object.assign(b,{mode:'play',x:0,y:.4});g.step()
  const r=g.guarantee!;r.enter(g.time);r.handoff(g.time,'test')
  Object.assign(b,{mode:'play',x:-.61,y:1.66,vx:0,vy:0});g.step()
  expect(g.returnPostActive).toBe(false)
  Object.assign(b,{x:-2,y:8});g.step();expect(g.returnPostActive).toBe(true)
  expect(r.deadline).toBeCloseTo(STEP+15)
})
it('双盾按外道传感器高度的真实导轨界线救球，而非误用导轨顶部 x',()=>{
  for(const [x,y] of [[-5.05,4.09],[3.60,4.09]]){
    const g=new Pinball(),b=g.balls[0]
    Object.assign(b,{mode:'play',x:0,y:.4});g.step()
    Object.assign(b,{mode:'play',x,y,vx:0,vy:-3});g.step();g.step();g.step()
    expect(b.vy).toBeGreaterThan(0)
    const side=x<0?0:1
    expect(g.guarantee!.shields[side]).toBe(false);expect(g.rules.kickbacks[side]).toBe(false)
  }
})
it('保守服务不随局中时钟相位改变，八种装甲组合与倍率状态均在 D 前交接',()=>{
  const paths:number[][]=[]
  for(const time of [0,31.7,93.1])for(let armor=0;armor<8;armor++)for(const multiplier of [0,2]){
    const g=new Pinball();g.time=time;g.start();g.rules.multiplier=multiplier
    for(let i=0;i<3;i++)g.rules.targets[i]=!!(armor&(1<<i))
    Object.assign(g.balls[0],{mode:'play',x:0,y:.4});g.step()
    for(let i=0;i<16/STEP&&g.guarantee!.waiting&&!g.paused;i++)g.step()
    const r=g.guarantee!
    expect(g.fault).toBe('');expect(r.handoffTime).not.toBeNull()
    expect(r.handoffTime!-r.firstEntry!).toBeLessThan(15)
    expect(r.engagements).toBeGreaterThanOrEqual(2);expect(r.retries).toBe(0)
    if(armor===0&&multiplier===0)paths.push([r.firstEntry!-time,r.handoffTime!-time])
  }
  for(const path of paths)path.forEach((value,i)=>expect(value).toBeCloseTo(paths[0][i],6))
},30000)
