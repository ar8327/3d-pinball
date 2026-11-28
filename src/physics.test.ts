import { describe, expect, it } from 'vitest'
import { sweepArc, sweepCapsule, sweepCircle } from './collision'
import { batPose, Pinball, STEP } from './physics'
import type { Ball } from './physics'
import { Rules } from './rules'
import { ARCS, BAT, BUMPERS, LANES, MISSIONS, MULTIPLIERS, PLUNGER, RADIUS, RAMP_END, RAMP_MOUTH, TARGETS, WORM, rampAt } from './table'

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
      const b=setBall(game,-sign*(BAT.x-.89),BAT.y+1.59,0,-41)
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
    const b=setBall(game,-BAT.x+.19,BAT.y+.71,0,-.4)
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
    advance(game,1.4)
    expect(b.z).toBeGreaterThan(2)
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
