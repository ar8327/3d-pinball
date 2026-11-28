// v3 后台静音回归：玩法规则迁至 rules.test.ts，几何与守恒迁至 physics.test.ts。
import {expect,it,vi} from 'vitest'
import {ArcadeAudio} from './audio'
function mockAudio(){
    const parameter=()=>({value:0,setValueAtTime:vi.fn(),setTargetAtTime:vi.fn(),exponentialRampToValueAtTime:vi.fn(),linearRampToValueAtTime:vi.fn(),cancelScheduledValues:vi.fn(),cancelAndHoldAtTime:vi.fn()})
    const node=()=>({connect:vi.fn(function(this:unknown,n:unknown){return n}),gain:parameter(),frequency:parameter(),Q:parameter(),pan:parameter(),delayTime:parameter(),threshold:parameter(),ratio:parameter(),attack:parameter(),release:parameter(),start:vi.fn(),stop:vi.fn(),onended:null})
    const sources:ReturnType<typeof node>[]=[]
    const source=()=>{const n=node();sources.push(n);return n}
    class Context {
      state='running';currentTime=1;sampleRate=60;destination=node()
      createGain=node;createOscillator=source;createBiquadFilter=node;createStereoPanner=node;createDynamicsCompressor=node;createDelay=node;createBufferSource=source
      createBuffer(){return {getChannelData:()=>new Float32Array(60)}}
      async suspend(){this.state='suspended'}
      async resume(){this.state='running'}
    }
    const interval=vi.fn()
    vi.stubGlobal('AudioContext',Context);vi.stubGlobal('window',{setInterval:interval})
    return {sources,interval}
}
  it('暂停立即停止预排声音，后台 suspend / 前台 resume 不重放旧音；复活英雄和弦完整播放',async()=>{
    mockAudio()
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

it('局中 reset 立即取消所有已排和未来声音、关闭引力声并复位音乐步进',async()=>{
  const {sources,interval}=mockAudio()
  try{
    const a=new ArcadeAudio();a.reset();await a.unlock()
    a.setMode(1,3,true);a.setGravity(true)
    const continuous=sources.length
    interval.mock.calls[0][0]()
    a.play({cue:'countdown'});a.play({cue:'revive'})
    expect(a.status().steps).toBeGreaterThan(0);expect(a.status().voices).toBeGreaterThan(10)
    const scheduled=sources.slice(continuous)
    expect(scheduled.some(n=>n.start.mock.calls[0][0]>1.5)).toBe(true)
    a.reset()
    expect(a.status()).toMatchObject({voices:0,gravity:false,steps:0,track:1,playing:true})
    for(const source of scheduled)expect(source.stop).toHaveBeenLastCalledWith()
    // A new game can immediately schedule its own effects and music.
    a.play({cue:'revive'});expect(a.status().voices).toBe(7)
    interval.mock.calls[0][0]();expect(a.status().steps).toBeGreaterThan(0)
  }finally{vi.unstubAllGlobals()}
})
