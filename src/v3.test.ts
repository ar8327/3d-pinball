// v3 后台静音回归：玩法规则迁至 rules.test.ts，几何与守恒迁至 physics.test.ts。
import {expect,it,vi} from 'vitest'
import {ArcadeAudio} from './audio'
  it('暂停立即停止预排声音，后台 suspend / 前台 resume 不重放旧音；复活英雄和弦完整播放',async()=>{
    const parameter=()=>({value:0,setValueAtTime:vi.fn(),setTargetAtTime:vi.fn(),exponentialRampToValueAtTime:vi.fn(),linearRampToValueAtTime:vi.fn(),cancelScheduledValues:vi.fn(),cancelAndHoldAtTime:vi.fn()})
    const node=()=>({connect:vi.fn(function(this:unknown,n:unknown){return n}),gain:parameter(),frequency:parameter(),Q:parameter(),pan:parameter(),delayTime:parameter(),threshold:parameter(),ratio:parameter(),attack:parameter(),release:parameter(),start:vi.fn(),stop:vi.fn(),onended:null})
    class Context {
      state='running';currentTime=1;sampleRate=60;destination=node()
      createGain=node;createOscillator=node;createBiquadFilter=node;createStereoPanner=node;createDynamicsCompressor=node;createDelay=node;createBufferSource=node
      createBuffer(){return {getChannelData:()=>new Float32Array(60)}}
      async suspend(){this.state='suspended'}
      async resume(){this.state='running'}
    }
    vi.stubGlobal('AudioContext',Context);vi.stubGlobal('window',{setInterval:vi.fn()})
    try{
      const a=new ArcadeAudio();await a.unlock();a.setMode(0,0,true);a.setGravity(true)
      for(const [tier,bpm] of [108,118,130,134].entries()){a.setMode(0,tier,true);expect(a.status()).toMatchObject({tier,bpm,playing:true})}
      a.play({cue:'revive'});expect(a.status().voices).toBe(7)
      a.setPaused(true);a.setMode(0,0,false);a.setGravity(false)
      expect(a.status()).toMatchObject({playing:false,gravity:false,silenced:true,voices:0})
      a.setMode(0,0,true);a.setGravity(true);a.play({cue:'countdown'})
      await a.suspend();expect(a.status()).toMatchObject({state:'suspended',playing:false,gravity:false,voices:0})
      await a.resume();expect(a.status()).toMatchObject({state:'running',playing:false,gravity:false,voices:0})
    }finally{vi.unstubAllGlobals()}
  })
