import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { PALETTE, stationArtwork, SURFACE } from './art'
import type { Pinball } from './physics'
import type { Event } from './rules'
import { ARCS, BAT, BUMPERS, LANES, LOWER, LOWER_CENTER, PLUNGER, RADIUS, RAILS, RAMP_MOUTH, SHOOTER_GATE, SPINNER, TARGETS, WORM, rampAt } from './table'

const v = (x: number,y: number,h=0) => new T.Vector3(x,h,-y)
const fromHex = (color: number) => new T.Color(color)
const mat = (color: T.ColorRepresentation, metalness=.27,roughness=.44) => new T.MeshStandardMaterial({color,metalness,roughness})
const lightMat = (color: T.ColorRepresentation, intensity=1.1) => new T.MeshStandardMaterial({ color, emissive:color, emissiveIntensity:intensity, metalness:.21,roughness:.34 })
const CAMERA = [
  {label:'街机俯角',pitch:52,az:0,aim:6.45},
  {label:'经典全景',pitch:77,az:0,aim:9.05},
  {label:'动感追球',pitch:58,az:-20,aim:7.3},
]
export const CAMERA_LABELS = CAMERA.map(c=>c.label)
export const QUALITY = [
  {label:'标准', cap:1.25, floor:1, shadow:512},
  {label:'高清', cap:1.75, floor:1.5, shadow:1024},
  {label:'超清', cap:2, floor:2, shadow:2048},
]
const FRAME_BOUNDS = [-6.52,6.52].flatMap(x=>[-1.84,20.53].flatMap(y=>[0,-.98].map(h=>v(x,y,h))))
const CAMERA_UP = new T.Vector3(0,1,0)
type BallMesh = {steel:T.Mesh;shadow:T.Mesh;trail:T.Line<T.BufferGeometry,T.LineBasicMaterial>;last:T.Vector3}
type Flash = { material: T.MeshStandardMaterial; at?:T.Vector3; heat: number; baseline: number }
type Particle = { p: T.Vector3; d: T.Vector3; life: number; total: number; color: T.Color }

export class TableView {
  readonly renderer: T.WebGLRenderer
  readonly scene = new T.Scene()
  readonly camera = new T.PerspectiveCamera(40,1,.1,115)
  private readonly stage = new T.Group()
  private readonly chrome = mat(0xd7e5f4,.97,.18)
  private readonly steel = mat(0x4d6592,.83,.31)
  private readonly dark = mat(0x151e34,.59,.41)
  private readonly ballMat = mat(0xe0f0ff,.91,.114)
  private readonly railCore = mat(0x859bb5,.77,.32)
  private readonly balls = new Map<number,BallMesh>()
  private readonly key = new T.DirectionalLight(0xf7e7ca,2.23)
  private readonly batMeshes: T.Group[] = []
  private readonly bumperFlashes: Flash[] = []
  private readonly bumperCaps: T.Group[] = []
  private readonly laneFlashes: Flash[] = []
  private readonly targets: T.Group[] = []
  private readonly targetFlashes: Flash[] = []
  private readonly slings: Flash[] = []
  private readonly missionSegments: T.MeshStandardMaterial[] = []
  private readonly rampLamps: Flash[] = []
  private readonly wormRings: T.Mesh[] = []
  private readonly spinner = new T.Group()
  private readonly spring = new T.Group()
  private readonly shooterGate = new T.Group()
  private readonly exhaust: Flash[] = []
  private readonly lightPool = [new T.PointLight(0xffffff,0,3.5,2),new T.PointLight(0xffffff,0,3.5,2)]
  private readonly sparks: Particle[] = []
  private readonly sparkData = new T.BufferGeometry()
  private readonly sparkPos = new Float32Array(280*3)
  private readonly sparkColor = new Float32Array(280*3)
  private readonly composer: EffectComposer
  private readonly bloomPass: UnrealBloomPass
  private readonly eye = new T.Vector3()
  private readonly aim = new T.Vector3(0,0,-9.35)
  private readonly ballGeometry = new T.SphereGeometry(RADIUS,32,24)
  private readonly shadowGeometry = new T.PlaneGeometry(.93,.93).rotateX(-Math.PI/2)
  private readonly blobMaterial: T.MeshBasicMaterial
  private readonly chargeTicker: Flash[] = []
  private readonly resizeObserver: ResizeObserver
  private width = 1
  private height = 1
  private shake = 0
  private viewTime = 0
  private cameraIndex = 0
  private qualityIndex = 1
  private bloom = true
  private cameraChange = 0

