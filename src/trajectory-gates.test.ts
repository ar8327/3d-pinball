import {beforeAll,describe,expect,it} from 'vitest'
import {auditFailures,runAudit} from './trajectory-audit'

describe('v5 完整球路与节奏门禁',()=>{
  let result:ReturnType<typeof runAudit>
  beforeAll(()=>{result=runAudit()},900000)
  it('100 档纯几何、50 局主动、100 局放手、50 局完整三球全部达标',()=>{
    expect(auditFailures(result),JSON.stringify({scan:result.scan,active:result.active,handsOff:result.handsOff,full:result.full},null,2)).toEqual([])
  })
  it('独立统计真实耗球、复活与战役推进',()=>{
    expect(result.active.medianTime).toBeGreaterThanOrEqual(45)
    expect(result.active.medianTime).toBeLessThanOrEqual(95)
    expect(result.active.effectiveStrokeMedian).toBeGreaterThanOrEqual(12)
    expect(result.handsOff.deaths).toBe(100)
    expect(result.full.deaths).toBe(50)
    expect(result.full.revives/50).toBeGreaterThanOrEqual(1)
    expect(result.full.campaignAdvances/50).toBeGreaterThanOrEqual(1)
  })
})
