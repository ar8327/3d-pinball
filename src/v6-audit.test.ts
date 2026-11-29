import {expect,it} from 'vitest'
import {coverageFailures,returnAudit,runAudit,coverageAudit,coneAudit} from './v6-audit'
import {ReturnGuarantee} from './return-guarantee'
import {midfieldAim,wilson} from './coverage-audit'

it('五扇面按到达中场能力分类，水平擦边独立列入弱球',()=>{
  expect(midfieldAim({x:0,y:3,vx:25,vy:1})).toBeNull()
  expect(midfieldAim({x:0,y:3,vx:0,vy:20})).toBe(0)
  expect(wilson(475,500)).toBeGreaterThan(.92)
  expect(wilson(474,500)).toBeLessThan(.95)
})
it('覆盖门禁同时检查数量、观测率、置信下界及出射锥故障',()=>{
  const c={sectors:Array.from({length:5},(_,sector)=>({sector,samples:500,rate:.96,lower95:.93})),weak:{samples:500}} as ReturnType<typeof coverageAudit>
  const cones={directDrains:0,idle:0,recoveries:0,penetrations:0,longLoops:0} as ReturnType<typeof coneAudit>
  expect(coverageFailures(c,cones)).toEqual([])
  c.sectors[1].samples=499;c.sectors[2].rate=.94;c.sectors[3].lower95=.91;cones.longLoops=1
  expect(coverageFailures(c,cones)).toHaveLength(4)
})
it('复活回放门禁检查完整因果顺序、球身份、下一次漏球与绝对期限',()=>{
  const r=new ReturnGuarantee(1,1,0,2,0)
  r.queued(2,0);r.fired(1);r.enter(2);r.hit(2.1,'bumper:0');r.hit(2.3,'bumper:1');r.handoff(5,'catch_envelope');r.tick(17);r.drain(20)
  const replay={id:r.id,ballId:r.ballId,serveId:r.serveId,state:r.state,firstEntry:r.firstEntry,handoff:r.handoffTime,deadline:r.deadline,endSave:r.endSave,endPost:r.endPost,retries:r.retries,engagements:r.engagements,trace:r.trace}
  const result={flights:{full:[{power:.685,returns:[replay]}]}} as ReturnType<typeof runAudit>
  expect(returnAudit(result)).toMatchObject({samples:1,withFeedback:1,withHandoff:1,failures:[]})
  replay.endSave=18;replay.trace[4].ballId=2
  expect(returnAudit(result).failures[0].errors).toEqual(['交接保护期限','球身份变化'])
})
