import { describe, expect, it, vi } from 'vitest'
import { Pinball, STEP } from './physics'
import type { Ball } from './physics'
import { ArcadeAudio } from './audio'
import { Rules } from './rules'
import { targetFace, TARGET_FACE, LAUNCH_MARKINGS, LOCK_VAULT, POSTS, UPPER_BAT, OUTLANE_RIGHT_WALL, FUEL_PASSAGE, GRAVITY_POST, KICKOUT, PLUNGER, RADIUS, RAMP_MOUTH, TARGETS, WELL, WORM, WORMS, BATS, rampAt } from './table'

const run=(g:Pinball,s:number)=>{for(let i=0;i<Math.round(s/STEP);i++)g.step()}
function place(g:Pinball,x:number,y:number,vx=0,vy=0):Ball{
  g.start()
  return Object.assign(g.balls[0],{x,y,z:0,vx,vy,mode:'play' as const,t:0,cooldown:0,idle:0,cradle:0,well:false,fuelMask:0})
}
function lock(g:Pinball){g.rules.lightLock();place(g,WORM.x,WORM.y-.52,0,11);run(g,.025)}
function ledger(g:Pinball){
  expect(g.ballBudget).toBeLessThanOrEqual(g.rules.multiball?3:1)
  expect(g.ballBudget).toBeGreaterThanOrEqual(g.rules.over?0:1)
  if(!g.rules.multiball&&!g.rules.over)expect(g.ballBudget).toBe(1)
}

describe('第三代：守恒与安全机关',()=>{
  it('连续清盾、未亮灯虫洞、保球、超空间和切任务，逐帧保持单球',()=>{
    const g=new Pinball()
    for(let cycle=0;cycle<6;cycle++){
      for(let i=0;i<4;i++)g.rules.hit('target',0,10,i)
      expect(g.rules.lock).toBe(0);expect(g.rules.multiball).toBe(false)
      g.rules.lockReady=false
      place(g,WORM.x,WORM.y-.52,0,11)
      for(let i=0;i<400;i++){g.step();ledger(g)}
      g.rules.save=2;place(g,0,.5,0,-10);g.step();ledger(g)
      expect(g.balls[0].mode).toBe('ready')
      place(g,KICKOUT.x,KICKOUT.y-.52,0,8)
      for(let i=0;i<360;i++){g.step();ledger(g)}
      g.rules.hit('target',-3.7,8.84,10);ledger(g)
      g.rules.extraBalls=0;g.rules.save=1
    }
    expect(g.rules.multiball).toBe(false)
  })
  it('两次真实吞球、1.2 秒预警、节奏释放、同时保球也不超过三球，最后回到单球',()=>{
    const g=new Pinball();lock(g)
    expect(g.rules.lock).toBe(1);expect(g.balls[0].mode).toBe('lock');ledger(g)
    run(g,.31);expect(g.balls[0].mode).toBe('ready');expect(g.pendingSpawns).toBe(0)
    // Unlit worm no longer grants a lock, even with one ball already banked.
    place(g,WORM.x,WORM.y-.52,0,11);run(g,.025)
    expect(g.rules.lock).toBe(1);expect(g.rules.multiball).toBe(false)
    lock(g);expect(g.rules.countdown).toBeGreaterThan(1.17);expect(g.pendingSpawns).toBe(2)
    run(g,1.16);expect(g.balls).toHaveLength(1)
    const releases:number[]=[];let count=1
    for(let i=0;i<650;i++){
      g.step();ledger(g)
      if(g.balls.length>count){releases.push(g.time);count=g.balls.length}
    }
    expect(releases).toHaveLength(2);expect(releases[1]-releases[0]).toBeCloseTo(.36,2)
    for(const b of g.balls)Object.assign(b,{y:.5,mode:'play'})
    g.step();ledger(g);expect(g.pendingSpawns).toBe(3)
    run(g,1.2);expect(g.balls).toHaveLength(3)
    g.rules.save=0
    g.balls.slice(1).forEach(b=>b.y=.5);g.step()
    expect(g.rules.multiball).toBe(false);expect(g.pendingSpawns).toBe(0);ledger(g)
  })
  it('各燃料/推进/任务立靶独立 180 ms 冷却，不因碰撞子步连刷',()=>{
    const r=new Rules()
    for(const index of [4,7,10]){
      r.hit('target',0,0,index);const score=r.score,mission=r.mission
      for(let i=0;i<100;i++){r.tick(.001,false);r.hit('target',0,0,index)}
      expect(r.score).toBe(score);expect(r.mission).toBe(mission)
      r.tick(.081,false);r.hit('target',0,0,index)
      expect(index===10?r.mission!==mission:r.score>score).toBe(true)
    }
    r.hit('target',0,0,5);r.hit('target',0,0,6)
    expect(r.targetCooldown[5]).toBe(.18);expect(r.targetCooldown[6]).toBe(.18)
  })
  it('落靶复位和防漏柱请求被压球延迟，球离开安全余量后才弹起',()=>{
    const g=new Pinball(),p=TARGETS[0]
    g.rules.targets.fill(true,0,4);g.rules.targetReset=.001
    const b=place(g,p.x,p.y);g.step()
    expect(g.rules.targets[0]).toBe(true)
    place(g,p.x,p.y-1);g.step();expect(g.rules.targets.slice(0,4)).toEqual([false,false,false,false])
    Object.assign(b,{x:GRAVITY_POST.x,y:GRAVITY_POST.y,vx:0,vy:0})
    g.rules.shield(10);g.step();expect(g.rules.postActive).toBe(false);expect(g.rules.postRequested).toBe(10)
    place(g,GRAVITY_POST.x+GRAVITY_POST.r+RADIUS+.19,GRAVITY_POST.y)
    g.step();expect(g.rules.postActive).toBe(true);expect(g.rules.post).toBe(10)
  })
  it('安全弹射不会直射增压靶或中缝，输出左挡板区域且仍可自然漏球',()=>{
    const g=new Pinball(),b=place(g,KICKOUT.x,KICKOUT.y-.52,0,8)
    run(g,.03);expect(b.mode).toBe('kickout')
    run(g,.48);expect(b.mode).toBe('eject')
    expect(b.vx).toBeLessThan(-4);expect(b.vy).toBeGreaterThan(-8)
    let bottomX=0
    for(let i=0;i<800;i++){g.step();if(b.y<4.2){bottomX=b.x;break}}
    expect(bottomX).toBeLessThan(-2);expect(bottomX).toBeGreaterThan(-4.3)
    expect(g.rules.boostLamps.every(x=>!x)).toBe(true)
  })
})

