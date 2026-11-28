import { describe, expect, it } from 'vitest'
import { closest, sweepArc, sweepCapsule, sweepCircle } from './collision'
import { batPose, Pinball, STEP } from './physics'
import type { Rail, XY } from './table'
import type { Ball } from './physics'
import { LAUNCH_SAVE, MULTI_SAVE, Rules } from './rules'
import { ARCS, BAT, BUMPERS, EXTRA_BALL_FEEDS, GRAVITY_POST, KICKOUT, LANES, LANE_LINE, LEFT_ORBIT, LEFT_WALL,
  LOWER, LOWER_CENTER, MISSIONS, MULTIPLIERS, ORBIT_GATE, ORBIT_GUIDES, OUTLANE_LINE, OUTLANE_RIGHT_WALL, PLUNGER,
  POSTS, RAILS, RADIUS, RAMP_END, RAMP_ENTRY_HALF, RAMP_MOUTH, ROLLOVER_DIVIDERS, SPINNER, TARGETS, UPPER_BAT, WORM,
  FUEL_PASSAGE, WORMS, WELL, RANKS, leftOrbitAt, rampAt } from './table'

const advance = (p:Pinball,sec:number) => { for(let i=0;i<Math.round(sec/STEP);i++)p.step() }
function setBall(g:Pinball,x:number,y:number,vx:number,vy:number): Ball {
  g.start()
  return Object.assign(g.balls[0],{x,y,vx,vy,z:0,mode:'play' as const,cooldown:0,t:0,idle:0,cradle:0})
}

function lockShot(g:Pinball){
  g.rules.lightLock();setBall(g,WORM.x,WORM.y-.52,0,11);advance(g,.025)
}

describe('连续碰撞',()=>{
  it('高速球扫中线段、端帽、圆周与圆弧',()=>{
    expect(sweepCapsule(0,2,0,-50,{x:-1,y:0},{x:1,y:0},.5)).toMatchObject({t:.03,nx:-0,ny:1})
    expect(sweepCapsule(1.4,3,0,-50,{x:-1,y:0},{x:1,y:0},.5)?.t).toBeCloseTo(.054)
    expect(sweepCircle(-10,0,30,0,0,0,1)).toMatchObject({t:.3,nx:-1,ny:0})
    const a=ARCS[1], hit=sweepArc(a.x+.25,a.y+.25,20,20,a,.32)
    expect(hit).toBeDefined()
    expect(hit?.nx).toBeCloseTo(-Math.SQRT1_2)
    expect(hit?.ny).toBeCloseTo(-Math.SQRT1_2)
  })
  it('左右护栏和抬起的挡板拦住高速球',()=>{
    const wall=new Pinball(), ball=setBall(wall,5.28,9.0,41,0)
    advance(wall,.007)
    expect(ball.vx).toBeLessThan(0)
    expect(ball.x).toBeLessThan(5.53)
    const roof=new Pinball(), corner=setBall(roof,4.56,18.19,26,30)
    advance(roof,.045)
    expect(corner.x).toBeLessThan(5.56)
    expect(corner.y).toBeLessThan(19.48)
    for(const side of [0,1] as const){
      const game=new Pinball(), sign=side===0?1:-1
      const b=setBall(game,LOWER_CENTER-sign*(BAT.x-.89),BAT.y+1.59,0,-41)
      game.bats[side].angle=BAT.up;game.flip(side,true)
      advance(game,.03)
      expect(-sign*b.vx).toBeGreaterThan(17)
      expect(b.y).toBeGreaterThan(BAT.y+.55)
    }
  })
  it('挡板击球方向随时机翻转，并可镜像瞄准',()=>{
    const shot=(side:0|1,angle:number,point:number)=>{
      const game=new Pinball()
      game.bats[side].angle=angle
      const {a,b,dir}=batPose(side,angle), qx=a.x+(b.x-a.x)*point, qy=a.y+(b.y-a.y)*point
      setBall(game,qx-dir*Math.sin(angle)*.42,qy+Math.cos(angle)*.42,0,-10)
      game.flip(side,true)
      advance(game,.014)
      return game.balls[0]
    }
    const early=shot(0,-.30,.85),late=shot(0,.23,.85),right=shot(1,-.30,.85)
    expect(early.vy).toBeGreaterThan(18)
    expect(late.vy).toBeGreaterThan(18)
    expect(early.vx).toBeGreaterThan(1)
    expect(late.vx).toBeLessThan(-3)
    expect(right.vx).toBeCloseTo(-early.vx,3)
    expect(right.vy).toBeCloseTo(early.vy,3)
    expect(shot(0,-.30,.85).vy).toBeGreaterThan(shot(0,-.30,.30).vy+5)
  })
  it('长按能接住慢球，松开后恢复下落',()=>{
    const game=new Pinball()
    const b=setBall(game,LOWER_CENTER-BAT.x+.19,BAT.y+.71,0,-.4)
    game.bats[0].angle=BAT.up;game.flip(0,true)
    advance(game,1.8)
    expect(b.cradle).toBeGreaterThan(1)
    expect(b.y-BAT.y).toBeCloseTo(.565,2)
    game.flip(0,false)
    advance(game,.25)
    expect(b.cradle).toBe(0)
    expect(b.y).toBeLessThan(BAT.y+.50)
  })
  it('双球高速正碰会换向且不重叠',()=>{
    const game=new Pinball(), a=setBall(game,-.65,8,35,0)
    const b={...a,id:99,x:.65,vx:-35}
    game.balls.push(b)
    advance(game,.02)
    expect(a.vx).toBeLessThan(-20);expect(b.vx).toBeGreaterThan(20)
    expect(b.x-a.x).toBeGreaterThan(RADIUS*2)
  })
})

