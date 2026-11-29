import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { PALETTE, stationArtwork, SURFACE } from './art'
import {perforatedDeck,scoopHardware,rampHardware,midfieldHardware,rampPath} from './hardware'
import type { Pinball } from './physics'
import type { Event, Lamp } from './rules'
import { ARCS, BATS, BUMPERS, GRAVITY_POST, CORE, HUB, INSERTS, SCOOP, LANES, LOWER, LOWER_CENTER,
  LEFT_ORBIT, ORBIT_GATE, PLUNGER, POSTS, RADIUS, RAILS, SHOOTER_GATE, SPINNER,
  TARGETS, WELL, TOP_VANE, TOP_FEED_VANE } from './table'
import type { Insert } from './table'

const v = (x: number,y: number,h=0) => new T.Vector3(x,h,-y)
const fromHex = (color: number) => new T.Color(color)
const materials=new Map<string,T.MeshStandardMaterial>()
const mat = (color:T.ColorRepresentation,metalness=.27,roughness=.44)=>{
  const key=new T.Color(color).getHexString()+':'+metalness+':'+roughness
  if(!materials.has(key))materials.set(key,new T.MeshStandardMaterial({color,metalness,roughness}))
  return materials.get(key)!
}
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
  private readonly acrylic=new T.MeshStandardMaterial({color:0x70949d,metalness:.17,roughness:.28,transparent:true,opacity:.43,depthWrite:false,side:T.DoubleSide})
  private readonly champagne=mat(0xbca77f,.82,.28)
  private hardwareMaterials(){return {steel:this.steel,chrome:this.chrome,dark:this.dark,acrylic:this.acrylic,gold:this.champagne}}
  private scoop!:ReturnType<typeof scoopHardware>
  private midfield!:ReturnType<typeof midfieldHardware>
  private rampDistances:number[]=[]
  private satelliteHeat=[0,0]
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
  private readonly inserts=new Map<Insert,T.MeshStandardMaterial>()
  private readonly post=new T.Group()
  private readonly postLamp=lightMat(PALETTE.cyan,0)
  private readonly orbitGate=new T.Group()
  private readonly kickbacks:T.MeshStandardMaterial[]=[]
  private readonly shieldBeams:T.Mesh[]=[]
  private readonly reviveSegments:T.MeshStandardMaterial[]=[]
  private readonly rampLamps: Flash[] = []
  private readonly core=new T.Group()
  private readonly coreRing=new T.Group()
  private readonly coreLamp=lightMat(PALETTE.amber,.32)
  private readonly reviveRing=new T.Group()
  private reviveWave=0
  private readonly well=new T.Group()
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
  inspection:'ramp'|'scoop'|'midfield'|null=null
  private mainCalls=0
  private lampFaces?:{geometry:T.BufferGeometry;slots:{material:T.MeshStandardMaterial;start:number;count:number}[]}
  private readonly instancedBoxes:{mesh:T.InstancedMesh;sources:T.Mesh<T.BoxGeometry,T.MeshStandardMaterial>[];lamp:boolean}[]=[]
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
    this.chrome.side=this.steel.side=T.DoubleSide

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
    for(const root of [this.spinner,this.spring,this.shooterGate,this.orbitGate,this.post,this.well,this.coreRing,this.reviveRing,this.scoop.spoon,this.midfield.spinner,...this.midfield.caps])root.traverse(o=>o.castShadow=false)
    for(const node of [this.spinner,this.spring,this.shooterGate,this.orbitGate,this.post,this.well,this.coreRing,this.reviveRing,this.scoop.spoon,this.midfield.spinner,...this.midfield.caps,...this.bumperCaps,...this.batMeshes,...this.targets,...this.missionSegments,...this.shieldBeams])node.userData.dynamic=true
    this.instanceBoxes()
    this.batchLampFaces()
    this.batchStaticMeshes()
    this.sparkData.setAttribute('position',new T.BufferAttribute(this.sparkPos,3).setUsage(T.DynamicDrawUsage))
    this.sparkData.setAttribute('color',new T.BufferAttribute(this.sparkColor,3).setUsage(T.DynamicDrawUsage))
    this.sparkData.setDrawRange(0,0)
    const sparks = new T.Points(this.sparkData,new T.PointsMaterial({size:.087,vertexColors:true,transparent:false,opacity:1,depthWrite:false}))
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
    this.scene.traverse(o=>this.trackDraw(o))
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
  get renderingStats(){
    const transparent=new Set<string>();let transparentCalls=0
    this.scene.traverseVisible(o=>{
      if(!(o instanceof T.Mesh)||Array.isArray(o.material)||!o.material.transparent)return
      transparent.add(o.material.uuid);transparentCalls+=o.material.side===T.DoubleSide&&!o.material.forceSinglePass?2:1
    })
    return {...this.renderer.info.render,mainCalls:this.mainCalls,transparentMaterials:transparent.size,transparentCalls}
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
    parent.add(o);this.trackDraw(o)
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

  private trackDraw(o:T.Object3D){
    if(o instanceof T.Mesh||o instanceof T.Line||o instanceof T.Points)
      o.onBeforeRender=(_renderer,_scene,_camera,_geometry,material)=>{
        this.mainCalls+=material.transparent&&material.side===T.DoubleSide&&!material.forceSinglePass?2:1
      }
  }
  private instanceBoxes(){
    const groups=new Map<string,{sources:T.Mesh<T.BoxGeometry,T.MeshStandardMaterial>[];lamp:boolean}>()
    this.stage.traverse(o=>{
      if(!(o instanceof T.Mesh)||!(o.geometry instanceof T.BoxGeometry)||Array.isArray(o.material)||!(o.material instanceof T.MeshStandardMaterial)||o.material.transparent)return
      const lamp=o.material.emissive.getHex()!==0,key=lamp?'lamp':o.material.uuid+':'+Number(o.castShadow)
      if(!groups.has(key))groups.set(key,{sources:[],lamp})
      groups.get(key)!.sources.push(o as T.Mesh<T.BoxGeometry,T.MeshStandardMaterial>)
    })
    for(const {sources,lamp} of groups.values()){
      if(sources.length<2)continue
      const material=lamp?new T.MeshStandardMaterial({color:0x666666,emissive:0xffffff,roughness:.35,metalness:.12}):sources[0].material
      if(lamp)material.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n#ifdef USE_COLOR\n totalEmissiveRadiance *= vColor;\n#endif')
      }
      const mesh=new T.InstancedMesh(new T.BoxGeometry(1,1,1),material,sources.length)
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.frustumCulled=false;mesh.receiveShadow=true;mesh.castShadow=!lamp&&sources[0].castShadow
      sources.forEach(source=>{source.userData.instanceSource=true;source.layers.set(31);source.castShadow=false})
      this.stage.add(mesh);this.instancedBoxes.push({mesh,sources,lamp})
    }
    this.updateInstances()
  }
  private updateInstances(){
    this.stage.updateMatrixWorld(true)
    const scale=new T.Matrix4(),color=new T.Color()
    for(const {mesh,sources,lamp} of this.instancedBoxes){
      sources.forEach((source,i)=>{
        let visible=true,node:T.Object3D|null=source
        while(node){visible&&=node.visible;node=node.parent}
        const p=source.geometry.parameters
        scale.makeScale(visible?p.width:0,visible?p.height:0,visible?p.depth:0)
        mesh.setMatrixAt(i,source.matrixWorld.clone().multiply(scale))
        if(lamp)mesh.setColorAt(i,color.copy(source.material.emissive).multiplyScalar(.13+source.material.emissiveIntensity))
      })
      mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true
    }
  }

  private batchLampFaces(){
    this.stage.updateMatrixWorld(true)
    const sources:T.Mesh<T.ShapeGeometry,T.MeshStandardMaterial>[]=[]
    this.stage.traverse(o=>{
      if(!(o instanceof T.Mesh)||!(o.geometry instanceof T.ShapeGeometry)||Array.isArray(o.material)||!(o.material instanceof T.MeshStandardMaterial)||!o.material.emissive.getHex())return
      for(let p:T.Object3D|null=o;p;p=p.parent)if(p.userData.dynamic)return
      sources.push(o as T.Mesh<T.ShapeGeometry,T.MeshStandardMaterial>)
    })
    const parts:T.BufferGeometry[]=[],slots:{material:T.MeshStandardMaterial;start:number;count:number}[]=[]
    let start=0
    for(const source of sources){
      const part=(source.geometry.index?source.geometry.toNonIndexed():source.geometry.clone()).applyMatrix4(source.matrixWorld)
      const count=part.attributes.position.count
      slots.push({material:source.material,start,count});start+=count;parts.push(part)
    }
    const geometry=mergeGeometries(parts)!;parts.forEach(g=>g.dispose())
    geometry.setAttribute('color',new T.BufferAttribute(new Float32Array(start*3),3).setUsage(T.DynamicDrawUsage))
    const material=new T.MeshStandardMaterial({color:0x666666,emissive:0xffffff,vertexColors:true,roughness:.35,metalness:.12})
    material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance *= vColor;')
    }
    const mesh=new T.Mesh(geometry,material);mesh.receiveShadow=true;this.stage.add(mesh)
    sources.forEach(source=>{source.removeFromParent();source.geometry.dispose()})
    this.lampFaces={geometry,slots}
  }
  private updateLampFaces(){
    if(!this.lampFaces)return
    const {geometry,slots}=this.lampFaces,color=geometry.attributes.color
    for(const {material,start,count} of slots){
      const c=material.emissive,k=.13+material.emissiveIntensity
      for(let i=start;i<start+count;i++)color.setXYZ(i,c.r*k,c.g*k,c.b*k)
    }
    color.needsUpdate=true
  }

  private batchStaticMeshes() {
    this.stage.updateMatrixWorld(true)
    // Merge static descendants within each moving root, so nested hardware is batched
    // without baking a flipper, ejector or cap into the fixed cabinet.
    const roots:T.Object3D[]=[this.stage]
    this.stage.traverse(o=>{if(o.userData.dynamic)roots.push(o)})
    for(const root of roots){
      const inverse=root.matrixWorld.clone().invert(),groups=new Map<string,T.Mesh[]>()
      const visit=(node:T.Object3D)=>{
        for(const child of node.children){
          if(child.userData.dynamic)continue
          if(child instanceof T.Mesh&&!(child instanceof T.InstancedMesh)&&!child.userData.instanceSource&&!Array.isArray(child.material)&&!child.material.transparent){
            const key=child.material.uuid+':'+Number(child.castShadow)+':'+Number(child.receiveShadow)
            if(!groups.has(key))groups.set(key,[])
            groups.get(key)!.push(child)
          }
          visit(child)
        }
      }
      visit(root)
      for(const items of groups.values()){
        if(items.length<2)continue
        const parts=items.map(item=>(item.geometry.index?item.geometry.toNonIndexed():item.geometry.clone()).applyMatrix4(inverse.clone().multiply(item.matrixWorld)))
        const merged=mergeGeometries(parts);parts.forEach(g=>g.dispose())
        if(!merged)continue
        const first=items[0],group=new T.Mesh(merged,first.material)
        group.castShadow=first.castShadow;group.receiveShadow=first.receiveShadow;root.add(group)
        items.forEach(item=>{item.removeFromParent();item.geometry.dispose()})
      }
    }
  }

  private buildCabinet() {
    const texture = new T.CanvasTexture(stationArtwork())
    texture.colorSpace=T.SRGBColorSpace
    texture.anisotropy=this.renderer.capabilities.getMaxAnisotropy()
    const surface = new T.MeshPhysicalMaterial({ map:texture, roughness:.34, metalness:.08, clearcoat:.9,clearcoatRoughness:.14,envMap:this.scene.environment,envMapIntensity:.07 })
    this.mesh(perforatedDeck(SURFACE.x,SURFACE.y,SURFACE.center),surface,0,0,0,this.stage,false)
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
    this.mesh(perforatedDeck(12.76,22.18,9.35,.85),walnut,0,0,-.885)
    this.box(0,9.35,-.90,12.95,22.33,.19,this.steel)
    this.box(0,-1.71,-.09,12.77,.24,.43,this.steel)
    this.box(0,20.34,-.03,12.77,.22,.42,this.steel)
    this.box(0,-1.83,-.34,12.22,.025,.071,this.railCore,this.stage,false)
    const glass=this.acrylic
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
    const pad=new T.Mesh(new T.PlaneGeometry(160,160),mat(0x080b10,0,1))
    pad.rotation.x=-Math.PI/2; pad.position.y=-1.04; pad.position.z=-9; pad.receiveShadow=true
    this.scene.add(pad)
  }

  private buildRails() {
    RAILS.forEach((rail,i)=>{
      if(rail===SHOOTER_GATE)return
      if(rail===TOP_VANE||rail===TOP_FEED_VANE){
        const dx=rail.b.x-rail.a.x,dy=rail.b.y-rail.a.y
        const plate=this.box((rail.a.x+rail.b.x)/2,(rail.a.y+rail.b.y)/2,.24,Math.hypot(dx,dy),.075,.29,this.chrome)
        plate.rotation.y=Math.atan2(dy,dx);return
      }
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
      const f=this.flash(PALETTE.amber,x,18.78,.3,.22)
      this.box(x,18.78,.025,.72,.25,.06,this.dark)
      this.box(x,18.78,.06,.51,.11,.061,f.material,this.stage,false)
      this.laneFlashes.push(f)
    })
    TARGETS.forEach((p,i)=>{
      const paint=p.color
      const panel=new T.Group(), f=this.flash(paint,p.x,p.y,.7,.14,true)
      panel.position.copy(v(p.x,p.y,.31)); panel.rotation.y=p.angle;this.stage.add(panel)
      const socket=this.box(p.x,p.y,.020,p.half*2+.12,.28,.051,this.dark);socket.rotation.y=p.angle
      this.box(0,0,0,p.half*2,.168,.57,this.dark,panel)
      this.box(0,-.101,.025,p.half*2-.06,.045,.41,f.material,panel,false)
      this.box(0,-.129,.045,.23,.013,.041,mat(0xe5e5de,.15,.49),panel,false)
      this.targets.push(panel); this.targetFlashes.push(f)
    })
    POSTS.forEach(p=>{
      this.disc(p.x,p.y,.12,p.r,.21,bumperRubber)
      this.torus(p.x,p.y,.153,p.r-.036,.038,bumperRubber)
      this.disc(p.x,p.y,.249,p.r*.68,.097,this.chrome)
    })
    this.scoop=scoopHardware(this.hardwareMaterials());this.stage.add(this.scoop.root)
    this.midfield=midfieldHardware(this.hardwareMaterials());this.stage.add(this.midfield.root)
    // A solid machined reactor is the single central bash toy.
    this.core.position.copy(v(CORE.x,CORE.y));this.stage.add(this.core)
    this.disc(0,0,.16,.73,.30,this.steel,this.core)
    this.disc(0,0,.49,CORE.r,.64,this.dark,this.core)
    this.torus(0,0,.24,.64,.045,this.chrome,this.core)
    this.torus(0,0,.70,.55,.055,this.coreLamp,this.core)
    this.disc(0,0,.78,.39,.10,this.coreLamp,this.core)
    this.disc(0,0,.86,.22,.07,this.chrome,this.core)
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4,x=Math.cos(a)*.55,y=Math.sin(a)*.55
      this.rod(v(x,y,.25),v(x,y,.68),.035,this.chrome,this.core)
    }
    this.coreRing.position.copy(v(CORE.x,CORE.y,.82));this.stage.add(this.coreRing)
    this.torus(0,0,0,.66,.025,this.chrome,this.coreRing)
    for(let i=0;i<3;i++){
      const a=i*Math.PI*2/3
      this.box(Math.cos(a)*.67,Math.sin(a)*.67,.025,.14,.14,.06,this.coreLamp,this.coreRing,false)
    }
    // Flush emergency-core lens with four readable charge segments.
    this.disc(LOWER_CENTER,1.05,.018,.31,.035,this.steel)
    this.torus(LOWER_CENTER,1.05,.042,.285,.018,this.chrome)
    this.disc(LOWER_CENTER,1.05,.044,.18,.035,new T.MeshPhysicalMaterial({color:0x153d48,metalness:.12,roughness:.16,clearcoat:1}))
    for(let i=0;i<4;i++){
      const m=lightMat(i%2?PALETTE.amber:PALETTE.cyan,0)
      const segment=this.mesh(new T.TorusGeometry(.235,.017,8,20,Math.PI*.43),m,LOWER_CENTER,1.05,.054,this.stage,false)
      segment.rotation.set(-Math.PI/2,0,i*Math.PI/2+.06)
      this.reviveSegments.push(m)
    }
    this.stage.add(this.reviveRing)
    this.torus(0,0,0,.245,.012,lightMat(PALETTE.cyan,.5),this.reviveRing)
    this.well.position.copy(v(WELL.x,WELL.y));this.stage.add(this.well)
    for(let j=0;j<3;j++){
      const points=Array.from({length:64},(_,i)=>{
        const t=i/63,a=t*Math.PI*3+j*Math.PI*2/3,r=.82+t*1.6
        return v(Math.cos(a)*r,Math.sin(a)*r,.03+(1-t)*.35)
      })
      this.mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points),96,.018,6,false),lightMat(j===0?PALETTE.cyan:PALETTE.amber,1.2),0,0,0,this.well,false)
    }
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
      const f=this.flash(PALETTE.cyan,x,5.72,.72,.12,true)
      const points=sling.map(p=>[T.MathUtils.lerp(p.x,x,.08),T.MathUtils.lerp(p.y,5.6,.08)])
      const shape=new T.Shape();points.forEach(([a,b],i)=>i?shape.lineTo(a,b):shape.moveTo(a,b))
      shape.closePath()
      const geo=new T.ExtrudeGeometry(shape,{depth:.09,bevelEnabled:true,bevelSegments:2,bevelSize:.043,bevelThickness:.05})
      const panel=this.mesh(geo,new T.MeshPhysicalMaterial({color:0x173a41,metalness:.03,roughness:.33,clearcoat:.8}),0,0,.30);panel.rotation.x=-Math.PI/2
      this.rod(v(points[0][0],points[0][1],.48),v(points[1][0],points[1][1],.48),.052,f.material,this.stage,false)
      this.disc(x,5.68,.49,.12,.057,f.material)
      this.slings.push(f)
      const outX=LOWER_CENTER+sign*4.55, m=lightMat(PALETTE.cyan,0)
      for(const dx of [-.43,.43]){
        this.disc(outX+dx,4.12,.10,.045,.18,this.chrome)
        this.disc(outX+dx,4.12,.20,.032,.035,m)
      }
      this.shieldBeams.push(this.box(outX,4.12,.16,.82,.018,.07,m,this.stage,false))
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
    for(let i=0;i<4;i++){
      const m=lightMat(0x323631,0), item=this.box(HUB.x,HUB.y,.025,.40,.135,.040,m,this.stage,false)
      this.missionSegments.push(item as T.Mesh<T.BoxGeometry,T.MeshStandardMaterial>)
    }
    for(let i=0;i<8;i++){
      const m=lightMat(0x323631,0);this.rankLights.push(m)
      this.box(HUB.x+(i-3.5)*.17,HUB.y-.73,.027,.115,.087,.043,m,this.stage,false)
    }
  }

  private buildRamp() {
    const ramp=rampHardware(this.hardwareMaterials());this.stage.add(ramp.root)
    this.rampLamps.push(...ramp.lamps.map(l=>({material:l.material,heat:0,baseline:.20})))
    this.rampDistances=ramp.lamps.map(l=>l.distance)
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
      case 'satellite':this.satelliteHeat[i]=1;color=i?PALETTE.cyan:PALETTE.amber;count=4;break
      case 'star':color=PALETTE.amber;count=3;break
      case 'leftSpinner':count=3;break
      case 'island':this.targetFlashes[i+6].heat=1;count=3;break
      case 'sling': this.slings[i].heat=1; color=i===0?PALETTE.red:PALETTE.cyan;break
      case 'lane': case 'skill': this.laneFlashes[i].heat=1; color=PALETTE.amber; break
      case 'target':case 'armor':
        if(e.index!==undefined){this.targetFlashes[i].heat=1;color=TARGETS[i].color}else color=0xb3de76;break
      case 'kickFire': color=PALETTE.amber;count=10;break
      case 'rail':color=0xaebcc6;count=2;break
      case 'orbit':case 'rubber':return
      case 'ramp': this.rampLamps.forEach(f=>f.heat=1); count=9;break
      case 'jackpot': case 'multiball': case 'mission':
        this.shake=.035; this.rampLamps.forEach(f=>f.heat=.5)
        BUMPERS.forEach(p=>this.burst(p.x,p.y,7,new T.Color(p.color).getHex()))
        return
      case 'nudge': this.shake=.12;return
      case 'tilt': this.shake=.26;return
      case 'hyperLaunch':color=0xa8f4ff;count=32;this.shake=.05;break
      case 'launch': color=PALETTE.amber;count=7;break
      case 'gravity':case 'extra':color=PALETTE.cyan;count=22;break
      case 'scoop':color=PALETTE.cyan;count=10;break
      case 'core':color=PALETTE.amber;count=22;this.shake=.03;break
      case 'revive':case 'closeSave':this.reviveWave=1;color=PALETTE.cyan;count=32;break
      case 'clear': color=PALETTE.cyan;count=10;break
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
        const streak=new T.Line(ribbon,new T.LineBasicMaterial({vertexColors:true,depthWrite:false}))
        streak.frustumCulled=false;this.stage.add(streak);this.trackDraw(streak)
        m={steel:this.mesh(this.ballGeometry,this.ballMat,0,0,0,this.stage,false),shadow:this.mesh(this.shadowGeometry,this.blobMaterial,0,0,.012,this.stage,false),trail:streak,last:v(b.x,b.y,RADIUS+b.z+.026)}
        this.balls.set(b.id,m)
      }
      const trail=b.mode==='ready' ? game.charge*.27:0
      m.steel.position.copy(v(b.x,b.y-trail,Math.max(-.33,b.z)+RADIUS+.026))
      m.shadow.position.copy(v(b.x+b.z*.26,b.y-trail-.13*b.z,.019))
      m.shadow.scale.setScalar(1+b.z*.24);m.shadow.visible=b.mode!=='scoop'
      const movement=m.last.clone().sub(m.steel.position)
      const speed=movement.length()/Math.max(dt,1/120)
      m.trail.visible=b.mode!=='ready'&&b.mode!=='scoop'&&speed>12&&movement.length()<4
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
    this.midfield.spinner.rotation.x=game.leftSpinner
    this.shooterGate.rotation.z=game.director.gateAngle
    const orbitOpen=game.balls.some(b=>b.mode==='leftOrbit'&&Math.abs(b.y-LEFT_ORBIT.gateY)<1.46)
    this.orbitGate.rotation.y=T.MathUtils.damp(this.orbitGate.rotation.y,orbitOpen?1.46:0,31,dt)
    const postHeight=game.postActive?.045:-.23
    this.post.position.y=T.MathUtils.damp(this.post.position.y,postHeight,34,dt)
    this.postLamp.color.set(rules.postWarning?PALETTE.red:PALETTE.cyan);this.postLamp.emissive.copy(this.postLamp.color)
    this.postLamp.emissiveIntensity=game.postActive?(rules.postWarning?.22+1.6*(.5+.5*Math.sin(time*20)):.88):0
    this.key.intensity=rules.countdown>0?.75:2.5
    this.coreLamp.emissive.setHex(rules.armorLeft?PALETTE.amber:PALETTE.red)
    this.coreLamp.emissiveIntensity=rules.armorLeft?.25+.12*Math.sin(time*2):.8+.7*Math.sin(time*12)
    this.coreRing.rotation.y=time*(rules.armorLeft?.4:3)
    this.coreRing.position.y=T.MathUtils.damp(this.coreRing.position.y,rules.armorLeft?.82:1.13,8,dt)
    this.reviveWave=!!game.guarantee?.waiting?Math.max(.75,this.reviveWave):Math.max(0,this.reviveWave-dt*1.8)
    const returning=game.guarantee?.active?game.balls.find(b=>b.id===game.guarantee!.ballId):undefined
    this.reviveRing.visible=!!returning&&returning.mode!=='ready'
    if(returning)this.reviveRing.position.copy(v(returning.x,returning.y,returning.z+.045))
    const lights: {flash:Flash; strength:number}[] = []
    const update=(f:Flash,active=0)=>{
      f.heat*=Math.exp(-dt*4.65)
      f.material.emissiveIntensity=f.baseline+f.heat*.95+active*.7
      if(f.at && f.heat+active>.045)lights.push({flash:f,strength:.95*f.heat+active*.35})
    }
    this.bumperFlashes.forEach((f,i)=>{
      const color=rules.bumperTier===1?new T.Color(BUMPERS[i].color).getHex():[0,0,PALETTE.cyan,PALETTE.amber,PALETTE.amber][rules.bumperTier]
      this.light(f.material,color,.2)
      update(f,attack*.35+(rules.bumperTier-1)*.09)
      this.bumperCaps[i].position.y=.34-f.heat*.12
    })
    this.laneFlashes.forEach((f,i)=>update(f, rules.lanes[i]?1.2: rules.skillLane===i && (!game.launches||rules.skill>0||game.balls.some(b=>b.mode==='ready')) ? 1.27+Math.sin(time*5)*.33 : 0))
    this.slings.forEach(f=>update(f))
    this.targetFlashes.forEach((f,i)=>{
      update(f,TARGETS[i].kind==='shield'?.18:0)
      this.targets[i].position.y=T.MathUtils.damp(this.targets[i].position.y,rules.targets[i]?-.28:.31,19,dt)
    })
    const runner=game.balls.find(b=>b.mode==='ramp')
    this.rampLamps.forEach((f,i)=>update(f,(rules.rampBoost>0?.5+.4*Math.sin(time*7):0)+attack*(rules.countdown>0?2:.12)+ (runner && Math.abs(rampPath.distance(runner.t)-this.rampDistances[i])<.55 ? 1.5:0)))
    const captured=game.balls.find(b=>b.mode==='scoop')
    const lift=captured?Math.min(1,Math.max(0,(captured.t-.30)/.15)):0
    this.scoop.spoon.position.y=-.32+lift*.30
    this.scoop.spoon.rotation.x=captured&&captured.t>.45?-.45:0
    this.midfield.caps.forEach((cap,i)=>{
      this.satelliteHeat[i]*=Math.exp(-dt*12);cap.position.y=.30-this.satelliteHeat[i]*.065
      this.midfield.satelliteLights[i].emissiveIntensity=.25+this.satelliteHeat[i]*.9
    })
    this.midfield.stars.forEach((m,i)=>m.emissiveIntensity=rules.starMask&(1<<i)?.8:.11)
    this.well.visible=!!rules.gravity;this.well.rotation.y=-time*.65
    this.chargeTicker.forEach((f,i)=>{
      this.light(f.material,game.charge>=.98?0xa8f4ff:i<2?0x78cfc5:i<5?PALETTE.amber:PALETTE.cyan,.15)
      update(f,game.charge*7>i?1.75:0)
    })
    this.kickbacks.forEach((m,i)=>{
      const lit=game.shieldActive(i)
      m.emissiveIntensity=lit?1.05:0;this.shieldBeams[i].visible=lit
    })
    this.reviveSegments.forEach((m,i)=>{
      const filled=!rules.tilted&&(rules.reviveCharges>0||rules.reviveEnergy>=(i+1)*25)
      m.emissiveIntensity=game.guarantee?.active?.5+.45*Math.sin(time*9):filled?.65+.13*Math.sin(time*2):0
    })
    lights.sort((a,b)=>b.strength-a.strength)
    this.lightPool.forEach((light,i)=>{
      const beam=lights[i]
      light.intensity=beam?.strength??0
      if(beam){light.position.copy(beam.flash.at!);light.color.copy(beam.flash.material.emissive)}
    })
    const mission=rules.missionInfo, done=rules.missionProgress
    this.missionSegments.forEach((item,i)=>{
      const a=(i+.5)*2*Math.PI/mission.total
      item.visible=i<mission.total;item.rotation.y=-a
      item.position.copy(v(HUB.x+Math.sin(a)*1.23,HUB.y+Math.cos(a)*1.23,.034))
      this.light(item.material,i<done?0xf0bc45:0x303b46,i<done?.64:0)
    })
    const guidance=rules.guidance
    this.inserts.forEach((m,id)=>{
      const lamp=guidance[id], pulse=.50+.50*Math.sin(time*(lamp==='red'?12:5.8))
      this.light(m,lampColors[lamp],lamp==='off'?0:.51+1.65*pulse)
    })
    this.rankLights.forEach((m,i)=>this.light(m,i<rules.rank?PALETTE.white:0x303b46,i<rules.rank?.71:0))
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
    if(this.inspection){
      const shot=this.inspection==='scoop'?{target:v(SCOOP.x,SCOOP.y,-.03),offset:new T.Vector3(1.3,2.4,2.5)}:
        this.inspection==='ramp'?{target:v(-3.65,12,.55),offset:new T.Vector3(5.2,4.2,6.6)}:
        {target:v(-.6,8.7,.1),offset:new T.Vector3(0,10,5.2)}
      this.camera.position.copy(shot.target).add(shot.offset);this.camera.lookAt(shot.target)
    }
    this.updateInstances();this.updateLampFaces()
    this.mainCalls=0
    if(this.bloom)this.composer.render(dt);else this.renderer.render(this.scene,this.camera)
  }
}
