import { PLUNGER, RADIUS, SHOOTER_GATE } from './table'

export type Mode = 'trough' | 'queued' | 'ready' | 'shooter' | 'orbit' | 'play' | 'ramp' | 'scoop' | 'leftOrbit' | 'rightOrbit'
export type Ball = {
  readonly id:number; x:number;y:number;z:number;vx:number;vy:number;mode:Mode;t:number;duration:number;
  lane:number;idle:number;idleX:number;idleY:number;cradle:number;rampEntry:number;pathSpeed:number;hyper:boolean;slingRally:number;lastSling:number;
  serveId:number; scoopUntil:number;rampUntil:number; contacts:Map<string,{x:number;y:number;r:number}>
}
export const AUTO_SERVICE={power:.685,lane:0} as const
export type ServeReason = 'normal' | 'reinforcement' | 'save' | 'revive'
export type Serve = {ballId:number;id:number;epoch:number;reason:ServeReason;notBefore:number;retries:number}
export type LaneState = 'EMPTY'|'RESERVED'|'LOADING'|'SEATED'|'FIRING'|'IN_CHANNEL'|'CLEARING_EXIT'|'VERIFY_EMPTY'
export type GateState = 'CLOSED'|'OPENING'|'OPEN'|'CLOSING'
export type Device = 'scoop'|'ramp'|'leftOrbit'|'rightOrbit'
export type DirectorLog = {time:number;epoch:number;device:string;event:string;ballId?:number;serveId?:number}
const body = () => ({x:PLUNGER.x,y:PLUNGER.y,z:0,vx:0,vy:0,mode:'trough' as Mode,t:0,duration:0,
  lane:1,idle:0,idleX:PLUNGER.x,idleY:PLUNGER.y,cradle:0,rampEntry:0,pathSpeed:0,hyper:false,slingRally:0,lastSling:-1,serveId:0,
  scoopUntil:0,rampUntil:0,contacts:new Map<string,{x:number;y:number;r:number}>()})

// The three objects live for the lifetime of the machine. Mode is their sole location ledger;
// active/queued/device owners are projections, never separately maintained ball counts.
export class BallDirector {
  readonly inventory:readonly Ball[] = [0,1,2].map(id=>({id,...body()}))
  readonly queue:Serve[]=[]
  readonly log:DirectorLog[]=[]
  epoch=0
  lane:LaneState='EMPTY'
  gate:GateState='CLOSED'
  gateAngle=0
  fault=''
  recoveries=0
  current?:Serve
  private serial=0
  private stable=0
  private phaseTime=0
  private lastFire=-Infinity
  private transportTime=0
  private lastProgress=0
  private progress=0