describe('从机关到任务',()=>{
  it('发射弹簧充分出膛，中力度命中高亮 Skill Shot 并点亮中道',()=>{
    const game=new Pinball()
    game.plunger(true);advance(game,.52)
    expect(game.charge).toBeCloseTo(.456,2)
    game.plunger(false)
    expect(game.launches).toBe(1)
    expect(game.balls[0].vy).toBeGreaterThan(28)
    advance(game,.20)
    expect(game.balls[0].x).toBe(PLUNGER.x)
    expect(game.balls[0].y).toBeGreaterThan(6)
    advance(game,1)
    expect(game.balls[0].mode).toBe('play')
    expect(game.rules.save).toBeGreaterThan(3)
    expect(game.rules.lanes[1]).toBe(true)
    expect(game.rules.score).toBeGreaterThanOrEqual(8150)
    expect(game.rules.events.some(e=>e.cue==='skill')).toBe(true)
  })
  it('五个实体缓冲器都能主动弹射并计分',()=>{
    BUMPERS.forEach(({x,y,r},index)=>{
      const game=new Pinball(), b=setBall(game,x,y-r-RADIUS-.06,0,7.1)
      for(let i=0;i<34&&!game.rules.events.some(e=>e.cue==='bumper');i++)game.step()
      expect(b.vy,'缓冲器 '+index).toBeLessThan(-10)
      expect(game.rules.events.some(e=>e.cue==='bumper'&&e.index===index)).toBe(true)
      expect(game.rules.progress).toBe(1)
    })
  })
  it('曲速入口需要速度；上升后沿连续轨道返回挡板内道并转动旋转门',()=>{
    const low=new Pinball(), slow=setBall(low,RAMP_MOUTH.x,RAMP_MOUTH.y-.05,0,3)
    advance(low,.06)
    expect(slow.mode).toBe('play')
    const game=new Pinball(), b=setBall(game,RAMP_MOUTH.x,RAMP_MOUTH.y-.07,0,16)
    advance(game,.02)
    expect(b.mode).toBe('ramp')
    expect(game.spinRate).toBe(0)
    advance(game,1.4)
    expect(b.z).toBeGreaterThan(1.82)
    expect(b.z).toBeLessThan(2.10)
    expect(b.x).toBeCloseTo(rampAt(b.t).x,5)
    expect(game.spinner).toBeGreaterThan(2*Math.PI)
    expect(game.rules.events.some(e=>e.cue==='spinner')).toBe(true)
    for(let i=0;i<2100&&b.mode==='ramp';i++)game.step()
    expect(b.mode).toBe('play')
    expect(b.z).toBe(0)
    expect(b.x).toBe(RAMP_END.x);expect(b.y).toBe(RAMP_END.y)
    const oldX=b.x;advance(game,.07)
    expect(b.x).toBeGreaterThan(oldX+.20)
    expect(b.y).toBeGreaterThan(BAT.y)
    expect(game.rules.combo).toBe(1)
  })
  it('锁两球预警后释放三球；第三次斜坡出超级大奖',()=>{
    const game=new Pinball()
    lockShot(game);expect(game.rules.lock).toBe(1);expect(game.ballBudget).toBe(1)
    advance(game,.32);expect(game.balls[0].mode).toBe('ready')
    lockShot(game);expect(game.rules.multiball).toBe(true);expect(game.ballBudget).toBe(3)
    expect(game.rules.countdown).toBeGreaterThan(1.1)
    advance(game,1.95)
    expect(game.balls).toHaveLength(3);expect(game.pendingSpawns).toBe(0)
    expect(game.rules.save).toBeGreaterThan(7)
    for(let i=0;i<3;i++)game.rules.hit('ramp',3,8)
    expect(game.rules.jackpot).toBe(3)
    expect(game.rules.events.some(e=>e.headline==='SUPER JACKPOT!')).toBe(true)
    expect(game.rules.score).toBeGreaterThan(90000)
  })
  it('实体落靶复位并点亮护盾与锁球，护盾让左右外道各救一次',()=>{
    const game=new Pinball()
    TARGETS.slice(0,4).forEach((p,i)=>{
      setBall(game,p.x,p.y-.49,0,12)
      advance(game,.028)
      expect(game.rules.targets[i]).toBe(true)
    })
    expect(game.rules.kickbacks).toEqual([true,true]);expect(game.rules.lockLit).toBe(true)
    expect(game.rules.postActive).toBe(true)
    for(const [i,x] of [-5.17,3.95].entries()){
      const b=setBall(game,x,OUTLANE_LINE+.06,0,-8)
      advance(game,.02)
      expect(b.vy).toBeGreaterThan(18);expect(game.rules.kickbacks[i]).toBe(false)
    }
    advance(game,2.3)
    expect(game.rules.targets.every(t=>!t)).toBe(true)
  })
  it('换道和回滚灯倍率按 1/2/3/5/8/10 阶梯提升',()=>{
    const r=new Rules()
    r.hit('lane',LANES[0],18,0);r.laneChange(1)
    expect(r.lanes).toEqual([false,true,false]);r.laneChange(-1)
    expect(r.lanes).toEqual([true,false,false])
    expect(r.factor).toBe(MULTIPLIERS[0])
    for(let i=1;i<MULTIPLIERS.length;i++){
      for(const j of [0,1,2])r.hit('lane',LANES[j],18,j)
      expect(r.factor).toBe(MULTIPLIERS[i])
      expect(r.lanes.every(l=>!l)).toBe(true)
    }
  })
  it('六项差异任务分别接受对应事件，晋升完整九级军衔',()=>{
    const r=new Rules()
    for(let cycle=0;cycle<2;cycle++)MISSIONS.forEach((m,i)=>{
      expect(r.missionInfo).toBe(m)
      for(let j=0;j<m.total;j++)r.advance(m.event)
      expect(r.mission).toBe((i+1)%6);expect(r.progress).toBe(0)
    })
    expect(RANKS).toHaveLength(9);expect(r.rank).toBe(8)
    expect(r.events.filter(e=>e.cue==='mission')).toHaveLength(12)
  })
  it('保球不消耗球数；三次摇台 TILT、禁得分并在下一球恢复',()=>{
    const g=new Pinball()
    g.rules.launch()
    setBall(g,0,-.91,0,-12);advance(g,.025)
    expect(g.balls[0].mode).toBe('ready');expect(g.rules.ball).toBe(1)
    g.nudge();g.nudge();g.nudge()
    expect(g.rules.tilted).toBe(true)
    const before=g.rules.score
    g.rules.hit('bumper',0,5)
    expect(g.rules.score).toBe(before)
    setBall(g,0,-.91,0,-12);advance(g,.025)
    expect(g.rules.ball).toBe(2);expect(g.rules.tilted).toBe(false)
    expect(g.rules.lastBonus).toBe(0)
    for(let i=0;i<2;i++){setBall(g,0,-.91,0,-12);advance(g,.025)}
    expect(g.rules.over).toBe(true)
  })
  it('静默弹离楔形死点，而正常长按停球不触发脱困',()=>{
    const game=new Pinball(), b=setBall(game,5.1,1.18,0,0)
    advance(game,2.4)
    expect(b.y).toBeGreaterThan(1.38)
    expect(game.rules.events).toHaveLength(0)
  })
})