describe('第三代：太空机关',()=>{
  it('轻拉自然回弹可重发；满拉高能发射、预充且不增球',()=>{
    const g=new Pinball();g.plunger(true);run(g,.025);g.plunger(false)
    let highest=0
    for(let i=0;i<2300;i++){g.step();highest=Math.max(highest,g.balls[0].y);ledger(g)}
    expect(highest).toBeLessThan(16.52);expect(g.balls[0].mode).toBe('ready')
    expect(g.balls[0].y).toBe(PLUNGER.y)
    g.plunger(true);run(g,1.15);g.plunger(false)
    expect(g.balls[0].vy).toBe(42);expect(g.rules.boostLamps[0]).toBe(true)
    expect(g.rules.events.some(e=>e.cue==='hyperLaunch')).toBe(true)
    run(g,1);expect(g.rules.score).toBeGreaterThanOrEqual(3000);ledger(g)
  })
  it('扫描发射功率全区间，弱球回落、过门后不倒灌，顶弧无死锁',()=>{
    for(let k=0;k<=50;k++){
      const g=new Pinball();g.plunger(true);g.charge=k/50;g.plunger(false)
      for(let i=0;i<3600;i++){
        g.step()
        const b=g.balls[0]
        if(g.ballBudget!==1||b.mode==='play'&&b.y<14&&b.x>4.57)throw new Error(`力度 ${k/50} 球数或倒灌异常：${JSON.stringify(b)}`)
      }
      expect(g.boundaryRecoveries,`力度 ${k/50}`).toBe(0)
      expect(['shooter','orbit']).not.toContain(g.balls[0].mode)
    }
  })
  it('燃料缓慢衰减，穿过六灯通道顺次触发后续满、恢复燃料任务',()=>{
    const g=new Pinball();g.rules.mission=1;g.rules.tick(68)
    expect(g.rules.fuelLow).toBe(true);expect(g.rules.events.filter(e=>e.cue==='lowFuel')).toHaveLength(1)
    g.rules.tick(20);expect(g.rules.fuel).toBe(0)
    place(g,FUEL_PASSAGE[0].x,FUEL_PASSAGE[0].y-.35,0,15)
    run(g,.3)
    expect(g.rules.fuel).toBeGreaterThan(.99);expect(g.rules.progress).toBe(1)
    const lights=g.rules.events.filter(e=>e.cue==='fuel'&&e.level!==undefined).map(e=>e.level)
    expect(lights).toEqual([0,1,2,3,4,5])
  })
  it.each([0,1,2])('虫洞 %i 在 0.45 秒后从下一个虫洞传出，永不复制球',source=>{
    const g=new Pinball(),p=WORMS[source],b=place(g,p.x,p.y)
    g.step();expect(b.mode).toBe('worm')
    run(g,.44);expect(b.mode).toBe('worm')
    for(let i=0;i<12&&b.mode==='worm';i++)g.step()
    const dest=WORMS[(source+1)%3]
    expect(b.mode).toBe('play');expect(b.x).toBe(dest.x);expect(b.y).toBe(dest.y)
    expect(g.rules.wormMultiplier).toBe(2);ledger(g)
  })
  it('五阶超空间奖励、缓冲器进化、护盾、额外球最多两次且消耗额外发球权',()=>{
    const r=new Rules();r.fuel=.1
    r.hit('kick',0,0);expect(r.score).toBe(5000);expect(r.fuel).toBe(.5)
    r.hit('kick',0,0);expect(r.bumperTier).toBe(2)
    r.hit('kick',0,0);expect(r.gravity).toBe(12)
    r.hit('kick',0,0);expect(r.postRequested).toBe(10);expect(r.kickbacks).toEqual([true,true])
    r.hit('kick',0,0);expect(r.extraBalls).toBe(1);expect(r.lockLit).toBe(true)
    for(let i=0;i<10;i++)r.hit('kick',0,0)
    expect(r.extraBalls).toBe(2);expect(r.extrasAwarded).toBe(2)
    r.settle();expect(r.ball).toBe(1);expect(r.extraBalls).toBe(1)
    r.settle();expect(r.ball).toBe(1);r.settle();expect(r.ball).toBe(2)
    r.upgradeBumpers();r.upgradeBumpers();expect(r.bumperTier).toBe(4)
    r.upgradeBumpers();expect(r.bumperTier).toBe(4)
  })
  it.each([[0,0],[.2,.1],[-.5,.4],[.5,-.4]])('引力井中心偏移 %s / %s 有切向速度并在 2 秒内逃逸', (dx,dy)=>{
    const g=new Pinball();g.rules.gravity=12;g.rules.mission=4
    const b=place(g,WELL.x+dx,WELL.y+dy)
    run(g,.1);expect(Math.hypot(b.vx,b.vy)).toBeGreaterThan(.5)
    let escaped=false
    for(let i=0;i<1200;i++){
      g.step();ledger(g)
      if(g.rules.progress>0){escaped=true;break}
    }
    expect(escaped).toBe(true);expect(b.idle).toBeLessThan(.2)
  })
  it('高架分岔只在 LOCK 亮时引入锁球舱，平时完整回左内道',()=>{
    const g=new Pinball();g.rules.lightLock();place(g,RAMP_MOUTH.x,RAMP_MOUTH.y-.05,0,17)
    for(let i=0;i<1800&&g.rules.lock===0;i++){g.step();ledger(g)}
    expect(g.rules.lock).toBe(1);expect(g.balls[0].mode).toBe('lock')
    run(g,.32);expect(g.balls[0].mode).toBe('ready');ledger(g)
  })
  it('默认 53° 投影中，上挡板扫掠区不被高架轨覆盖',()=>{
    const b=BATS[2], slope=1/Math.tan(53*Math.PI/180)
    for(let i=0;i<=500;i++){
      const p=rampAt(i/500),screenY=p.y+p.z*slope
      if(screenY>b.y-.8&&screenY<b.y+1)expect(p.x+.55).toBeLessThan(b.x-b.length-.15)
    }
  })
})

