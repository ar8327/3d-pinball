import {auditFailures,runAudit} from './trajectory-audit'
import {coverageAudit,coneAudit} from './coverage-audit'
export {auditFailures,runAudit,coverageAudit,coneAudit}

export function coverageFailures(coverage:ReturnType<typeof coverageAudit>,cones:ReturnType<typeof coneAudit>){
  const errors:string[]=[]
  for(const s of coverage.sectors)if(s.samples<500||s.rate<.95||s.lower95<.92)errors.push(`扇面${s.sector}样本/覆盖率`)
  if(coverage.weak.samples<500)errors.push('弱球另表不足500杆')
  for(const key of ['directDrains','idle','recoveries','penetrations','longLoops'] as const)if(cones[key])errors.push('出射锥:'+key)
  return errors
}
export function returnAudit(result:ReturnType<typeof runAudit>){
  const rows=Object.entries(result.flights).flatMap(([group,flights])=>flights.flatMap((flight,index)=>flight.returns.map(r=>({group,index,power:flight.power,...r}))))
  const failures=rows.flatMap(r=>{
    const errors:string[]=[],first=r.trace.find(t=>t.event==='entry'),hit=r.trace.find(t=>t.event.startsWith('feedback:')),
      handoff=r.trace.find(t=>t.state==='HANDOFF_CONFIRMED'),timed=r.trace.find(t=>t.state==='TIMED_PROTECTION')
    if(r.trace[0]?.event!=='reviveAccepted'||!first||!hit||!handoff||!timed)errors.push('链路缺失')
    if(first&&hit&&handoff&&timed&&(hit.time<first.time||handoff.time<first.time||timed.time<handoff.time||r.trace.some((t,i)=>i>0&&t.time<r.trace[i-1].time)))errors.push('链路时序')
    if(first&&Math.abs(r.deadline-first.time-15)>1e-7)errors.push('绝对期限')
    if(handoff&&(handoff.time>r.deadline||Math.abs(r.endSave-Math.min(handoff.time+6,r.deadline))>1e-7||Math.abs(r.endPost-Math.min(handoff.time+8,r.deadline))>1e-7))errors.push('交接保护期限')
    if(!r.trace.some(t=>t.event==='drain'&&t.time>=(handoff?.time??Infinity)))errors.push('交接后漏球缺失')
    if(r.retries>1||r.state==='DEVICE_FAULT'||r.handoff===null)errors.push('重试/交接故障')
    if(r.trace.some(t=>t.ballId!==r.ballId))errors.push('球身份变化')
    return errors.length?[{group:r.group,index:r.index,id:r.id,errors}]:[]
  })
  return {samples:rows.length,withFeedback:rows.filter(r=>r.engagements>0).length,withHandoff:rows.filter(r=>r.handoff!==null).length,
    retries:rows.reduce((n,r)=>n+r.retries,0),failures,rows}
}
