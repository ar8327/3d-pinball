export type XY = { x: number; y: number }
export const RADIUS = .19
export const LOWER_CENTER = -.61
export const BAT = { x: 2.40, y: 2.47, length: 2.01, radius: .19, rest: -.36, up: .50 }
export const POST_UP = 12
export const GRAVITY_POST = { x:LOWER_CENTER, y:1.66, r:.25 }
export const UPPER_BAT = { x:3.88, y:10.35, length:1.24, radius:.15, rest:-1.06, up:.20 }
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
  { x:.30, y:15.10, r:.60, color:'#e9ae42' },
  { x:2.10, y:15.10, r:.60, color:'#43c4d1' },
  { x:1.20, y:16.65, r:.60, color:'#e9ae42' },
]
export const SATELLITES = [
  {x:2.15,y:7.65,r:.31,h:.50,color:'#e9ae42'},
  {x:3.10,y:8.30,r:.33,h:.50,color:'#43c4d1'},
] as const
// A small, visible sloped crown breaks the exact vertical rebound symmetry.
// The circular footprint and maximum radius stay unchanged; the upper 18% is a flat facet.
export function satelliteFacet(p:{x:number;y:number;r:number}){
  const angle=Math.PI/2-.14,nx=Math.cos(angle),ny=Math.sin(angle),offset=p.r*.82,half=Math.sqrt(p.r*p.r-offset*offset)
  return {nx,ny,offset,angle,arc:Math.acos(.82),
    a:{x:p.x+nx*offset-ny*half,y:p.y+ny*offset+nx*half},
    b:{x:p.x+nx*offset+ny*half,y:p.y+ny*offset-nx*half}}
}
export const STARS = [{x:-2.55,y:8.65},{x:-1.60,y:9.65},{x:-.61,y:8.35},{x:.45,y:9.45},{x:1.10,y:7.75}] as const
export const STAR_RADIUS=.34
export const LEFT_SPINNER={x:-5.11,y:10.25,half:.30}
export const ISLAND=[[-3.98,7.75],[-4.58,8.68],[-4.58,9.76],[-4.15,10.15],[-3.55,9.65],[-3.55,8.30]] as const
export const LANES = [-.20,1.20,2.60]
export const CORE = {x:-.55,y:13.00,r:.58}
export const SCOOP = {x:-4.05,y:11.75,r:.42}
export const WELL = {...CORE,r:2.5}
// Armor forms a shallow chevron; shield faces form one smooth wall-facing bank.
export const TARGETS = [
  {x:-1.35,y:12.10,angle:-.55,half:.43,kind:'armor',slot:0,color:0xd6ab58},
  {x:-.55,y:11.88,angle:0,half:.39,kind:'armor',slot:1,color:0xd6ab58},
  {x:.25,y:12.10,angle:.55,half:.43,kind:'armor',slot:2,color:0xd6ab58},
  ...[7.85,8.55,9.25].map((y,slot)=>({x:4.04,y,angle:Math.PI/2,half:.35,kind:'shield',slot,color:0x43d5df})),
  ...[8.65,9.30].map((y,slot)=>({x:-3.55,y,angle:Math.PI/2,half:.30,kind:'island',slot,color:0x43d5df})),
] as const
export const TARGET_FACE = {r:.066}
export function targetFace(p:typeof TARGETS[number]) {
  return {a:{x:p.x-Math.cos(p.angle)*p.half,y:p.y-Math.sin(p.angle)*p.half},
    b:{x:p.x+Math.cos(p.angle)*p.half,y:p.y+Math.sin(p.angle)*p.half}}
}
export const LEFT_ORBIT = {x:-5.11,mouthX:-4.95,y:9.00,half:.54,width:1.00,gateY:15.55}
export const RIGHT_ORBIT = {x:3.70,y:12.05,half:.53}
export const HUB = {x:LOWER_CENTER,y:6.52}
export const INSERTS = {
  core:{x:CORE.x,y:10.85,az:0},
  warp:{x:-2.35,y:11.15,az:.32},
  orbit:{x:-4.06,y:8.85,az:-.55},
  scoop:{x:-3.90,y:10.75,az:-.12},
  shield:{x:3.35,y:8.45,az:-Math.PI/2},
  spinner:{x:1.68,y:11.65,az:0},
  rightOrbit:{x:3.70,y:11.65,az:0},
} as const
export type Insert = keyof typeof INSERTS

