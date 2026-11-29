import {describe,expect,it} from 'vitest'
import {closest,sweepArc,sweepCapsule,sweepCircle} from './collision'
import {batPose,Pinball,STEP,RETURN_RATE} from './physics'
import type {Ball,Contact} from './physics'
import {ARCS,BAT,BATS,BUMPERS,CORE,GRAVITY_POST,LANES,LANE_LINE,LOWER,LOWER_CENTER,PLUNGER,POSTS,RADIUS,RAILS,RAMP_END,RAMP_MOUTH,SCOOP,TARGETS,targetFace,rampAt} from './table'

export const run=(g:Pinball,s:number)=>{for(let i=0;i<Math.round(s/STEP);i++)g.step()}
export function place(g:Pinball,x:number,y:number,vx=0,vy=0):Ball{
  g.start();return Object.assign(g.balls[0],{x,y,vx,vy,z:0,mode:'play' as const,cooldown:0,t:0,idle:0,cradle:0})
}
export function ledger(g:Pinball){
  expect(g.ballBudget).toBeLessThanOrEqual(g.rules.multiball?3:1)
  if(!g.rules.over)expect(g.ballBudget).toBeGreaterThanOrEqual(1)
}
describe('连续碰撞与黄金挡板',()=>{
  it('高速线段、端帽、圆周、圆弧连续碰撞',()=>{
    expect(sweepCapsule(0,2,0,-50,{x:-1,y:0},{x:1,y:0},.5)).toMatchObject({t:.03,nx:-0,ny:1})
    expect(sweepCapsule(1.4,3,0,-50,{x:-1,y:0},{x:1,y:0},.5)?.t).toBeCloseTo(.054)
    expect(sweepCircle(-10,0,30,0,0,0,1)).toMatchObject({t:.3,nx:-1,ny:0})
    const a=ARCS[1],h=sweepArc(a.x+.25,a.y+.25,20,20,a,.32)
    expect(h?.nx).toBeCloseTo(-Math.SQRT1_2);expect(h?.ny).toBeCloseTo(-Math.SQRT1_2)
  })
  it('黄金中缝与水平瞬时净缝均大于球径',()=>{
    const gap=(angle:number)=>batPose(1,angle).b.x-batPose(0,angle).b.x-2*BAT.radius
    expect(gap(BAT.rest)/(2*RADIUS)).toBeCloseTo(1.73,2)
    expect(gap(0)/(2*RADIUS)).toBeCloseTo(1.053,2)
  })
  it('根部、中段、甜区出射递增且相邻至少 4.5 u/s',()=>{
    const speeds=[.25,.55,.80].map(t=>{
      const g=new Pinball(),angle=BAT.rest,{a,b,dir}=batPose(0,angle),d=RADIUS+BAT.radius+.025
      const ball=place(g,a.x+(b.x-a.x)*t-dir*Math.sin(angle)*d,a.y+(b.y-a.y)*t+Math.cos(angle)*d,0,-8)
      g.flip(0,true)
      // Measure the first outgoing collision, before subsequent air drag.
      for(let i=0;i<20&&ball.vy<0;i++)g.step()
      expect(ball.vy).toBeGreaterThan(0)
      return Math.hypot(ball.vx,ball.vy)
    })
    expect(speeds[1]-speeds[0]).toBeGreaterThanOrEqual(4.5)
    expect(speeds[2]-speeds[1]).toBeGreaterThanOrEqual(4.5)
    expect(speeds[2]).toBeLessThanOrEqual(27.5)
  })
  it('根部长按 0.35 秒稳停，松手后恢复下落',()=>{
    const g=new Pinball(),b=place(g,BATS[0].x+.19,BAT.y+.65,0,-6)
    g.bats[0].angle=BAT.up;g.flip(0,true);run(g,.35)
    expect(b.cradle).toBeGreaterThan(.03);expect(Math.hypot(b.vx,b.vy)).toBeLessThan(.1)
    g.flip(0,false);run(g,.25);expect(b.cradle).toBe(0);expect(b.vy).toBeLessThan(0)
  })
  it('抬起中央柱拦住中漏球，未升起时真实漏出',()=>{
    for(const raised of [false,true]){
      const g=new Pinball();g.rules.reviveCharges=0
      if(raised)g.rules.post=12
      const b=place(g,LOWER_CENTER,2.3,0,-8);run(g,.3)
      if(raised){expect(g.rules.ball).toBe(1);expect(b.y).toBeGreaterThan(2)}else expect(g.rules.ball).toBe(2)
    }
  })
  it('防漏柱受压延迟升起；装甲复位只在三面净空后执行',()=>{
    const g=new Pinball();place(g,GRAVITY_POST.x,GRAVITY_POST.y)
    g.rules.postRequested=12;g.step();expect(g.rules.postActive).toBe(false)
    place(g,-3,8);g.step();expect(g.rules.postActive).toBe(true)
    g.rules.targets.fill(true,0,3);g.rules.targetReset=.001
    place(g,TARGETS[0].x,TARGETS[0].y);g.step();expect(g.rules.targets[0]).toBe(true)
    place(g,-3,8);g.step();expect(g.rules.targets.slice(0,3)).toEqual([false,false,false])
  })
})
describe('可见机关与入场',()=>{
  it.each([[.2,2],[.5,1],[1,0]])('功率 %s 对应滚道 %s，越线才启动保护',(power,lane)=>{
    const g=new Pinball();g.rules.skillLane=lane;g.plunger(true);g.charge=power;g.plunger(false)
    let entered=false
    for(let i=0;i<3000;i++){
      g.step();ledger(g)
      if(g.launchProtection)expect(g.rules.save).toBe(0)
      if(!g.launchProtection&&g.rules.lanes[lane]){entered=true;break}
    }
    expect(entered).toBe(true);expect(g.balls[0].y).toBeLessThanOrEqual(LANE_LINE)
    expect(g.balls[0].x).toBeCloseTo(LANES[lane],2)
    expect(g.rules.events.some(e=>e.cue==='skill')).toBe(true)
  })
  it('轻拉回到弹簧，重新发射不生成第二颗球',()=>{
    const g=new Pinball();g.plunger(true);g.charge=0;g.plunger(false);run(g,6)
    expect(g.balls[0].mode).toBe('ready');expect(g.balls[0].y).toBe(PLUNGER.y);ledger(g)
  })
  it('斜坡全程贴左翼，出轨 5.5～6.5 u/s 且回到左内道',()=>{
    for(let i=0;i<=1000;i++){
      const p=rampAt(i/1000);expect(p.x).toBeGreaterThanOrEqual(-5.28);expect(p.x).toBeLessThanOrEqual(-2.15)
    }
    const g=new Pinball(),b=place(g,RAMP_MOUTH.x,RAMP_MOUTH.y-.05,0,12)
    run(g,.02);expect(b.mode).toBe('ramp')
    for(let i=0;i<3000&&b.mode==='ramp';i++)g.step()
    expect(b.x).toBe(RAMP_END.x);expect(b.y).toBe(RAMP_END.y)
    expect(Math.hypot(b.vx,b.vy)).toBeGreaterThanOrEqual(5.5);expect(Math.hypot(b.vx,b.vy)).toBeLessThanOrEqual(6.5)
    expect(g.rules.kickbacks).toEqual([true,true])
  })
  it('单一跃迁井蓄能后连续返场、不增球',()=>{
    const g=new Pinball(),b=place(g,SCOOP.x,SCOOP.y)
    g.step();expect(b.mode).toBe('scoop');run(g,.29);expect(b.z).toBeLessThan(0)
    for(let i=0;i<1100&&b.mode==='scoop';i++){const x=b.x,y=b.y;g.step();expect(Math.hypot(b.x-x,b.y-y)).toBeLessThan(.04);ledger(g)}
    expect(b.mode).toBe('play');expect(Math.hypot(b.x-SCOOP.x,b.y-SCOOP.y)).toBeGreaterThan(SCOOP.r+RADIUS)
    expect(b.vx).toBe(2.8);expect(b.vy).toBeLessThan(-5.8)
    run(g,.1);expect(b.x).toBeGreaterThan(SCOOP.x);expect(b.y).toBeLessThan(SCOOP.y)
  })
  it.each(BUMPERS)('缓冲器 $x / $y 真实弹射且不超过 15',p=>{
    const g=new Pinball(),b=place(g,p.x,p.y-p.r-RADIUS-.03,0,7)
    for(let i=0;i<20&&!g.rules.events.some(e=>e.cue==='bumper');i++)g.step()
    expect(b.vy).toBeLessThan(0);expect(Math.hypot(b.vx,b.vy)).toBeLessThanOrEqual(15)
    expect(g.rules.events.some(e=>e.cue==='bumper')).toBe(true)
  })
  it('橡胶柱无主动补能，核心真实受击有冷却且不直塞中缝',()=>{
    const g=new Pinball(),p=POSTS[0],b=place(g,p.x,p.y-p.r-RADIUS-.01,0,8)
    run(g,.005);expect(Math.hypot(b.vx,b.vy)).toBeLessThan(8)
    g.rules.targets.fill(true,0,3);place(g,CORE.x,CORE.y-CORE.r-RADIUS-.03,0,8)
    run(g,.01);expect(g.rules.coreHits).toBe(1);expect(Math.abs(b.vx)).toBeGreaterThan(.5)
    expect(Math.hypot(b.vx,b.vy)).toBeLessThanOrEqual(13.5)
  })
  it('侧盾三靶连续立面无齿槽，主体不侵占中场',()=>{
    for(let i=3;i<5;i++){
      const a=targetFace(TARGETS[i]).b,b=targetFace(TARGETS[i+1]).a
      expect(a.x).toBeCloseTo(b.x);expect(a.y).toBeCloseTo(b.y)
    }
    for(const t of TARGETS.filter(t=>t.kind!=='island'))expect(t.y>=11.2||t.x>3.9).toBe(true)
    expect(CORE.y-CORE.r).toBeGreaterThan(11.2)
  })
})

