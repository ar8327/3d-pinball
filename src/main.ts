import './style.css'
import { ArcadeAudio } from './audio'
import { TRACK_NAMES } from './music'
import { Pinball } from './physics'
import { RANKS, RAMP_MOUTH, laneForCharge } from './table'
import { CAMERA_LABELS, QUALITY, TableView } from './view'

const formScore = (n:number)=>n.toLocaleString('en-US')
const on = <T extends HTMLElement = HTMLElement>(id:string)=>document.getElementById(id) as T
const icon = (path:string,view='0 0 24 24')=>`<svg viewBox="${view}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`
const icons = {
  insignia:icon('<path d="M12 2.4 22 20l-7.6-3.5L12 22l-2.4-5.5L2 20 12 2.4Z"/><path d="M12 7.8v6.4m-2.3-2h4.6"/>'),
  view:icon('<path d="M3 8V4h4m10 0h4v4m0 8v4h-4m-10 0H3v-4"/><path d="m7 12 5-3 5 3-5 3-5-3Z"/>'),
  sound:icon('<path d="M3 10v4h4l5 4V6l-5 4H3Zm12-1a4 4 0 0 1 0 6m2-9a8 8 0 0 1 0 12"/>'),
  mute:icon('<path d="M3 10v4h4l5 4V6l-5 4H3Zm12 0 5 5m0-5-5 5"/>'),
  pause:icon('<path d="M9 5v14m6-14v14"/>'),
  play:icon('<path d="m8 5 11 7-11 7Z"/>'),
  reset:icon('<path d="M6 8a7 7 0 1 1-1 7M6 4v5h5"/>'),
  bolt:icon('<path d="m13 2-8 12h6l-1 8 9-12h-6l1-8Z"/>'),
  rank:icon('<path d="m3 13 9 5 9-5M3 7l9 5 9-5M7 4l5 3 5-3"/>'),
  radio:icon('<path d="M12 19v-5m-5 5h10m-5-8a1 1 0 1 0 0-.01M8 7a6 6 0 0 0 0 7m8-7a6 6 0 0 1 0 7M5 4a10 10 0 0 0 0 13M19 4a10 10 0 0 1 0 13"/>'),
  gear:icon('<path d="M4 6h7m3 0h6M4 12h3m3 0h10M4 18h10m3 0h3"/><circle cx="12" cy="6" r="1.5"/><circle cx="8.5" cy="12" r="1.5"/><circle cx="15.5" cy="18" r="1.5"/>'),
}
const selectOptions = (a:string[])=>a.map((s,i)=>`<option value="${i}">${s}</option>`).join('')
const app=on('app')
app.innerHTML=`
<div class="shell">
  <header class="mast">
    <div class="brand"><div class="mark">${icons.insignia}</div><div><div class="eyebrow">ORBITAL ARCADE <span>/</span> 01</div><h1>STARSHIP <em>CADET</em><small>太空军校生</small></h1></div></div>
    <div class="station"><i></i> FLIGHT SYSTEM ONLINE</div>
  </header>
  <main class="layout">
    <section class="playdeck" aria-label="游戏区">
      <div class="deckbar"><div><i></i><strong>飞行甲板</strong><span>FLIGHT DECK</span></div><button id="camera-btn" class="bare" aria-label="切换镜头">${icons.view}<span id="camera-name">街机俯角</span><kbd>C</kbd></button></div>
      <div class="theater" id="theater">
        <div id="table-view"></div>
        <div class="board-hud" aria-hidden="true">
          <div class="reticle reticle-tl"></div><div class="reticle reticle-tr"></div><div class="reticle reticle-bl"></div><div class="reticle reticle-br"></div>
          <div class="view-tag"><span>◆</span> CAM <b id="camera-no">01</b><small>ORBITAL OPTICS</small></div>
          <div class="vector"><small>SKILL SHOT / 发球功率</small><div id="power-map"><b>03</b><b>02</b><b>01</b></div></div>
          <div class="telemetry"><small>TABLE CLASS</small><strong>X–01</strong><span></span></div>
        </div>
        <div id="splash" class="splash" hidden><div class="eyebrow" id="splash-label"></div><h2 id="splash-title"></h2><p id="splash-copy"></p><button class="primary" id="splash-action"></button></div>
        <div class="mobile-zones" aria-hidden="true"><div id="touch-left"></div><div id="touch-right"></div></div>
      </div>
      <div class="deckcontrols">
        <button id="start" class="primary">${icons.play}<span>启动游戏</span></button>
        <button id="launch" class="launch" aria-label="长按蓄力发射"><span class="charge-fill" id="charge-fill"></span><span class="launch-content">${icons.bolt}<span id="launch-label">按住发射</span><kbd>Space</kbd></span></button>
        <div class="utility"><button id="pause" class="square" title="暂停 / 继续 · P / Esc" aria-label="暂停">${icons.pause}</button><button id="mute" class="square" title="静音 · M" aria-label="静音" aria-pressed="false">${icons.sound}</button><button id="restart" class="square" title="重开 · R" aria-label="重开">${icons.reset}</button></div>
      </div>
      <div class="key-strip"><span><kbd>Z</kbd><kbd>/</kbd> 挡板</span><span><kbd>W</kbd> 摇台</span><span><kbd>C</kbd> 视角</span><span><kbd>P</kbd> 暂停</span></div>
      <div class="touch-controls"><button id="pad-left" aria-label="左挡板">左挡板</button><button id="nudge" aria-label="摇台">摇台</button><button id="pad-right" aria-label="右挡板">右挡板</button></div>
    </section>
    <aside class="console" aria-label="飞行仪表盘">
      <section class="panel instruments">
        <div class="panel-heading"><h2>飞行仪表</h2><span>01 / TELEMETRY</span></div>
        <div class="dmd">
          <div class="dmd-top"><div><b></b> SCORE</div><span>HIGH <strong id="best">0</strong></span></div>
          <output class="score" id="score">000,000</output>
          <div class="signal"><span>▸</span><div id="marquee"><strong id="signal-text" aria-live="polite">READY FOR LAUNCH</strong></div></div>
        </div>
        <div class="readout"><div><small>弹球 <span>BALL</span></small><strong id="ball-counter">1 <em>/ 3</em></strong></div><div><small>倍率 <span>MULTI</span></small><strong id="factor">×1</strong></div><div><small>护盾 <span>SAVE</span></small><strong id="shield">待命</strong></div></div>
        <div id="settlement" class="settlement" hidden></div>
      </section>
      <section class="panel mission-panel">
        <div class="panel-heading"><h2>当前任务</h2><span id="mission-code">01 / 04</span></div>
        <div class="assignment">
          <div class="mission-art">${icons.insignia}</div>
          <div><div class="mission-name" id="mission-name">陨石清扫</div><div class="mission-en" id="mission-en">ASTEROID SWEEP</div></div>
        </div>
        <div class="mission-info"><span id="mission-hint"></span><strong id="progress-label">0 / 6</strong></div>
        <div id="mission-progress" class="meter" role="progressbar" aria-label="任务进度"><div></div></div>
        <div class="statusline"><span>${icons.rank}<strong id="rank">见习生</strong></span><span id="lock-status"><i></i> 锁球待命</span></div>
      </section>
      <section class="panel settings">
        <div class="panel-heading"><h2>座舱设置</h2><span>${icons.gear}</span></div>
        <div class="view-settings"><label>画质<select id="quality">${selectOptions(QUALITY.map(q=>q.label))}</select></label><label class="bloom">辉光 <input type="checkbox" id="bloom" checked><span></span></label></div>
        <label class="track">配乐<select id="track">${selectOptions(TRACK_NAMES)}</select></label>
        <div class="volume">
          <label>BGM<input type="range" id="bgm" min="0" max="100" value="47" aria-label="配乐音量"></label>
          <label>SFX<input type="range" id="sfx" min="0" max="100" value="72" aria-label="音效音量"></label>
        </div>
      </section>
      <details class="records"><summary><span>本机最高分榜</span><span>FLIGHT RECORDS</span></summary><ol id="leaderboard"></ol></details>
    </aside>
  </main>
  <footer><span>STARSHIP CADET <b>·</b> X–01</span><span>ORBITAL ARCADE SERIES</span></footer>
</div>`

