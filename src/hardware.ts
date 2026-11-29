import * as T from 'three'
import {arcPath} from './path'
import {SCOOP,RAMP_MOUTH,rampAt,ISLAND,SATELLITES,satelliteFacet,STARS,LEFT_SPINNER} from './table'

export const point=(x:number,y:number,z=0)=>new T.Vector3(x,z,-y)
type Materials={steel:T.Material;chrome:T.Material;dark:T.Material;acrylic:T.Material;gold:T.Material}
const mesh=(root:T.Group,geometry:T.BufferGeometry,material:T.Material,x=0,y=0,z=0)=>{
  if(!geometry.hasAttribute('uv'))geometry.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count*2),2))
  const m=new T.Mesh(geometry,material);m.position.copy(point(x,y,z));m.castShadow=m.receiveShadow=true;root.add(m);return m
}
const rod=(root:T.Group,a:T.Vector3,b:T.Vector3,r:number,material:T.Material)=>{
  const delta=b.clone().sub(a),m=mesh(root,new T.CylinderGeometry(r,r,delta.length(),8),material)
  m.position.copy(a).addScaledVector(delta,.5);m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());return m
}
const cylinder=(root:T.Group,x:number,y:number,z:number,r:number,h:number,material:T.Material)=>mesh(root,new T.CylinderGeometry(r,r,h,32),material,x,y,z)
const ring=(root:T.Group,x:number,y:number,z:number,r:number,t:number,material:T.Material)=>{
  const m=mesh(root,new T.TorusGeometry(r,t,8,48),material,x,y,z);m.rotation.x=-Math.PI/2;return m
}
const glow=(color:number,intensity=.3)=>new T.MeshStandardMaterial({color:new T.Color(color).multiplyScalar(.3),emissive:color,emissiveIntensity:intensity,roughness:.33,metalness:.15})

// Both the enamel and the cabinet use the same aperture. The UVs retain the printed deck mapping.
export function perforatedDeck(width:number,height:number,center:number,depth=0){
  const shape=new T.Shape();shape.moveTo(-width/2,center-height/2);shape.lineTo(width/2,center-height/2)
  shape.lineTo(width/2,center+height/2);shape.lineTo(-width/2,center+height/2);shape.closePath()
  const hole=new T.Path();hole.absarc(SCOOP.x,SCOOP.y,SCOOP.r+.035,0,Math.PI*2,true);shape.holes.push(hole)
  const g=depth?new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments:48}):new T.ShapeGeometry(shape,48)
  const positions=g.attributes.position,uv=g.attributes.uv
  for(let i=0;i<positions.count;i++)uv.setXY(i,positions.getX(i)/width+.5,(positions.getY(i)-center)/height+.5)
  g.rotateX(-Math.PI/2);return g
}

export function scoopHardware(m:Materials){
  const root=new T.Group(),spoon=new T.Group();root.add(spoon)
  root.position.copy(point(SCOOP.x,SCOOP.y))
  const wall=new T.MeshStandardMaterial({color:0x101720,metalness:.65,roughness:.46,side:T.DoubleSide})
  mesh(root,new T.CylinderGeometry(SCOOP.r+.025,SCOOP.r-.04,.73,48,1,true),wall,0,0,-.36)
  cylinder(root,0,0,-.725,SCOOP.r-.04,.035,m.dark)
  ring(root,0,0,.028,SCOOP.r+.025,.045,m.chrome)
  ring(root,0,0,-.53,.27,.015,glow(0x43c8ce,.42))
  // The open front faces the flippers; the rear stainless capture hood spans exactly 200 degrees.
  const points=Array.from({length:49},(_,i)=>{const a=(-10+i*200/48)*Math.PI/180;return point(Math.cos(a)*.50,Math.sin(a)*.50,.34)})
  const positions:number[]=[],indices:number[]=[]
  points.forEach((p,i)=>{positions.push(p.x,.08,p.z,p.x,.55,p.z);if(i<points.length-1){const n=i*2;indices.push(n,n+1,n+2,n+1,n+3,n+2)}})
  const hood=new T.BufferGeometry();hood.setAttribute('position',new T.Float32BufferAttribute(positions,3));hood.setIndex(indices);hood.computeVertexNormals()
  const hoodMesh=mesh(root,hood,m.steel);hoodMesh.material=m.steel
  mesh(root,new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p=>new T.Vector3(p.x,.55,p.z))),64,.025,8,false),m.chrome)
  // A shallow concave steel spoon remains visible below the throat, then lifts the captured ball.
  const cup=mesh(spoon,new T.SphereGeometry(.28,24,12,0,Math.PI*2,Math.PI*.55,Math.PI*.4),m.chrome,0,0,-.08)
  cup.scale.y=.40
  rod(spoon,point(0,.32,-.36),point(0,0,-.14),.045,m.steel)
  spoon.position.y=-.32;spoon.userData.dynamic=true
  return {root,spoon}
}

