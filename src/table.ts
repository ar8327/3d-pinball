export type XY = { x: number; y: number }
export const RADIUS = .27
export const BAT = { x: 2.33, y: 2.47, length: 1.85, radius: .19, rest: -.39, up: .55 }
export const PLUNGER = { x: 5.10, y: 1.34 }
export const BUMPERS = [
  { x: -2.65, y: 14.20, r: .72, color: '#55e6ff' },
  { x: -.46, y: 15.48, r: .72, color: '#ffc071' },
  { x: 1.73, y: 14.19, r: .72, color: '#f47bd0' },
  { x: -.45, y: 12.45, r: .64, color: '#57e9ed' },
]
export const LANES = [-2.67, -1.14, .40]
export const TARGETS = [-3.65, -2.83, -2.01, -1.19].map((x, i) => ({ x, y: 10.18 + i * .19 }))
export const WORM = { x: -4.27, y: 12 }
export const SPINNER = { x: 2.98, y: 10.05 }
export const RAMP_MOUTH = { x: 3.00, y: 7.94 }
export const RAMP_END = { x: -3.43, y: 3.78 }
export const RAMP_POINTS = [
  [3, 7.94, 0], [3.09, 10.6, .71], [3.25, 13, 1.56], [3.24, 15.72, 2.26],
  [2.42, 17.69, 2.63], [.68, 18.13, 2.78], [-1.45, 17.86, 2.83], [-3.36, 16.92, 2.8],
  [-4.38, 14.88, 2.68], [-4.46, 11.58, 2.21], [-4.17, 8.36, 1.76], [-3.70, 6.22, 1.14],
  [-3.43, 3.78, 0],
] as const

export function rampAt(t: number) {
  const n = RAMP_POINTS.length - 1
  const q = Math.min(n, Math.max(0, t * n)), i = Math.min(n - 1, Math.floor(q)), k = q - i
  const a = RAMP_POINTS[Math.max(0, i - 1)], b = RAMP_POINTS[i], c = RAMP_POINTS[i + 1], d = RAMP_POINTS[Math.min(n, i + 2)]
  const v = (axis: 0 | 1 | 2) => {
    const p = a[axis], u = b[axis], w = c[axis], s = d[axis]
    return .5 * (2*u + (-p+w)*k + (2*p-5*u+4*w-s)*k*k + (-p+3*u-3*w+s)*k*k*k)
  }
  return { x: v(0), y: v(1), z: Math.max(0, v(2)) }
}

export type Rail = { a: XY; b: XY; r: number; kind: 'wall' | 'sling'; index?: number }
const rail = (ax: number, ay: number, bx: number, by: number, r = .08, index?: number): Rail =>
  ({ a: { x: ax, y: ay }, b: { x: bx, y: by }, r, kind: index === undefined ? 'wall' : 'sling', index })
export const RAILS = [
  // Outline; roof corners are true circular arcs.
  rail(-5.70, .05, -5.70, 17.86), rail(-3.83, 19.73, 3.83, 19.73), rail(5.70, 17.86, 5.70, .05),
  rail(-5.70, .05, -1.48, -.58), rail(5.70, .05, 1.48, -.58),
  // Shooter lane; the shooter mode may pass its closed return gate.
  rail(4.48, .78, 4.48, 14.40, .09), rail(4.48, .78, 5.70, .78), rail(4.48, 14.4, 4.60, 16.72), rail(4.60, 16.72, 5.70, 17.29, .07),
  // Upper rollover lane dividers.
  rail(-3.40, 16.45, -3.40, 18.54, .10), rail(-1.91, 16.75, -1.91, 18.78, .11),
  rail(-.37, 16.94, -.37, 18.79, .11), rail(1.15, 16.72, 1.15, 18.59, .11),
  // Mid-field static posts and orbit guides.
  rail(-5.64, 15.3, -4.92, 16.93), rail(-4.33, 13.71, -4.33, 14.11, .13),
  rail(1.40, 12.87, 1.65, 12.55, .105),
  // Inlane guides, slings, and exits into the flippers.
  rail(-4.66, 6.94, -4.66, 4.22, .10), rail(-4.66, 4.22, -2.85, 2.69, .10),
  rail(3.61, 6.94, 3.64, 4.20, .10), rail(3.64, 4.20, 2.84, 2.72, .10),
  rail(-3.72, 6.67, -2.42, 4.48, .13, 0), rail(-2.42, 4.48, -3.78, 5.15),
  rail(-3.78, 5.15, -3.72, 6.67),
  rail(3.01, 6.64, 1.74, 4.50, .13, 1), rail(1.74, 4.50, 3.14, 5.13),
  rail(3.14, 5.13, 3.01, 6.64),
  rail(-5.67, 3.03, -3.96, 1.62), rail(4.48, 3.45, 3.30, 1.76),
]
export const ARCS = [
  { x: -3.83, y: 17.86, r: 1.87, min: Math.PI / 2, max: Math.PI },
  { x: 3.83, y: 17.86, r: 1.87, min: 0, max: Math.PI / 2 },
]
export const RANKS = ['见习生', '少尉', '中尉', '上尉', '舰长', '舰队司令']
export const MULTIPLIERS = [1, 2, 3, 5, 8, 10]
export const MISSIONS = [
  { title: '陨石清扫', code: 'ASTEROID SWEEP', hint: '命中星云缓冲器 6 次', event: 'bumper', total: 6, award: 9000 },
  { title: '曲速充能', code: 'WARP CHARGE', hint: '完成曲速斜坡或转动旋转门', event: 'warp', total: 5, award: 15000 },
  { title: '护盾超载', code: 'SHIELD OVERLOAD', hint: '击落 4 个目标靶', event: 'drop', total: 4, award: 24000 },
  { title: '黑洞决战', code: 'BLACK HOLE', hint: '进入虫洞或赢得多球大奖', event: 'hyperspace', total: 3, award: 40000 },
] as const