function get<T>(key:string,fallback:T):T {
  try {const raw=localStorage.getItem(`cadet:${key}`);return raw===null?fallback:JSON.parse(raw) as T}
  catch{return fallback}
}
function put(key:string,data:unknown) {try{localStorage.setItem(`cadet:${key}`,JSON.stringify(data))}catch{/* storage may be disabled */}}
const settings={ camera:0,quality:1,bloom:true,track:0,bgm:47,sfx:72,mute:false,...get('settings',{}) }
let best=get('best',0), records=get<number[]>('records',[])
let game=new Pinball(best)
let saved=false
const audio=new ArcadeAudio()
const theater=on('theater'), splash=on('splash'), charge=on('charge-fill')
const quality=on<HTMLSelectElement>('quality'), track=on<HTMLSelectElement>('track')
const bloom=on<HTMLInputElement>('bloom'), bgm=on<HTMLInputElement>('bgm'), sfx=on<HTMLInputElement>('sfx')
let view:TableView
try { view=new TableView(on('table-view')) }
catch(error) {
  theater.innerHTML='<p class="unsupported">无法初始化三维球台。请在支持 WebGL 2 的浏览器中启用硬件加速后重试。</p>'
  throw error
}
let signal='READY FOR LAUNCH', signalUntil=0, priority=0, previous=performance.now(), lastRender=0
const set = (id:string,value:string)=>{const el=on(id);if(el.textContent!==value)el.textContent=value}
function transmission(text:string,ms=2400,level=1) {
  if(performance.now()<signalUntil && level<priority)return
  signal=text;signalUntil=performance.now()+ms;priority=level
}
function prefs(persist=true) {
  view.preferences(settings.camera,settings.quality,settings.bloom)
  quality.value=String(settings.quality);track.value=String(settings.track);bloom.checked=settings.bloom
  bgm.value=String(settings.bgm);sfx.value=String(settings.sfx)
  bgm.style.setProperty('--volume',settings.bgm+'%');sfx.style.setProperty('--volume',settings.sfx+'%')
  audio.setLevels(settings.bgm/100,settings.sfx/100,settings.mute)
  on('mute').innerHTML=settings.mute?icons.mute:icons.sound
  on('mute').setAttribute('aria-pressed',String(settings.mute))
  set('camera-name',CAMERA_LABELS[settings.camera]);set('camera-no',String(settings.camera+1).padStart(2,'0'))
  if(persist)put('settings',settings)
}
prefs(false)
const startButton=on<HTMLButtonElement>('start'), launchButton=on<HTMLButtonElement>('launch'), pauseButton=on<HTMLButtonElement>('pause')
const unlock=()=>{ void audio.unlock() }
function start() { unlock();game.start();transmission('HOLD SPACE TO CHARGE',2600) }
function archive() {
  if(saved || !game.rules.score)return
  saved=true
  records=[...records,game.rules.score].sort((a,b)=>b-a).slice(0,5)
  put('records',records);renderRecords()
}
function renderRecords() {on('leaderboard').innerHTML=records.length?records.map(n=>`<li>${formScore(n)}</li>`).join(''):'<li class="no-records">飞行结束后记录成绩</li>'}
renderRecords()
function restart() {
  archive()
  game=new Pinball(best)
  saved=false;held.clear();pointerInputs.clear();unlock();game.start();signalUntil=0
  transmission('NEW FLIGHT · READY TO LAUNCH')
}
function cycleCamera() {settings.camera=(settings.camera+1)%CAMERA_LABELS.length;prefs()}
function toggleMute() {settings.mute=!settings.mute;prefs()}
function pause() {
  if(!game.started||game.rules.over)return
  game.paused=!game.paused
  if(game.paused)releaseControls()
}
startButton.onclick=()=>game.rules.over?restart():start()
pauseButton.onclick=pause
on('restart').onclick=restart
on('mute').onclick=toggleMute
on('camera-btn').onclick=cycleCamera
quality.onchange=()=>{settings.quality=Number(quality.value);prefs()}
track.onchange=()=>{settings.track=Number(track.value);prefs();unlock()}
bloom.onchange=()=>{settings.bloom=bloom.checked;prefs()}
bgm.oninput=()=>{settings.bgm=Number(bgm.value);prefs();unlock()}
sfx.oninput=()=>{settings.sfx=Number(sfx.value);prefs();unlock()}
on('splash-action').onclick=()=>game.rules.over?restart():pause()
on('nudge').onclick=()=>game.nudge()
app.addEventListener('click',e=>{
  if(e.target instanceof Element)e.target.closest<HTMLElement>('button,summary,input[type="checkbox"]')?.blur()
})
app.addEventListener('change',e=>{
  if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement)e.target.blur()
})
app.addEventListener('pointerup',e=>{
  if(e.target instanceof HTMLInputElement&&e.target.type==='range')e.target.blur()
})

