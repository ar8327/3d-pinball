import {describe,it,expect} from 'vitest'
import {BallDirector} from './ball-director'
import {Pinball,STEP,MAX_SPEED} from './physics'
import {PLUNGER,SHOOTER_GATE,LANE_LINE,LANES,BUMPERS,RADIUS,SCOOP,CORE,OUTLANE_LINE,rampAt} from './table'
const run=(g:Pinball,seconds:number)=>{for(let i=0;i<Math.ceil(seconds/STEP);i++)g.step()}
const free=(g:Pinball)=>{g.start();const b=g.balls[0];Object.assign(b,{mode:'play',x:0,y:8,vx:0,vy:0});return b}

describe('固定三球与唯一发球道',()=>{
  it('稳定身份贯穿漏球、复活、结算、重开；epoch 隔绝旧预约',()=>{
    const g=new Pinball(),objects=[...g.director.inventory],epoch=g.director.epoch
    free(g);Object.assign(g.balls[0],{y:.4});g.step()
    expect(g.rules.totalRevives).toBe(1);expect(g.ballBudget).toBe(1)
    expect(g.director.queue[0].reason).toBe('revive')
    run(g,4);expect(g.launches).toBe(1)
    g.reset();expect(g.director.epoch).toBe(epoch+1);expect(g.director.queue).toHaveLength(0)
    for(let i=0;i<3;i++){expect(g.director.inventory[i]).toBe(objects[i]);expect(objects[i].id).toBe(i)}
    expect(g.balls).toHaveLength(1);expect(g.balls[0].mode).toBe('ready')
  })
  it('倒数预装至 SEATED，归零同子步复核击发；第三球等待前球尾出通道',()=>{
    const g=new Pinball();free(g);g.rules.startMultiball()
    run(g,.8);expect(g.director.lane).toBe('SEATED');expect(g.launches).toBe(0)
    const seated=g.director.current!.ballId
    while(g.rules.countdown>STEP)g.step()
    expect(g.launches).toBe(0)
    while(g.rules.countdown>0)g.step()
    expect(g.launches).toBe(1);expect(g.director.inventory[seated].mode).toBe('shooter')
    expect(g.rules.save).toBe(0);expect(g.rules.post).toBe(8)
    for(let i=0;i<1200;i++){
      g.step();expect(g.balls.filter(b=>b.mode==='shooter'||b.mode==='orbit').length).toBeLessThanOrEqual(1)
      expect(g.director.inventory).toHaveLength(3)
    }
    run(g,4);expect(g.launches).toBeGreaterThanOrEqual(2)
    const fires=g.director.log.filter(e=>e.event==='FIRING')
    expect(fires[1].time-fires[0].time).toBeGreaterThan(.65)
  })
  it('预装后出口被占则归零不点火，净空稳定后才启动',()=>{
    const g=new Pinball(),b=free(g);g.rules.startMultiball();run(g,.8)
    Object.assign(b,{x:LANES[0],y:19.0,vx:0,vy:0,mode:'play'})
    // Keep the obstacle at the exit while exercising the director, without advancing its physics.
    const d=g.director;d.current!.notBefore=0
    for(let i=0;i<300;i++)d.tick(STEP,1+i*STEP,()=>{throw Error('occupied firing')})
    expect(d.lane).toBe('SEATED');b.y=17.5
    let fired=0
    for(let i=0;i<100;i++)d.tick(STEP,2+i*STEP,()=>fired++)
    expect(fired).toBe(1)
  })
  it('止回门球压扫掠区时不关门；排空连续 .10s 后才释放',()=>{
    const d=new BallDirector(),b=d.inventory[0]
    b.mode='play';Object.assign(b,{x:SHOOTER_GATE.a.x+.25,y:SHOOTER_GATE.a.y})
    d.gate='CLOSING';d.gateAngle=1.0
    d.tick(.1,1,()=>{});expect(d.gateAngle).toBe(1)
    b.x=0;b.y=8;d.tick(.1,1.1,()=>{});expect(d.gate).toBe('CLOSED')
  })
  it('VERIFY_EMPTY 单独计满 .10s，原服务球折返会重新计时',()=>{
    const d=new BallDirector(),b=d.inventory[0]
    let time=0
    const tick=()=>d.tick(STEP,time+=STEP,()=>{})
    Object.assign(b,{mode:'play',x:0,y:8})
    tick();expect(d.lane).toBe('CLEARING_EXIT')
    tick();expect(d.lane).toBe('VERIFY_EMPTY')
    for(let i=0;i<59;i++)tick()
    expect(d.lane).toBe('VERIFY_EMPTY')
    b.y=19;tick();b.y=8
    for(let i=0;i<59;i++)tick()
    expect(d.lane).toBe('VERIFY_EMPTY')
    tick();expect(d.lane).toBe('EMPTY')
  })
  it('增援球回滚只重新落座，不改全局计时器',()=>{
    const g=new Pinball();free(g);g.rules.startMultiball()
    run(g,1.21)
    expect(g.director.current?.reason).toBe('reinforcement')
    const b=g.director.inventory[g.director.current!.ballId]
    expect(b.mode).toBe('shooter')
    Object.assign(b,{y:PLUNGER.y+.001,vy:-2})
    const before=g.rules.save=2 // Probe rollback independently of the reward that set the timer.
    g.step()
    expect(b.mode).toBe('ready');expect(g.rules.save).toBe(before-STEP)
  })
  it('倒数中漏球可开齐三球；部署后逐颗漏球只减不补，即使中途关闭多球',()=>{
    const g=new Pinball(),ball=free(g);g.rules.startMultiball();run(g,.3)
    Object.assign(ball,{x:0,y:.4});g.step();expect(g.ballBudget).toBe(3)
    expect(g.director.queue.some(s=>s.ballId===ball.id&&s.reason==='save')).toBe(true)
    for(let i=0;i<6000&&g.balls.filter(b=>b.mode==='play').length<3;i++)g.step()
    expect(g.balls.filter(b=>b.mode==='play')).toHaveLength(3);expect(g.rules.save).toBe(0)
    g.rules.multiballEnabled=false
    for(const remaining of [2,1]){
      Object.assign(g.balls[0],{mode:'play',x:0,y:.4});g.step()
      expect(g.ballBudget).toBe(remaining);expect(g.pendingSpawns).toBe(0)
      expect(g.rules.multiball).toBe(remaining>1)
      g.rules.startMultiball();g.step();expect(g.ballBudget).toBe(remaining)
    }
    expect(g.rules.ball).toBe(1);expect(g.rules.totalRevives).toBe(0)
  })
  it('重叠终极战只升级防线；三球同帧全漏仅结算一次',()=>{
    const g=new Pinball();free(g);g.rules.startMultiball();
    for(let i=0;i<6000&&g.balls.filter(b=>b.mode==='play').length<3;i++)g.step()
    expect(g.balls.filter(b=>b.mode==='play')).toHaveLength(3)
    g.rules.stage=3;g.rules.progress=2;g.rules.hit('ramp',0,0);g.step()
    expect(Math.max(g.rules.post,g.rules.postRequested)).toBe(12);expect(g.rules.kickbacks).toEqual([true,true])
    expect(g.rules.totalMultiballs).toBe(1);expect(g.rules.save).toBe(0)
    g.director.inventory.forEach((b,i)=>Object.assign(b,{mode:'play',x:i-1,y:.4,vx:0,vy:0}))
    g.step();expect(g.ballBudget).toBe(1);expect(g.pendingSpawns).toBe(1)
    expect(g.rules.multiball).toBe(false);expect(g.rules.onExtraBall).toBe(true)
    expect(g.director.queue[0].reason).toBe('normal')
  })
  it('Tilt 归还已装未发球并取消队列，绝不减少在场球身份',()=>{
    const g=new Pinball(),b=free(g);g.rules.startMultiball();run(g,.8)
    b.mode='play';for(let i=0;i<4;i++)g.nudge();g.step()
    expect(g.pendingSpawns).toBe(0);expect(g.ballBudget).toBe(1);expect(g.balls[0]).toBe(b)
    b.y=.4;g.step();expect(g.rules.ball).toBe(2);expect(g.ballBudget).toBe(1)
    run(g,.01);expect(g.rules.coreHits).toBe(0)
    for(let i=0;i<3;i++)g.rules.hit('target',0,0,i)
    for(let i=0;i<4;i++){g.rules.hit('core',CORE.x,CORE.y);g.rules.tick(.45,false)}
    expect(g.rules.multiball).toBe(true);expect(g.rules.countdown).toBe(1.2)
  })
})