describe('独立复核回归：中断与几何',()=>{
  it.each([.54,.59,.679])('斜坡进度 %s 时 Tilt 不冻结、不锁球，并能结算',t=>{
    const g=new Pinball();g.rules.lightLock()
    const b=place(g,RAMP_MOUTH.x,RAMP_MOUTH.y-.05,0,17)
    while(b.mode!=='ramp'||b.t<t)g.step()
    g.nudge();g.nudge();g.nudge()
    expect(g.rules.lockLit).toBe(false)
    for(let i=0;i<2400&&b.mode==='ramp';i++)g.step()
    expect(b.mode).toBe('play');expect(g.rules.lock).toBe(0)
    b.y=.5;g.step();expect(g.rules.ball).toBe(2);ledger(g)
  })
  it('第二次锁球倒计时 Tilt 取消待释放球与保球，不启动多球演出',()=>{
    const g=new Pinball();lock(g);run(g,.32);lock(g)
    expect(g.pendingSpawns).toBe(2)
    g.nudge();g.nudge();g.nudge();g.step()
    expect(g.pendingSpawns).toBe(0);expect(g.rules.countdown).toBe(0)
    expect(g.rules.multiball).toBe(false);expect(g.rules.save).toBe(0)
    expect(g.balls[0].mode).toBe('play');ledger(g)
    expect(g.rules.events.some(e=>e.cue==='multiball')).toBe(false)
    g.balls[0].y=.5;g.step();expect(g.rules.ball).toBe(2)
  })
  it('已释放三球 Tilt 保持真实球数；全部正在补发时 Tilt 能正确结算',()=>{
    for(const drainAll of [false,true]){
      const g=new Pinball();lock(g);run(g,.32);lock(g);run(g,1.95)
      if(drainAll){g.balls.forEach(b=>b.y=.5);g.step();expect(g.pendingSpawns).toBe(3)}
      g.nudge();g.nudge();g.nudge();g.step();ledger(g)
      expect(g.pendingSpawns).toBe(0)
      if(drainAll)expect(g.rules.ball).toBe(2)
      else {expect(g.balls.length).toBe(3);expect(g.rules.multiball).toBe(true);expect(g.rules.save).toBe(0)}
    }
  })
  it.each([4.02,4.10,4.18])('右侧 x=%s 从上挡板轴座落过斜坡入口柱，无停滞',x=>{
    const g=new Pinball(),b=place(g,x,11.8,0,-.2)
    let maxIdle=0
    for(let i=0;i<1800&&b.y>7.2;i++){g.step();maxIdle=Math.max(maxIdle,b.idle)}
    expect(b.y).toBeLessThan(7.2);expect(maxIdle).toBeLessThan(.3)
  })
  it.each([4,5,6,7,8,9])('立靶 %s 顶部和相邻间隙轻落不会陷入重复脱困',index=>{
    const p=TARGETS[index]
    for(const dx of [-.21,0,.21,.36]){
      const g=new Pinball(),b=place(g,p.x+dx,p.y+.40,0,-.05)
      let escaped=false,maxIdle=0
      for(let i=0;i<2400;i++){
        g.step();maxIdle=Math.max(maxIdle,b.idle)
        if(b.y<p.y-.9||b.mode!=='play'){escaped=true;break}
      }
      expect(escaped,`靶 ${index} dx ${dx} ${JSON.stringify(b)}`).toBe(true)
      expect(maxIdle).toBeLessThan(1.4)
    }
  })
  it('金色虫洞出射偏左，避开燃料靶顶并回到可玩区域',()=>{
    const g=new Pinball(),p=WORMS[1],b=place(g,p.x,p.y)
    g.step();for(let i=0;i<280&&b.mode==='worm';i++)g.step()
    expect(b.vx).toBeLessThan(-5);expect(b.vy).toBeLessThan(-8)
    run(g,1.5);expect(b.y).toBeLessThan(16.5);expect(b.idle).toBeLessThan(.5)
  })
  it('Extra Ball 使用期间持久标记，下一次普通换球清除',()=>{
    const r=new Rules();r.ball=3;r.extraBalls=1;r.settle()
    expect(r.ball).toBe(3);expect(r.onExtraBall).toBe(true);expect(r.over).toBe(false)
    r.tick(20);expect(r.onExtraBall).toBe(true)
    r.settle();expect(r.onExtraBall).toBe(false);expect(r.over).toBe(true)
  })
  it('引力井浅擦边不计进出，深进入后一次出井只计一次',()=>{
    const g=new Pinball();g.rules.gravity=12;g.rules.mission=4
    const b=place(g,WELL.x+WELL.r*.98,WELL.y)
    for(let i=0;i<10;i++){
      b.x=WELL.x+WELL.r*(i%2?.99:1.01);b.y=WELL.y;b.vx=b.vy=0;g.step()
    }
    expect(g.rules.progress).toBe(0)
    b.x=WELL.x+WELL.r*.8;g.step();b.x=WELL.x+WELL.r*1.01;g.step()
    expect(g.rules.progress).toBe(1)
    for(let i=0;i<10;i++){b.x=WELL.x+WELL.r*(i%2?.99:1.01);g.step()}
    expect(g.rules.progress).toBe(1)
  })
  it('极轻功率 0.100～0.105 全部从顶弧自然回落，不嵌止回门',()=>{
    for(let i=0;i<=10;i++){
      const g=new Pinball();g.plunger(true);g.charge=.100+i*.0005;g.plunger(false)
      run(g,4.2)
      expect(g.balls[0].mode,`功率 ${.100+i*.0005}`).toBe('ready')
      expect(g.balls[0].x).toBe(PLUNGER.x);expect(g.boundaryRecoveries).toBe(0)
    }
  })
})