describe('确定性压力路径',()=>{
  it('60,000 个物理子步保持动态、边界与数值稳定',()=>{
    let game=new Pinball(), active=0, launches=0, total=0
    let forceMulti=0, recoveries=0
    for(let i=0;i<60000;i++) {
      if(game.rules.over) {total+=game.rules.score;recoveries+=game.boundaryRecoveries;game=new Pinball()}
      if(!game.started)game.start()
      const ready=game.balls.some(b=>b.mode==='ready')
      if(ready&&!game.charging){ game.plunger(true); ++launches }
      if(game.charge>.30+(launches%3)*.27)game.plunger(false)
      for(const j of [0,1] as const) {
        const b=game.balls.find(b=>b.mode==='play'&&b.y<3.7&&b.y>2.4&&b.vy<0&& (j===0 ? b.x<0 : b.x>0))
        game.flip(j,!!b&&i<21500)
      }
      if((i===2400||i===15400)&&!ready&&!game.rules.multiball){lockShot(game);advance(game,.32);lockShot(game);forceMulti++}
      game.step()
      expect(game.ballBudget).toBeLessThanOrEqual(game.rules.multiball?3:1)
      if(!game.rules.over)expect(game.ballBudget).toBeGreaterThanOrEqual(1)
      game.rules.events.length=0
      for(const b of game.balls){
        active+=b.mode==='play'?1:0
        if(![b.x,b.y,b.z,b.vx,b.vy].every(Number.isFinite) || (b.mode==='play'&&b.y<14&&b.y>0.9&&b.x>4.57) || Math.abs(b.x)>5.63 || b.y>19.73 || b.idle>1.455 || b.z>3.1) {
          throw new Error(`第 ${i} 步越界或卡住：${JSON.stringify(b)}`)
        }
      }
    }
    expect(recoveries+game.boundaryRecoveries).toBe(0)
    expect(launches).toBeGreaterThan(0)
    expect(forceMulti).toBeGreaterThan(0)
    expect(active).toBeGreaterThan(12000)
    expect(total+game.rules.score).toBeGreaterThan(15000)
  })
})