// Three tangential segments: edge run, top arc, then a return through lane 01.
export function leftOrbitAt(t:number) {
  if(t<.10){
    const k=t/.10,u=1-k
    return {x:u*u*u*LEFT_ORBIT.mouthX+(1-u*u*u)*LEFT_ORBIT.x,
      y:u*u*u*LEFT_ORBIT.y+3*u*u*k*9.30+3*u*k*k*9.65+k*k*k*10.0}
  }
  if(t<.53)return {x:LEFT_ORBIT.x,y:10+(17.54-10)*(t-.10)/.43}
  const s=Math.min(1,(t-.53)/.47), u=1-s
  return {
    x:u**3*LEFT_ORBIT.x+3*u*u*s*LEFT_ORBIT.x+3*u*s*s*LANES[0]+s**3*LANES[0],
    y:u**3*17.54+3*u*u*s*20.08+3*u*s*s*19.41+s**3*18.99,
  }
}
export const SPINNER = {x:1.68,y:12.60}
export const RAMP_MOUTH = {x:-2.50,y:12.30}
export const RAMP_END = {x:-4.18,y:4.05}
export const RAMP_ENTRY_HALF = .68
export const POSTS = [
  ...[-.90,.50,1.90,3.30].map(x=>({x,y:17.90,r:.12})),
  {x:-3.56,y:6.66,r:.17},{x:2.34,y:6.66,r:.17},
  {x:-3.55,y:8.30,r:.13},{x:-3.55,y:9.65,r:.13},
]
export const RAMP_POINTS = [
  [-2.50,12.30,0],[-2.85,13.30,.48],[-3.55,15.10,1.03],[-4.40,17.00,1.40],
  [-4.85,17.30,1.42],[-5.22,16.75,1.32],[-5.22,14.00,1.15],
  [-5.10,10.50,.94],[-4.80,7.00,.90],[-4.85,4.90,.85],[-4.72,4.38,.75],[-4.18,4.05,0],
] as const
// Right orbit climbs the outer lane and returns above the mini-flipper.
export function rightOrbitAt(t:number){
  const points=[[3.70,12.05],[4.03,14.30],[4.03,16.70],[3.85,17.15],[3.64,16.70],[3.62,14.30],[3.13,11.12]]
  const q=Math.min(points.length-1,Math.max(0,t*(points.length-1))),i=Math.min(points.length-2,Math.floor(q)),k=q-i
  const a=points[Math.max(0,i-1)],b=points[i],c=points[i+1],d=points[Math.min(points.length-1,i+2)]
  const value=(axis:number)=>.5*(2*b[axis]+(-a[axis]+c[axis])*k+(2*a[axis]-5*b[axis]+4*c[axis]-d[axis])*k*k+(-a[axis]+3*b[axis]-3*c[axis]+d[axis])*k*k*k)
  return {x:value(0),y:value(1)}
}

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
    rail(x(4.22),6.90,x(4.02),side<0?4.70:4.28,.10),
    rail(x(4.02),side<0?4.70:4.28,x(side<0?2.40:2.00),3.80,.10),
  ].map(guide=>({...guide,restitution:.24}))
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
export const ROLLOVER_DIVIDERS = [-.90,.50,1.90,3.30].map(x=>rail(x,17.90,x,18.75,.09))
export const ORBIT_GATE = rail(-5.56,LEFT_ORBIT.gateY+.53,-4.66,LEFT_ORBIT.gateY,.065)
export const ORBIT_GUIDES = [

  rail(-4.59,13.42,-4.59,15.26,.082),
]
export const ISLAND_RAILS = [
  ...ISLAND.flatMap((p,i)=>{
    if(i===4)return [] // Flush target bank replaces this entire face.
    const q=ISLAND[(i+1)%ISLAND.length];return [rail(p[0],p[1],q[0],q[1],.082)]
  }),
  ...[[8.30,8.35],[8.95,9.00],[9.60,9.65]].map(([a,b])=>rail(-3.55,a,-3.55,b,.066)),
]
export const TOP_FEED_VANE=rail(.50,17.90,1.33,17.45,.055)
export const TOP_VANE=rail(2.95,17.40,3.25,16.60,.055)
export const RAILS = [
  // Outline; roof corners are true circular arcs.
  LEFT_WALL, rail(-3.83, 19.73, 3.83, 19.73), rail(5.70, 17.86, 5.70, .05),
  rail(-5.70, .05, -1.48, -.58), rail(5.70, .05, 1.48, -.58),
  // Shooter lane; the shooter mode may pass its closed return gate.
  OUTLANE_RIGHT_WALL, rail(4.48, .78, 5.70, .78), rail(4.48, 14.4, 4.60, 16.72), SHOOTER_GATE,
  // Upper rollover lane dividers.
  ...ROLLOVER_DIVIDERS, ...ORBIT_GUIDES, ...ISLAND_RAILS, TOP_VANE, TOP_FEED_VANE,
  // Continuous backing closes the inaccessible sliver behind the mini-flipper
  // and the wall-mounted shield bank; its sloping top sends balls into play.
  rail(4.48,11.45,3.88,10.35,.10),
  rail(3.88,10.35,4.13,9.58,.10),
  rail(4.13,9.58,4.13,7.50,.10),
  // Mirrored around the usable playfield, not around the cabinet and shooter chute.
  ...LOWER.flatMap(({guides,slingRails,outWall,deflector})=>[...guides,...slingRails,outWall,deflector]),
]
export const ARCS = [
  { x: -3.83, y: 17.86, r: 1.87, min: Math.PI / 2, max: Math.PI },
  { x: 3.83, y: 17.86, r: 1.87, min: 0, max: Math.PI / 2 },
]
export const RANKS = ['见习生', '少尉', '中尉', '上尉', '少校', '中校', '上校', '舰长', '舰队司令']
export const MULTIPLIERS = [1, 2, 3, 5, 8, 10]
export const CAMPAIGNS = [
  {title:'曲速突围',total:4,award:20000},
  {title:'核心破袭',total:3,award:35000},
  {title:'流星雨狂欢',total:1,award:45000},
  {title:'奇点逃逸',total:3,award:60000},
] as const