describe('保留的长期安全与机构回归',()=>{
  it('60,000 个连续子步保持球数、有限值和真实边界',()=>{
    const g=new Pinball();g.plunger(true);g.charge=.85;g.plunger(false)
    for(let i=0;i<60000;i++){
      if(g.balls.some(b=>b.mode==='ready')){g.plunger(true);g.charge=.55;g.plunger(false)}
      g.flip(0,i%360<90);g.flip(1,i%414<100);g.step()
      ledger(g)
      for(const b of g.balls){expect([b.x,b.y,b.vx,b.vy].every(Number.isFinite)).toBe(true);expect(Math.abs(b.x)).toBeLessThan(5.98);expect(b.y).toBeLessThan(20)}
      g.rules.events.length=0
    }
    expect(g.boundaryRecoveries).toBe(0)
  },90000)
  it('从可玩区撞向侧盾背板与迷你轴座，连续碰撞封住背后窄缝',()=>{
    for(const [x,y] of [[3.55,9.80],[3.45,10.47],[4.0,11.8]]){
      const g=new Pinball(),b=place(g,x,y,7,-1)
      g.rules.reviveCharges=0;run(g,6)
      expect(g.idleKicks,`${x},${y}`).toBe(0)
      expect(Math.hypot(b.x-x,b.y-y)).toBeGreaterThan(.6)
    }
  })
  it('三片装甲接缝慢落不会靠防卡踢出，破甲之后无残留碰撞面',()=>{
    for(const x of [-1.35,-.94,-.55,-.14,.25]){
      const g=new Pinball(),b=place(g,x,12.6,0,-1)
      run(g,5);expect(g.idleKicks,`装甲 x=${x}`).toBe(0)
      expect(Math.hypot(b.x-x,b.y-12.6)).toBeGreaterThan(.5)
    }
    const g=new Pinball();g.rules.targets.fill(true,0,3)
    const b=place(g,TARGETS[0].x,TARGETS[0].y-.3,0,7);run(g,.1)
    expect(b.y).toBeGreaterThan(TARGETS[0].y);expect(g.rules.events.some(e=>e.cue==='armor')).toBe(false)
  })
})