describe('设备独占与独立接触反馈',()=>{
  it('滚道后 0.05 秒内不同缓冲器命中全部计分并发出声光事件',()=>{
    const g=new Pinball(),b=free(g)
    Object.assign(b,{x:LANES[1],y:LANE_LINE+.001,vx:0,vy:-8});g.step()
    expect(g.rules.events.some(e=>e.cue==='lane'||e.cue==='skill')).toBe(true)
    const score=g.rules.score
    for(const p of BUMPERS){
      Object.assign(b,{x:p.x,y:p.y-p.r-RADIUS-.001,vx:0,vy:8});g.step()
    }
    expect(g.time).toBeLessThan(.05);expect(g.rules.score).toBeGreaterThan(score)
    expect(g.rules.events.filter(e=>e.cue==='bumper')).toHaveLength(3)
    // Separation rearms the first bumper, without waiting on another device's timer.
    Object.assign(b,{x:0,y:8});g.step()
    const p=BUMPERS[0];Object.assign(b,{x:p.x,y:p.y-p.r-RADIUS-.001,vx:0,vy:8});g.step()
    expect(g.rules.events.filter(e=>e.cue==='bumper')).toHaveLength(4)
  })
  it('两球趋向捕球井，忙井实体偏转第二球，弹射全程只返还原球',()=>{
    const g=new Pinball(),a=free(g),b=g.director.inventory[1];g.rules.multiball=true
    Object.assign(a,{x:SCOOP.x,y:SCOOP.y})
    Object.assign(b,{mode:'play',x:SCOOP.x+.7,y:SCOOP.y,vx:-8,vy:0});g.step()
    let closest=Infinity
    for(let i=0;i<600;i++){
      g.step();closest=Math.min(closest,Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z))
      expect(g.balls.filter(b=>b.mode==='scoop').length).toBeLessThanOrEqual(1)
    }
    expect(closest).toBeGreaterThanOrEqual(2*RADIUS)
    expect(g.rules.events.filter(e=>e.cue==='scoop')).toHaveLength(1)
    expect(g.director.inventory[a.id]).toBe(a)
  })
  it('发射弧和自由球相遇也进行连续球碰撞，不按 mode 豁免',()=>{
    const g=new Pinball(),a=free(g),b=g.director.inventory[1];g.rules.multiball=true
    Object.assign(a,{x:0,y:18.8,vx:8,vy:0,mode:'orbit',t:.9,pathSpeed:8})
    Object.assign(b,{x:.3,y:18.8,vx:-8,vy:0,mode:'play'})
    const engine=g as unknown as {pairs:(p:Map<number,{x:number;y:number;z:number}>)=>void}
    engine.pairs(new Map([a,b].map(b=>[b.id,{x:b.x,y:b.y,z:0}])))
    expect(Math.hypot(a.x-b.x,a.y-b.y)).toBeGreaterThanOrEqual(2*RADIUS)
    expect(a.mode).toBe('play')
  })
  it('斜坡低端扫中自由球，只由自由球分离和反弹，不污染下一子步轨速',()=>{
    for(const [rampId,incoming] of [[0,7.6],[1,27]]){
      const g=new Pinball(),reference=new Pinball()
      const ramp=g.director.inventory[rampId],other=g.director.inventory[1-rampId],alone=reference.balls[0]
      const pose={...rampAt(.01),mode:'ramp',t:.01,pathSpeed:5}
      Object.assign(ramp,pose);Object.assign(alone,pose)
      const start={x:ramp.x,y:ramp.y,z:ramp.z}
      g['move'](ramp);reference['move'](alone)
      expect(ramp.z).toBeLessThan(2*RADIUS)
      // Head-on sweep crosses the first-contact point within this substep.
      Object.assign(other,{mode:'play',x:ramp.x,y:ramp.y+2*RADIUS-.003,z:0,vx:0,vy:-incoming})
      const previous=new Map([[ramp.id,start],[other.id,{x:start.x,y:other.y+incoming*STEP,z:0}]])
      g['pairs'](previous)
      expect(ramp).toMatchObject({x:alone.x,y:alone.y,vx:alone.vx,vy:alone.vy,mode:'ramp'})
      expect(other.y-ramp.y).toBeGreaterThanOrEqual(2*RADIUS)
      expect(other.vy).toBeCloseTo(Math.min(MAX_SPEED,ramp.vy+.88*(ramp.vy+incoming)),6)
      expect(Math.hypot(other.vx,other.vy)).toBeLessThanOrEqual(MAX_SPEED)
      g['move'](ramp);reference['move'](alone)
      expect([ramp.vx,ramp.vy]).toEqual([alone.vx,alone.vy])
    }
  })
  it('左右外道在险救计分冷却内连救，仍按次发出对应侧的激光事件',()=>{
    const g=new Pinball(),b=free(g);g.rules.shield()
    for(const [index,x] of [-5.05,3.60].entries()){
      Object.assign(b,{x,y:OUTLANE_LINE+.001,vx:0,vy:-3})
      g.step()
      expect(b.vy).toBe(16)
      expect(g.rules.events.filter(e=>e.cue==='kickFire').at(-1)).toMatchObject({x:b.x,y:b.y,index})
    }
    expect(g.time).toBeLessThan(.8)
    expect(g.rules.events.filter(e=>e.cue==='kickFire')).toHaveLength(2)
    expect(g.rules.closeSaves).toBe(1)
  })
  it('运输故障仅复位一次，第二次暂停留住球权',()=>{
    const d=new BallDirector();d.fire(0,.6)
    for(let i=0;i<2600;i++)d.tick(STEP,i*STEP,()=>{})
    expect(d.recoveries).toBe(1);expect(d.budget).toBe(1)
    // The same service retries rather than allocating a new physical object.
    d.gate='CLOSED';d.gateAngle=0;d.tick(.2,5,()=>{});d.fire(5,.6)
    for(let i=0;i<2600;i++)d.tick(STEP,5+i*STEP,()=>{})
    expect(d.fault).toContain('transport_timeout');expect(d.recoveries).toBe(1)
    expect(d.budget).toBe(1);expect(d.inventory[0].x).toBe(PLUNGER.x)
  })
})
it('恢复球优先于未发增援，同级 FIFO，正在装填的球不被抢占',()=>{
  const d=new BallDirector(),current=d.current
  d.request(d.inventory[1],'reinforcement',0);d.request(d.inventory[2],'save',0)
  expect(d.queue.map(s=>s.ballId)).toEqual([2,1]);expect(d.current).toBe(current)
})
it('止回门碰撞体和显示读取同一角度，抬门仅留下球高范围内的铰链段',()=>{
  const d=new BallDirector(),closed=d.gateCollider(RADIUS+.026)!
  expect(closed.b).toEqual(SHOOTER_GATE.b)
  d.gateAngle=1.37
  const open=d.gateCollider(RADIUS+.026)!
  expect(Math.hypot(open.b.x-open.a.x,open.b.y-open.a.y)).toBeLessThan(.2)
  expect(d.gateCollider(-1)).toBeUndefined()
})
it('发射弧撞球后自由回滚至底部接球器，原球重新排队且两球不会困在槽底',()=>{
  const g=new Pinball();free(g);g.rules.multiball=true;g.rules.save=12
  const [a,b]=g.director.inventory.slice(1)
  Object.assign(a,{mode:'play',x:5.37,y:1.36,vx:0,vy:-2})
  Object.assign(b,{mode:'play',x:4.94,y:1.36,vx:0,vy:-2})
  run(g,.03)
  expect(g.director.log.filter(e=>e.event==='receiver_return')).toHaveLength(2)
  expect(g.ballBudget).toBe(3);expect(g.director.inventory[1]).toBe(a);expect(g.director.inventory[2]).toBe(b)
  run(g,8)
  expect(g.idleKicks).toBe(0);expect(g.director.recoveries).toBe(0);expect(g.fault).toBe('')
  expect(g.launches).toBeGreaterThanOrEqual(2)
})
