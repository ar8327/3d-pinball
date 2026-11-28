import {beforeAll,describe,expect,it} from 'vitest'
import {auditFailures,runAudit} from './trajectory-audit'
import {Pinball,STEP} from './physics'
import {LOWER,LEFT_WALL,OUTLANE_RIGHT_WALL,WORMS,WORM} from './table'

describe('v4 多样本真实球路门槛',()=>{
  let result:ReturnType<typeof runAudit>
  beforeAll(()=>{result=runAudit()},60000)
  it('100 档发球：可接率、首接耗时、高能发射与所有循环指标达标',()=>{
    const s=result.scan
    expect(s.samples).toBe(100);expect(s.catchRate).toBeGreaterThanOrEqual(.9)
    expect(s.noChanceDeaths).toBeLessThanOrEqual(10);expect(s.hyperNoChanceDeaths).toBe(0)
    expect(s.meanFirstChance).toBeGreaterThanOrEqual(2.5);expect(s.meanFirstChance).toBeLessThanOrEqual(7.5)
    expect(s.longUpperLoops).toBe(0);expect(s.maxConsecSlings).toBeLessThanOrEqual(3);expect(s.maxConsecWorms).toBeLessThanOrEqual(2)
  })
  it('50 局主动首球：真实漏球、目标覆盖、长循环与防卡踢出均受约束',()=>{
    expect(result.active.samples).toBe(50)
    expect(auditFailures(result)).toEqual([])
    expect(result.active.idleKicks).toBe(0)
    expect(result.active.deaths).toBeGreaterThan(0)
  })
})
it('外道分流头净口 0.56～0.64，仍宽于球径，不封死漏球',()=>{
  LOWER.forEach(({deflector},i)=>{
    const wall=i===0?LEFT_WALL:OUTLANE_RIGHT_WALL
    const gap=Math.abs(deflector.b.x-wall.a.x)-wall.r-deflector.r
    expect(gap).toBeGreaterThanOrEqual(.56);expect(gap).toBeLessThanOrEqual(.64)
  })
})
it('跨洞冷却阻止再次传送，但不阻止亮灯后的物理锁球',()=>{
  const g=new Pinball(),b=g.balls[0]
  Object.assign(b,{mode:'play',x:WORM.x,y:WORM.y,vx:0,vy:0})
  g.step()
  for(let i=0;i<280&&b.mode==='worm';i++)g.step()
  expect(b.wormCooldown).toBeGreaterThan(2.59)
  const p=WORMS[2]
  Object.assign(b,{x:p.x,y:p.y,vx:0,vy:0,cooldown:0})
  g.step();expect(b.mode).toBe('play')
  g.rules.lightLock();Object.assign(b,{x:p.x,y:p.y})
  g.step();expect(b.mode).toBe('lock');expect(g.ballBudget).toBe(1)
  expect(STEP).toBe(1/600)
})
