import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { PALETTE, stationArtwork, SURFACE } from './art'
import type { Pinball } from './physics'
import type { Event, Lamp } from './rules'
import { ARCS, BATS, BUMPERS, GRAVITY_POST, HUB, INSERTS, KICKOUT, LANES, LOWER, LOWER_CENTER,
  LEFT_ORBIT, ORBIT_GATE, PLUNGER, POSTS, RADIUS, RAILS, SHOOTER_GATE, SPINNER,
  targetFace, TARGET_FACE, TARGETS, WORMS, WORM_COLORS, WELL, FUEL_PASSAGE, LOCK_VAULT, DIVERTER_T, rampAt } from './table'
import type { Insert } from './table'

const v = (x: number,y: number,h=0) => new T.Vector3(x,h,-y)
const fromHex = (color: number) => new T.Color(color)
const mat = (color: T.ColorRepresentation, metalness=.27,roughness=.44) => new T.MeshStandardMaterial({color,metalness,roughness})
const lightMat = (color: T.ColorRepresentation, intensity=.1) => new T.MeshPhysicalMaterial({ color:new T.Color(color).multiplyScalar(.38), emissive:color, emissiveIntensity:intensity, metalness:.08,roughness:.29,clearcoat:.8,clearcoatRoughness:.18 })
const CAMERA = [
  {label:'街机俯角',pitch:53,az:0,aim:7.3},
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
const lampColors:Record<Lamp,number>={off:0x202a30,gold:0xffc021,cyan:0x4adff3,red:0xf34133}
const CAMERA_UP = new T.Vector3(0,1,0)
type BallMesh = {steel:T.Mesh;shadow:T.Mesh;trail:T.Line<T.BufferGeometry,T.LineBasicMaterial>;last:T.Vector3}
type Flash = { material: T.MeshStandardMaterial; at?:T.Vector3; heat: number; baseline: number }
type Particle = { p: T.Vector3; d: T.Vector3; life: number; total: number; color: T.Color }

export class TableView {
  readonly renderer: T.WebGLRenderer
  readonly scene = new T.Scene()
  readonly camera = new T.PerspectiveCamera(40,1,.1,115)
  private readonly stage = new T.Group()
  private readonly chrome = mat(0x87949f,.91,.23)
  private readonly steel = mat(0x29323c,.73,.42)
  private readonly dark = mat(0x1b222a,.54,.43)
  private readonly ballMat = mat(0xffffff,.96,.06)
  private readonly railCore = mat(0x34424e,.8,.32)
  private readonly balls = new Map<number,BallMesh>()
  private readonly key = new T.DirectionalLight(0xffefd5,2.5)
  private readonly batMeshes: T.Group[] = []
  private readonly bumperFlashes: Flash[] = []
  private readonly bumperCaps: T.Group[] = []
  private readonly laneFlashes: Flash[] = []
  private readonly targets: T.Group[] = []
  private readonly targetFlashes: Flash[] = []
  private readonly slings: Flash[] = []
  private readonly missionSegments: T.Mesh<T.BoxGeometry,T.MeshStandardMaterial>[] = []
  private readonly rankLights:T.MeshStandardMaterial[]=[]
  private readonly fuelLights:T.MeshStandardMaterial[]=[]
  private readonly hyperLights:T.MeshStandardMaterial[]=[]
  private readonly inserts=new Map<Insert,T.MeshStandardMaterial>()
  private readonly post=new T.Group()
  private readonly postLamp=lightMat(PALETTE.red,0)
  private readonly kickLamp=lightMat(PALETTE.amber,.12)
  private readonly orbitGate=new T.Group()
  private readonly kickbacks:T.MeshStandardMaterial[]=[]
  private readonly rampLamps: Flash[] = []
  private readonly wormRings: T.Group[] = []
  private readonly passageLights:T.MeshStandardMaterial[]=[]
  private readonly well=new T.Group()
  private readonly diverter=new T.Group()
  private readonly diverterLamp=lightMat(PALETTE.cyan,.1)
  private readonly lockLamp=lightMat(PALETTE.cyan,.1)
  private readonly spinner = new T.Group()
  private readonly spring = new T.Group()
  private readonly shooterGate = new T.Group()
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
  private readonly shadowGeometry = new T.PlaneGeometry(.67,.67).rotateX(-Math.PI/2)
  private readonly blobMaterial: T.MeshBasicMaterial
  private readonly chargeTicker: Flash[] = []
  private readonly resizeObserver: ResizeObserver
  private width = 1
  private height = 1
  private shake = 0
  private viewTime = 0
  private cameraIndex = 0
  private qualityIndex = 1
  private bloom = false
  private cameraChange = 0
  private shadowPose = ''

  constructor(private readonly host: HTMLElement) {
    this.renderer = new T.WebGLRenderer({ antialias:true, alpha:false, powerPreference:'high-performance' })
    this.renderer.toneMapping = T.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = .88
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = T.PCFSoftShadowMap
    this.renderer.shadowMap.autoUpdate = false
    this.renderer.shadowMap.needsUpdate = true
    this.renderer.domElement.setAttribute('aria-label','Starship Cadet 三维弹球台')
    host.appendChild(this.renderer.domElement)
    this.scene.background = new T.Color(0x080b10)
    this.scene.add(this.stage)
    const env = new RoomEnvironment(), pmrem = new T.PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(env,.045).texture
    this.scene.environmentIntensity = .48
    env.dispose(); pmrem.dispose()

    const fill = new T.HemisphereLight(0xb6c7dd,0x17100b,.38)
    const key = this.key
    key.position.set(-5,13,0)
    key.target.position.set(0,0,-10)
    key.castShadow = true
    key.shadow.mapSize.set(1024,1024)
    Object.assign(key.shadow.camera,{left:-8,right:8,top:13,bottom:-13,near:1,far:38})
    key.shadow.normalBias=.035; key.shadow.bias=-.00018
    const rim = new T.DirectionalLight(0x91baff,.65)
    rim.position.set(7,9,-20)
    const back=new T.DirectionalLight(0xffc78b,.42)
    back.position.set(-3,6,-22)
    this.scene.add(fill,key,key.target,rim,back,...this.lightPool)
    // Keep specular rails sharp: the neon inserts, not chrome reflections, drive bloom.
    this.chrome.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        float reflectedPeak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
        outgoingLight *= min(1.0, 1.32 / max(0.001, reflectedPeak));
        #include <opaque_fragment>
      `)
    }
    // The ball uses the room's white softboxes, not an emissive outline.
    this.ballMat.envMapIntensity=1.7

    const shadowCanvas=document.createElement('canvas');shadowCanvas.width=64;shadowCanvas.height=64
    const shade=shadowCanvas.getContext('2d')!, blur=shade.createRadialGradient(32,32,4,32,32,32)
    blur.addColorStop(0,'rgba(0, 0, 0, .86)');blur.addColorStop(.48,'rgba(0, 0, 0, .58)');blur.addColorStop(1,'rgba(0, 0, 0, 0)')
    shade.fillStyle=blur;shade.fillRect(0,0,64,64)
    this.blobMaterial=new T.MeshBasicMaterial({map:new T.CanvasTexture(shadowCanvas),transparent:true,depthWrite:false})
    this.buildCabinet()
    this.buildRails()
    this.buildMechanisms()
    this.buildRamp()
    this.buildInstruments()
    for(const root of [this.spinner,this.spring,this.shooterGate,this.orbitGate,this.post,this.well,this.diverter,...this.wormRings])root.traverse(o=>o.castShadow=false)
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
    this.bloomPass = new UnrealBloomPass(new T.Vector2(1,1),.18,.29,1.45)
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
  clearBalls(){
    for(const m of this.balls.values()){this.stage.remove(m.steel,m.shadow,m.trail);m.trail.geometry.dispose();m.trail.material.dispose()}
    this.balls.clear()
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
    const surface = new T.MeshPhysicalMaterial({ map:texture, roughness:.34, metalness:.08, clearcoat:.9,clearcoatRoughness:.14,envMap:this.scene.environment,envMapIntensity:.07 })
    const floor = this.mesh(new T.PlaneGeometry(SURFACE.x,SURFACE.y),surface,0,SURFACE.center,0, this.stage,false)
    floor.rotation.x=-Math.PI/2
    const woodCanvas=document.createElement('canvas');woodCanvas.width=128;woodCanvas.height=512
    const wood=woodCanvas.getContext('2d')!
    wood.fillStyle='#302018';wood.fillRect(0,0,128,512)
    for(let i=0;i<96;i++){
      wood.strokeStyle=i%3?'#37261c':'#241a15';wood.lineWidth=.6
      wood.beginPath()
      for(let y=0;y<=512;y+=8)wood.lineTo(i*1.4+Math.sin(y*.025+i)*1.4,y)
      wood.stroke()
    }
    const grain=new T.CanvasTexture(woodCanvas);grain.colorSpace=T.SRGBColorSpace
    const walnut=new T.MeshStandardMaterial({map:grain,roughness:.48,metalness:.03})
    this.box(0,9.35,-.46,12.76,22.18,.85,walnut)
    this.box(0,9.35,-.90,12.95,22.33,.19,this.steel)
    this.box(0,-1.71,-.09,12.77,.24,.43,this.steel)
    this.box(0,20.34,-.03,12.77,.22,.42,this.steel)
    this.box(0,-1.83,-.34,12.22,.025,.071,this.railCore,this.stage,false)
    const glass = new T.MeshPhysicalMaterial({color:0x94bddb,metalness:.51,roughness:.21,clearcoat:1,transparent:true,opacity:.30,depthWrite:false})
    for (const side of [-1,1]) {
      this.box(side*6.12,9.35,.08,.25,22.01,.27,walnut)
      this.box(side*6.28,9.35,-.15,.16,22.02,.34,this.steel)
      this.box(side*5.99,9.35,.15,.047,21.70,.15,glass,this.stage,false)
      this.box(side*6.31,9.35,-.33,.041,21.8,.055,this.dark,this.stage,false)
      for(let i=0;i<7;i++) {
        const y=-.85+i*3.32
        this.disc(side*6.12,y,.23,.075,.034,mat(0x9b8355,.8,.28))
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
      this.rod(v(a.x,a.y,h+.05),v(b.x,b.y,h+.05),Math.max(.056,r*.62),index===undefined?this.railCore:mat(0x171a1e,.02,.85))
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
    const gate=ORBIT_GATE.a
    this.orbitGate.position.copy(v(gate.x,gate.y,.24));this.stage.add(this.orbitGate)
    this.disc(gate.x,gate.y,.12,.075,.25,this.steel)
    this.rod(v(0,0),v(ORBIT_GATE.b.x-gate.x,ORBIT_GATE.b.y-gate.y),.048,this.chrome,this.orbitGate,false)
    for(const a of ARCS) {
      const path = (h:number) => Array.from({length:21},(_,i)=>{
        const q = a.min+(a.max-a.min)*i/20
        return v(a.x+a.r*Math.cos(q),a.y+a.r*Math.sin(q),h)
      })
      this.tube(path(.26),.10,this.steel); this.tube(path(.46),.067,this.chrome)
    }
  }

  private buildMechanisms() {
    const bumperRubber=mat(0x191d24,.13,.66)
    BUMPERS.forEach((p,i)=>{
      const f = this.flash(p.color,p.x,p.y,1.02,.055,true), cap=new T.Group()
      cap.position.copy(v(p.x,p.y,.34)); this.stage.add(cap)
      this.disc(p.x,p.y,.12,p.r+.08,.22,this.steel)
      this.disc(p.x,p.y,.28,p.r,.17,bumperRubber)
      this.torus(p.x,p.y,.37,p.r-.03,.050,f.material)
      this.disc(0,0,.13,p.r-.12,.26,f.material,cap,p.r-.055)
      this.disc(0,0,.281,p.r-.19,.062,f.material,cap)
      this.torus(0,0,.319,p.r-.21,.019,this.steel,cap)
      for(let k=0;k<16;k++){
        const a=k*Math.PI/8
        this.rod(v(Math.cos(a)*.23,Math.sin(a)*.23,.32),v(Math.cos(a)*(p.r-.23),Math.sin(a)*(p.r-.23),.32),.009,this.steel,cap,false)
      }
      const center=this.disc(0,0,.325,.13,.04,this.chrome,cap)
      center.rotation.y=i*Math.PI*.125
      this.box(0,0,.339,.13,.037,.022,mat(0xffffff,.12,.49),cap,false)
      this.box(0,0,.339,.037,.13,.022,mat(0xffffff,.12,.49),cap,false)
      this.bumperCaps.push(cap); this.bumperFlashes.push(f)
    })
    LANES.forEach(x=>{
      const f=this.flash(PALETTE.amber,x,18.35,.3,.22)
      this.box(x,18.64,.025,.72,.25,.06,this.dark)
      this.box(x,18.65,.06,.51,.11,.061,f.material,this.stage,false)
      this.laneFlashes.push(f)
    })
    TARGETS.forEach((p,i)=>{
      const paint=p.color
      const panel=new T.Group(), f=this.flash(paint,p.x,p.y,.7,.14,true)
      panel.position.copy(v(p.x,p.y,.31)); panel.rotation.y=Math.atan2(p.rise,TARGET_FACE.half);this.stage.add(panel)
      this.box(p.x,p.y,.020,.59,.28,.051,this.dark)
      this.box(0,0,0,.51,.168,.57,this.dark,panel)
      this.box(0,-.101,.025,.43,.045,.41,f.material,panel,false)
      this.box(0,-.129,.045,.23,.013,.041,mat(0xe5e5de,.15,.49),panel,false)
      if(p.kind==='fuel')this.box(0,-.131,.045,.042,.014,.23,this.chrome,panel,false)
      if(p.kind==='boost')this.box(0,-.131,-.059,.23,.014,.038,this.chrome,panel,false)
      this.targets.push(panel); this.targetFlashes.push(f)
    })
    for(const kind of ['fuel','boost']){
      const targets=TARGETS.filter(p=>p.kind===kind)
      const a=targetFace(targets[0]).a,b=targetFace(targets.at(-1)!).b
      this.rod(v(a.x,a.y,.23),v(b.x,b.y,.23),TARGET_FACE.r,this.steel)
    }
    POSTS.forEach(p=>{
      this.disc(p.x,p.y,.12,p.r,.21,bumperRubber)
      this.torus(p.x,p.y,.153,p.r-.036,.038,bumperRubber)
      this.disc(p.x,p.y,.249,p.r*.68,.097,this.chrome)
    })
    WORMS.forEach((p,index)=>{
      this.disc(p.x,p.y,.019,p.r+.1,.042,mat(0x090f1a,.24,.52)).castShadow=false
      const root=new T.Group();root.position.copy(v(p.x,p.y));this.stage.add(root)
      for(let i=0;i<3;i++){
        const ring=this.torus(0,0,.045+i*.05,p.r*(.45+i*.24),.019,lightMat(WORM_COLORS[index],.5),root)
        ring.rotation.y=i*.14
      }
      for(let i=0;i<3;i++){
        const a=i*Math.PI*2/3
        this.disc(Math.cos(a)*p.r,Math.sin(a)*p.r,.16,.045,.033,lightMat(WORM_COLORS[index],1),root)
      }
      this.wormRings.push(root)
      this.torus(p.x,p.y,.078,p.r+.08,.035,this.chrome)
    })
    FUEL_PASSAGE.forEach(p=>{
      const m=lightMat(0xb3de76,.2);this.passageLights.push(m)
      this.disc(p.x,p.y,.03,.10,.04,m)
    })
    // Lock chamber and the separate diagonal energy chute are real, identifiable outlets.
    this.disc(LOCK_VAULT.x,LOCK_VAULT.y,.035,.36,.06,this.dark)
    this.torus(LOCK_VAULT.x,LOCK_VAULT.y,.1,.34,.045,this.lockLamp)
    for(const side of [-1,1])this.rod(v(KICKOUT.x+side*.40,KICKOUT.y,.10),v(KICKOUT.x-.75+side*.40,KICKOUT.y-1.35,.10),.034,this.chrome,this.stage,false)
    this.well.position.copy(v(WELL.x,WELL.y));this.stage.add(this.well)
    for(let j=0;j<3;j++){
      const points=Array.from({length:64},(_,i)=>{
        const t=i/63,a=t*Math.PI*3+j*Math.PI*2/3,r=.18+t*1.3
        return v(Math.cos(a)*r,Math.sin(a)*r,.03+(1-t)*.35)
      })
      this.mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points),96,.018,6,false),lightMat(j===0?0x4ce5fb:0x8878ed,1.2),0,0,0,this.well,false)
    }
    this.disc(KICKOUT.x,KICKOUT.y,.023,.53,.045,this.dark).castShadow=false
    this.torus(KICKOUT.x,KICKOUT.y,.064,.48,.037,this.chrome)
    this.torus(KICKOUT.x,KICKOUT.y,.043,.34,.041,this.kickLamp)
    this.disc(GRAVITY_POST.x,GRAVITY_POST.y,.017,.34,.033,this.dark).castShadow=false
    this.torus(GRAVITY_POST.x,GRAVITY_POST.y,.031,.29,.020,this.railCore)
    this.post.position.copy(v(GRAVITY_POST.x,GRAVITY_POST.y,-.23));this.stage.add(this.post)
    this.disc(0,0,.096,GRAVITY_POST.r,.18,bumperRubber,this.post)
    this.disc(0,0,.198,.219,.053,this.postLamp,this.post)
    const spin=SPINNER
    this.spinner.position.copy(v(spin.x,spin.y,.99));this.stage.add(this.spinner)
    this.rod(v(-.63,0,0),v(.63,0,0),.061,this.chrome,this.spinner)
    this.box(0,0,0,.68,.062,.54,this.steel,this.spinner)
    this.box(0,-.04,0,.54,.037,.37,mat(PALETTE.amber,.24,.46),this.spinner,false)
    for(const {side:sign,sling} of LOWER) {
      this.disc(spin.x+sign*.65,spin.y,.46,.09,.92,this.chrome)
      const x=(sling[0].x+sling[1].x+sling[2].x)/3
      const f=this.flash(sign===-1?PALETTE.red:PALETTE.blue,x,5.72,.72,.12,true)
      const points=sling.map(p=>[T.MathUtils.lerp(p.x,x,.08),T.MathUtils.lerp(p.y,5.6,.08)])
      const shape=new T.Shape();points.forEach(([a,b],i)=>i?shape.lineTo(a,b):shape.moveTo(a,b))
      shape.closePath()
      const geo=new T.ExtrudeGeometry(shape,{depth:.09,bevelEnabled:true,bevelSegments:2,bevelSize:.043,bevelThickness:.05})
      const panel=this.mesh(geo,new T.MeshPhysicalMaterial({color:sign<0?0x641d19:0x143756,metalness:.03,roughness:.33,clearcoat:.8}),0,0,.30);panel.rotation.x=-Math.PI/2
      this.rod(v(points[0][0],points[0][1],.48),v(points[1][0],points[1][1],.48),.052,f.material,this.stage,false)
      this.disc(x,5.68,.49,.12,.057,f.material)
      this.slings.push(f)
      const outX=LOWER_CENTER+sign*4.55, m=lightMat(0xfd4d36,0)
      this.box(outX,4.8,.034,.29,.094,.041,m,this.stage,false)
      this.kickbacks.push(m)
    }
    BATS.forEach(({x,y,dir,length,radius},i)=>{
      const root=new T.Group();root.position.copy(v(x,y,.18));this.stage.add(root)
      const arm=mat(i===2?0xa22c23:0xe7ddbd,.04,.32)
      this.disc(x,y,.059,i===2?.23:.29,.12,this.steel)
      this.disc(0,0,0,radius,.23,bumperRubber,root)
      this.disc(dir*length,0,0,radius,.23,bumperRubber,root)
      this.box(dir*length/2,0,0,length,radius*2,.23,bumperRubber,root)
      this.disc(0,0,.10,radius*.79,.10,arm,root)
      this.disc(dir*length,0,.10,radius*.79,.10,arm,root)
      this.box(dir*length/2,0,.10,length,radius*1.58,.10,arm,root)
      this.disc(0,0,.158,radius*.36,.026,this.chrome,root)
      this.batMeshes.push(root)
    })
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
  }

  private buildInstruments(){
    for(const [key,{x,y,az}] of Object.entries(INSERTS) as [Insert,typeof INSERTS[Insert]][]){
      const bezel=new T.Shape()
      bezel.moveTo(0,.33);bezel.lineTo(.35,-.07);bezel.lineTo(.16,-.07);bezel.lineTo(.16,-.23)
      bezel.lineTo(-.16,-.23);bezel.lineTo(-.16,-.07);bezel.lineTo(-.35,-.07);bezel.closePath()
      const body=this.mesh(new T.ShapeGeometry(bezel),mat(0x657484,.37,.45),x,y,.023,this.stage,false)
      body.rotation.set(-Math.PI/2,0,az)
      const glass=lightMat(lampColors.off,0)
      const inset=this.mesh(new T.ShapeGeometry(bezel),glass,x,y,.027,this.stage,false)
      inset.scale.setScalar(.83);inset.rotation.copy(body.rotation)
      this.inserts.set(key,glass)
    }
    for(let i=0;i<6;i++){
      const m=lightMat(0x323631,0), item=this.box(HUB.x,HUB.y,.025,.40,.135,.040,m,this.stage,false)
      this.missionSegments.push(item as T.Mesh<T.BoxGeometry,T.MeshStandardMaterial>)
    }
    for(let i=0;i<8;i++){
      const m=lightMat(0x323631,0);this.rankLights.push(m)
      this.box(HUB.x+(i-3.5)*.17,HUB.y-.73,.027,.115,.087,.043,m,this.stage,false)
    }
    for(let i=0;i<5;i++){
      const fuel=lightMat(0x344034,0), hyper=lightMat(0x3a3b33,0)
      this.fuelLights.push(fuel);this.hyperLights.push(hyper)
      this.box(HUB.x+(i-2)*.30,4.89,.028,.232,.134,.043,fuel,this.stage,false)
      this.disc(KICKOUT.x+(i-2)*.205,KICKOUT.y+.76,.027,.067,.047,hyper)
    }
  }

  private buildRamp() {
    const gate=rampAt(DIVERTER_T)
    this.diverter.position.copy(v(gate.x,gate.y,gate.z+.17));this.stage.add(this.diverter)
    this.box(0,0,0,.92,.10,.20,this.chrome,this.diverter,false)
    this.box(0,-.07,.12,.75,.06,.045,this.diverterLamp,this.diverter,false)
    // A short spur joins the lock chamber; the gate changes which rail the ball follows.
    for(const side of [-1,1]){
      this.rod(v(gate.x,gate.y+side*.24,gate.z+.04),v(LOCK_VAULT.x,LOCK_VAULT.y+side*.24,.10),.043,this.chrome)
    }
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
    rails.forEach((r,i)=>this.tube(r,i<2?.039:.027,this.chrome,false,196))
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
        const f=this.flash(PALETTE.amber,p.x,p.y,p.z+.35,.045)
        this.box(p.x+x*.50,p.y+y*.50,p.z+.366,.102,.105,.074,f.material,this.stage,false)
        this.rampLamps.push(f)
      }
    }

  }

  event(e:Event) {
    let color: number=PALETTE.cyan, count=5
    const i=e.index??0
    switch(e.cue) {
      case 'bumper': {
        const p=this.bumperFlashes[i]; if(p)p.heat=1
        color=new T.Color(BUMPERS[i].color).getHex()
        count=6;this.shake=Math.max(this.shake,.012);break
      }
      case 'sling': this.slings[i].heat=1; color=i===0?PALETTE.red:PALETTE.cyan;break
      case 'lane': case 'skill': this.laneFlashes[i].heat=1; color=PALETTE.amber; break
      case 'target':case 'fuel':case 'boost':
        if(e.index!==undefined){this.targetFlashes[i].heat=1;color=TARGETS[i].color}else color=0xb3de76;break
      case 'kickFire': color=PALETTE.amber;count=10;break
      case 'orbit':case 'kickCharge':case 'rubber':return
      case 'ramp': this.rampLamps.forEach(f=>f.heat=1); count=9;break
      case 'jackpot': case 'multiball': case 'mission':
        this.shake=.035; this.rampLamps.forEach(f=>f.heat=.5)
        BUMPERS.forEach(p=>this.burst(p.x,p.y,7,new T.Color(p.color).getHex()))
        return
      case 'nudge': this.shake=.12;return
      case 'tilt': this.shake=.26;return
      case 'hyperLaunch':color=0xa8f4ff;count=32;this.shake=.05;break
      case 'launch': color=PALETTE.amber;count=7;break
      case 'lock':case 'teleport':case 'gravity':case 'extra':color=PALETTE.cyan;count=22;break
      case 'worm': color=PALETTE.blue;count=10;break
      case 'clear': color=PALETTE.red;count=10;break
      case 'save': break
      default: return
    }
    if(e.x!==undefined && e.y!==undefined)this.burst(e.x,e.y,count,color)
  }
  private burst(x:number,y:number,n:number,color:number) {
    const paint=fromHex(color)
    for(let i=0;i<n;i++) {
      const a=Math.random()*Math.PI*2,k=1.1+Math.random()*5.1,life=.15+Math.random()*.24
      this.sparks.push({p:v(x,y,.31),d:new T.Vector3(Math.cos(a)*k,.95+Math.random()*4.4,Math.sin(a)*k),life,total:life,color:paint})
    }
    if(this.sparks.length>280)this.sparks.splice(0,this.sparks.length-280)
  }

  private light(m:T.MeshStandardMaterial,color:number,intensity:number){
    m.color.setHex(color).multiplyScalar(intensity>0?.38:.20);m.emissive.setHex(color);m.emissiveIntensity=intensity
  }

  render(game: Pinball,dt:number) {
    this.viewTime+=dt
    this.cameraChange=Math.max(0,this.cameraChange-dt)
    const time=this.viewTime, rules=game.rules
    const shadowPose=game.bats.map(b=>b.angle.toFixed(2)).join(',')+this.targets.map(m=>m.position.y.toFixed(2)).join(',')+this.post.position.y.toFixed(2)
    if(shadowPose!==this.shadowPose){this.renderer.shadowMap.needsUpdate=true;this.shadowPose=shadowPose}
    const attack=rules.multiball ? .5+.5*Math.sin(time*(rules.countdown>0?22:8)) : 0
    for(const b of game.balls) {
      let m=this.balls.get(b.id)
      if(!m){
        const ribbon=new T.BufferGeometry()
        ribbon.setAttribute('position',new T.BufferAttribute(new Float32Array(9),3).setUsage(T.DynamicDrawUsage))
        ribbon.setAttribute('color',new T.Float32BufferAttribute([.85,.9,1,.6,.5,.6,.7,.25,.2,.25,.3,0],4))
        const streak=new T.Line(ribbon,new T.LineBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
        streak.frustumCulled=false;this.stage.add(streak)
        m={steel:this.mesh(this.ballGeometry,this.ballMat,0,0,0,this.stage,false),shadow:this.mesh(this.shadowGeometry,this.blobMaterial,0,0,.012,this.stage,false),trail:streak,last:v(b.x,b.y,RADIUS+b.z+.026)}
        this.balls.set(b.id,m)
      }
      const trail=b.mode==='ready' ? game.charge*.27:0
      m.steel.position.copy(v(b.x,b.y-trail,Math.max(-.33,b.z)+RADIUS+.026))
      m.shadow.position.copy(v(b.x+b.z*.26,b.y-trail-.13*b.z,.019))
      m.shadow.scale.setScalar(1+b.z*.24);m.shadow.visible=b.mode!=='worm'&&b.mode!=='kickout'&&b.mode!=='lock'
      const movement=m.last.clone().sub(m.steel.position)
      const speed=movement.length()/Math.max(dt,1/120)
      m.trail.visible=b.mode!=='ready'&&b.mode!=='worm'&&b.mode!=='kickout'&&b.mode!=='lock'&&speed>12&&movement.length()<4
      if(m.trail.visible) {
        const head=m.steel.position, tail=movement.setLength(Math.min(.36,(speed-10)*.018))
        const positions=m.trail.geometry.attributes.position
        for(let i=0;i<3;i++)positions.setXYZ(i,head.x+tail.x*i/2,head.y+tail.y*i/2,head.z+tail.z*i/2)
        positions.needsUpdate=true;m.trail.material.opacity=Math.min(.15,(speed-11)*.012)
      }
      m.last.copy(m.steel.position)
    }
    this.balls.forEach((m,id)=>{if(!game.balls.some(b=>b.id===id)){this.stage.remove(m.steel,m.shadow,m.trail);m.trail.geometry.dispose();m.trail.material.dispose();this.balls.delete(id)}})
    this.batMeshes.forEach((m,i)=>m.rotation.y=game.bats[i].angle*BATS[i].dir)
    this.spring.scale.z=1-game.charge*.57
    this.spring.position.z=-1.03+game.charge*.32
    this.spinner.rotation.x=game.spinner
    const gateOpen=game.balls.some(b=>b.mode==='shooter'&&b.y>13.8 || b.mode==='orbit'&&b.t<.34)
    this.shooterGate.rotation.z=T.MathUtils.damp(this.shooterGate.rotation.z,gateOpen?1.37:0,35,dt)
    const orbitOpen=game.balls.some(b=>b.mode==='leftOrbit'&&Math.abs(b.y-LEFT_ORBIT.gateY)<1.46)
    this.orbitGate.rotation.y=T.MathUtils.damp(this.orbitGate.rotation.y,orbitOpen?1.46:0,31,dt)
    const postHeight=rules.postActive?.045:-.23
    this.post.position.y=T.MathUtils.damp(this.post.position.y,postHeight,34,dt)
    this.postLamp.emissiveIntensity=rules.postActive?(rules.postWarning?.22+1.6*(.5+.5*Math.sin(time*20)):.88):0
    const pocket=game.balls.find(b=>b.mode==='kickout')
    this.kickLamp.emissiveIntensity=pocket?.t?1.2+3*pocket.t:.12
    const lights: {flash:Flash; strength:number}[] = []
    const update=(f:Flash,active=0)=>{
      f.heat*=Math.exp(-dt*4.65)
      f.material.emissiveIntensity=f.baseline+f.heat*.95+active*.7
      if(f.at && f.heat+active>.045)lights.push({flash:f,strength:.95*f.heat+active*.35})
    }
    this.bumperFlashes.forEach((f,i)=>{
      const color=rules.bumperTier===1?new T.Color(BUMPERS[i].color).getHex():[0,0,0x45e0ed,0xae73ee,0xffcf55][rules.bumperTier]
      this.light(f.material,color,.2)
      update(f,attack*.35+(rules.bumperTier-1)*.09)
      this.bumperCaps[i].position.y=.34-f.heat*.12
    })
    this.laneFlashes.forEach((f,i)=>update(f, rules.lanes[i]?1.2: rules.skillLane===i && (!game.launches||rules.skill>0||game.balls.some(b=>b.mode==='ready')) ? 1.27+Math.sin(time*5)*.33 : 0))
    this.slings.forEach(f=>update(f))
    this.targetFlashes.forEach((f,i)=>{
      update(f,TARGETS[i].kind==='boost'&&rules.boostLamps[TARGETS[i].slot]?.52:0)
      this.targets[i].position.y=T.MathUtils.damp(this.targets[i].position.y,rules.targets[i]?-.28:.31,19,dt)
    })
    const runner=game.balls.find(b=>b.mode==='ramp')
    this.rampLamps.forEach((f,i)=>update(f,attack*(rules.countdown>0?2:.12)+ (runner && Math.abs(runner.t*14-i)<2 ? 1.5:0)))
    this.wormRings.forEach((root,i)=>{
      root.rotation.y=time*(i%2?-.8:.8)
      const captured=game.balls.find(b=>(b.mode==='worm'&&b.source===i||b.mode==='lock')&&Math.hypot(b.x-WORMS[i].x,b.y-WORMS[i].y)<.7)
      root.scale.setScalar(captured?1-Math.min(.7,captured.t):1+.035*Math.sin(time*3+i))
      root.traverse(o=>{if(o instanceof T.Mesh)(o.material as T.MeshStandardMaterial).emissiveIntensity=rules.lockLit?1.4:.55})
    })
    this.diverter.rotation.y=T.MathUtils.damp(this.diverter.rotation.y,rules.lockLit?-.8:.38,8,dt)
    this.diverterLamp.emissiveIntensity=rules.lockLit?1.2+.5*Math.sin(time*8):.05
    this.lockLamp.emissiveIntensity=rules.countdown>0?attack*3:rules.lockLit?1.2:rules.lock?.6:.08
    this.well.visible=rules.gravity>0;this.well.rotation.y=-time*2.4
    this.well.scale.setScalar(1+.035*Math.sin(time*7))
    const mask=game.balls.reduce((mask,b)=>mask|b.fuelMask,0)
    this.passageLights.forEach((m,i)=>this.light(m,rules.fuelLow?PALETTE.red:0xb3de76,(mask&(1<<i))?1.4:rules.fuelTrail>0&&i<6*(1.2-rules.fuelTrail)/1.2?1:.18+.3*Math.max(0,Math.sin(time*5-i))))
    this.chargeTicker.forEach((f,i)=>{
      this.light(f.material,game.charge>=.98?0xa8f4ff:i<2?0x78cfc5:i<5?PALETTE.amber:PALETTE.cyan,.15)
      update(f,game.charge*7>i?1.75:0)
    })
    this.kickbacks.forEach((m,i)=>m.emissiveIntensity=rules.kickbacks[i]&&!rules.tilted?.64:0)
    lights.sort((a,b)=>b.strength-a.strength)
    this.lightPool.forEach((light,i)=>{
      const beam=lights[i]
      light.intensity=beam?.strength??0
      if(beam){light.position.copy(beam.flash.at!);light.color.copy(beam.flash.material.emissive)}
    })
    const mission=rules.missionInfo
    this.missionSegments.forEach((item,i)=>{
      const a=(i+.5)*2*Math.PI/mission.total
      item.visible=i<mission.total;item.rotation.y=-a
      item.position.copy(v(HUB.x+Math.sin(a)*1.23,HUB.y+Math.cos(a)*1.23,.034))
      this.light(item.material,i<rules.progress?0xf0bc45:0x303b46,i<rules.progress?.64:0)
    })
    const guidance=rules.guidance
    this.inserts.forEach((m,id)=>{
      const lamp=guidance[id], pulse=.50+.50*Math.sin(time*(lamp==='red'?12:5.8))
      this.light(m,lampColors[lamp],lamp==='off'?0:.51+1.65*pulse)
    })
    const fuelColor=rules.fuelLow?PALETTE.red:0xb7d66e
    this.fuelLights.forEach((m,i)=>this.light(m,i<rules.fuelCells?fuelColor:0x364039,i<rules.fuelCells?(rules.fuelLow?.22+.8*(.5+.5*Math.sin(time*14)):.62):0))
    this.rankLights.forEach((m,i)=>this.light(m,i<rules.rank?PALETTE.white:0x303b46,i<rules.rank?.71:0))
    this.hyperLights.forEach((m,i)=>this.light(m,i<rules.hyper?PALETTE.cyan:0x303b46,i<rules.hyper?(pocket?1.2+Math.sin(time*22-i):.74):0))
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