  constructor(private readonly host: HTMLElement) {
    this.renderer = new T.WebGLRenderer({ antialias:true, alpha:false, powerPreference:'high-performance' })
    this.renderer.toneMapping = T.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.02
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = T.PCFSoftShadowMap
    this.renderer.shadowMap.autoUpdate = false
    this.renderer.shadowMap.needsUpdate = true
    this.renderer.domElement.setAttribute('aria-label','Starship Cadet 三维弹球台')
    host.appendChild(this.renderer.domElement)
    this.scene.background = new T.Color(0x070e1b)
    this.scene.add(this.stage)
    const env = new RoomEnvironment(), pmrem = new T.PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(env,.045).texture
    this.scene.environmentIntensity = .80
    env.dispose(); pmrem.dispose()

    const fill = new T.HemisphereLight(0xdfeafa,0x333959,1.37)
    const key = this.key
    key.position.set(-5,13,0)
    key.target.position.set(0,0,-10)
    key.castShadow = true
    key.shadow.mapSize.set(1024,1024)
    Object.assign(key.shadow.camera,{left:-8,right:8,top:13,bottom:-13,near:1,far:38})
    key.shadow.normalBias=.035; key.shadow.bias=-.00018
    const rim = new T.DirectionalLight(0x72a6ff,1.15)
    rim.position.set(7,9,-20)
    this.scene.add(fill,key,key.target,rim,...this.lightPool)
    // Keep specular rails sharp: the neon inserts, not chrome reflections, drive bloom.
    this.chrome.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        float reflectedPeak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
        outgoingLight *= min(1.0, 1.32 / max(0.001, reflectedPeak));
        #include <opaque_fragment>
      `)
    }
    this.ballMat.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        outgoingLight *= mix(vec3(.36, .46, .61), vec3(1.12, 1.03, .91), smoothstep(-.62, .46, normal.y));
        float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.3);
        outgoingLight += vec3(.10, .33, .43) * rim;
        #include <opaque_fragment>
      `)
    }

    const shadowCanvas=document.createElement('canvas');shadowCanvas.width=64;shadowCanvas.height=64
    const shade=shadowCanvas.getContext('2d')!, blur=shade.createRadialGradient(32,32,4,32,32,32)
    blur.addColorStop(0,'rgba(0, 0, 0, .55)');blur.addColorStop(1,'rgba(0, 0, 0, 0)')
    shade.fillStyle=blur;shade.fillRect(0,0,64,64)
    this.blobMaterial=new T.MeshBasicMaterial({map:new T.CanvasTexture(shadowCanvas),transparent:true,depthWrite:false})
    this.buildCabinet()
    this.buildRails()
    this.buildMechanisms()
    this.buildRamp()
    for(const root of [...this.batMeshes,...this.targets,this.spinner,this.spring])root.traverse(o=>o.castShadow=false)
    this.batchStaticMeshes()
    this.sparkData.setAttribute('position',new T.BufferAttribute(this.sparkPos,3).setUsage(T.DynamicDrawUsage))
    this.sparkData.setAttribute('color',new T.BufferAttribute(this.sparkColor,3).setUsage(T.DynamicDrawUsage))
    this.sparkData.setDrawRange(0,0)
    const sparks = new T.Points(this.sparkData,new T.PointsMaterial({size:.087,vertexColors:true,transparent:true,opacity:.9,depthWrite:false,blending:T.AdditiveBlending}))
    sparks.frustumCulled = false; this.stage.add(sparks)

    const target = new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType})
    // MSAA is also applied when the post-processing pipeline bypasses the default framebuffer.
    target.samples = Math.min(4,this.renderer.capabilities.maxSamples)
    this.composer = new EffectComposer(this.renderer,target)
    this.composer.addPass(new RenderPass(this.scene,this.camera))
    this.bloomPass = new UnrealBloomPass(new T.Vector2(1,1),.32,.30,1.28)
    this.composer.addPass(this.bloomPass)
    this.composer.addPass(new OutputPass())
    this.resizeObserver = new ResizeObserver(()=>this.resize())
    this.resizeObserver.observe(host)
    this.resize()
  }

  preferences(camera: number, quality: number, bloom: boolean) {
    const resized = quality !== this.qualityIndex || bloom !== this.bloom
    if(camera!==this.cameraIndex)this.cameraChange=.93
    this.cameraIndex = camera; this.qualityIndex = quality; this.bloom = bloom
    if (resized) this.resize()
  }
  get pixelRatio() { return this.renderer.getPixelRatio() }
  get shadowSize() { return this.key.shadow.mapSize.x }
  get cameraMoving() { return this.cameraChange>0 }
  private resize() {
    this.width = Math.max(1,this.host.clientWidth); this.height = Math.max(1,this.host.clientHeight)
    const native = Math.max(1,window.devicePixelRatio)
    const preset=QUALITY[this.qualityIndex]
    const ratio = Math.min(preset.cap,Math.max(preset.floor,native))
    const shadow=this.key.shadow
    if(shadow.mapSize.x!==preset.shadow) {
      shadow.map?.dispose();shadow.map=null;shadow.mapSize.setScalar(preset.shadow)
      this.renderer.shadowMap.needsUpdate=true
    }
    this.camera.aspect=this.width/this.height
    this.camera.updateProjectionMatrix()
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(this.width,this.height,false)
    if (this.bloom) { this.composer.setPixelRatio(ratio); this.composer.setSize(this.width,this.height) }
  }

  private mesh(geo: T.BufferGeometry,material: T.Material, x: number,y: number,h: number, parent: T.Object3D = this.stage, shadow=true) {
    const o = new T.Mesh(geo,material)
    o.position.copy(v(x,y,h)); o.castShadow = shadow; o.receiveShadow = true
    parent.add(o)
    return o
  }
  private box(x: number,y: number,h: number,w: number,d: number,t: number,m: T.Material,parent=this.stage,shadow=true) {
    return this.mesh(new T.BoxGeometry(w,t,d),m,x,y,h,parent,shadow)
  }
  private disc(x: number,y: number,h: number,r: number,t: number,m: T.Material,parent=this.stage,rb=r) {
    return this.mesh(new T.CylinderGeometry(r,rb,t,36),m,x,y,h,parent)
  }
  private torus(x:number,y:number,h:number,r:number,thickness:number,m:T.Material,parent=this.stage) {
    const o = this.mesh(new T.TorusGeometry(r,thickness,8,48),m,x,y,h,parent,false)
    o.rotation.x = -Math.PI/2; return o
  }
  private rod(a:T.Vector3,b:T.Vector3,r:number,m:T.Material,parent=this.stage,shadow=true) {
    const delta = new T.Vector3().subVectors(b,a)
    const o = new T.Mesh(new T.CylinderGeometry(r,r,delta.length(),9),m)
    o.position.copy(a).addScaledVector(delta,.5); o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize())
    o.castShadow=shadow; o.receiveShadow=true; parent.add(o)
    return o
  }
  private tube(points:T.Vector3[],r:number,m:T.Material,closed=false,steps=points.length*4) {
    return this.mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points,closed),steps,r,8,closed),m,0,0,0)
  }
  private flash(color: T.ColorRepresentation,x:number,y:number,h:number,baseline=.32,point=false):Flash {
    const material=lightMat(color,baseline)
    return {material,at:point?v(x,y,h):undefined,heat:0,baseline}
  }

  private batchStaticMeshes() {
    this.stage.updateMatrixWorld(true)
    const groups = new Map<string,T.Mesh[]>()
    for(const mesh of this.stage.children) {
      if(!(mesh instanceof T.Mesh)||Array.isArray(mesh.material)||mesh.material.transparent)continue
      const key=mesh.material.uuid+':'+Number(mesh.castShadow)+':'+Number(mesh.receiveShadow)
      if(!groups.has(key))groups.set(key,[])
      groups.get(key)!.push(mesh)
    }
    for(const items of groups.values()) {
      if(items.length<3)continue
      const parts=items.map(mesh=>(mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry.clone()).applyMatrix4(mesh.matrix))
      const merged=mergeGeometries(parts)
      parts.forEach(geometry=>geometry.dispose())
      if(!merged)continue
      const first=items[0],group=new T.Mesh(merged,first.material)
      group.castShadow=first.castShadow;group.receiveShadow=first.receiveShadow
      this.stage.add(group)
      items.forEach(mesh=>{this.stage.remove(mesh);mesh.geometry.dispose()})
    }
  }

  private buildCabinet() {
    const texture = new T.CanvasTexture(stationArtwork())
    texture.colorSpace=T.SRGBColorSpace
    texture.anisotropy=this.renderer.capabilities.getMaxAnisotropy()
    const surface = new T.MeshStandardMaterial({ map:texture, roughness:.67, metalness:.06, emissiveMap:texture, emissive:0xffffff, emissiveIntensity:.31,envMapIntensity:.37 })
    const floor = this.mesh(new T.PlaneGeometry(SURFACE.x,SURFACE.y),surface,0,SURFACE.center,0, this.stage,false)
    floor.rotation.x=-Math.PI/2
    this.box(0,9.35,-.46,12.76,22.18,.85,this.dark)
    this.box(0,9.35,-.90,12.95,22.33,.19,this.steel)
    this.box(0,-1.71,-.09,12.77,.24,.43,this.steel)
    this.box(0,20.34,-.03,12.77,.22,.42,this.steel)
    this.box(0,-1.83,-.34,12.22,.025,.071,lightMat(0x6ed8e9,.33),this.stage,false)
    const glass = new T.MeshPhysicalMaterial({color:0x94bddb,metalness:.51,roughness:.21,clearcoat:1,transparent:true,opacity:.30,depthWrite:false})
    for (const side of [-1,1]) {
      this.box(side*6.12,9.35,.08,.25,22.01,.27,this.chrome)
      this.box(side*6.28,9.35,-.15,.16,22.02,.34,this.steel)
      this.box(side*5.99,9.35,.15,.047,21.70,.15,glass,this.stage,false)
      this.box(side*6.31,9.35,-.33,.041,21.8,.055,lightMat(0x2764a1,.8),this.stage,false)
      for(let i=0;i<7;i++) {
        const y=-.85+i*3.32
        this.disc(side*6.12,y,.23,.075,.034,this.dark)
        this.box(side*6.12,y,.253,.08,.013,.008,this.chrome,this.stage,false)
      }
    }
    const pad=new T.Mesh(new T.PlaneGeometry(160,160),new T.ShadowMaterial({opacity:.32}))
    pad.rotation.x=-Math.PI/2; pad.position.y=-1.04; pad.position.z=-9; pad.receiveShadow=true
    this.scene.add(pad)
  }

  private buildRails() {
    RAILS.forEach((rail,i)=>{
      if(rail===SHOOTER_GATE)return
      const {a,b,r,index}=rail
      const outer=i<5
      const h=outer?.41:.25
      const foot = outer ? .11 : r*.86
      const lower=outer?this.steel:this.dark
      this.rod(v(a.x,a.y,h-.17),v(b.x,b.y,h-.17),foot,lower)
      this.rod(v(a.x,a.y,h+.05),v(b.x,b.y,h+.05),Math.max(.056,r*.62),index===undefined?this.chrome:this.railCore)
      const distance=Math.hypot(b.x-a.x,b.y-a.y), n=Math.ceil(distance/(outer?2.4:2.33))
      for (let j=0;j<=n;j++) {
        const x=T.MathUtils.lerp(a.x,b.x,j/n), y=T.MathUtils.lerp(a.y,b.y,j/n)
        this.disc(x,y,(h+.04)/2,foot*1.04,h+.05,lower)
        this.disc(x,y,h+.075,foot*.82,.042,this.chrome)
      }
    })
    const {a,b}=SHOOTER_GATE
    this.shooterGate.position.copy(v(a.x,a.y,.30))
    this.stage.add(this.shooterGate)
    this.disc(a.x,a.y,.17,.095,.34,this.steel)
    this.rod(v(0,0),v(b.x-a.x,b.y-a.y),.06,this.chrome,this.shooterGate,false)
    for(const a of ARCS) {
      const path = (h:number) => Array.from({length:21},(_,i)=>{
        const q = a.min+(a.max-a.min)*i/20
        return v(a.x+a.r*Math.cos(q),a.y+a.r*Math.sin(q),h)
      })
      this.tube(path(.26),.10,this.steel); this.tube(path(.46),.067,this.chrome)
    }
  }

  private buildMechanisms() {
    const bumperRubber=mat(0x152743,.22,.55)
    BUMPERS.forEach((p,i)=>{
      const f = this.flash(p.color,p.x,p.y,1.02,.62,true), cap=new T.Group()
      cap.position.copy(v(p.x,p.y,.34)); this.stage.add(cap)
      this.disc(p.x,p.y,.12,p.r+.08,.22,this.steel)
      this.disc(p.x,p.y,.28,p.r,.17,bumperRubber)
      this.torus(p.x,p.y,.37,p.r-.03,.050,f.material)
      this.disc(0,0,.13,p.r-.12,.26,this.chrome,cap,p.r-.055)
      this.disc(0,0,.281,p.r-.19,.062,f.material,cap)
      this.torus(0,0,.319,p.r-.21,.026,this.chrome,cap)
      const center=this.disc(0,0,.315,.17,.031,this.dark,cap)
      center.rotation.y=i*Math.PI*.125
      this.box(0,0,.339,.13,.037,.022,lightMat(0xe2f8ff,.75),cap,false)
      this.box(0,0,.339,.037,.13,.022,lightMat(0xe2f8ff,.75),cap,false)
      this.bumperCaps.push(cap); this.bumperFlashes.push(f)
    })
    LANES.forEach(x=>{
      const f=this.flash(PALETTE.amber,x,18.35,.3,.22)
      this.box(x,18.64,.025,.72,.25,.06,this.dark)
      this.box(x,18.65,.06,.51,.11,.061,f.material,this.stage,false)
      this.laneFlashes.push(f)
    })
    TARGETS.forEach((p,i)=>{
      const panel=new T.Group(), f=this.flash(i%2===0?PALETTE.pink:0xe384ff,p.x,p.y,.7,.59,true)
      panel.position.copy(v(p.x,p.y,.36)); panel.rotation.y=.21;this.stage.add(panel)
      this.box(p.x,p.y,.033,.60,.31,.075,this.dark)
      this.box(0,0,0,.53,.20,.68,this.chrome,panel)
      this.box(0,-.112,.025,.4,.042,.47,f.material,panel,false)
      this.box(0,-.134,.03,.28,.008,.051,this.dark,panel,false)
      this.targets.push(panel); this.targetFlashes.push(f)
    })
    const wormBase=this.disc(WORM.x,WORM.y,.028,.60,.057,mat(0x0e0619,.35,.43))
    wormBase.castShadow=false
    for(let i=0;i<4;i++) {
      this.wormRings.push(this.torus(WORM.x,WORM.y,.045+i*.021,.27+i*.11,.03,lightMat(i%2?0xab6cff:0x7252df,.72)))
    }
    this.torus(WORM.x,WORM.y,.10,.66,.042,this.chrome)
    const spin=SPINNER
    this.spinner.position.copy(v(spin.x,spin.y,.99));this.stage.add(this.spinner)
    this.rod(v(-.63,0,0),v(.63,0,0),.061,this.chrome,this.spinner)
    this.box(0,0,0,.68,.062,.54,this.steel,this.spinner)
    this.box(0,-.04,0,.54,.037,.37,lightMat(PALETTE.amber,.88),this.spinner,false)
    for(const {side:sign,sling} of LOWER) {
      this.disc(spin.x+sign*.65,spin.y,.46,.09,.92,this.chrome)
      const x=(sling[0].x+sling[1].x+sling[2].x)/3
      const f=this.flash(sign===-1?PALETTE.pink:PALETTE.cyan,x,5.72,.72,.53,true)
      const points=sling.map(p=>[T.MathUtils.lerp(p.x,x,.08),T.MathUtils.lerp(p.y,5.6,.08)])
      const shape=new T.Shape();points.forEach(([a,b],i)=>i?shape.lineTo(a,b):shape.moveTo(a,b))
      shape.closePath()
      const geo=new T.ExtrudeGeometry(shape,{depth:.09,bevelEnabled:true,bevelSegments:2,bevelSize:.043,bevelThickness:.05})
      const panel=this.mesh(geo,this.steel,0,0,.35);panel.rotation.x=-Math.PI/2
      this.rod(v(points[0][0],points[0][1],.48),v(points[1][0],points[1][1],.48),.052,f.material,this.stage,false)
      this.disc(x,5.68,.49,.12,.057,f.material)
      this.slings.push(f)
      const root=new T.Group(); root.position.copy(v(LOWER_CENTER+sign*BAT.x,BAT.y,.27));this.stage.add(root)
      const dir=-sign, arm=lightMat(sign<0?0xe5b06f:0xf4c77e,.44)
      this.disc(LOWER_CENTER+sign*BAT.x,BAT.y,.066,.36,.13,this.steel)
      this.disc(0,0,.008,.25,.27,arm,root,.24)
      this.disc(dir*BAT.length,0,.012,BAT.radius,.25,arm,root,.166)
      this.box(dir*BAT.length/2,0,.012,BAT.length,.38,.245,arm,root)
      this.box(dir*.91,0,.151,1.47,.17,.043,this.chrome,root)
      this.disc(0,0,.16,.12,.055,this.dark,root)
      this.batMeshes.push(root)
      const exhaust=this.flash(sign<0?PALETTE.cyan:PALETTE.pink,LOWER_CENTER+sign*1.71,.94,.28,.36)
      this.box(LOWER_CENTER+sign*1.71,.94,.061,.95,.07,.078,exhaust.material,this.stage,false)
      this.exhaust.push(exhaust)
    }
    this.spring.position.copy(v(PLUNGER.x,1.03,.24));this.stage.add(this.spring)
    const coilPoints=Array.from({length:113},(_,i)=>{
      const a=i/112*Math.PI*2*7
      return new T.Vector3(Math.cos(a)*.19, Math.sin(a)*.19, i/112*1.37)
    })
    this.mesh(new T.TubeGeometry(new T.CatmullRomCurve3(coilPoints),112,.033,6,false),this.chrome,0,0,0,this.spring)
    this.box(0,-1.41,0,.52,.22,.27,this.steel,this.spring)
    for(let i=0;i<7;i++) {
      const x=5.45,y=2.1+i*.185,f=this.flash(PALETTE.amber,x,y,.1,.17)
      this.box(x,y,.045,.115,.105,.063,f.material,this.stage,false);this.chargeTicker.push(f)
    }
    for(let i=0;i<16;i++) {
      const angle=i/16*Math.PI*2, m=lightMat(i<8?PALETTE.cyan:PALETTE.lilac,.24)
      const item=this.box(-.38+1.36*Math.sin(angle),6.77+1.36*Math.cos(angle),.033,.29,.097,.062,m,this.stage,false)
      item.rotation.y=-angle
      this.missionSegments.push(m)
    }
  }

  private buildRamp() {
    const n=126
    const rails:[T.Vector3[],T.Vector3[],T.Vector3[],T.Vector3[]]=[[],[],[],[]]
    const edges = (t:number) => {
      const p=rampAt(t), a=rampAt(t-.003), b=rampAt(t+.003)
      const length=Math.hypot(b.x-a.x,b.y-a.y)||1
      return {p,x:-(b.y-a.y)/length,y:(b.x-a.x)/length}
    }
    for(let i=0;i<=n;i++) {
      const t=i/n, {p,x,y}=edges(t), flare=Math.max(0,1-t/.095)
      ;[-.27,.27,-.47-flare*.42,.47+flare*.42].forEach((d,j)=>rails[j].push(v(p.x+x*d,p.y+y*d,p.z+(j<2?.058:.38))))
    }
    rails.forEach((r,i)=>this.tube(r,i<2?.057:.041,i<2?this.chrome:this.railCore,false,196))
    for(let i=0;i<=28;i++) {
      const {p,x,y}=edges(i/28)
      this.rod(v(p.x-x*.49,p.y-y*.49,p.z+.037),v(p.x+x*.49,p.y+y*.49,p.z+.037),.043,this.steel)
      if(i%3===0) for(const d of [-1,1]) {
        this.rod(v(p.x+x*d*.44,p.y+y*d*.44,p.z+.018),v(p.x+x*d*.47,p.y+y*d*.47,p.z+.38),.033,this.chrome)
      }
      if(i%5===3) {
        const preferred=i<10?1:-1
        const d=[preferred,-preferred].find(side=>BUMPERS.every(b=>Math.hypot(p.x+x*side*.48-b.x,p.y+y*side*.48-b.y)>b.r+.23))
        if(d!==undefined) {
          this.rod(v(p.x+x*d*.48,p.y+y*d*.48,.1),v(p.x+x*d*.44,p.y+y*d*.44,p.z+.10),.075,this.steel)
          this.disc(p.x+x*d*.48,p.y+y*d*.48,.08,.16,.14,this.steel)
        }
      }
      if(i%2===0) {
        const f=this.flash(i<11?PALETTE.cyan:i<21?PALETTE.lilac:PALETTE.pink,p.x,p.y,p.z+.35,.53)
        this.box(p.x+x*.50,p.y+y*.50,p.z+.366,.102,.105,.074,f.material,this.stage,false)
        this.rampLamps.push(f)
      }
    }
    for(const d of [-1,1]) {
      const x=RAMP_MOUTH.x+d*.99
      const f=this.flash(PALETTE.cyan,x,RAMP_MOUTH.y,.68,1.25,true)
      this.disc(x,RAMP_MOUTH.y,.23,.16,.44,this.chrome)
      this.disc(x,RAMP_MOUTH.y,.48,.125,.12,f.material)
      this.rampLamps.push(f)
    }
  }

  event(e:Event) {
    let color: number=PALETTE.cyan, count=12
    const i=e.index??0
    switch(e.cue) {
      case 'bumper': {
        const p=this.bumperFlashes[i]; if(p)p.heat=1
        color=[PALETTE.cyan,PALETTE.amber,PALETTE.pink,PALETTE.cyan][i] ?? PALETTE.cyan
        count=23;this.shake=Math.max(this.shake,.061);break
      }
      case 'sling': this.slings[i].heat=1; color=i===0?PALETTE.pink:PALETTE.cyan;break
      case 'lane': case 'skill': this.laneFlashes[i].heat=1; color=PALETTE.amber; break
      case 'target': this.targetFlashes[i].heat=1; color=PALETTE.pink;break
      case 'ramp': this.rampLamps.forEach(f=>f.heat=1); count=32;break
      case 'jackpot': case 'multiball': case 'mission':
        this.shake=.13; this.rampLamps.forEach(f=>f.heat=1)
        BUMPERS.forEach((p,j)=>this.burst(p.x,p.y,32,[PALETTE.cyan,PALETTE.amber,PALETTE.pink,PALETTE.lilac][j]))
        return
      case 'nudge': this.shake=.12;return
      case 'tilt': this.shake=.26;return
      case 'launch': color=PALETTE.amber;count=17;break
      case 'worm': color=PALETTE.lilac;count=31;break
      case 'clear': color=PALETTE.pink;count=30;break
      case 'save': break
      default: return
    }
    if(e.x!==undefined && e.y!==undefined)this.burst(e.x,e.y,count,color)
  }
  private burst(x:number,y:number,n:number,color:number) {
    const paint=fromHex(color)
    for(let i=0;i<n;i++) {
      const a=Math.random()*Math.PI*2,k=1.1+Math.random()*5.1,life=.28+Math.random()*.68
      this.sparks.push({p:v(x,y,.31),d:new T.Vector3(Math.cos(a)*k,.95+Math.random()*4.4,Math.sin(a)*k),life,total:life,color:paint})
    }
    if(this.sparks.length>280)this.sparks.splice(0,this.sparks.length-280)
  }

  render(game: Pinball,dt:number) {
    this.viewTime+=dt
    this.cameraChange=Math.max(0,this.cameraChange-dt)
    const time=this.viewTime, rules=game.rules
    const attack=rules.multiball ? .5+.5*Math.sin(time*10) : 0
    for(const b of game.balls) {
      let m=this.balls.get(b.id)
      if(!m){
        const ribbon=new T.BufferGeometry()
        ribbon.setAttribute('position',new T.BufferAttribute(new Float32Array(9),3).setUsage(T.DynamicDrawUsage))
        ribbon.setAttribute('color',new T.Float32BufferAttribute([.38,.75,1,.9,.22,.55,.95,.45,.08,.20,.4,0],4))
        const streak=new T.Line(ribbon,new T.LineBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
        streak.frustumCulled=false;this.stage.add(streak)
        m={steel:this.mesh(this.ballGeometry,this.ballMat,0,0,0,this.stage,false),shadow:this.mesh(this.shadowGeometry,this.blobMaterial,0,0,.012,this.stage,false),trail:streak,last:v(b.x,b.y,RADIUS+b.z+.026)}
        this.balls.set(b.id,m)
      }
      const trail=b.mode==='ready' ? game.charge*.27:0
      m.steel.position.copy(v(b.x,b.y-trail,Math.max(-.33,b.z)+RADIUS+.026))
      m.shadow.position.copy(v(b.x+b.z*.26,b.y-trail-.13*b.z,.019))
      m.shadow.scale.setScalar(1+b.z*.24);m.shadow.visible=b.mode!=='worm'
      const movement=m.last.clone().sub(m.steel.position)
      const speed=movement.length()/Math.max(dt,1/120)
      m.trail.visible=b.mode!=='ready'&&b.mode!=='worm'&&speed>12&&movement.length()<4
      if(m.trail.visible) {
        const head=m.steel.position, tail=movement.setLength(Math.min(1.10,(speed-10)*.036))
        const positions=m.trail.geometry.attributes.position
        for(let i=0;i<3;i++)positions.setXYZ(i,head.x+tail.x*i/2,head.y+tail.y*i/2,head.z+tail.z*i/2)
        positions.needsUpdate=true;m.trail.material.opacity=Math.min(.73,(speed-11)*.047)
      }
      m.last.copy(m.steel.position)
    }
    this.balls.forEach((m,id)=>{if(!game.balls.some(b=>b.id===id)){this.stage.remove(m.steel,m.shadow,m.trail);m.trail.geometry.dispose();m.trail.material.dispose();this.balls.delete(id)}})
    this.batMeshes.forEach((m,i)=>m.rotation.y=game.bats[i].angle*(i===0?1:-1))
    this.spring.scale.z=1-game.charge*.57
    this.spring.position.z=-1.03+game.charge*.32
    this.spinner.rotation.x=game.spinner
    const gateOpen=game.balls.some(b=>b.mode==='shooter'&&b.y>13.8 || b.mode==='orbit'&&b.t<.34)
    this.shooterGate.rotation.z=T.MathUtils.damp(this.shooterGate.rotation.z,gateOpen?1.37:0,35,dt)
    const lights: {flash:Flash; strength:number}[] = []
    const update=(f:Flash,active=0)=>{
      f.heat*=Math.exp(-dt*4.65)
      f.material.emissiveIntensity=f.baseline+f.heat*2.8+active
      if(f.at && f.heat+active>.045)lights.push({flash:f,strength:3.2*f.heat+active*.86})
    }
    this.bumperFlashes.forEach((f,i)=>{
      update(f,attack*(i%2===0?1.36:.75))
      this.bumperCaps[i].position.y=.34-f.heat*.12
    })
    this.laneFlashes.forEach((f,i)=>update(f, rules.lanes[i]?1.2: rules.skillLane===i && (!game.launches||rules.skill>0||game.balls.some(b=>b.mode==='ready')) ? 1.27+Math.sin(time*5)*.33 : 0))
    this.slings.forEach(f=>update(f,attack*.52))
    this.targetFlashes.forEach((f,i)=>{
      update(f,rules.lockLit?.65:0)
      this.targets[i].position.y=T.MathUtils.damp(this.targets[i].position.y,rules.targets[i]?-.33:.36,19,dt)
    })
    const runner=game.balls.find(b=>b.mode==='ramp')
    this.rampLamps.forEach((f,i)=>update(f,attack*(.5+.55*Math.sin(time*7-i*.7))+ (runner && Math.abs(runner.t*14-i)<2 ? 1.5:0)))
    this.wormRings.forEach((m,i)=>(m.material as T.MeshStandardMaterial).emissiveIntensity=.58+(rules.lockLit?1.08:.29)+Math.sin(time*4-i*.6)*.23+attack)
    this.chargeTicker.forEach((f,i)=>update(f, game.charge*7>i ? 1.75:0))
    this.exhaust.forEach(f=>update(f,(rules.save? .57:0)+attack))
    lights.sort((a,b)=>b.strength-a.strength)
    this.lightPool.forEach((light,i)=>{
      const beam=lights[i]
      light.intensity=beam?.strength??0
      if(beam){light.position.copy(beam.flash.at!);light.color.copy(beam.flash.material.emissive)}
    })
    const mission=rules.missionInfo
    this.missionSegments.forEach((m,i)=>m.emissiveIntensity=i<rules.progress/mission.total*16?1.65:rules.multiball?attack:.20)
    let j=0
    for(let i=this.sparks.length-1;i>=0;i--) {
      const p=this.sparks[i]
      p.life-=dt
      if(p.life<=0){this.sparks.splice(i,1);continue}
      p.p.addScaledVector(p.d,dt);p.d.y-=6.6*dt
      this.sparkPos.set(p.p.toArray(),j*3)
      this.sparkColor.set(p.color.clone().multiplyScalar(1.66*p.life/p.total).toArray(),j*3);j++
    }
    this.sparkData.attributes.position.needsUpdate=true;this.sparkData.attributes.color.needsUpdate=true
    this.sparkData.setDrawRange(0,j)
    const setting=CAMERA[this.cameraIndex]
    const follow=this.cameraIndex===2?game.balls.find(b=>b.mode==='play'||b.mode==='ramp'):undefined
    this.shake*=Math.exp(-dt*12)
    const target=v(follow?T.MathUtils.clamp((follow.x-LOWER_CENTER)*.14,-.70,.70):0,
      setting.aim+(follow?T.MathUtils.clamp((follow.y-9)*.10,-.8,.8):0))
    const pitch=T.MathUtils.degToRad(setting.pitch),az=T.MathUtils.degToRad(setting.az)
    const back=new T.Vector3(Math.sin(az)*Math.cos(pitch),Math.sin(pitch),Math.cos(az)*Math.cos(pitch))
    const right=new T.Vector3().crossVectors(CAMERA_UP,back).normalize(), up=new T.Vector3().crossVectors(back,right)
    const half=Math.tan(T.MathUtils.degToRad(this.camera.fov/2))
    let distance=0
    for(const corner of FRAME_BOUNDS) {
      const relative=corner.clone().sub(target)
      const margin=Math.max(Math.abs(relative.dot(right))/(half*this.camera.aspect*.94),Math.abs(relative.dot(up))/(half*.94))
      distance=Math.max(distance,relative.dot(back)+margin)
    }
    target.x+=Math.sin(time*74)*this.shake
    target.y+=Math.cos(time*63)*this.shake*.38
    const eye=target.clone().addScaledVector(back,distance)
    if(!this.eye.lengthSq()){this.aim.copy(target);this.eye.copy(eye)}
    const damp=1-Math.exp(-dt*(this.cameraIndex===2?5.8:8))
    this.aim.lerp(target,damp);this.eye.lerp(eye,damp)
    this.camera.position.copy(this.eye);this.camera.lookAt(this.aim)
    if(this.bloom)this.composer.render(dt);else this.renderer.render(this.scene,this.camera)
  }
}
