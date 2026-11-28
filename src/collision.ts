import type { XY } from './table'

export type Hit = { t: number; nx: number; ny: number; depth: number }

export function closest(x: number, y: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay
  const t = Math.max(0, Math.min(1, ((x - ax)*dx + (y - ay)*dy) / (dx*dx + dy*dy || 1)))
  return { x: ax + dx*t, y: ay + dy*t, t }
}

export function sweepCircle(x: number, y: number, dx: number, dy: number, cx: number, cy: number, r: number): Hit | undefined {
  const px = x - cx, py = y - cy, c = px*px + py*py - r*r
  if (c < -1e-9) {
    const d = Math.hypot(px, py)
    return { t: 0, nx: d ? px/d : 1, ny: d ? py/d : 0, depth: r-d }
  }
  const a = dx*dx + dy*dy, b = px*dx + py*dy, disc = b*b - a*c
  if (a < 1e-14 || b >= 0 || disc < 0) return
  const t = (-b - Math.sqrt(disc))/a
  if (t < -1e-6 || t > 1) return
  return { t: Math.max(0,t), nx: (px+dx*t)/r, ny: (py+dy*t)/r, depth: 0 }
}

export function sweepCapsule(x: number, y: number, dx: number, dy: number, a: XY, b: XY, r: number): Hit | undefined {
  if (x+Math.max(0,dx) < Math.min(a.x,b.x)-r || x+Math.min(0,dx) > Math.max(a.x,b.x)+r ||
      y+Math.max(0,dy) < Math.min(a.y,b.y)-r || y+Math.min(0,dy) > Math.max(a.y,b.y)+r) return
  const sx = b.x-a.x, sy = b.y-a.y, length = Math.hypot(sx,sy), ux = sx/length, uy = sy/length
  if (!length) return sweepCircle(x,y,dx,dy,a.x,a.y,r)
  const lateral = (x-a.x)*-uy + (y-a.y)*ux, approach = dx*-uy + dy*ux
  const along = (x-a.x)*ux + (y-a.y)*uy, stride = dx*ux+dy*uy
  if (along >= 0 && along <= length && Math.abs(lateral) < r-1e-8) {
    const sign = lateral < 0 || (lateral === 0 && approach > 0) ? -1 : 1
    return { t: 0, nx: -uy*sign, ny: ux*sign, depth: r-Math.abs(lateral) }
  }
  let best = sweepCircle(x,y,dx,dy,a.x,a.y,r)
  const tip = sweepCircle(x,y,dx,dy,b.x,b.y,r)
  if (tip && (!best || tip.t < best.t)) best = tip
  for (const sign of [-1,1]) {
    if (approach*sign >= 0) continue
    const t = (r*sign-lateral)/approach, u = along+stride*t
    if (t >= 0 && t <= 1 && u >= 0 && u <= length && (!best || t < best.t)) best = { t, nx: -uy*sign, ny: ux*sign, depth: 0 }
  }
  return best
}

// The playable side of these quarter-circle rails is the inside.
export function sweepArc(x: number, y: number, dx: number, dy: number, arc: { x: number; y: number; r: number; min: number; max: number }, ballR: number): Hit | undefined {
  if (y + Math.max(0,dy) < arc.y || (arc.min === 0 && x + Math.max(0,dx) < arc.x) ||
    (arc.max === Math.PI && x + Math.min(0,dx) > arc.x)) return
  const px = x-arc.x, py = y-arc.y, r = arc.r-ballR
  const insideSector = (ax: number, ay: number) => {
    const angle = Math.atan2(ay,ax)
    return angle >= arc.min-1e-7 && angle <= arc.max+1e-7
  }
  const l = Math.hypot(px,py)
  if (l > r+1e-8 && insideSector(px,py)) return {t:0,nx:-px/l,ny:-py/l,depth:l-r}
  const a = dx*dx+dy*dy, b = px*dx+py*dy, disc = b*b-a*(l*l-r*r)
  if (a < 1e-14 || disc < 0) return
  const t = (-b+Math.sqrt(disc))/a, ex = px+dx*t, ey = py+dy*t
  if (t >= 0 && t <= 1 && insideSector(ex,ey)) return { t, nx: -ex/r, ny: -ey/r, depth: 0 }
}