const gapToRail = (p:XY,q:Rail) => {
  const near=closest(p.x,p.y,q.a.x,q.a.y,q.b.x,q.b.y)
  return Math.hypot(p.x-near.x,p.y-near.y)-q.r
}
// Both capsule segments are disjoint; the shortest centerline distance lies at an endpoint.
const minGap = (a:Rail,b:Rail) =>
  Math.min(gapToRail(a.a,b)-a.r,gapToRail(a.b,b)-a.r,gapToRail(b.a,a)-b.r,gapToRail(b.b,a)-b.r)

function aimedShot(side:0|1,point:number,vx:number) {
  const game=new Pinball(), angle=BAT.rest
  const {a,b,dir}=batPose(side,angle), qx=a.x+(b.x-a.x)*point,qy=a.y+(b.y-a.y)*point
  const ball=setBall(game,qx-dir*Math.sin(angle)*.50,qy+Math.cos(angle)*.50,vx,-11)
  game.flip(side,true)
  return {game,ball}
}

describe('精修回归',()=>{
  it('两内道和两外道满足实体净宽，球沿两侧内道滚入挡板击球区',()=>{
    for(const [i,{side,guides,slingRails,outWall}] of LOWER.entries()){
      const outer=i===0?LEFT_WALL:OUTLANE_RIGHT_WALL
      for(const guide of guides){
        expect(gapToRail(POSTS[6+i],guide)-POSTS[6+i].r).toBeGreaterThanOrEqual(.72)
        for(const sling of slingRails)expect(minGap(guide,sling)).toBeGreaterThanOrEqual(.72)
        for(const border of [outer,outWall])expect(minGap(guide,border)).toBeGreaterThanOrEqual(.68)
      }
      const game=new Pinball(), ball=setBall(game,LOWER_CENTER+side*3.51,6.2,0,-3.6)
      const {a,b}=batPose(i as 0|1,BAT.rest)
      let arrived=false
      for(let k=0;k<520;k++){
        game.step()
        const p=closest(ball.x,ball.y,a.x,a.y,b.x,b.y)
        if(ball.y>BAT.y&&p.t>.25&&p.t<.94&&Math.hypot(ball.x-p.x,ball.y-p.y)<=.47){arrived=true;break}
      }
      expect(arrived,'内道 '+side).toBe(true)
      expect(game.rules.events.some(e=>e.cue==='sling')).toBe(false)
    }
    const gap=batPose(1,BAT.rest).b.x-batPose(0,BAT.rest).b.x-2*BAT.radius
    expect(gap/(2*RADIUS)).toBeGreaterThanOrEqual(2)
    expect(gap/(2*RADIUS)).toBeLessThanOrEqual(2.25)
  })
  it('左挡板跨台直打进入曲速斜坡，实测入射比超过旧阈值',()=>{
    const {game,ball}=aimedShot(0,1.01,1.5)
    for(let i=0;i<125&&ball.mode==='play';i++)game.step()
    expect(ball.mode).toBe('ramp')
    expect(ball.vx/ball.vy).toBeGreaterThan(.57)
    expect(ball.vx/ball.vy).toBeLessThan(.95)
    expect(game.rules.events.filter(e=>['bumper','sling','target'].includes(e.cue))).toEqual([])
    expect(game.rules.combo).toBe(1)
  })
  it('右挡板不经落靶正面可直接击进虫洞',()=>{
    const {game,ball}=aimedShot(1,.985,0)
    advance(game,.26)
    expect(ball.mode).toBe('worm')
    expect(game.rules.targets.every(t=>!t)).toBe(true)
  })
  it('地面经过旋转门不触发，只有高架上行到门才转动',()=>{
    const game=new Pinball(), ball=setBall(game,SPINNER.x+.36,SPINNER.y-.25,0,11)
    advance(game,.038)
    expect(ball.y).toBeGreaterThan(SPINNER.y)
    expect(game.spinRate).toBe(0)
    expect(game.spinner).toBe(0)
    setBall(game,RAMP_MOUTH.x,RAMP_MOUTH.y-.07,0,17)
    for(let i=0;i<500&&ball.y<SPINNER.y;i++)game.step()
    expect(ball.mode).toBe('ramp')
    expect(game.spinRate).toBeGreaterThan(55)
  })
  it('固定锁球舱与超空间出口释放多球，每次释放检查球间净空',()=>{
    for(const p of EXTRA_BALL_FEEDS){
      expect(Math.min(...RAILS.map(rail=>gapToRail(p,rail)))).toBeGreaterThan(RADIUS+.17)
      for(const {x,y,r} of [...BUMPERS,...POSTS])expect(Math.hypot(p.x-x,p.y-y)-r).toBeGreaterThan(RADIUS+.17)
      for(const {x,y} of TARGETS)expect(Math.hypot(p.x-x,p.y-y)).toBeGreaterThan(RADIUS+.53)
    }
    const game=new Pinball();lockShot(game);advance(game,.32);lockShot(game)
    const ids=new Set([game.balls[0].id]);let generated=0
    for(let i=0;i<1250;i++){
      game.step()
      for(const b of game.balls.filter(b=>!ids.has(b.id))){
        expect(EXTRA_BALL_FEEDS.some(p=>Math.hypot(b.x-p.x,b.y-p.y)<.04)).toBe(true)
        expect(game.balls.every(q=>q===b||Math.hypot(b.x-q.x,b.y-q.y)>2*RADIUS+.15)).toBe(true)
        generated++;ids.add(b.id)
      }
    }
    expect(generated).toBe(2)
  })
  it.each([[.20,2],[.5,1],[.89,0]])('力度 %s 滚入通道 %s 后才计分，并避开顶弧与隔板',(power,lane)=>{
    const game=new Pinball();game.rules.skillLane=lane
    game.plunger(true);advance(game,1.14*power);game.plunger(false)
    const b=game.balls[0]
    let crossed=false
    for(let i=0;i<1800;i++){
      game.step()
      if(b.mode==='orbit'){
        expect(b.y+RADIUS+.08).toBeLessThanOrEqual(19.73)
        for(const arc of ARCS) {
          const angle=Math.atan2(b.y-arc.y,b.x-arc.x)
          if(angle>=arc.min&&angle<=arc.max)expect(Math.hypot(b.x-arc.x,b.y-arc.y)+RADIUS+.075).toBeLessThanOrEqual(arc.r)
        }
        for(const divider of ROLLOVER_DIVIDERS)expect(gapToRail(b,divider)).toBeGreaterThanOrEqual(RADIUS)
        expect(game.rules.score).toBe(0)
      }
      if(b.mode==='play'&&b.y>LANE_LINE)expect(game.rules.score).toBe(0)
      if(game.rules.score){
        expect(b.y).toBeLessThanOrEqual(LANE_LINE)
        expect(b.x).toBeCloseTo(LANES[lane],3)
        expect(game.rules.lanes).toEqual([0,1,2].map(i=>i===lane))
        expect(game.rules.events.find(e=>e.cue==='skill')?.index).toBe(lane)
        expect(game.rules.score).toBe(8150)
        crossed=true;break
      }
    }
    expect(crossed).toBe(true)
  })
})