const keys:Record<string,'left'|'right'|'launch'>={
  KeyZ:'left',KeyA:'left',ArrowLeft:'left',ShiftLeft:'left',Slash:'right',KeyD:'right',ArrowRight:'right',ShiftRight:'right',
  Space:'launch',ArrowDown:'launch',Enter:'launch',
}
type Action = typeof keys[string]
const held=new Set<string>(), pointerInputs=new Map<number,Action>()
function sync(a:Action) {
  let down=false
  for(const k of held) if(keys[k]===a) down=true
  for(const value of pointerInputs.values()) if(value===a) down=true
  if(a==='launch')game.plunger(down);else game.flip(a==='left'?0:1,down)
}
function releaseControls() {
  held.clear();pointerInputs.clear()
  game.charging=false;game.charge=0
  sync('left');sync('right')
}
window.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement)return
  if((e.code==='Enter'||e.code==='Space')&&e.target instanceof HTMLElement&&e.target.matches('button,summary')&&e.target.id!=='launch')return
  const action=keys[e.code]
  if(action) {
    e.preventDefault(); if(e.repeat)return
    if(game.rules.over) {
      if(action==='launch')restart()
      return
    }
    unlock()
    held.add(e.code);sync(action);return
  }
  if(e.repeat)return
  switch(e.code){
    case 'KeyW':case 'KeyX':case 'ArrowUp':e.preventDefault();game.nudge();break
    case 'KeyC':cycleCamera();break
    case 'KeyM':toggleMute();break
    case 'KeyP':case 'Escape':pause();break
    case 'KeyR':restart();break
  }
})
window.addEventListener('keyup',e=>{
  if(held.delete(e.code)) {e.preventDefault();sync(keys[e.code])}
})
window.addEventListener('blur',releaseControls)
document.addEventListener('visibilitychange',()=>{if(document.hidden&&game.started&&!game.paused&&!game.rules.over)pause()})
function hold(id:string,a:Action) {
  const el=on(id)
  el.addEventListener('pointerdown',e=>{
    if(e.button!==0)return
    e.preventDefault();el.blur()
    if(game.rules.over&&a==='launch'){restart();return}
    unlock()
    el.setPointerCapture(e.pointerId);pointerInputs.set(e.pointerId,a);sync(a)
  })
  const end=(e:PointerEvent)=>{if(pointerInputs.delete(e.pointerId))sync(a)}
  el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);el.addEventListener('lostpointercapture',end)
}
hold('launch','launch');hold('touch-left','left');hold('touch-right','right');hold('pad-left','left');hold('pad-right','right')

