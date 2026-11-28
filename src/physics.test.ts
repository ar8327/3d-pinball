import { describe, expect, it } from 'vitest'
import { closest, sweepArc, sweepCapsule, sweepCircle } from './collision'
import { batPose, Pinball, STEP } from './physics'
import type { Rail, XY } from './table'
import type { Ball } from './physics'
import { Rules } from './rules'
import { ARCS, BAT, BUMPERS, EXTRA_BALL_FEEDS, LANES, LANE_LINE, LOWER, LOWER_CENTER, MISSIONS, MULTIPLIERS, PLUNGER, RAILS, RADIUS, RAMP_END, RAMP_MOUTH, SPINNER, TARGETS, WORM, rampAt } from './table'

const advance = (p:Pinball,sec:number) => { for(let i=0;i<Math.round(sec/STEP);i++)p.step() }
function setBall(g:Pinball,x:number,y:number,vx:number,vy:number): Ball {
  g.start()
  return Object.assign(g.balls[0],{x,y,vx,vy,z:0,mode:'play' as const,cooldown:0,t:0,idle:0,cradle:0})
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
    expect(ball.x).toBeLessThan(5.42)
    const roof=new Pinball(), corner=setBall(roof,4.56,18.19,26,30)
    advance(roof,.045)
    expect(corner.x).toBeLessThan(5.47)
    expect(corner.y).toBeLessThan(19.41)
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
      setBall(game,qx-dir*Math.sin(angle)*.49,qy+Math.cos(angle)*.49,0,-10)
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
    expect(b.y-BAT.y).toBeCloseTo(.66,1)
    game.flip(0,false)
    advance(game,.25)
    expect(b.cradle).toBe(0)
    expect(b.y).toBeLessThan(BAT.y+.55)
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
    expect(game.rules.save).toBeGreaterThan(9)
    expect(game.rules.lanes[1]).toBe(true)
    expect(game.rules.score).toBeGreaterThanOrEqual(8150)
    expect(game.rules.events.some(e=>e.cue==='skill')).toBe(true)
  })
  it('四个实体星云缓冲器都能主动弹射并计分',()=>{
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
  it('锁球虫洞触发三球并开启护盾；第三次斜坡出超级大奖',()=>{
    const game=new Pinball()
    game.rules.lock=1
    const b=setBall(game,WORM.x,WORM.y-.55,0,11)
    advance(game,.045)
    expect(b.mode).toBe('worm')
    expect(game.rules.multiball).toBe(true)
    advance(game,.68)
    expect(game.balls).toHaveLength(3)
    expect(game.rules.save).toBeGreaterThan(13)
    expect(b.mode).toBe('play')
    for(let i=0;i<3;i++)game.rules.hit('ramp',3,8)
    expect(game.rules.jackpot).toBe(3)
    expect(game.rules.events.some(e=>e.headline==='SUPER JACKPOT!')).toBe(true)
    expect(game.rules.score).toBeGreaterThan(90000)
  })
  it('实体落靶复位并点亮护盾与锁球，护盾在左外道工作',()=>{
    const game=new Pinball()
    TARGETS.forEach((p,i)=>{
      setBall(game,p.x,p.y-.49,0,12)
      advance(game,.028)
      expect(game.rules.targets[i]).toBe(true)
    })
    expect(game.rules.kickback).toBe(true);expect(game.rules.lockLit).toBe(true)
    const b=setBall(game,-5.16,4.4,0,-8)
    advance(game,.02)
    expect(b.vy).toBeGreaterThan(16);expect(game.rules.kickback).toBe(false)
    advance(game,2.3)
    expect(game.rules.targets).toEqual([false,false,false,false])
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
  it('四项任务顺序完成、晋升并以多球结束黑洞决战',()=>{
    const r=new Rules()
    const cues=['bumper','spinner','target','worm'] as const
    MISSIONS.forEach((m,i)=>{
      expect(r.missionInfo).toBe(m)
      for(let j=0;j<m.total;j++)r.hit(cues[i],0,0,j)
      expect(r.mission).toBe(i+1);expect(r.rank).toBe(i+1)
      expect(r.progress).toBe(0)
    })
    expect(r.multiball).toBe(true)
    expect(r.events.filter(e=>e.cue==='mission')).toHaveLength(4)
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
  it('30,000 个物理子步保持动态、边界与数值稳定',()=>{
    let game=new Pinball(), active=0, launches=0, total=0
    let forceMulti=0
    for(let i=0;i<30000;i++) {
      if(game.rules.over) {total+=game.rules.score;game=new Pinball()}
      if(!game.started)game.start()
      const ready=game.balls.some(b=>b.mode==='ready')
      if(ready&&!game.charging){ game.plunger(true); ++launches }
      if(game.charge>.30+(launches%3)*.27)game.plunger(false)
      for(const j of [0,1] as const) {
        const b=game.balls.find(b=>b.mode==='play'&&b.y<3.7&&b.y>2.4&&b.vy<0&& (j===0 ? b.x<0 : b.x>0))
        game.flip(j,!!b&&i<21500)
      }
      if(i<19000&&i%3500===2400&&!ready&&!game.rules.multiball){game.rules.startMultiball();forceMulti++}
      game.step()
      game.rules.events.length=0
      for(const b of game.balls){
        active+=b.mode==='play'?1:0
        if(![b.x,b.y,b.z,b.vx,b.vy].every(Number.isFinite) || (b.mode==='play'&&b.y<15&&b.x>4.72) || Math.abs(b.x)>5.63 || b.y>19.98 || b.idle>1.455 || b.z>3.1) {
          throw new Error(`第 ${i} 步越界或卡住：${JSON.stringify(b)}`)
        }
      }
    }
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
      const outer=i===0?RAILS[0]:RAILS[5]
      for(const guide of guides){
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
    expect(gap).toBeCloseTo(.68,2)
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
    expect(game.rules.targets).toEqual([false,false,false,false])
  })
  it('地面经过旋转门不触发，只有高架上行到门才转动',()=>{
    const game=new Pinball(), ball=setBall(game,SPINNER.x,SPINNER.y-.25,0,11)
    advance(game,.08)
    expect(ball.y).toBeGreaterThan(SPINNER.y)
    expect(game.spinRate).toBe(0)
    expect(game.spinner).toBe(0)
    setBall(game,RAMP_MOUTH.x,RAMP_MOUTH.y-.07,0,17)
    for(let i=0;i<500&&ball.y<SPINNER.y;i++)game.step()
    expect(ball.mode).toBe('ramp')
    expect(game.spinRate).toBeGreaterThan(55)
  })
  it('多球实际生成前检查障碍物净空和已有球；首选被占用时会换位置',()=>{
    for(const p of EXTRA_BALL_FEEDS){
      expect(Math.min(...RAILS.map(rail=>gapToRail(p,rail)))).toBeGreaterThan(RADIUS+.17)
      for(const {x,y,r} of BUMPERS)expect(Math.hypot(p.x-x,p.y-y)-r).toBeGreaterThan(RADIUS+.17)
      for(const {x,y} of TARGETS)expect(Math.hypot(p.x-x,p.y-y)).toBeGreaterThan(RADIUS+.53)
    }
    for(const blocked of [false,true]){
      const game=new Pinball();game.start()
      if(blocked)Object.assign(game.balls[0],{x:EXTRA_BALL_FEEDS[0].x,y:EXTRA_BALL_FEEDS[0].y})
      game.rules.startMultiball()
      const ids=new Set([game.balls[0].id])
      let generated=0
      for(let i=0;i<390;i++){
        game.step()
        for(const b of game.balls.filter(b=>!ids.has(b.id))){
          expect(EXTRA_BALL_FEEDS.some(p=>b.x===p.x&&b.y===p.y)).toBe(true)
          expect(game.balls.every(q=>q===b||Math.hypot(b.x-q.x,b.y-q.y)>2*RADIUS+.15)).toBe(true)
          generated++;ids.add(b.id)
        }
      }
      expect(generated).toBe(2)
    }
  })
  it.each([[.20,2],[.5,1],[.89,0]])('力度 %s 滚入通道 %s 后才计分，并避开顶弧与隔板',(power,lane)=>{
    const game=new Pinball();game.rules.skillLane=lane
    game.plunger(true);advance(game,1.14*power);game.plunger(false)
    const b=game.balls[0]
    let crossed=false
    for(let i=0;i<1050;i++){
      game.step()
      if(b.mode==='orbit'){
        expect(b.y+RADIUS+.08).toBeLessThanOrEqual(19.73)
        for(const arc of ARCS) {
          const angle=Math.atan2(b.y-arc.y,b.x-arc.x)
          if(angle>=arc.min&&angle<=arc.max)expect(Math.hypot(b.x-arc.x,b.y-arc.y)+RADIUS+.075).toBeLessThanOrEqual(arc.r)
        }
        for(const divider of RAILS.slice(9,13))expect(gapToRail(b,divider)).toBeGreaterThanOrEqual(RADIUS)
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
