import { expect, it } from 'vitest'
import { TRACKS } from './music'

it('两首配乐的贝斯、和弦和四小节主旋律留在各自的调内',()=>{
  for(const {scale,bars} of TRACKS) {
    expect(bars).toHaveLength(4)
    for(const {root,chord,lead} of bars) {
      expect(lead.length).toBeGreaterThan(2)
      expect([root,root+7,...chord,...lead.map(([,midi])=>midi)].every(midi=>(scale as readonly number[]).includes(midi%12))).toBe(true)
      expect(lead.every(([tick,,duration])=>tick>=0&&tick+duration<=16)).toBe(true)
    }
  }
})
