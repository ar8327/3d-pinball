import { expect, it } from 'vitest'
import { TRACKS } from './music'

it.each(TRACKS)('$name 的和弦、贝斯和主旋律在常规及多球模式都保持调内',({scale,bars})=>{
  expect(bars).toHaveLength(4)
  for(const {root,chord,lead} of bars){
    expect(lead.length).toBeGreaterThan(2)
    const normal=[root,root+7,root+12,...chord,...chord.map(n=>n+24),...lead.map(([,midi])=>midi)]
    const hot=[...normal,...chord.flatMap(n=>[n+24,Math.min(100,n+36)]),...lead.map(([,midi])=>midi+12)]
    for(const note of hot)expect(scale as readonly number[]).toContain(note%12)
    expect(lead.every(([tick,,duration],i)=>tick>=0&&tick+duration<=(lead[i+1]?.[0]??16))).toBe(true)
  }
})
