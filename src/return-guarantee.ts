export type ReturnState='ACCEPTED'|'QUEUED'|'IN_TRANSPORT'|'AWAIT_ENGAGEMENT'|'ENGAGED'|'HANDOFF_CONFIRMED'|'TIMED_PROTECTION'|'EXPIRED'|'TILT_CANCELLED'|'GAME_RESET'|'DEVICE_FAULT'
export type ReturnTrace={time:number;state:ReturnState;event:string;ballId:number;serveId:number}

// One finite service promise follows the same physical ball, even on its single retry.
export class ReturnGuarantee {
  state:ReturnState='ACCEPTED'
  firstEntry:number|null=null
  deadline=Infinity
  handoffTime:number|null=null
  endSave=0
  endPost=0
  retries=0
  engagements=0
  readonly shields=[true,true]
  readonly trace:ReturnTrace[]=[]
  constructor(readonly id:number,readonly epoch:number,readonly ballId:number,public serveId:number,time:number){this.record(time,'reviveAccepted')}
  get active(){return !['EXPIRED','TILT_CANCELLED','GAME_RESET','DEVICE_FAULT'].includes(this.state)}
  get waiting(){return this.active&&this.handoffTime===null}
  private record(time:number,event:string){this.trace.push({time,state:this.state,event,ballId:this.ballId,serveId:this.serveId})}
  private go(state:ReturnState,time:number,event=state as string){this.state=state;this.record(time,event)}
  queued(serveId:number,time:number){this.serveId=serveId;this.go('QUEUED',time)}
  fired(time:number){if(this.active)this.go('IN_TRANSPORT',time)}
  enter(time:number){
    if(!this.active)return
    if(this.firstEntry===null){this.firstEntry=time;this.deadline=time+15}
    this.go(this.handoffTime===null?'AWAIT_ENGAGEMENT':'TIMED_PROTECTION',time,'entry')
  }
  hit(time:number,device:string){
    if(!this.waiting||this.firstEntry===null)return
    this.engagements++;this.record(time,'feedback:'+device)
    if(this.engagements>=2)this.go('ENGAGED',time)
  }
  handoff(time:number,reason:string){
    if(!this.waiting||this.firstEntry===null)return
    this.handoffTime=time;this.endSave=Math.min(time+6,this.deadline);this.endPost=Math.min(time+8,this.deadline)
    this.go('HANDOFF_CONFIRMED',time,reason);this.go('TIMED_PROTECTION',time)
  }
  tick(time:number){
    if(!this.active)return
    if(time>=this.deadline){
      if(this.handoffTime===null)this.go('DEVICE_FAULT',time,'handoff_deadline')
      else this.go('EXPIRED',time)
    }
  }
  drain(time:number):'retry'|'save'|'drain'|'fault'{
    this.record(time,'drain')
    if(!this.active)return 'drain'
    if(this.handoffTime===null){
      if(this.retries===0&&time<this.deadline){this.retries++;this.record(time,'retry');return 'retry'}
      this.go('DEVICE_FAULT',time,'handoff_drain');return 'fault'
    }
    return time<this.endSave?'save':'drain'
  }
  finish(time:number){if(this.active)this.go('EXPIRED',time,'service_complete')}
  cancel(state:'TILT_CANCELLED'|'GAME_RESET'|'DEVICE_FAULT',time:number){if(this.active)this.go(state,time)}
}
