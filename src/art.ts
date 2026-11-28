import { LAUNCH_MARKINGS, BAT, BUMPERS, HUB, INSERTS, KICKOUT, LANES, LOWER_CENTER, WORM } from './table'

export const SURFACE = { x:12.32, y:21.72, center:9.35 }
export const PALETTE = { cyan:0x55d9ed, amber:0xffc556, red:0xe84a43, white:0xf0ead8, blue:0x268ac7 }

export function stationArtwork(){
  const canvas=document.createElement('canvas');canvas.width=2048;canvas.height=4096
  const g=canvas.getContext('2d')!, w=canvas.width, h=canvas.height
  const px=(x:number)=>(x/SURFACE.x+.5)*w, py=(y:number)=>(.5-(y-SURFACE.center)/SURFACE.y)*h
  let seed=924264
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  const base=g.createLinearGradient(0,0,w*.72,h)
  base.addColorStop(0,'#0a0f18');base.addColorStop(.47,'#0c1320');base.addColorStop(1,'#121b2b')
  g.fillStyle=base;g.fillRect(0,0,w,h)
  for(let i=0;i<180;i++){
    const x=rand()*w,y=rand()*h,r=rand()**3*3.0+.8
    if(y>h*.76)continue
    g.fillStyle=`rgba(189,212,232,${.06+rand()*.10})`;g.fillRect(x,y,r,r)
  }
  const line=(points:readonly (readonly [number,number])[],stroke:string,width=3,dash:number[]=[])=>{
    g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(px(x),py(y)):g.moveTo(px(x),py(y)))
    g.strokeStyle=stroke;g.lineWidth=width;g.setLineDash(dash);g.stroke();g.setLineDash([])
  }
  const polygon=(points:readonly (readonly [number,number])[],fill:string,stroke?:string,width=4)=>{
    g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(px(x),py(y)):g.moveTo(px(x),py(y)))
    g.closePath();g.fillStyle=fill;g.fill()
    if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.stroke()}
  }
  const ring=(x:number,y:number,rx:number,ry:number,color:string,width=3,start=0,end=Math.PI*2)=>{
    g.beginPath();g.ellipse(px(x),py(y),rx*w/SURFACE.x,ry*h/SURFACE.y,0,start,end)
    g.strokeStyle=color;g.lineWidth=width;g.stroke()
  }
  const type=(s:string,x:number,y:number,sz:number,color='#b7c5ce',weight=700)=>{
    g.font=`${weight} ${sz}px system-ui, sans-serif`;g.fillStyle=color;g.textAlign='center';g.textBaseline='middle';g.fillText(s,px(x),py(y))
  }

  // Printed enamel on the lower deck, with a quiet grid behind upper mechanisms.
  polygon([[-5.61,7.20],[-3.86,7.20],[-2.64,4.53],[-.68,4.00],[1.29,4.53],[3.47,7.36],[4.36,7.36],[4.36,.88],[3.56,.20],[-4.79,.20],[-5.61,.88]],'#0e1520','#37485b',5)
  polygon([[4.57,16.61],[5.60,17.23],[5.60,.92],[4.57,.92]],'#111a25','#374c5b',5)
  polygon([[-5.64,7.5],[-4.62,8.29],[-4.62,15.64],[-3.85,17.40],[-3.81,19.57],[-5.1,19.27],[-5.64,17.33]],'#101a25','#435970',4)
  line([[-5.19,8.07],[-5.19,17.65],[-4.56,18.91],[-3.73,19.26],[-2.69,19.26]],'#596571',4,[30,18])
  line([[-3.26,16.66],[-.26,16.66],[.82,17.89],[1.51,17.89]],'#607489',4)
  line([[1.67,17.48],[4.17,17.48],[4.34,16.87]],'#607489',4)
  ring(-.75,11.91,4.46,2.4,'#314966',4,.05,Math.PI*1.88)
  ring(-.75,11.91,4.02,2.03,'#293d58',3,Math.PI*.09,Math.PI*1.74)
  line([[-3.96,8.24],[-2.54,8.24],[-1.94,8.62],[-.22,8.62]],'#3a5268',4)
  type('FLIGHT DECK',-1.14,19.37,43,'#b8ad91',700)
  LANES.forEach((x,i)=>{
    polygon([[x-.56,18.83],[x+.56,18.83],[x+.56,17.77],[x+.37,17.51],[x-.37,17.51],[x-.56,17.77]],'#111b27','#69859d',5)
    type('0'+(i+1),x,18.22,68,'#e1e8e8',850)
  })
  BUMPERS.forEach(p=>ring(p.x,p.y,p.r+.15,p.r+.15,'#647181',4))
  type('ATTACK',INSERTS.attack.x,11.94,31)
  type('ORBIT',-3.9,7.25,27)
  type('WARP',INSERTS.warp.x,6.64,35)
  type('SHIELD',INSERTS.shield.x,9.17,34)
  type('FUEL',INSERTS.fuel.x,15.98,34)
  type('BOOST',INSERTS.boost.x,7.76,31)
  ring(WORM.x,WORM.y,.69,.69,'#768393',5)
  ring(KICKOUT.x,KICKOUT.y,.63,.63,'#898160',5)
  type('WORMHOLE',INSERTS.worm.x-.03,10.50,27)
  type('HYPER',INSERTS.kick.x,11.55,27)
  type('OUT',-5.16,3.66,28,'#ce9d8a')
  type('OUT',3.95,3.66,28,'#ce9d8a')
  ;LAUNCH_MARKINGS.arrows.forEach(y=>line([[4.89,y-.15],[5.1,y],[5.31,y-.15]],'#64727d',7))
  type('LAUNCH',5.10,6.03,27)
  for(const [i,label] of ['03','02','01'].entries())type(label,5.10,LAUNCH_MARKINGS.power[i],22)
  type('HYPER',5.10,LAUNCH_MARKINGS.hyper,22,'#8de6ff')
  type('MISSION',-3.65,8.27,24,'#bca9ee')
  type('LOCK',-4.02,16.49,26,'#94e7ee')
  type('FUEL RUN',-3.70,12.62,21,'#c6d88a')
  type('Lv.1 → 5',1.0,13.42,23,'#94e7ee')

  const {x,y}=HUB
  ring(x,y,1.53,1.53,'#4c5b68',6)
  ring(x,y,1.40,1.40,'#465d72',5)
  ring(x,y,.97,.97,'#637790',4)
  polygon([[x,y+.76],[x+.63,y-.39],[x+.16,y-.22],[x,y-.59],[x-.16,y-.22],[x-.63,y-.39]],'#142231','#869aab',6)
  type('FUEL',x,4.55,29)
  for(const a of [LOWER_CENTER-BAT.x,LOWER_CENTER+BAT.x])ring(a,BAT.y,.45,.45,'#5e6f7e',4)
  polygon([[-4.76,1.23],[-2.02,1.23],[-1.32,.76],[1.32,.76],[2.02,1.23],[4.17,1.23],[4.71,-1.33],[-4.98,-1.33]],'#101925','#41566b',6)
  polygon([[-1.86,1.06],[-.27,1.13],[.71,1.06],[1.17,.66],[.79,.37],[-1.92,.37],[-2.25,.66]],'#090e18','#455464',4)
  type('STARSHIP CADET',-.32,-.10,63,'#cad2d7',850)
  line([[-3.9,-.61],[-3.32,-.86],[2.64,-.86],[3.20,-.61]],'#5f7285',5)
  return canvas
}