export const rampPath=arcPath(rampAt)
export function rampHardware(m:Materials){
  const root=new T.Group(),lamps:{material:T.MeshStandardMaterial;distance:number}[]=[]
  const samples=240,L=rampPath.length
  const frame=(distance:number)=>{
    const p=rampPath.at(distance),a=rampPath.at(distance-.025),b=rampPath.at(distance+.025),len=Math.hypot(b.x-a.x,b.y-a.y)||1
    return {p,nx:-(b.y-a.y)/len,ny:(b.x-a.x)/len,dx:(b.x-a.x)/len,dy:(b.y-a.y)/len}
  }
  const frames=Array.from({length:samples+1},(_,i)=>frame(L*i/samples))
  const summit=frames.reduce((best,f,i)=>f.p.y>frames[best].p.y?i:best,0),crest=L*summit/samples
  const bedEnd=crest+.7
  const width=(d:number)=>.25+.73*Math.max(0,1-d/1.7)
  const strip=(start:number,end:number,offset:number,height:number,vertical=false)=>{
    const pos:number[]=[],ix:number[]=[];const count=Math.ceil((end-start)/.08)
    for(let i=0;i<=count;i++){
      const d=start+(end-start)*i/count,{p,nx,ny}=frame(d),w=width(d)
      for(const side of [-1,1]){
        const lateral=vertical?offset*w:side*w
        const z=p.z+height+(vertical?side*.17:0)
        pos.push(p.x+nx*lateral,z,-p.y-ny*lateral)
      }
      if(i<count){const k=i*2;ix.push(k,k+2,k+1,k+1,k+2,k+3)}
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(ix);g.computeVertexNormals();return g
  }
  mesh(root,strip(0,.42,0,.019),m.chrome)
  const bed=mesh(root,strip(.42,bedEnd,0,.017),m.acrylic);bed.castShadow=false
  for(const side of [-1,1]){
    const lip=Array.from({length:100},(_,i)=>{const d=bedEnd*i/99,{p,nx,ny}=frame(d);return point(p.x+nx*width(d)*side,p.y+ny*width(d)*side,p.z+.10)})
    mesh(root,new T.TubeGeometry(new T.CatmullRomCurve3(lip),140,.035,8,false),m.chrome)
  }
  // Curvature identifies the outer crest hood; the inside of the bend stays open.
  const bends=frames.map((f,i)=>{const a=frames[Math.max(0,i-1)],b=frames[Math.min(samples,i+1)];return {d:L*i/samples,k:(a.dx*b.dy-a.dy*b.dx)/(.0001+L*2/samples),y:f.p.y,z:f.p.z}})
  const curve=bends.filter(p=>Math.abs(p.k)>.35&&p.y>16&&p.z>.95)
  if(curve.length){
    const first=curve[0],last=curve[curve.length-1],outside=-Math.sign(first.k)
    mesh(root,strip(first.d,last.d,outside,.22,true),m.steel)
  }
  for(const lateral of [-.13,.13,-.25,.25]){
    const points=Array.from({length:161},(_,i)=>{const d=bedEnd+(L-bedEnd)*i/160,{p,nx,ny}=frame(d);return point(p.x+nx*lateral,p.y+ny*lateral,p.z+(Math.abs(lateral)<.2?-.014:.30))})
    mesh(root,new T.TubeGeometry(new T.CatmullRomCurve3(points),190,Math.abs(lateral)<.2?.039:.026,8,false),m.gold)
  }
  mesh(root,strip(L-.36,L,0,.018),m.gold)
  for(let d=.65;d<L-.3;d+=.65){
    const {p,nx,ny}=frame(d),w=width(d)
    rod(root,point(p.x-nx*w,p.y-ny*w,p.z-.025),point(p.x+nx*w,p.y+ny*w,p.z-.025),.033,m.steel)
  }
  for(let d=1.6;d<L-1;d+=2.9){
    const {p,nx,ny}=frame(d);const side=d<crest?1:-1,x=p.x+nx*.29*side,y=p.y+ny*.29*side
    rod(root,point(x,y,.05),point(x,y,p.z-.04),.055,m.steel);cylinder(root,x,y,.04,.11,.075,m.steel)
  }
  for(let i=0;i<6;i++){
    const distance=.65+(crest-.9)*i/5,{p,dx,dy}=frame(distance),shape=new T.Shape()
    shape.moveTo(0,.16);shape.lineTo(.15,-.02);shape.lineTo(.06,-.02);shape.lineTo(.06,-.13);shape.lineTo(-.06,-.13);shape.lineTo(-.06,-.02);shape.lineTo(-.15,-.02);shape.closePath()
    const material=glow(0xffc15c,.32),arrow=mesh(root,new T.ShapeGeometry(shape),material,p.x,p.y,p.z+.034)
    arrow.rotation.set(-Math.PI/2,0,-Math.atan2(dx,dy));arrow.castShadow=false;lamps.push({material,distance})
  }
  // 1.88 clear portal, with legs outside the capture window + ball radius + clearance.
  const nx=1,ny=0
  for(const side of [-1,1]){
    const x=RAMP_MOUTH.x+nx*1.01*side,y=RAMP_MOUTH.y+ny*1.01*side
    rod(root,point(x,y,.04),point(x,y,1.02),.07,m.steel);cylinder(root,x,y,.05,.12,.10,m.chrome)
  }
  rod(root,point(RAMP_MOUTH.x-nx*1.01,RAMP_MOUTH.y-ny*1.01,1.02),point(RAMP_MOUTH.x+nx*1.01,RAMP_MOUTH.y+ny*1.01,1.02),.07,m.chrome)
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=64
  const c=canvas.getContext('2d')!;c.fillStyle='#20292e';c.fillRect(0,0,256,64);c.fillStyle='#ffd693';c.font='700 43px sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText('斜坡',128,32)
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace
  mesh(root,new T.PlaneGeometry(.86,.215),new T.MeshStandardMaterial({map:texture,roughness:.5}),RAMP_MOUTH.x,RAMP_MOUTH.y-.08,1.06)
  return {root,lamps}
}

export function midfieldHardware(m:Materials){
  const root=new T.Group(),caps:T.Group[]=[],satelliteLights:T.MeshStandardMaterial[]=[],stars:T.MeshStandardMaterial[]=[]
  SATELLITES.forEach(p=>{
    const f=satelliteFacet(p),shape=new T.Shape()
    shape.absarc(0,0,p.r,f.angle+f.arc,f.angle+2*Math.PI-f.arc,false);shape.closePath()
    const ringGeometry=new T.ExtrudeGeometry(shape,{depth:.16,bevelEnabled:false,curveSegments:32});ringGeometry.rotateX(-Math.PI/2)
    cylinder(root,p.x,p.y,.08,p.r+.035,.13,m.steel)
    mesh(root,ringGeometry,m.dark,p.x,p.y,.12)
    rod(root,point(f.a.x,f.a.y,.29),point(f.b.x,f.b.y,.29),.018,m.chrome)
    const lamp=glow(p.color==='#e9ae42'?0xffbf51:0x55d9ed,.28),cap=new T.Group();cap.position.copy(point(p.x,p.y,.30));cap.userData.dynamic=true;root.add(cap)
    const lightProfile=new T.ExtrudeGeometry(shape,{depth:.035,bevelEnabled:false,curveSegments:32});lightProfile.rotateX(-Math.PI/2)
    const band=mesh(root,lightProfile,lamp,p.x,p.y,.265);band.scale.set(.96,1,.96)
    const capGeometry=new T.ExtrudeGeometry(shape,{depth:.10,bevelEnabled:false,curveSegments:12});capGeometry.rotateX(-Math.PI/2)
    const gemstone=mesh(cap,capGeometry,lamp,0,0,.015);gemstone.scale.set(.86,1,.86)
    cylinder(cap,0,0,.16,p.r-.085,.035,m.chrome);ring(cap,0,0,.183,p.r-.13,.015,m.steel)
    caps.push(cap);satelliteLights.push(lamp)
  })
  const outline=new T.Shape();ISLAND.forEach(([x,y],i)=>i?outline.lineTo(x,y):outline.moveTo(x,y));outline.closePath()
  const island=mesh(root,new T.ExtrudeGeometry(outline,{depth:.04,bevelEnabled:false}),m.acrylic,0,0,.50);island.rotation.x=-Math.PI/2;island.castShadow=false
  for(const [x,y] of [[-4.08,8.25],[-4.27,9.45],[-3.94,9.76]]){
    cylinder(root,x,y,.25,.047,.49,m.chrome);cylinder(root,x,y,.55,.065,.025,m.chrome)
  }
  rod(root,point(-4.10,8.18,.035),point(-4.25,9.55,.035),.025,glow(0xffbf51,.5))
  STARS.forEach(p=>{
    cylinder(root,p.x,p.y,.012,.34,.024,m.steel)
    const shape=new T.Shape()
    for(let i=0;i<10;i++){const a=i*Math.PI/5+Math.PI/2,r=i%2?.13:.29,x=Math.cos(a)*r,y=Math.sin(a)*r;i?shape.lineTo(x,y):shape.moveTo(x,y)}shape.closePath()
    const lamp=glow(0xffc556,.10),star=mesh(root,new T.ShapeGeometry(shape),lamp,p.x,p.y,.032);star.rotation.x=-Math.PI/2;star.castShadow=false;stars.push(lamp)
  })
  const spinner=new T.Group();spinner.position.copy(point(LEFT_SPINNER.x,LEFT_SPINNER.y,.44));spinner.userData.dynamic=true;root.add(spinner)
  rod(root,point(-5.60,LEFT_SPINNER.y,.13),point(-5.60,LEFT_SPINNER.y,.45),.045,m.chrome)
  rod(root,point(-5.60,LEFT_SPINNER.y,.45),point(-4.67,LEFT_SPINNER.y,.45),.03,m.chrome)
  mesh(spinner,new T.BoxGeometry(.60,.36,.045),m.gold);mesh(spinner,new T.BoxGeometry(.32,.14,.055),m.dark)
  return {root,caps,satelliteLights,stars,spinner}
}