describe('独立复核回归：可见几何与声音',()=>{
  it('右侧通道净宽达标，燃料灯避开锁球舱和默认视角高架投影',()=>{
    const wall=OUTLANE_RIGHT_WALL.a.x-OUTLANE_RIGHT_WALL.r
    expect(wall-POSTS[1].x-POSTS[1].r).toBeGreaterThanOrEqual(.57)
    expect(wall-UPPER_BAT.x-UPPER_BAT.radius).toBeGreaterThanOrEqual(.54)
    for(const lamp of FUEL_PASSAGE){
      expect(Math.hypot(lamp.x-LOCK_VAULT.x,lamp.y-LOCK_VAULT.y)).toBeGreaterThan(.36+.1)
      for(let i=0;i<=500;i++){
        const p=rampAt(i/500)
        if(Math.abs(lamp.x-p.x)<.60)expect(Math.abs(lamp.y-p.y-p.z/Math.tan(53*Math.PI/180))).toBeGreaterThan(.16)
      }
    }
  })
  it('增压靶外壳与所有低空斜坡轨道有真实三维净空',()=>{
    for(let i=0;i<=1000;i++){
      const t=i/1000,p=rampAt(t),a=rampAt(t-.003),b=rampAt(t+.003)
      const length=Math.hypot(b.x-a.x,b.y-a.y)||1,nx=-(b.y-a.y)/length,ny=(b.x-a.x)/length
      const flare=Math.max(0,1-t/.095)
      for(const [j,d] of [-.27,.27,-.47-flare*.42,.47+flare*.42].entries()){
        const x=p.x+nx*d,y=p.y+ny*d,z=p.z+(j<2?.058:.38),radius=j<2?.057:.041
        for(const target of TARGETS.filter(p=>p.kind==='boost')){
          const dx=Math.max(0,Math.abs(x-target.x)-.29),dy=Math.max(0,Math.abs(y-target.y)-.15),dz=Math.max(0,z-.62,-z)
          expect(Math.hypot(dx,dy,dz)).toBeGreaterThan(radius)
        }
      }
    }
  })
  it('立靶连续斜面消除齿槽，发球道文字与指引箭头留白',()=>{
    for(const kind of ['fuel','boost']){
      const bank=TARGETS.filter(p=>p.kind===kind)
      for(let i=0;i<bank.length-1;i++){
        expect(targetFace(bank[i]).b.x).toBeCloseTo(targetFace(bank[i+1]).a.x,12)
        expect(targetFace(bank[i]).b.y).toBeCloseTo(targetFace(bank[i+1]).a.y,12)
        expect(bank[i].rise/TARGET_FACE.half).toBeLessThan(0)
      }
    }
    for(const y of LAUNCH_MARKINGS.arrows)for(const label of [...LAUNCH_MARKINGS.power,LAUNCH_MARKINGS.hyper])expect(Math.abs(y-label)).toBeGreaterThan(.3)
  })
  it('暂停立即停止预排声音，后台 suspend / 前台 resume 不重放旧音；燃料完成和弦不被限流',async()=>{
    const parameter=()=>({value:0,setValueAtTime:vi.fn(),setTargetAtTime:vi.fn(),exponentialRampToValueAtTime:vi.fn(),linearRampToValueAtTime:vi.fn(),cancelScheduledValues:vi.fn(),cancelAndHoldAtTime:vi.fn()})
    const node=()=>({connect:vi.fn(function(this:unknown,n:unknown){return n}),gain:parameter(),frequency:parameter(),Q:parameter(),pan:parameter(),delayTime:parameter(),threshold:parameter(),ratio:parameter(),attack:parameter(),release:parameter(),start:vi.fn(),stop:vi.fn(),onended:null})
    class Context {
      state='running';currentTime=1;sampleRate=60;destination=node()
      createGain=node;createOscillator=node;createBiquadFilter=node;createStereoPanner=node;createDynamicsCompressor=node;createDelay=node;createBufferSource=node
      createBuffer(){return {getChannelData:()=>new Float32Array(60)}}
      async suspend(){this.state='suspended'}
      async resume(){this.state='running'}
    }
    vi.stubGlobal('AudioContext',Context);vi.stubGlobal('window',{setInterval:vi.fn()})
    try{
      const a=new ArcadeAudio();await a.unlock();a.setMode(0,false,true);a.setGravity(true)
      a.play({cue:'fuel',level:5});expect(a.status().voices).toBe(1)
      a.play({cue:'fuel',level:5});expect(a.status().voices).toBe(1)
      a.play({cue:'fuel'});expect(a.status().voices).toBe(7)
      a.setPaused(true);a.setMode(0,false,false);a.setGravity(false)
      expect(a.status()).toMatchObject({playing:false,gravity:false,silenced:true,voices:0})
      a.setMode(0,false,true);a.setGravity(true);a.play({cue:'countdown'})
      await a.suspend();expect(a.status()).toMatchObject({state:'suspended',playing:false,gravity:false,voices:0})
      await a.resume();expect(a.status()).toMatchObject({state:'running',playing:false,gravity:false,voices:0})
    }finally{vi.unstubAllGlobals()}
  })
})

