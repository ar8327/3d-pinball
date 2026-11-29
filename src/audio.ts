import type { Cue, Event } from './rules'
import { TRACKS } from './music'

const note = (m:number)=>440*2**((m-69)/12)
const spacing: Partial<Record<Cue,number>> = {rail:.055,bumper:.05,satellite:.035,star:.025,leftSpinner:.035,island:.048,spinner:.035,sling:.055,target:.048,rubber:.048,core:.10,armor:.05,combo:.05}

export class ArcadeAudio {
  private ctx?: AudioContext
  private music?: GainNode
  private musicColor?: BiquadFilterNode
  private readonly lastHit: Partial<Record<Cue,number>> = {}
  private fx?: GainNode
  private master?: GainNode
  private space?: GainNode
  private noise?: AudioBuffer
  private wellHum?: GainNode
  private wellPan?: StereoPannerNode
  private next = 0
  private step = 0
  private bgm = .47
  private sfx = .72
  private mute = false
  private tier = 0
  private playing = false
  private track = 0
  private blocked = false
  private paused = false
  private gravityActive = false
  private readonly voices = new Set<AudioScheduledSourceNode>()
  private voice(source:AudioScheduledSourceNode){
    this.voices.add(source);source.onended=()=>this.voices.delete(source)
  }
  private stopVoices(){
    for(const source of this.voices)source.stop()
    this.voices.clear()
    if(this.ctx)this.next=this.ctx.currentTime+.026
  }
  reset(){
    this.stopVoices();this.setGravity(false);this.step=0
  }
  async suspend(){
    this.setPaused(true);this.blocked=true;this.setGravity(false);this.playing=false;this.stopVoices()
    if(this.ctx?.state==='running')await this.ctx.suspend()
  }
  async resume(){
    this.blocked=false
    if(this.ctx?.state==='suspended')await this.ctx.resume()
  }

