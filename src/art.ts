import { BAT, BUMPERS, LANES, LOWER, LOWER_CENTER, RAMP_MOUTH, TARGETS, WORM } from './table'

export const SURFACE = { x: 12.32, y: 21.72, center: 9.35 }
export const PALETTE = { cyan: 0x63ebef, amber: 0xffbf73, pink: 0xff81c2, white: 0xecfaff, lilac: 0xa491fe }

export function stationArtwork() {
  const canvas = document.createElement('canvas')
  canvas.width = 2048; canvas.height = 4096
  const g = canvas.getContext('2d')!
  const w = canvas.width, h = canvas.height
  const px = (x: number) => (x / SURFACE.x+.5)*w
  const py = (y: number) => (.5-(y-SURFACE.center)/SURFACE.y)*h
  let seed = 924264
  const rand = () => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296)
  const base = g.createLinearGradient(0,0,w*.64,h)
  base.addColorStop(0,'#15274d'); base.addColorStop(.35,'#0d2040'); base.addColorStop(.68,'#102942'); base.addColorStop(1,'#090f22')
  g.fillStyle = base; g.fillRect(0,0,w,h)

  // Hundreds of small luminous clouds create the nebula without external textures.
  for (let i=0;i<320;i++) {
    const x=w*(.50+(rand()-.5)*.7), y=h*(.33+(rand()-.5)*.49)+.45*(x-w/2)
    const r=55+rand()*220, gradient=g.createRadialGradient(x,y,0,x,y,r)
    const color=i%5 < 2 ? '116,69,202' : i%5 === 2 ? '220,70,163' : '38,135,186'
    gradient.addColorStop(0,`rgba(${color},${.022+rand()*.075})`); gradient.addColorStop(1,`rgba(${color},0)`)
    g.fillStyle=gradient; g.fillRect(x-r,y-r,r*2,r*2)
  }
  for (let i=0;i<1720;i++) {
    const x=rand()*w,y=rand()*h,r=rand()**3*3.1+.65
    g.fillStyle=`rgba(${i%5===0?'173,214,255':'236,224,255'},${.09+rand()*.49})`
    g.fillRect(x,y,r,r)
    if (i%97 === 0) {g.fillRect(x-10,y+r*.3,22,r*.55);g.fillRect(x+r*.3,y-10,r*.55,22)}
  }

  const line = (points: readonly (readonly [number,number])[], stroke: string, width=3, dash: number[] = []) => {
    g.beginPath(); points.forEach(([x,y],i)=>i?g.lineTo(px(x),py(y)):g.moveTo(px(x),py(y)))
    g.strokeStyle=stroke;g.lineWidth=width;g.setLineDash(dash);g.stroke();g.setLineDash([])
  }
  const polygon = (points: readonly (readonly [number,number])[], fill: string, stroke?: string, width=4) => {
    g.beginPath(); points.forEach(([x,y],i)=>i?g.lineTo(px(x),py(y)):g.moveTo(px(x),py(y)))
    g.closePath();g.fillStyle=fill;g.fill()
    if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.stroke()}
  }
  const ellipse = (x:number,y:number,rx:number,ry:number,color:string,width=3,start=0,end=Math.PI*2) => {
    g.beginPath();g.ellipse(px(x),py(y),rx*w/SURFACE.x,ry*h/SURFACE.y,0,start,end)
    g.strokeStyle=color;g.lineWidth=width;g.stroke()
  }
  const type = (text:string,x:number,y:number,size:number,color:string,kind='mono',weight=700) => {
    g.font=`${weight} ${size}px ${kind==='mono'?'monospace':'system-ui, sans-serif'}`
    g.fillStyle=color;g.textAlign='center';g.textBaseline='middle';g.fillText(text,px(x),py(y))
  }
  // Bridge plating, printed circuit routes and coordinates.
  const panel = 'rgba(6,15,33,.69)', border='rgba(110,178,235,.43)', cyan='#9cfcff', amber='#ffd692'
  polygon([[-5.62,16.45],[-4.7,17.18],[-4.7,8.6],[-5.2,7.65],[-5.62,7.65]],panel,border)
  polygon([[5.54,17.25],[4.59,16.92],[4.58,7.26],[5.54,6.68]],'rgba(8,19,45,.84)',border)
  for (const s of [-1,1]) {
    line([[s*5.48,7.4],[s*5.48,3.55],[s*4.63,2.44],[s*4.6,1.3]],'#416c99',5)
    line([[s*4.86,7.38],[s*4.55,8.15],[s*4.55,14.4]],'#3f718e',3,[25,18])
    const layout=LOWER[s<0?0:1]
    const inside=(x:number)=>x-s*.27
    line(layout.guides.flatMap(({a,b})=>[[inside(a.x),a.y],[inside(b.x),b.y]] as const),'#558fc1',4)
    for (let i=0;i<20;i++) {
      const y=2.0+i*.76,len=i%4===0?.22:.09
      line([[s*5.58,y],[s*(5.58-len),y]],i%4===0?'#a1b3d1':'#50678a',3)
    }
  }
  line([[-5.42,16.38],[-4.01,18.72],[-3.51,19.15],[2.9,19.15],[3.72,18.81]],'#547bb8',6)
  line([[-4.43,15.77],[-3.87,16.39],[.99,16.39],[1.58,17.02]],'#55759a',4,[20,13])
  type('NAVIGATION  /  03',-1.16,19.26,49,'#d8e6ff')
  LANES.forEach((x,i)=>{
    polygon([[x-.56,18.83],[x+.56,18.83],[x+.56,17.77],[x+.36,17.51],[x-.36,17.51],[x-.56,17.77]],'#131f43','#7098c8',6)
    type('0'+(i+1),x,18.22,64,cyan)
  })
  BUMPERS.forEach((p,i)=>{
    ellipse(p.x,p.y,p.r+.26,p.r+.26,p.color,5)
    ellipse(p.x,p.y,p.r+.43,p.r+.43,'#7284b5',3,.2,5.8)
    type('N-'+(i+1),p.x,p.y-1.02,29,'#e7c4ff')
  })
  type('N E B U L A   F I E L D',-.43,16.73,29,'#b8c9ec')
  TARGETS.forEach((p,i)=>{
    polygon([[p.x-.31,p.y+.24],[p.x+.31,p.y+.24],[p.x+.31,p.y-.52],[p.x-.31,p.y-.62]],'#251a39','#bb719a')
    type(String(i+1),p.x,p.y-.36,42,'#ffd5e3')
  })
  type('D R O P   B A N K',-1.25,9.39,29,'#ffd4eb')
  ellipse(WORM.x,WORM.y,.68,.68,'#c994ff',8)
  ellipse(WORM.x,WORM.y,.90,.90,'#7451a1',3)
  type('RIFT',WORM.x,WORM.y-.99,29,'#e2b7ff')
  for (let i=0;i<4;i++) {
    const y=RAMP_MOUTH.y-.25-i*.34
    line([[RAMP_MOUTH.x-.43,y-.14],[RAMP_MOUTH.x,y+.08],[RAMP_MOUTH.x+.43,y-.14]],i===0?'#bffffa':'#58becd',10-i)
  }
  type('W A R P',RAMP_MOUTH.x,6.38,31,cyan)
  for(let i=0;i<3;i++){
    const y=5.18+i*1.25
    line([[4.82,y-.2],[5.10,y],[5.38,y-.2]],'#f9c987',9)
  }
  type('L A U N C H',4.92,3.97,23,amber)
  // Flight insignia and segmented mission ring.
  const cx=-.38, cy=6.77
  ellipse(cx,cy,1.57,1.57,'#46798e',5)
  ellipse(cx,cy,1.36,1.36,'#8bdad9',4)
  ellipse(cx,cy,1.02,1.02,'#5095a9',3)
  g.setLineDash([9,12]);ellipse(cx,cy,1.49,1.49,'#b1d8e4',7);g.setLineDash([])
  for (let i=0;i<4;i++) ellipse(cx,cy,1.28,1.28,i%2===0?'#4884c4':'#775ba8',15,i*Math.PI/2+.10,(i+1)*Math.PI/2-.1)
  polygon([[cx,cy+.80],[cx+.58,cy-.23],[cx+.20,cy-.16],[cx,cy-.59],[cx-.20,cy-.16],[cx-.58,cy-.23]],'#214a76','#abeff2',7)
  line([[cx,cy+.56],[cx,cy-.29]],'#b9f4ef',4)
  type('M I S S I O N   C O R E',cx,4.85,29,'#b9eff3')
  type('T A I P E I   F L I G H T   D E C K   /   X - 0 1',0,.62,25,'#6993b0')
  polygon([[-3.45,1.07],[3.45,1.07],[4.55,-.15],[4.55,-1.17],[-4.55,-1.17],[-4.55,-.15]],'#0e2037','#476382',5)
  line([[-4.29,-.91],[-3.59,-.91],[-3.23,-.58],[3.23,-.58],[3.59,-.91],[4.29,-.91]],'#6aaaaf',5)
  type('S T A R S H I P   C A D E T',0,.22,53,'#e9f6fc','sans',850)
  type('FLIGHT  DECK      •      太空军校生',0,-1.12,40,'#bce6f4','sans',700)
  for (const x of [LOWER_CENTER-BAT.x,LOWER_CENTER+BAT.x]) ellipse(x,BAT.y,.59,.59,'#356586',6,0,Math.PI*2)
  return canvas
}
