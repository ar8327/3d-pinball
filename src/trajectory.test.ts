import {expect,it} from 'vitest'
import {Pilot,catchable,auditFlight} from './trajectory-audit'
import {Pinball} from './physics'
it('可接性要求进入挡板扫掠区，而非仅经过下半场',()=>{
  const g=new Pinball(),b=g.balls[0]
  Object.assign(b,{mode:'play',x:0,y:6,vx:0,vy:-2});expect(catchable(g)).toBe(false)
  Object.assign(b,{x:-2,y:2.5});expect(catchable(g)).toBe(true)
})
it('180ms 输入延迟不读取未来轨迹',()=>{
  const g=new Pinball(),pilot=new Pilot(0,.18,0,'height')
  Object.assign(g.balls[0],{mode:'play',x:-2,y:4,vy:-5});pilot.update(g)
  expect(g.flips).toEqual([0,0]);g.time=.17;pilot.update(g);expect(g.flips).toEqual([0,0])
  g.time=.18;pilot.update(g);expect(g.flips[0]).toBe(1)
})

it('300 秒主动实玩保持守恒，不依赖防卡或边界回收',()=>{
  const sample=auditFlight(.72,{active:true,defenses:true,full:true,seconds:300,seed:11})
  expect(sample.idleKicks).toBe(0);expect(sample.recoveries).toBe(0)
  expect(sample.strokes).toBeGreaterThan(10)
  expect(sample.revives+sample.multiballs).toBeGreaterThan(0)
},30000)