  async unlock() {
    if(!this.ctx) {
      const c=this.ctx=new AudioContext()
      this.master=c.createGain(); this.master.gain.value=0
      const limiter=c.createDynamicsCompressor()
      limiter.threshold.value=-14;limiter.ratio.value=5;limiter.attack.value=.008;limiter.release.value=.18
      this.master.connect(limiter).connect(c.destination)
      this.music=c.createGain();this.fx=c.createGain()
      this.musicColor=c.createBiquadFilter();this.musicColor.type='lowpass'
      this.musicColor.frequency.value=2600;this.musicColor.Q.value=.71
      this.music.connect(this.musicColor).connect(this.master);this.fx.connect(this.master)
      this.wellHum=c.createGain();this.wellHum.gain.value=0;this.wellPan=c.createStereoPanner()
      this.wellHum.connect(this.wellPan).connect(this.fx)
      for(const frequency of [110,165]){
        const oscillator=c.createOscillator();oscillator.type='sine';oscillator.frequency.value=frequency
        oscillator.connect(this.wellHum);oscillator.start()
      }
      this.space=c.createGain()
      for(const [delay,pan] of [[.17,-.48],[.29,.48]]) {
        const d=c.createDelay(.6), lp=c.createBiquadFilter(), stereo=c.createStereoPanner(), send=c.createGain(), feedback=c.createGain()
        d.delayTime.value=delay;lp.type='lowpass';lp.frequency.value=2100
        stereo.pan.value=pan;send.gain.value=.23;feedback.gain.value=.24
        this.space.connect(d).connect(lp).connect(stereo).connect(send).connect(this.master)
        lp.connect(feedback).connect(d)
      }
      this.noise=c.createBuffer(1,c.sampleRate,c.sampleRate)
      const data=this.noise.getChannelData(0)
      for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1
      window.setInterval(()=>this.schedule(),32)
    }
    if(!this.blocked&&this.ctx.state!=='running') await this.ctx.resume().catch(()=>{})
    this.setLevels(this.bgm,this.sfx,this.mute)
  }
  setLevels(bgm:number,sfx:number,mute:boolean) {
    this.bgm=bgm;this.sfx=sfx;this.mute=mute
    if(!this.ctx)return
    const t=this.ctx.currentTime
    this.music!.gain.setTargetAtTime(bgm*.64,t,.044)
    this.fx!.gain.setTargetAtTime(sfx*.82,t,.034)
    this.master!.gain.setTargetAtTime(mute||this.paused?0:.79,t,.055)
    this.space!.gain.setTargetAtTime(mute?0:.84,t,.055)
  }
  setPaused(paused:boolean){
    if(this.paused===paused)return
    this.paused=paused
    if(!this.ctx)return
    const t=this.ctx.currentTime
    this.master!.gain.cancelScheduledValues(t)
    this.master!.gain.setValueAtTime(paused||this.mute?0:.79,t)
  }
  setGravity(active:boolean) {
    this.gravityActive=active&&!this.blocked
    if(!this.ctx||!this.wellHum||!this.wellPan)return
    const t=this.ctx.currentTime
    this.wellHum.gain.cancelScheduledValues(t)
    if(this.gravityActive)this.wellHum.gain.setTargetAtTime(.035,t,.12)
    else this.wellHum.gain.setValueAtTime(0,t)
    this.wellPan.pan.setTargetAtTime(Math.sin(t*2.4)*.6,t,.04)
  }
  status() { return { state:this.ctx?.state??'uninitialized', track:this.track, steps:this.step, tier:this.tier,bpm:[108,118,130,134][this.tier], mute:this.mute,playing:this.playing,gravity:this.gravityActive,silenced:this.paused,voices:this.voices.size } }
  setMode(track:number,tier:number,playing:boolean) {
    if(this.track!==track) { this.track=track;this.step=0 }
    if(this.tier!==tier&&this.ctx&&this.musicColor) {
      const now=this.ctx.currentTime, f=this.musicColor.frequency
      f.cancelAndHoldAtTime(now)
      f.exponentialRampToValueAtTime([2400,3800,6200,7600][tier],now+(tier>this.tier?.68:.45))
    }
    if(this.playing&&!playing)this.stopVoices()
    this.tier=tier;this.playing=playing&&!this.blocked
  }
  private tone(f:number,g:number,t:number,len:number,vol:number,shape:OscillatorType,cut:number,fx=false,wet=0,pan=0,openTo?:number) {
    const c=this.ctx!,o=c.createOscillator(),amp=c.createGain(),lp=c.createBiquadFilter(),p=c.createStereoPanner()
    o.type=shape;o.frequency.setValueAtTime(f,t)
    if(f!==g)o.frequency.exponentialRampToValueAtTime(Math.max(20,g),t+len*.84)
    lp.type='lowpass';lp.frequency.setValueAtTime(cut,t);p.pan.value=pan
    if(openTo)lp.frequency.exponentialRampToValueAtTime(openTo,t+len*.7)
    amp.gain.setValueAtTime(.0001,t)
    amp.gain.exponentialRampToValueAtTime(Math.max(.0002,vol),t+Math.min(.018,len*.16))
    amp.gain.exponentialRampToValueAtTime(.0001,t+len)
    o.connect(lp).connect(amp).connect(p).connect(fx?this.fx!:this.music!)
    if(wet) {
      const send=c.createGain();send.gain.value=wet*(fx?this.sfx*.82:this.bgm*.64)
      p.connect(send).connect(this.space!)
    }
    this.voice(o);o.start(t);o.stop(t+len+.02)
  }
  private hiss(t:number,len:number,vol:number,freq:number,fx=false,pan=0) {
    const c=this.ctx!,n=c.createBufferSource(),bp=c.createBiquadFilter(),amp=c.createGain(),p=c.createStereoPanner()
    n.buffer=this.noise!;bp.type='bandpass';bp.frequency.value=freq;bp.Q.value=.82;p.pan.value=pan
    amp.gain.setValueAtTime(.0001,t);amp.gain.linearRampToValueAtTime(vol,t+.002)
    amp.gain.exponentialRampToValueAtTime(.0001,t+len)
    n.connect(bp).connect(amp).connect(p).connect(fx?this.fx!:this.music!)
    this.voice(n);n.start(t,Math.random()*.6);n.stop(t+len+.015)
  }
  private schedule() {
    if(this.ctx?.state!=='running')return
    const t=this.ctx.currentTime
    if(!this.playing||this.mute||this.bgm===0){this.next=t+.026;return}
    if(this.next<t-.08)this.next=t+.026
    const tr=TRACKS[this.track], hot=this.tier>=2
    const beat=60/[108,118,130,134][this.tier], s=beat/4
    while(this.next<t+.11) {
      const n=this.step++, p=n%16, bar=tr.bars[Math.floor(n/16)%4], at=this.next, odd=p%2!==0
      const {root,chord}=bar
      if(p===0||p===8||hot&&p%4===0)this.tone(122,41,at,.225,.29,'sine',1000)
      if(p===4||p===12){this.hiss(at,.14,.112,1840);this.tone(174,115,at,.095,.064,'triangle',720)}
      if(!odd||hot||p===7)this.hiss(at,odd?.043:.071,odd?.047:.062,4500,false,p%4===0?-.19:.21)
      if(!odd&&p!==6&&p!==14||this.tier>=1&&odd) {
        const f=note(root+(p===6||p===14?7:0)+(p===10?12:0))
        this.tone(f,f,at,s*(hot?1.42:1.8),.146,'triangle',hot?870:620)
        this.tone(f*2,f*2,at,s*1.25,.047,'sawtooth',500)
      }
      if(!odd || hot) {
        const sequence=[0,1,2,3,2,1,3,2], index=sequence[(hot?p:p/2)%sequence.length]
        const midi=chord[index]+(p%8>3?24:12), f=note(midi)
        this.tone(f,f,at,s*2.05,hot?.058:.049,'triangle',hot?2950:2050,false,.64,p%4===0?-.37:.37)
        if(this.tier===3&&odd) {
          const top=note(Math.min(100,midi+12))
          this.tone(top,top,at,s*2.85,.038,'sawtooth',1250,false,.55,p%4===1?.48:-.48,4700)
        }
      }
      if(p===0)for(const midi of chord){
        const f=note(midi)
        this.tone(f*.999,f,at,beat*3.9,.049,'triangle',hot?1750:1020,false,.58,midi%2===0?-.32:.31,hot?3100:undefined)
      }
      const lead=bar.lead.find(([tick])=>tick===p)
      if(lead) {
        const [,midi,length]=lead,f=note(midi)
        this.tone(f*.998,f,at,s*length,.092,'triangle',hot?3200:2240,false,.56,.08)
        if(hot&&length>=3) {
          const octave=note(midi+12)
          this.tone(octave,octave,at+s*.22,s*length*.82,.040,'sawtooth',1400,false,.8,-.29,4350)
        }
      }
      this.next+=s*(odd?.96:1.04)
    }
  }
  play(e:Event) {
    if(!this.ctx||this.ctx.state!=='running'||this.mute||!this.sfx)return
    const now=this.ctx.currentTime, interval=spacing[e.cue]
    if(interval) {
      if(now-(this.lastHit[e.cue]??-Infinity)<interval)return
      this.lastHit[e.cue]=now
    }
    const t=now+.008, pan=Math.max(-.55,Math.min(.55,(e.x??0)*.11))
    const tone=(a:number,b:number,len:number,vol:number,shape:OscillatorType='triangle',f=1900,wet=.19,delay=0)=>this.tone(a,b,t+delay,len,vol,shape,f,true,wet,pan)
    const noise=(len:number,vol:number,f:number,at=0)=>this.hiss(t+at,len,vol,f,true,pan)
    const chord=(notes:number[],len=.48,pace=.055,vol=.138)=>notes.forEach((m,i)=>tone(note(m),note(m),len,vol,'triangle',2300,.8,i*pace))
    switch(e.cue) {
      case 'flip': tone(163,70,.085,.225,'triangle',930,.05);noise(.04,.11,2200);break
      case 'release': tone(108,52,.055,.119,'sine',1100,.02);noise(.029,.07,1560);break
      case 'charge': tone(280+190*(e.level??0),190,.051,.10,'triangle',2300,.07);noise(.031,.069,2700);break
      case 'launch': tone(141,44,.21,.29,'triangle',1350);noise(.14,.114,1100);tone(280,785,.27,.105,'sine',1500,.48);break
      case 'satellite':case 'bumper': {
        const f=250+Math.min(12,e.level??1)*39
        tone(111,43,.22,.28,'sine',1100,.08);tone(f,f*1.63,.21,.20,'triangle',2000,.62);noise(.043,.088,2500);break
      }
      case 'sling': tone(197,72,.136,.20,'triangle',1500);noise(.10,.124,1430);break
      case 'leftSpinner':case 'spinner': tone(note(72+[0,2,4,7,9][(e.level??0)%5]),note(72+[0,2,4,7,9][(e.level??0)%5]),.08,.10,'triangle',2300,.06);noise(.043,.148,2840);break
      case 'star':tone(note(72+[0,2,4,7,9][e.index??0]),note(84+[0,2,4,7,9][e.index??0]),.12,.11,'sine',2500,.18);break
      case 'armor':noise(.18,.15,2900);chord([48,55,60],.15,.02,.09);break
      case 'core':tone(80,35,.35,.3,'sine',900,.3);noise(.06,.12,1300);break
      case 'revive':chord([48,55,60,64,67,72,79],.58,.06,.14);break
      case 'closeSave':chord([67,72,79],.26,.04,.09);break
      case 'combo':chord([72+[0,2,4,7,9,12][((e.level??1)-1)%6]],.25,.01,.11);break
      case 'island':case 'target': tone(293,104,.15,.23,'triangle',1550,.25);noise(.119,.113,2150);break
      case 'rail':tone(860,540,.045,.035+.035*(e.level??0),'sine',2800,.02);noise(.016,.025,3900);break
      case 'rubber': tone(212,112,.066,.115,'triangle',1220,.04);noise(.022,.056,1950);break
      case 'hyperLaunch':noise(.38,.17,3200);tone(65,760,.65,.19,'sawtooth',2200,.5);chord([60,67,72,79],.32,.04,.12);break
      case 'gravity':tone(110,440,.8,.09,'sine',1200,.6);break
      case 'countdown':
        for(let i=0;i<3;i++)tone(440+i*220,440+i*220,.18,.15,'square',1700,.2,i*.4)
        break
      case 'extra':chord([60,64,67,72,76,79,84],.6,.08,.13);break
      case 'orbit': tone(208,1000,.49,.16,'sine',2440,.49);break
      case 'kickFire': tone(480,92,.24,.26,'triangle',2450,.34);noise(.118,.105,1650);break
      case 'lane': chord([69,76],.28,.033,.105);break
      case 'clear': chord([60,64,67,72]);break
      case 'skill': chord([64,67,71,76,79],.47,.06,.154);break
      case 'ramp': tone(180,808,.62,.19,'triangle',2050,.54);tone(90,303,.58,.13,'sine',900,.3);break
      case 'scoop': tone(525,59,.57,.22,'triangle',1900,.7);noise(.37,.14,900);break
      case 'save': chord([64,71,76,81],.43,.042,.119);break
      case 'nudge': tone(77,39,.125,.18,'sine');break
      case 'tilt': tone(301,99,.36,.26,'triangle',830,.35);tone(290,76,.42,.20,'triangle',840,.39,.22);break
      case 'drain': tone(325,44,.60,.23,'triangle',1060,.65);tone(110,32,.46,.13,'sine',840,.21);break
      case 'mission': chord([55,62,67,71,74,79],.58,.069);break
      case 'multiball': tone(73,43,.64,.29,'sine',1000,.1);chord([53,60,65,69,72,76,81],.66,.085,.17);break
      case 'jackpot': chord(e.level===2?[60,67,72,76,79,84]:[57,64,69,73,76],.61,.059,.157);break
    }
  }
}