it('擦边接触和 Tilt 不会触发弹射三角线圈或持续轻托举',()=>{
  const index=RAILS.findIndex(r=>r.kind==='sling')
  for(const tilted of [false,true]){
    const g=new Pinball(),b=place(g,-2.8,5.7,-.2,-.2)
    if(tilted)g.rules.tilt=1
    const before=Math.hypot(b.vx,b.vy)
    const engine=g as unknown as {respond:(b:Ball,h:Contact)=>void}
    engine.respond(b,{type:'rail',i:index,t:0,depth:0,nx:.9238795325,ny:.3826834324})
    expect(Math.hypot(b.vx,b.vy)).toBeLessThanOrEqual(before)
    expect(g.rules.events.some(e=>e.cue==='sling')).toBe(false)
  }
})
it('已升起的中央柱遇慢球也会完整弹出，顶部不形成静止盆地',()=>{
  const g=new Pinball();g.rules.post=12
  const b=place(g,GRAVITY_POST.x,GRAVITY_POST.y+GRAVITY_POST.r+RADIUS+.01,0,-.1)
  run(g,.1);expect(b.vy).toBeGreaterThan(4)
  run(g,3);expect(g.idleKicks).toBe(0)
})
it('内道末端在全挡板行程上方保留球径净空，慢球能自然滚入击球区',()=>{
  for(const side of [0,1] as const){
    const guide=LOWER[side].guides[1]
    expect(guide).toBeDefined()
    for(let k=0;k<=100;k++){
      const pose=batPose(side,BAT.rest+(BAT.up-BAT.rest)*k/100)
      const p=closest(guide.b.x,guide.b.y,pose.a.x,pose.a.y,pose.b.x,pose.b.y)
      expect(Math.hypot(guide.b.x-p.x,guide.b.y-p.y)-guide.r-BAT.radius).toBeGreaterThan(2*RADIUS)
    }
    const g=new Pinball(),b=place(g,LOWER_CENTER+(side===0?-3.51:3.51),6.2,0,-3.6)
    let touched=false
    for(let i=0;i<1800;i++){
      g.step()
      const pose=batPose(side,BAT.rest),p=closest(b.x,b.y,pose.a.x,pose.a.y,pose.b.x,pose.b.y)
      if(p.t>.25&&p.t<.94&&Math.hypot(b.x-p.x,b.y-p.y)<.5)touched=true
    }
    expect(touched).toBe(true);expect(g.idleKicks).toBe(0)
  }
})