function display(now:number) {
  const r=game.rules,m=r.missionInfo,ready=game.balls.some(b=>b.mode==='ready')
  set('score',String(r.score).padStart(6,'0').replace(/\B(?=(\d{3})+(?!\d))/g,','));set('best',formScore(r.best))
  if(r.best>best){best=r.best;put('best',best)}
  if(r.over)archive()
  const fallback=r.over?'FLIGHT COMPLETE':game.paused?'FLIGHT PAUSED':r.tilted?'TILT · FLIPPERS OFF':r.multiball?'HYPERSPACE MULTIBALL':ready?'READY FOR LAUNCH':r.skill>0?'SKILL SHOT LANE '+(r.skillLane+1):'FLIGHT IN PROGRESS'
  const text=now<signalUntil&&!game.paused?signal:fallback
  set('signal-text',text)
  on('marquee').classList.toggle('scroll',text.length>23)
  set('mission-code',String(r.mission%4+1).padStart(2,'0')+' / 04')
  set('mission-name',m.title);set('mission-en',m.code);set('mission-hint',m.hint)
  set('progress-label',r.progress+' / '+m.total)
  const meter=on('mission-progress')
  meter.style.setProperty('--progress',100*r.progress/m.total+'%')
  meter.setAttribute('aria-valuemax',String(m.total));meter.setAttribute('aria-valuenow',String(r.progress))
  if(on('ball-counter').dataset.ball!==String(r.ball)){on('ball-counter').dataset.ball=String(r.ball);on('ball-counter').innerHTML=String(r.ball)+' <em>/ 3</em>'}
  set('factor','×'+r.factor)
  set('shield',r.save>0?Math.ceil(r.save)+'s':r.kickback?'已激活':!game.started?'待命':'—')
  set('rank',RANKS[r.rank])
  on('settlement').hidden=r.ball===1&&!r.over
  if(!on('settlement').hidden)set('settlement','上球得分 '+formScore(r.lastBallPoints)+'　 /　奖励 +'+formScore(r.lastBonus))
  const lock=on('lock-status'), lockText=r.multiball?'多球激战':r.lockLit?'锁球点亮':'锁球待命'
  if(lock.dataset.label!==lockText){lock.dataset.label=lockText;lock.innerHTML='<i></i> '+lockText}
  lock.classList.toggle('lit',r.lockLit||r.multiball)
  theater.classList.toggle('multiball',r.multiball)
  theater.classList.toggle('tilted',r.tilted)
  const map=on('power-map')
  map.dataset.lane=String(2-r.skillLane)
  map.dataset.power=game.charging?String(2-laneForCharge(game.charge)):''
  charge.style.transform=`scaleX(${game.charge})`
  set('launch-label',game.charging?`蓄力 ${Math.round(game.charge*100)}%`:ready?'按住发射':'球在场上')
  launchButton.disabled=!ready||game.paused
  startButton.disabled=game.started&&!r.over
  const label=startButton.querySelector('span')!
  const startName=r.over?'开启新飞行':game.started?'飞行已启动':'启动游戏'
  if(label.textContent!==startName)label.textContent=startName
  pauseButton.disabled=!game.started||r.over
  if(pauseButton.dataset.paused!==String(game.paused)){
    pauseButton.dataset.paused=String(game.paused)
    pauseButton.innerHTML=game.paused?icons.play:icons.pause
    pauseButton.setAttribute('aria-label',game.paused?'继续':'暂停')
  }
  splash.hidden=!game.paused&&!r.over
  if(!splash.hidden){
    set('splash-label',r.over?'FLIGHT REPORT':'SYSTEM HOLD')
    set('splash-title',r.over?'飞行结束':'飞行暂停')
    set('splash-copy',r.over?`总分 ${formScore(r.score)} · 第 3 球奖励 +${formScore(r.lastBonus)}`:'甲板已锁定，恢复后继续当前球。')
    set('splash-action',r.over?'再飞一次':'恢复飞行')
  }
}
function loop(now:number) {
  requestAnimationFrame(loop)
  const dt=Math.min(.24,(now-previous)/1000);previous=now
  game.update(dt)
  audio.setMode(settings.track,game.rules.hotMusic,game.started&&!game.paused&&!game.rules.over)
  for(const e of game.rules.events.splice(0)) {
    view.event(e);audio.play(e)
    if(e.headline)transmission(e.headline,e.cue==='multiball'?4400:e.cue==='drain'?3500:2500,e.cue==='tilt'||e.cue==='multiball'?4:e.cue==='skill'||e.cue==='mission'||e.cue==='jackpot'||e.cue==='drain'?3:1)
  }
  const active=!game.paused&&!game.rules.over&&(game.charging||game.bats.some(b=>b.held||Math.abs(b.omega)>0)||
    game.balls.some(b=>b.mode!=='ready'))
  if(active||view.cameraMoving||now-lastRender>=80) {
    display(now)
    view.render(game,Math.min(.10,(now-(lastRender||now-16))/1000));lastRender=now
  }
}
requestAnimationFrame(loop)

