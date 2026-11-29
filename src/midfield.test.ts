import {it,expect} from 'vitest'
import {Rules} from './rules'
import {Pinball,STEP} from './physics'
import {SATELLITES,STARS,STAR_RADIUS,LEFT_SPINNER,LEFT_ORBIT,ISLAND,TARGETS,RADIUS,RAMP_MOUTH} from './table'
const step=(g:Pinball,n:number)=>{for(let i=0;i<n;i++)g.step()}
it('高频中场只给分、倍率与续窗，不经旧调用链送柱或复活',()=>{
  const r=new Rules();r.reviveCharges=0;r.revivesUsed=1;r.stage=2;r.stageTime=30
  for(let i=0;i<100;i++)for(const kind of ['satellite','star','leftSpinner'] as const)r.hit(kind,0,0,i%5)
  expect(r.score).toBeGreaterThan(0);expect(r.meteorPool).toBeGreaterThan(0)
  expect(r.comboWindow).toBe(12);expect(r.combo).toBe(0);expect(r.multiplier).toBeGreaterThan(0)
  expect([r.bumperHits,r.postRequested,r.reviveEnergy,r.reviveCharges]).toEqual([0,0,0,0])
})
it('左岛双靶奖励只存在一份，12 秒内下一次斜坡基础得分翻倍，用即耗',()=>{
  const r=new Rules(),normal=new Rules()
  const hit=()=>{for(let i=6;i<8;i++){r.tick(.2);r.hit('target',0,0,i)}}
  hit();expect(r.rampBoost).toBe(12);r.tick(3);hit();expect(r.rampBoost).toBeCloseTo(8.6)
  const before=r.score;r.hit('ramp',0,0);normal.hit('ramp',0,0)
  expect(r.score-before).toBe(normal.score*2);expect(r.rampBoost).toBe(0)
  hit();r.tick(12);expect(r.rampBoost).toBe(0)
})
it('五颗星标真实半径 .34，离开外圈重武装，不靠隐藏扩圈',()=>{
  expect(STARS).toHaveLength(5);expect(STAR_RADIUS).toBe(.34)
  const g=new Pinball(),b=g.balls[0],p=STARS[2]
  Object.assign(b,{mode:'play',x:p.x,y:p.y,vx:0,vy:0});step(g,10)
  expect(g.rules.events.filter(e=>e.cue==='star')).toHaveLength(1)
  Object.assign(b,{x:p.x+.8,y:p.y});g.step()
  Object.assign(b,{x:p.x,y:p.y});g.step()
  expect(g.rules.events.filter(e=>e.cue==='star')).toHaveLength(2)
})
it.each(SATELLITES)('卫星 $x/$y 有真实反馈且出射上限 12',p=>{
  const g=new Pinball(),b=g.balls[0]
  Object.assign(b,{mode:'play',x:p.x,y:p.y-p.r-RADIUS-.001,vx:0,vy:18});g.step()
  expect(Math.hypot(b.vx,b.vy)).toBeLessThanOrEqual(12)
  expect(g.rules.events.some(e=>e.cue==='satellite')).toBe(true);expect(g.rules.bumperHits).toBe(0)
})
it('左环约束球亲自拨动低位旋片，惯性余转不重复计分',()=>{
  const g=new Pinball(),b=g.balls[0]
  Object.assign(b,{mode:'play',x:LEFT_ORBIT.mouthX,y:LEFT_ORBIT.y-.01,vx:0,vy:15})
  for(let i=0;i<600&&!g.rules.events.some(e=>e.cue==='leftSpinner');i++)g.step()
  expect(b.mode).toBe('leftOrbit');expect(b.y).toBeGreaterThanOrEqual(LEFT_SPINNER.y)
  expect(g.rules.events.filter(e=>e.cue==='leftSpinner')).toHaveLength(1)
  step(g,50);expect(g.rules.events.filter(e=>e.cue==='leftSpinner')).toHaveLength(1)
})
it('岛轮廓六点闭合凸，齐平靶的上下端点没有背后窄缝',()=>{
  expect(ISLAND).toHaveLength(6)
  const turns=ISLAND.map((a,i)=>{const b=ISLAND[(i+1)%6],c=ISLAND[(i+2)%6];return (b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0])})
  expect(turns.every(n=>n<0)).toBe(true)
  expect(TARGETS.slice(6).map(t=>[t.x,t.y,t.half])).toEqual([[-3.55,8.65,.3],[-3.55,9.30,.3]])
})
it('弱球进斜坡后按势能回退并释放独占，未完成斜坡不授奖',()=>{
  const g=new Pinball(),b=g.balls[0]
  Object.assign(b,{mode:'play',x:RAMP_MOUTH.x,y:RAMP_MOUTH.y-.001,vx:0,vy:6.2});g.step()
  expect(b.mode).toBe('ramp')
  for(let i=0;i<4/STEP&&b.mode==='ramp';i++)g.step()
  expect(b.mode).toBe('play');expect(b.vy).toBeLessThan(0);expect(g.director.owner('ramp')).toBeUndefined()
  expect(g.rules.events.some(e=>e.cue==='ramp')).toBe(false)
})
it('岛靶按实体法向反弹，不继承旧星核向安全点暗转的响应',()=>{
  const g=new Pinball(),b=g.balls[0]
  Object.assign(b,{mode:'play',x:-3.28,y:8.65,vx:-8,vy:-9})
  g['respond'](b,{type:'target',i:6,nx:1,ny:0,t:0,depth:0})
  expect(b.vx).toBeCloseTo(3.52);expect(b.vy).toBe(-9)
})
it('卫星冠部实体斜面打破正上方径向入射的垂直永动回弹',()=>{
  const g=new Pinball(),b=g.balls[0],p=SATELLITES[0]
  Object.assign(b,{mode:'play',x:p.x,y:p.y+p.r+RADIUS+.035,vx:0,vy:-10})
  g.rules.reviveCharges=g.rules.post=g.rules.postRequested=g.rules.save=0;g.rules.kickbacks.fill(false)
  let upper=0,max=0
  for(let i=0;i<25/STEP&&g.rules.ball===1;i++){
    g.step();g.rules.post=g.rules.postRequested=g.rules.save=0;g.rules.kickbacks.fill(false)
    upper=b.y>6.5?upper+STEP:0;max=Math.max(max,upper)
  }
  expect(max).toBeLessThan(20);expect(g.idleKicks).toBe(0);expect(g.boundaryRecoveries).toBe(0)
})
