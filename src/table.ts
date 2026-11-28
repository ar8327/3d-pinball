export type XY = { x: number; y: number }
export const RADIUS = .19
export const LOWER_CENTER = -.61
export const BAT = { x: 2.40, y: 2.47, length: 1.95, radius: .19, rest: -.39, up: .55 }
export const POST_UP = 7
export const GRAVITY_POST = { x:LOWER_CENTER, y:1.78, r:.27 }
export const UPPER_BAT = { x:3.68, y:10.96, length:1.27, radius:.15, rest:-.56, up:.42 }
export const BATS = [
  {...BAT,x:LOWER_CENTER-BAT.x,dir:1,side:0},
  {...BAT,x:LOWER_CENTER+BAT.x,dir:-1,side:1},
  {...UPPER_BAT,dir:-1,side:1},
] as const
export const OUTLANE_LINE = 4.08
export const DRAIN_LINE = .68
export const LAUNCH_MARKINGS = {arrows:[4.15,4.95,5.65],power:[2.22,2.64,3.06],hyper:3.65}
export const PLUNGER = { x: 5.10, y: 1.34 }
export const BUMPERS = [
  { x:-2.65, y:14.20, r:.72, color:'#df4140' },
  { x:-.46, y:15.48, r:.72, color:'#eeac27' },
  { x:1.73, y:14.19, r:.72, color:'#269fdb' },
  { x:-.45, y:12.45, r:.64, color:'#287ccd' },
  { x:3.05, y:12.85, r:.47, color:'#eec94b' },
]
export const LANES = [-2.67, -1.14, .40]
const bank = (xs:number[],y:number,rise:number) => xs.map((x,i)=>({x,y:y+rise*i}))
export const TARGET_BANKS = [
  { kind:'shield', color:0xe14945, targets:bank([-2.45,-1.63,-.81,.01],10.18,.19) },
  { kind:'fuel', color:0x3b9edf, targets:bank([2.06,2.86,3.66],17.19,-.24) },
  { kind:'boost', color:0xf1b747, targets:bank([-.40,.25,.90],9.10,-.20) },
  { kind:'mission', color:0x9c82ef, targets:[{x:-3.70,y:8.84}] },
] as const
export const TARGETS = TARGET_BANKS.flatMap(({kind,color,targets})=>targets.map((p,slot)=>({...p,kind,color,slot,rise:kind==='fuel'?-.24/.8*.23:kind==='boost'?-.20/.65*.23:.037})))
export const TARGET_FACE = {half:.23,r:.066}
export function targetFace(p:typeof TARGETS[number]) {
  const bank=TARGET_BANKS.find(bank=>bank.kind===p.kind)!.targets
  const joined=p.kind==='fuel'||p.kind==='boost'
  // A continuous sloping face between standing plates removes ball-sized scallops.
  const left=joined&&p.slot>0?(bank[p.slot-1].x+p.x)/2:p.x-TARGET_FACE.half
  const right=joined&&p.slot<bank.length-1?(bank[p.slot+1].x+p.x)/2:p.x+TARGET_FACE.half
  const at=(x:number)=>({x,y:p.y+(x-p.x)*p.rise/TARGET_FACE.half})
  return {a:at(left),b:at(right)}
}
export const WORM = { x:-4.29, y:11.95, r:.46 }
export const WORMS = [WORM, {x:3.82,y:15.37,r:.27}, {x:-1.60,y:13.55,r:.25}] as const
export const WORM_COLORS = [0x40dbe9,0xb28aff,0xffc656]
export const KICKOUT = { x:1.00, y:12.29, r:.44 }
export const KICK_EXIT = {x:-2.95,y:4.1}
export const WELL = {x:-.69,y:6.52,r:1.65}
export const FUEL_PASSAGE = Array.from({length:6},(_,i)=>({x:-3.70,y:12.95+i*.37}))
export const LOCK_VAULT = {x:-4.15,y:15.64}
export const DIVERTER_T = .55
export const LEFT_ORBIT = { x:-5.11, mouthX:-4.81, y:7.95, half:.54, width:1.00, gateY:15.55 }
export const HUB = { x:-.69, y:6.52 }
export const INSERTS = {
  attack:{x:-1.8,y:11.35,az:0},
  warp:{x:2.76,y:7.08,az:0},
  orbit:{x:-3.9,y:7.7,az:-.6},
  worm:{x:-3.93,y:10.92,az:-.25},
  shield:{x:-1.85,y:9.61,az:0},
  fuel:{x:2.65,y:16.37,az:.47},
  boost:{x:.25,y:8.20,az:0},
  kick:{x:.5,y:11.93,az:0},
} as const
export type Insert = keyof typeof INSERTS