  constructor(){this.reset()}
  get balls(){return this.inventory.filter(b=>b.mode!=='trough'&&b.mode!=='queued')}
  get pending(){return this.inventory.filter(b=>b.mode==='queued').length}
  get budget(){return this.inventory.filter(b=>b.mode!=='trough').length}
  owner(device:Device){return this.inventory.find(b=>b.mode===device)?.id}
  claim(b:Ball,device:Device){
    const owner=this.owner(device)
    if(owner!==undefined&&owner!==b.id)return false
    b.mode=device;return true
  }
  reset(){
    this.epoch++;this.queue.length=0;this.current=undefined;this.lane='EMPTY';this.gate='CLOSED';this.gateAngle=0
    this.stable=this.phaseTime=this.transportTime=this.progress=this.lastProgress=0;this.lastFire=-Infinity
    this.fault='';this.recoveries=0;this.log.length=0
    for(const b of this.inventory)Object.assign(b,body())
    // A machine starts with one physically seated ball; subsequent services use the same lane.
    const s=this.request(this.inventory[0],'normal',0)
    this.queue.shift();this.current=s;this.inventory[0].mode='ready';this.lane='SEATED';this.stable=.10
  }
  request(b:Ball,reason:ServeReason,notBefore:number){
    const existing=this.queue.find(s=>s.ballId===b.id)??(this.current?.ballId===b.id?this.current:undefined)
    if(existing&&b.mode!=='play'&&b.mode!=='trough')return existing
    if(this.current?.ballId===b.id){this.current=undefined;this.transition('VERIFY_EMPTY')}
    Object.assign(b,body());b.mode='queued'
    const s:Serve={ballId:b.id,id:++this.serial,epoch:this.epoch,reason,notBefore,retries:0}
    b.serveId=s.id;this.queue.push(s)
    const priority={revive:0,save:0,normal:1,reinforcement:2}
    this.queue.sort((a,b)=>priority[a.reason]-priority[b.reason]||a.id-b.id);return s
  }
  returnToLane(b:Ball,time:number){
    // A free ball deflected off the shared launch arc can roll back to the
    // physical bottom receiver. Requeue that object through the normal loader.
    const s=this.request(b,'save',time)
    this.log.push({time,epoch:this.epoch,device:'shooter_lane',event:'receiver_return',ballId:b.id,serveId:s.id})
    return s
  }
  fill(reason:ServeReason,notBefore:number){
    for(const b of this.inventory)if(b.mode==='trough')this.request(b,reason,notBefore)
  }
  retire(b:Ball){b.mode='trough';b.vx=b.vy=0;b.contacts.clear()}
  cancel(time:number){
    for(const s of this.queue)this.retire(this.inventory[s.ballId])
    this.queue.length=0
    if(this.current&&['RESERVED','LOADING','SEATED'].includes(this.lane)){
      this.retire(this.inventory[this.current.ballId]);this.current=undefined;this.transition('VERIFY_EMPTY')
    }
    this.record(time,'cancel')
  }
  private record(time:number,event:string){
    this.log.push({time,epoch:this.epoch,device:'shooter_lane',event,ballId:this.current?.ballId,serveId:this.current?.id})
  }
  private transition(state:LaneState,time?:number){
    this.lane=state;this.phaseTime=0
    if(state==='VERIFY_EMPTY')this.stable=0
    if(time!==undefined)this.record(time,state)
  }
  channelClear(except=-1){
    return this.balls.every(b=>b.id===except||b.z>.75||!(b.mode==='shooter'||b.mode==='orbit'||b.mode==='ready'||
      b.x>4.48-RADIUS-.10&&b.y>PLUNGER.y-.4||b.y>18.05-RADIUS-.10))
  }
  gateCollider(ballHeight:number){
    const {a,b,r}=SHOOTER_GATE,dx=b.x-a.x,dy=b.y-a.y
    const rise=dx*Math.sin(this.gateAngle),maxHeight=ballHeight+RADIUS+r
    if(maxHeight<.30)return undefined
    const end=rise>0?Math.min(1,(maxHeight-.30)/rise):1
    return {a,b:{x:a.x+dx*Math.cos(this.gateAngle)*end,y:a.y+dy*end}}
  }
  gateSweepOccupied(){
    // Conservative swept sector of the hinged gate, including its entire closing arc.
    return this.balls.some(b=>b.z<.6&&Math.hypot(b.x-SHOOTER_GATE.a.x,b.y-SHOOTER_GATE.a.y)<1.25+RADIUS+.10)
  }
  canFire(time:number){
    return !!this.current&&this.current.epoch===this.epoch&&this.lane==='SEATED'&&
      time>=this.current.notBefore&&this.channelClear(this.current.ballId)&&this.gate==='CLOSED'&&
      this.stable>=.10&&time-this.lastFire>=.65
  }
  fire(time:number,power:number){
    if(!this.canFire(time))return undefined
    const b=this.inventory[this.current!.ballId]
    b.mode='shooter';b.vy=Math.min(29.5,16.8+12.7*power);b.t=0
    this.lastFire=time;this.transportTime=time;this.lastProgress=time;this.progress=b.y
    this.gate='OPENING';this.transition('FIRING',time);return b
  }
  tick(dt:number,time:number,fire:(b:Ball,s:Serve)=>void){
    if(this.fault)return
    this.phaseTime+=dt
    const own=this.current?this.inventory[this.current.ballId]:undefined
    const exiting=this.lane==='CLEARING_EXIT'||this.lane==='VERIFY_EMPTY'
    const clear=this.channelClear(exiting?undefined:own?.id)
    this.stable=clear?this.stable+dt:0
    if(this.gate==='OPENING'){
      this.gateAngle=Math.min(1.37,this.gateAngle+dt*35)
      if(this.gateAngle===1.37)this.gate='OPEN'
    }else if(this.gate==='OPEN'&&!this.gateSweepOccupied()&&own?.mode!=='shooter')this.gate='CLOSING'
    else if(this.gate==='CLOSING'){
      if(!this.gateSweepOccupied())this.gateAngle=Math.max(0,this.gateAngle-dt*35)
      if(this.gateAngle===0)this.gate='CLOSED'
    }
    if(this.lane==='EMPTY'&&this.queue.length){
      const s=this.queue[0]
      if(s.epoch!==this.epoch){this.queue.shift();return}
      if(clear&&this.stable>=.10&&this.gate==='CLOSED'){
        this.current=this.queue.shift();this.transition('RESERVED',time)
      }
    }else if(this.lane==='RESERVED')this.transition('LOADING',time)
    else if(this.lane==='LOADING'&&this.phaseTime>=.10){
      own!.mode='ready';this.transition('SEATED',time)
    }else if(this.lane==='SEATED'&&this.current?.reason!=='normal'&&this.canFire(time)){
      const b=this.fire(time,AUTO_SERVICE.power)!
      b.lane=AUTO_SERVICE.lane;fire(b,this.current!)
    }else if(this.lane==='FIRING')this.transition('IN_CHANNEL',time)
    else if(this.lane==='IN_CHANNEL'){
      if(own?.mode==='ready'){
        this.gate='CLOSING';this.transition('SEATED',time)
      }else if(own&&own.mode!=='shooter'&&own.mode!=='orbit')this.transition('CLEARING_EXIT',time)
      else if(own){
        const p=own.mode==='orbit'?20+own.t:own.y
        if(Math.abs(p-this.progress)>.05){this.progress=p;this.lastProgress=time}
        if(time-this.lastProgress>4||time-this.transportTime>4&&own.mode==='orbit')this.recover(time)
      }
    }else if(this.lane==='CLEARING_EXIT'&&clear&&this.gate==='CLOSED')this.transition('VERIFY_EMPTY',time)
    else if(this.lane==='VERIFY_EMPTY'&&clear&&this.stable+Number.EPSILON>=.10&&this.gate==='CLOSED'){
      this.current=undefined;this.transition('EMPTY',time)
    }
    // A fixture may move a seated ball; reconcile the lane from the physical inventory.
    if(own&&this.lane==='SEATED'&&own.mode!=='ready'&&own.mode!=='queued')this.transition('CLEARING_EXIT',time)
  }
  private recover(time:number){
    const s=this.current!,b=this.inventory[s.ballId]
    if(s.retries++===0){
      this.recoveries++;this.record(time,'transport_reset');Object.assign(b,body());b.serveId=s.id;b.mode='ready'
      this.gate='CLOSING';this.transition('SEATED',time)
    }else {this.fault='shooter_lane: transport_timeout';this.record(time,this.fault)}
  }
  assert(multiball:boolean,over=false){
    if(this.inventory.length!==3||this.inventory.some((b,i)=>b.id!==i))throw Error('inventory_identity')
    if(this.budget>(multiball?3:1)||!over&&!this.fault&&this.budget<1)throw Error('active_ball_budget')
    for(const device of ['scoop','ramp','leftOrbit','rightOrbit'] as const)
      if(this.inventory.filter(b=>b.mode===device).length>1)throw Error('device_capacity: '+device)
    if(new Set(this.queue.map(s=>s.ballId)).size!==this.queue.length)throw Error('duplicate_reservation')
    for(const b of this.balls)if(![b.x,b.y,b.z,b.vx,b.vy].every(Number.isFinite))throw Error('nonfinite_ball')
  }
}
