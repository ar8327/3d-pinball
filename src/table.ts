export type XY = { x: number; y: number }
export const RADIUS = .27
export const LOWER_CENTER = -.61
export const BAT = { x: 2.335, y: 2.47, length: 1.95, radius: .19, rest: -.39, up: .55 }
export const PLUNGER = { x: 5.10, y: 1.34 }
export const BUMPERS = [
  { x: -2.65, y: 14.20, r: .72, color: '#55e6ff' },
  { x: -.46, y: 15.48, r: .72, color: '#ffc071' },
  { x: 1.73, y: 14.19, r: .72, color: '#f47bd0' },
  { x: -.45, y: 12.45, r: .64, color: '#57e9ed' },
]
export const LANES = [-2.67, -1.14, .40]
export const TARGETS = [-2.45, -1.63, -.81, .01].map((x, i) => ({ x, y: 10.18 + i * .19 }))
export const WORM = { x: -4.29, y: 11.95 }
export const EXTRA_BALL_FEEDS = [
  { x: -4.45, y: 15.55, vx: 4.6, vy: -10.1 },
  { x: 3.23, y: 14.48, vx: -3.2, vy: -10.8 },
  { x: 1.93, y: 17.10, vx: 2.2, vy: -8.1 },
] as const
export const SPINNER = { x: 2.98, y: 10.05 }
export const RAMP_MOUTH = { x: 2.80, y: 7.94 }
export const RAMP_END = { x: -4.03, y: 3.91 }
export const RAMP_POINTS = [
  [RAMP_MOUTH.x, RAMP_MOUTH.y, 0], [3.00, 10.55, .69], [3.24, 12.56, 1.43], [3.08, 13.57, 1.81],
  [2.38, 14.02, 1.93], [.67, 14.18, 2.01], [-1.23, 14.16, 2.00], [-3.12, 13.99, 1.98],
  [-4.31, 13.39, 1.96], [-4.60, 11.58, 1.82], [-4.56, 8.36, 1.47], [-4.42, 6.29, 1.06],
  [RAMP_END.x, RAMP_END.y, 0],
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
export const SHOOTER_GATE = rail(4.60,16.72,5.70,17.29,.07)
export const LOWER = ([-1,1] as const).map((side,index) => {
  const x=(d:number)=>LOWER_CENTER+side*d
  const sling = [
    {x:x(2.95),y:6.66}, {x:x(2.06),y:4.64}, {x:x(3.00),y:5.19},
  ] as const
  const guides = [
    rail(x(4.02),7.03,x(4.02),4.28,.10),
    rail(x(4.02),4.28,x(BAT.x+.49),2.70,.10),
  ]
  const slingRails = [
    rail(sling[0].x,sling[0].y,sling[1].x,sling[1].y,.13,index),
    rail(sling[1].x,sling[1].y,sling[2].x,sling[2].y),
    rail(sling[2].x,sling[2].y,sling[0].x,sling[0].y),
  ]
  const outWall = rail(x(5.09),3.09,x(3.77),1.66)
  return {side,sling,guides,slingRails,outWall}
})
export const LANE_LINE = 18.05
export const laneForCharge = (power:number) => power < .33 ? 2 : power < .68 ? 1 : 0
export const SHOOTER_ARC_START = 16.52
export const SHOOTER_ARC_END = 18.99
export function shooterAt(t:number,lane:number) {
  const u=1-t, goal=LANES[lane]
  // One tangent out of the shooter and one straight down into the lane.
  return {
    x:u*u*u*PLUNGER.x+3*u*u*t*4.90+3*u*t*t*goal+t*t*t*goal,
    y:u*u*u*SHOOTER_ARC_START+3*u*u*t*19.75+3*u*t*t*19.46+t*t*t*SHOOTER_ARC_END,
  }
}
export const RAILS = [
  // Outline; roof corners are true circular arcs.
  rail(-5.70, .05, -5.70, 17.86), rail(-3.83, 19.73, 3.83, 19.73), rail(5.70, 17.86, 5.70, .05),
  rail(-5.70, .05, -1.48, -.58), rail(5.70, .05, 1.48, -.58),
  // Shooter lane; the shooter mode may pass its closed return gate.
  rail(4.48, .78, 4.48, 14.40, .09), rail(4.48, .78, 5.70, .78), rail(4.48, 14.4, 4.60, 16.72), SHOOTER_GATE,
  // Upper rollover lane dividers.
  rail(-3.40, 16.45, -3.40, 18.54, .10), rail(-1.91, 16.75, -1.91, 18.78, .11),
  rail(-.37, 16.94, -.37, 18.79, .11), rail(1.15, 16.72, 1.15, 18.59, .11),
  // Mid-field static posts and orbit guides.
  rail(-5.64, 15.3, -4.92, 16.93), rail(-4.33, 13.71, -4.33, 14.11, .13),
  rail(1.40, 12.87, 1.65, 12.55, .105),
  // Mirrored around the usable playfield, not around the cabinet and shooter chute.
  ...LOWER.flatMap(({guides,slingRails,outWall})=>[...guides,...slingRails,outWall]),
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