describe('第二代球台',()=>{
  it('小球真实漏出中缝；中央防漏柱默认无碰撞，清靶升起后有效并预警收回',()=>{
    expect(2*RADIUS).toBeCloseTo(.38)
    const direct=new Pinball(), b=setBall(direct,LOWER_CENTER,3.4,0,-11)
    expect(direct.rules.postActive).toBe(false)
    advance(direct,.38)
    expect(b.y).toBeLessThan(.7);expect(direct.rules.ball).toBe(2)
    const rescued=new Pinball()
    for(let i=0;i<4;i++)rescued.rules.hit('target',0,10,i)
    const saved=setBall(rescued,GRAVITY_POST.x,3.4,0,-11)
    advance(rescued,.14)
    expect(saved.vy).toBeGreaterThan(6)
    expect(rescued.rules.ball).toBe(1)
    expect(rescued.rules.events.some(e=>e.headline==='中央防漏柱救球')).toBe(true)
    rescued.rules.tick(5.7)
    expect(rescued.rules.postWarning).toBe(true)
    rescued.rules.tick(1.6)
    expect(rescued.rules.postActive).toBe(false)
    setBall(rescued,GRAVITY_POST.x,3.4,0,-11)
    advance(rescued,.38)
    expect(rescued.rules.ball).toBe(2)
  })
  it('没有护盾时，左右外道都消耗本球；发球和多球保球按 4.5 / 8 秒到期',()=>{
    for(const {side} of LOWER){
      const g=new Pinball()
      setBall(g,LOWER_CENTER+side*4.48,6.7,0,-7)
      advance(g,2.7)
      expect(g.rules.ball,'外道 '+side).toBe(2)
      expect(g.rules.events.some(e=>e.cue==='save')).toBe(false)
    }
    const r=new Rules()
    r.launch();expect(r.save).toBe(LAUNCH_SAVE);expect(r.save).toBe(4.5)
    const multi=new Pinball();lockShot(multi);advance(multi,.32);lockShot(multi);advance(multi,1.2)
    expect(multi.rules.save).toBeCloseTo(MULTI_SAVE,1);expect(MULTI_SAVE).toBe(8)
    r.tick(8);expect(r.save).toBe(0)
  })
  it('右键联动上挡板，可切过球台实际打中对侧攻击缓冲器',()=>{
    const g=new Pinball(), {a,b,dir}=batPose(2,UPPER_BAT.rest), angle=UPPER_BAT.rest, t=.74
    const ball=setBall(g,a.x+(b.x-a.x)*t-dir*Math.sin(angle)*.39,a.y+(b.y-a.y)*t+Math.cos(angle)*.39,0,-9)
    g.flip(1,true);advance(g,.032)
    expect(g.bats[2].angle).toBeCloseTo(UPPER_BAT.up,3)
    expect(g.bats[1].angle).toBeGreaterThan(.45)
    expect(g.bats[0].angle).toBe(BAT.rest)
    expect(ball.vx).toBeLessThan(-12)
    advance(g,.12)
    expect(g.rules.events.find(e=>e.cue==='bumper')?.index).toBe(1)
    g.flip(1,false);advance(g,.062)
    expect(g.bats[2].angle).toBeCloseTo(UPPER_BAT.rest,3)
  })
  it('六个站立靶真实反弹；燃料续航、红灯、停表与增压双倍循环',()=>{
    const g=new Pinball(), r=g.rules
    r.tick(66)
    expect(r.fuelLow).toBe(true);expect(r.guidance.fuel).toBe('red')
    r.tick(18);r.hit('bumper',0,14);expect(r.progress).toBe(0)
    for(const [j,p] of TARGETS.slice(4,10).entries()){
      const ball=setBall(g,p.x,p.y-.35,0,11)
      advance(g,.022)
      expect(ball.vy,`立靶 ${j+4}`).toBeLessThan(0)
      expect(r.events.some(e=>e.cue===(j<3?'fuel':'boost')&&e.index===j+4)).toBe(true)
    }
    expect(r.fuel).toBeGreaterThan(.99);expect(r.guidance.fuel).toBe('off')
    expect(r.targets.every(t=>!t)).toBe(true)
    expect(r.scoringFactor).toBe(2)
    const score=r.score
    r.hit('bumper',0,14);expect(r.progress).toBe(1)
    expect(r.score-score).toBeGreaterThanOrEqual(700)
    r.tick(14);expect(r.scoringFactor).toBe(1)
    r.fuel=.1;r.hit('lane',LANES[0],LANE_LINE)
    expect(r.fuel).toBeCloseTo(.33)
  })
  it('每根橡胶桩都参与连续碰撞；超空间弹射槽实际捕获、蓄力、发射并逐级奖励',()=>{
    for(const [i,p] of POSTS.entries()){
      const g=new Pinball()
      const direction=i===6||i===7?-1:1
      const ball=setBall(g,p.x,p.y-direction*(p.r+RADIUS+.035),0,direction*8)
      for(let step=0;step<8&&!g.rules.events.some(e=>e.cue==='rubber'&&e.index===i);step++)g.step()
      expect(g.rules.events.some(e=>e.cue==='rubber'&&e.index===i),'立柱 '+i).toBe(true)
      expect(direction*ball.vy).toBeLessThan(-5)
    }
    const g=new Pinball()
    for(let i=1;i<=5;i++){
      const ball=setBall(g,KICKOUT.x,KICKOUT.y-.56,0,8)
      advance(g,.028)
      expect(ball.mode).toBe('kickout');expect(g.rules.hyper).toBe(i)
      expect(g.rules.guidance.kick).toBe('cyan')
      advance(g,.50)
      expect(ball.mode).toBe('eject');expect(ball.vy).toBeGreaterThan(-12);expect(ball.vx).toBeLessThan(-3)
    }
    expect(g.rules.events.filter(e=>e.cue==='kickFire')).toHaveLength(5)
    expect(g.rules.postActive).toBe(true)
  })
  it.each([[.325,.275],[.45,.425],[.5,.625]])('左主挡板角度 %s、触点 %s 可以直瞄左环道',(angle,t)=>{
    const g=new Pinball(), d=BAT.radius+RADIUS+.043
    const {a,b,dir}=batPose(0,angle)
    const ball=setBall(g,a.x+(b.x-a.x)*t-dir*Math.sin(angle)*d,a.y+(b.y-a.y)*t+Math.cos(angle)*d,0,-10)
    g.bats[0].angle=angle
    g.flip(0,true)
    for(let i=0;i<600&&ball.mode==='play';i++)g.step()
    expect(ball.mode).toBe('leftOrbit')
    expect(g.rules.events.map(e=>e.cue)).toEqual(['flip'])
  })
  it('左侧高速环道跑完整圈并从顶部实球入道；止回门挡住逆向回球',()=>{
    const g=new Pinball(), ball=setBall(g,LEFT_ORBIT.x,LEFT_ORBIT.y-.065,0,18)
    g.rules.mission=1
    advance(g,.018);expect(ball.mode).toBe('leftOrbit')
    expect(g.rules.progress).toBe(0)
    let top=0
    for(let i=0;i<980&&ball.mode==='leftOrbit';i++){g.step();top=Math.max(top,ball.y)}
    expect(top).toBeGreaterThan(19.1);expect(top).toBeLessThan(19.4)
    expect(ball.mode).toBe('play');expect(ball.x).toBeCloseTo(LANES[0])
    expect(g.rules.progress).toBe(0)
    advance(g,.12);expect(g.rules.lanes[0]).toBe(true)
    const reverse=setBall(g,LEFT_ORBIT.x,ORBIT_GATE.a.y+.34,0,-12)
    advance(g,.04)
    expect(reverse.vx).toBeGreaterThan(4)
    advance(g,.25)
    expect(reverse.x).toBeGreaterThan(ORBIT_GATE.b.x)
    expect(reverse.y).toBeGreaterThan(ORBIT_GATE.b.y-.4)
  })
  it('通道结构留出至少 1.5 个球径；左环道整条线路避开柱和顶弧',()=>{
    const min=1.5*(2*RADIUS)
    expect(minGap(OUTLANE_RIGHT_WALL,RAILS[2])).toBeGreaterThan(min)
    expect(5.70-.08-PLUNGER.x).toBeGreaterThan(RADIUS*2)
    expect(PLUNGER.x-(4.60+.09)).toBeGreaterThan(RADIUS*2)
    expect(2*RAMP_ENTRY_HALF).toBeGreaterThan(min)
    for(const [i,lane] of LANES.entries()){
      expect(minGap(ROLLOVER_DIVIDERS[i],ROLLOVER_DIVIDERS[i+1])).toBeGreaterThan(min)
      for(const p of POSTS.filter(p=>p.y>16))expect(Math.abs(lane-p.x)-p.r).toBeGreaterThan(min)
    }
    for(const q of ORBIT_GUIDES)expect(minGap(LEFT_WALL,q)).toBeGreaterThan(min)
    for(let i=0;i<=400;i++){
      const p=leftOrbitAt(i/400)
      for(const q of [...POSTS,...BUMPERS])expect(Math.hypot(p.x-q.x,p.y-q.y)-q.r).toBeGreaterThan(RADIUS+.10)
      for(const q of ROLLOVER_DIVIDERS)expect(gapToRail(p,q)).toBeGreaterThan(RADIUS)
      expect(p.y+RADIUS+.08).toBeLessThan(19.73)
      const a=ARCS[0]
      if(p.x<a.x&&p.y>a.y)expect(Math.hypot(p.x-a.x,p.y-a.y)+RADIUS+.075).toBeLessThan(a.r)
    }
  })
  it('指引只亮当前任务、锁球机会和燃料危险，切换后立即更新',()=>{
    const r=new Rules()
    expect(Object.entries(r.guidance).filter(([,x])=>x!=='off')).toEqual([['attack','gold']])
    for(let i=0;i<6;i++)r.hit('bumper',0,14)
    expect(r.guidance).toMatchObject({attack:'off',fuel:'gold',orbit:'gold'})
    r.hit('target',-3.7,8.84,10)
    expect(r.mission).toBe(2);expect(r.guidance.worm).toBe('gold')
    for(let i=0;i<4;i++)r.hit('target',0,10,i)
    expect(r.guidance).toMatchObject({worm:'cyan',warp:'cyan'});expect(r.lock).toBe(0)
    r.fuel=.18;expect(r.guidance.fuel).toBe('red')
    r.fuel=0;expect(r.objective).toContain('红色')
    r.tilt=1;expect(Object.values(r.guidance).every(l=>l==='off')).toBe(true)
  })
})