it('挡板回落同样经过 0.48 柔性传动，不成为向下电磁炮',()=>{
  const g=new Pinball(),angle=.3,t=.8,{a,b:tip}=batPose(0,angle),d=RADIUS+BAT.radius
  const b=place(g,a.x+(tip.x-a.x)*t+Math.sin(angle)*d,a.y+(tip.y-a.y)*t-Math.cos(angle)*d,0,8)
  g.bats[0].angle=angle;g.bats[0].omega=-RETURN_RATE
  const engine=g as unknown as {respond:(b:Ball,h:Contact)=>void}
  engine.respond(b,{type:'bat',i:0,t:0,depth:0,nx:Math.sin(angle),ny:-Math.cos(angle)})
  expect(b.vy).toBeLessThan(0);expect(Math.hypot(b.vx,b.vy)).toBeLessThan(17)
})


it('右上迷你挡板甜区横切，经实体岛端帽反弹后可入斜坡',()=>{
  const g=new Pinball(),angle=-.99,t=.945,{a,b:tip,dir}=batPose(2,angle),d=RADIUS+BATS[2].radius+.025
  const b=place(g,a.x+(tip.x-a.x)*t-dir*Math.sin(angle)*d,a.y+(tip.y-a.y)*t+Math.cos(angle)*d,-8,-5.8)
  g.bats[2].angle=angle;g.flip(1,true)
  for(let k=0;k<900&&b.mode==='play';k++)g.step()
  expect(b.mode).toBe('ramp');expect(g.rules.events.map(e=>e.cue)).toEqual(['flip','star','rubber'])
})


it('左翼斜坡末段越过导轨后落地，球体和出轨位置均有净空',()=>{
  for(const rail of LOWER[0].guides){
    const end=closest(RAMP_END.x,RAMP_END.y,rail.a.x,rail.a.y,rail.b.x,rail.b.y)
    expect(Math.hypot(RAMP_END.x-end.x,RAMP_END.y-end.y)-rail.r-RADIUS).toBeGreaterThan(.01)
    for(let i=0;i<=1000;i++){
      const p=rampAt(i/1000),q=closest(p.x,p.y,rail.a.x,rail.a.y,rail.b.x,rail.b.y)
      const horizontal=Math.hypot(p.x-q.x,p.y-q.y),height=p.z+RADIUS+.026
      for(const [z,r] of [[.30,Math.max(.056,rail.r*.62)],[.08,rail.r*.86]]){
        expect(Math.hypot(horizontal,height-z)-r-RADIUS,`t=${i/1000}`).toBeGreaterThan(.01)
      }
    }
  }
})

it('右主挡板甜区直射左翼斜坡，途中无需借其他机关反弹',()=>{
  const g=new Pinball(),angle=BAT.rest,t=.73,{a,b:tip,dir}=batPose(1,angle),d=RADIUS+BAT.radius+.025
  const b=place(g,a.x+(tip.x-a.x)*t-dir*Math.sin(angle)*d,a.y+(tip.y-a.y)*t+Math.cos(angle)*d,0,-8)
  g.bats[1].angle=angle;g.flip(1,true)
  for(let i=0;i<900&&b.mode==='play';i++)g.step()
  expect(b.mode).toBe('ramp');expect(g.rules.events.filter(e=>e.cue!=='star').map(e=>e.cue)).toEqual(['flip'])
})
it('低速沿主挡板自然滚动不误判卡球，防卡计时要求位置也持续停滞',()=>{
  const g=new Pinball(),b=g.balls[0]
  Object.assign(b,{mode:'play',x:1.733,y:2.848,vx:-.24,vy:-.22})
  g.rules.save=g.rules.post=g.rules.postRequested=g.rules.reviveCharges=0;g.rules.kickbacks.fill(false)
  for(let i=0;i<4/STEP;i++)g.step()
  expect(g.idleKicks).toBe(0)
})