it('300 秒自动实玩不靠楔形脱困循环继续，球数与边界稳定',()=>{
  let g=new Pinball(),launches=0,recoveries=0
  for(let i=0;i<180000;i++){
    if(g.rules.over){recoveries+=g.boundaryRecoveries;g=new Pinball()}
    if(g.balls.some(b=>b.mode==='ready')&&!g.charging){g.plunger(true);launches++}
    if(g.charge>.30+(launches%3)*.27)g.plunger(false)
    for(const side of [0,1] as const)g.flip(side,g.balls.some(b=>b.mode==='play'&&b.y<3.7&&b.y>2.4&&b.vy<0&&(side===0?b.x<0:b.x>0)))
    const stuck=g.balls.filter(b=>b.idle>1.4)
    g.step();g.rules.events.length=0
    if(stuck.some(b=>b.idle===0&&b.vy===5.8))throw new Error(`第 ${i} 步依赖脱困：${JSON.stringify(stuck)}`)
    if(g.ballBudget>(g.rules.multiball?3:1))throw new Error('非法增球')
    for(const b of g.balls)if(![b.x,b.y,b.vx,b.vy].every(Number.isFinite))throw new Error('非有限值')
  }
  expect(recoveries+g.boundaryRecoveries).toBe(0);expect(launches).toBeGreaterThan(0)
},15000)