// The opt-in fixture drives the same gameplay events and view as a normal mission.
if(new URLSearchParams(location.search).has('verify')) {
  Object.assign(window,{__pinballDebug:{
    snapshot:()=>({
      game:{started:game.started,over:game.rules.over,skillLane:game.rules.skillLane,lanes:[...game.rules.lanes],paused:game.paused,launches:game.launches,charge:game.charge,flips:[...game.flips],nudges:game.nudges,time:game.time,charging:game.charging,angles:game.bats.map(b=>b.angle),
        balls:game.balls.map(({x,y,z,mode})=>({x,y,z,mode})),score:game.rules.score,mission:game.rules.mission,progress:game.rules.progress,multiball:game.rules.multiball,jackpot:game.rules.jackpot},
      camera:settings.camera,quality:settings.quality,bloom:settings.bloom,pixelRatio:view.pixelRatio,shadowSize:view.shadowSize,cameraMoving:view.cameraMoving,perspective:view.camera.isPerspectiveCamera,audio:audio.status(),
      webgl:view.renderer.getContext() instanceof WebGL2RenderingContext && !view.renderer.getContext().isContextLost(),
    }),
    endGame:()=>{while(!game.rules.over)game.rules.settle()},
    multiball:()=>{
      game.start()
      const b=game.balls[0]
      Object.assign(b,{x:RAMP_MOUTH.x,y:RAMP_MOUTH.y-.05,z:0,vx:0,vy:17,mode:'play',cooldown:0})
      game.rules.startMultiball()
    },
  }})
}