// Three tangential segments: edge run, top arc, then a return through lane 01.
export function leftOrbitAt(t:number) {
  if(t<.10){
    const k=t/.10,u=1-k
    return {x:u*u*u*LEFT_ORBIT.mouthX+(1-u*u*u)*LEFT_ORBIT.x,
      y:u*u*u*LEFT_ORBIT.y+3*u*u*k*8.10+3*u*k*k*8.60+k*k*k*9.0}
  }
  if(t<.53)return {x:LEFT_ORBIT.x,y:9+(17.54-9)*(t-.10)/.43}
  const s=Math.min(1,(t-.53)/.47), u=1-s
  return {
    x:u**3*LEFT_ORBIT.x+3*u*u*s*LEFT_ORBIT.x+3*u*s*s*LANES[0]+s**3*LANES[0],
    y:u**3*17.54+3*u*u*s*20.08+3*u*s*s*19.41+s**3*18.99,
  }
}
export const EXTRA_BALL_FEEDS = [
  { x: LOCK_VAULT.x, y: LOCK_VAULT.y, vx: 4.6, vy: -10.1 },
  { x: KICKOUT.x-.21, y: KICKOUT.y-.22, vx: -4.73, vy: -5.7 },
] as const
export const SPINNER = { x: 1.47, y: 10.05 }
export const RAMP_MOUTH = { x: 2.58, y: 7.94 }
export const RAMP_END = { x: -4.03, y: 3.91 }
export const RAMP_ENTRY_HALF = .81
export const POSTS = [
  ...[-1,1].map(d=>({x:RAMP_MOUTH.x+d*1.05,y:RAMP_MOUTH.y,r:.16})),
  ...[-3.40,-1.91,-.37,1.15].map((x,i)=>({x,y:[16.45,16.75,16.94,16.72][i],r:.14})),
  {x:-3.56,y:6.66,r:.17}, {x:2.34,y:6.66,r:.17},
  {x:-3.28,y:11.47,r:.16},
]
export const RAMP_POINTS = [
  [RAMP_MOUTH.x, RAMP_MOUTH.y, 0], [1.40, 10.25, .69], [1.40, 12.56, 1.43], [2.08, 13.57, 1.81],
  [2.38, 13.70, 1.93], [.67, 13.88, 2.01], [-1.23, 13.91, 2.00], [-3.12, 13.80, 1.98],
  [-4.69, 13.33, 1.96], [-4.92, 11.58, 1.82], [-4.72, 8.36, 1.47], [-4.42, 6.29, 1.06],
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

export type Rail = { a: XY; b: XY; r: number; kind: 'wall' | 'sling'; index?: number; restitution?:number }
const rail = (ax: number, ay: number, bx: number, by: number, r = .08, index?: number): Rail =>
  ({ a: { x: ax, y: ay }, b: { x: bx, y: by }, r, kind: index === undefined ? 'wall' : 'sling', index })
export const SHOOTER_GATE = rail(4.60,16.72,5.70,17.29,.07)
export const LOWER = ([-1,1] as const).map((side,index) => {
  const x=(d:number)=>LOWER_CENTER+side*d
  const sling = [
    {x:x(2.95),y:6.66}, {x:x(2.06),y:4.64}, {x:x(3.00),y:5.19},
  ] as const
  const guides = [
    rail(x(4.22),6.90,x(4.02),4.28,.10),
    rail(x(4.02),4.28,x(BAT.x+.15),2.60,.10),
  ].map(guide=>({...guide,restitution:.40}))
  const slingRails = [
    rail(sling[0].x,sling[0].y,sling[1].x,sling[1].y,.13,index),
    rail(sling[1].x,sling[1].y,sling[2].x,sling[2].y),
    rail(sling[2].x,sling[2].y,sling[0].x,sling[0].y),
  ]
  const deflector=rail(x(4.05),7.22,x(4.22),6.90,.16)
  const outWall = rail(x(5.09),3.09,x(3.77),1.66)
  return {side,sling,guides,slingRails,outWall,deflector}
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
export const LEFT_WALL = rail(-5.70,.05,-5.70,17.86)
export const OUTLANE_RIGHT_WALL = rail(4.48,.78,4.48,14.40,.09)
export const ROLLOVER_DIVIDERS = [
  rail(-3.40,16.45,-3.40,18.54,.10), rail(-1.91,16.75,-1.91,18.78,.11),
  rail(-.37,16.94,-.37,18.79,.11), rail(1.15,16.72,1.15,18.59,.11),
]
export const ORBIT_GATE = rail(-5.56,LEFT_ORBIT.gateY+.53,-4.66,LEFT_ORBIT.gateY,.065)
export const ORBIT_GUIDES = [
  rail(-3.98,7.75,-4.58,8.68,.082),
  rail(-4.58,8.68,-4.58,9.76,.082),
  rail(-4.59,13.42,-4.59,15.26,.082),
]
export const RAILS = [
  // Outline; roof corners are true circular arcs.
  LEFT_WALL, rail(-3.83, 19.73, 3.83, 19.73), rail(5.70, 17.86, 5.70, .05),
  rail(-5.70, .05, -1.48, -.58), rail(5.70, .05, 1.48, -.58),
  // Shooter lane; the shooter mode may pass its closed return gate.
  OUTLANE_RIGHT_WALL, rail(4.48, .78, 5.70, .78), rail(4.48, 14.4, 4.60, 16.72), SHOOTER_GATE,
  // Upper rollover lane dividers.
  ...ROLLOVER_DIVIDERS, ...ORBIT_GUIDES,
  // Mirrored around the usable playfield, not around the cabinet and shooter chute.
  ...LOWER.flatMap(({guides,slingRails,outWall,deflector})=>[...guides,...slingRails,outWall,deflector]),
]
export const ARCS = [
  { x: -3.83, y: 17.86, r: 1.87, min: Math.PI / 2, max: Math.PI },
  { x: 3.83, y: 17.86, r: 1.87, min: 0, max: Math.PI / 2 },
]
export const RANKS = ['见习生', '少尉', '中尉', '上尉', '少校', '中校', '上校', '舰长', '舰队司令']
export const MULTIPLIERS = [1, 2, 3, 5, 8, 10]
export const MISSIONS = [
  { title:'目标训练', code:'TARGET PRACTICE', hint:'打黄色箭头指向的缓冲器', event:'bumper', total:6, award:9000 },
  { title:'燃料急运', code:'FUEL EXPRESS', hint:'穿过左上燃料通道或命中燃料立靶', event:'fuel', total:3, award:15000 },
  { title:'虫洞跃迁', code:'QUANTUM LINK', hint:'在三色虫洞之间完成三次传送', event:'worm', total:3, award:22000 },
  { title:'小行星风暴', code:'METEOR STORM', hint:'连续击中缓冲器，第三连击起计任务', event:'storm', total:6, award:28000 },
  { title:'引力井实验', code:'GRAVITY LAB', hint:'升超空间至 Lv.3，再让引力井甩出两球', event:'gravity', total:2, award:35000 },
  { title:'黑洞终极决战', code:'BLACK HOLE', hint:'锁定两球开三球，再打曲速斜坡赢 Jackpot', event:'hyperspace', total:3, award:50000 },
] as const
