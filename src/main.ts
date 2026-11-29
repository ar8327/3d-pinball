import './style.css'
import { ArcadeAudio } from './audio'
import { TRACK_NAMES } from './music'
import { Pinball, batPose } from './physics'
import { CORE_HITS_FOR_MULTIBALL } from './rules'
import { DRAIN_LINE, LOWER_CENTER, RANKS, RAMP_MOUTH, UPPER_BAT, CORE, SCOOP, TARGETS } from './table'
import { CAMERA_LABELS, QUALITY, TableView } from './view'

const format = (n:number)=>n.toLocaleString('en-US')
const el = <T extends HTMLElement = HTMLElement>(id:string)=>document.getElementById(id) as T
const svg = (path:string)=>`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`
const icons = {
  mark:svg('<path d="M12 2.5 21 19l-6.6-3-2.4 5-2.4-5L3 19 12 2.5Z"/><path d="M12 8v6"/>'),
  start:svg('<path d="m8 5 11 7-11 7Z"/>'),
  restart:svg('<path d="M6 8a7 7 0 1 1-1 7M6 4v5h5"/>'),
  launch:svg('<path d="m13 2-8 12h6l-1 8 9-12h-6l1-8Z"/>'),
  camera:svg('<path d="M4 8h4l2-3h4l2 3h4v11H4z"/><circle cx="12" cy="13" r="3"/>'),
  sound:svg('<path d="M3 10v4h4l5 4V6l-5 4H3Zm12-1a4 4 0 0 1 0 6m2-9a8 8 0 0 1 0 12"/>'),
  mute:svg('<path d="M3 10v4h4l5 4V6l-5 4H3Zm12 0 5 5m0-5-5 5"/>'),
  pause:svg('<path d="M9 5v14m6-14v14"/>'),
  settings:svg('<path d="M4 6h7m3 0h6M4 12h3m3 0h10M4 18h10m3 0h3"/><circle cx="12" cy="6" r="1.5"/><circle cx="8.5" cy="12" r="1.5"/><circle cx="15.5" cy="18" r="1.5"/>'),
}
const options=(items:string[])=>items.map((s,i)=>`<option value="${i}">${s}</option>`).join('')
const action=(id:string,label:string,icon:string,extra='')=>`<button id="${id}" type="button" aria-label="${label}" ${extra}>${icon}<span>${label}</span></button>`
const app=el('app')
app.innerHTML=`
<main class="cabinet">
  <section id="theater" aria-label="三维弹球台">
    <div class="theater-strip"><span id="major-event" role="status"></span></div>
    <div id="table-view"></div>
    <div class="theater-strip"><span id="first-hint">Z / ← 左挡板　/ / → 右挡板　Space 蓄力发射</span></div>
    <div id="table-message" hidden role="status"></div>
    <div class="touch-zones" aria-hidden="true"><div id="touch-left"></div><div id="touch-right"></div></div>
  </section>
  <aside class="backbox" aria-label="计分背板">
    <header class="badge"><div class="insignia">${icons.mark}</div><h1>太空军校生 <small>3D 弹球</small></h1></header>
    <section class="scoreboard" aria-label="计分窗">
      <div class="score-window"><span>得分</span><output id="score">000,000</output><div class="best">最高分 <b id="best">0</b></div></div>
      <dl class="stats"><div><dt>球</dt><dd id="ball-counter">1 / 3</dd></div><div><dt>倍率</dt><dd id="factor">×1</dd></div><div><dt>军衔</dt><dd id="rank">见习生</dd></div></dl>
    </section>
    <section class="assignment" aria-label="任务与状态">
      <h2 id="mission-name">曲速突围</h2>
      <p id="mission-hint">打左环 · 钟摆突围 0/4</p>
      <dl class="status">
        <div><dt>护盾底牌</dt><dd id="shield"><span class="defense-pill" id="revive-led"></span><span class="defense-pill" id="shields-led"></span><span class="defense-pill" id="post-led"></span></dd></div>
        <div><dt>星核状态</dt><dd id="core-status">装甲 3/3</dd></div>
        <div><dt>战役进度</dt><dd id="campaign-status">○○○○</dd></div>
      </dl>
      <p id="signal-text" role="status">按 Space 或任一挡板开始</p>
    </section>
    <div class="actions" aria-label="游戏操作">
      ${action('start','开始',icons.start)}
      ${action('launch','发射',icons.launch,'title="按住蓄力，松手发射 · Space"')}
      ${action('camera-btn','视角',icons.camera,'title="切换视角 · C"')}
      ${action('mute','静音',icons.sound,'aria-pressed="false" title="静音 · M"')}
      ${action('pause','暂停',icons.pause,'aria-pressed="false" title="暂停 · P"')}
      ${action('settings-toggle','设置',icons.settings,'popovertarget="settings" title="设置与榜单"')}
    </div>
  </aside>
  <div class="touch-controls" aria-label="触屏操作"><button id="pad-left">左挡板</button><button id="nudge">摇台</button><button id="pad-right">右挡板</button></div>
</main>
<section id="settings" popover aria-labelledby="settings-title">
  <header><h2 id="settings-title">设置与榜单</h2><button popovertarget="settings" popovertargetaction="hide" aria-label="关闭设置">×</button></header>
  <div class="preferences">
    <label>画质<select id="quality">${options(QUALITY.map(q=>q.label))}</select></label>
    <label>多球模式<input type="checkbox" id="multiball" checked></label>
    <label>辉光<input type="checkbox" id="bloom"></label>
    <label>配乐<select id="track">${options(TRACK_NAMES)}</select></label>
    <label>配乐音量<input type="range" id="bgm" min="0" max="100" value="47"></label>
    <label>音效音量<input type="range" id="sfx" min="0" max="100" value="72"></label>
  </div>
  <section><h3>键位</h3><dl class="keys">
    <div><dt>左挡板</dt><dd>Z / A / ← / 左 Shift</dd></div>
    <div><dt>右挡板＋上挡板</dt><dd>/ / D / → / 右 Shift</dd></div>
    <div><dt>蓄力，松手发射</dt><dd>Space / ↓ / Enter</dd></div>
    <div><dt>摇台</dt><dd>Q 左 / E 右 / W 智能</dd></div>
    <div><dt>视角 · 静音 · 暂停 · 重开</dt><dd>C · M · P/Esc · R</dd></div>
  </dl></section>
  <section><h3>本机前五名</h3><ol id="leaderboard"></ol></section>
</section>`

function get<T>(key:string,fallback:T):T {
  try {const raw=localStorage.getItem(`cadet:${key}`);return raw===null?fallback:JSON.parse(raw) as T}
  catch{return fallback}
}
function put(key:string,data:unknown) {try{localStorage.setItem(`cadet:${key}`,JSON.stringify(data))}catch{/* storage may be disabled */}}
const settings={camera:0,quality:1,bloom:false,multiball:true,track:0,bgm:47,sfx:72,mute:false,...get('settings',{})}
let best=get('best',0), records=get<number[]>('records',[])
let game=new Pinball(best), saved=false, signal='', signalUntil=0, priority=0, majorUntil=0, rewardUntil=0
function dismissHint(){document.getElementById('first-hint')?.remove()}
window.addEventListener('keydown',dismissHint,{once:true});app.addEventListener('pointerdown',dismissHint,{once:true})
const audio=new ArcadeAudio()
const quality=el<HTMLSelectElement>('quality'), track=el<HTMLSelectElement>('track')
const multiball=el<HTMLInputElement>('multiball'), bloom=el<HTMLInputElement>('bloom'), bgm=el<HTMLInputElement>('bgm'), sfx=el<HTMLInputElement>('sfx')
let view:TableView
try {view=new TableView(el('table-view'))}
catch(error){
  el('theater').innerHTML='<p class="unsupported">无法初始化三维球台。请在支持 WebGL 2 的浏览器中启用硬件加速后重试。</p>'
  throw error
}
const startButton=el<HTMLButtonElement>('start'), launchButton=el<HTMLButtonElement>('launch'), pauseButton=el<HTMLButtonElement>('pause'), drawer=el('settings')
const set=(id:string,value:string)=>{const node=el(id);if(node.textContent!==value)node.textContent=value}
function label(button:HTMLElement,text:string,icon?:string){
  if(button.getAttribute('aria-label')===text)return
  button.setAttribute('aria-label',text)
  if(icon)button.innerHTML=icon+`<span>${text}</span>`
}
function prefs(persist=true){
  view.preferences(settings.camera,settings.quality,settings.bloom)
  quality.value=String(settings.quality);track.value=String(settings.track);bloom.checked=settings.bloom
  multiball.checked=game.rules.multiballEnabled=settings.multiball
  bgm.value=String(settings.bgm);sfx.value=String(settings.sfx)
  audio.setLevels(settings.bgm/100,settings.sfx/100,settings.mute)
  label(el('mute'),settings.mute?'开声':'静音',settings.mute?icons.mute:icons.sound)
  el('mute').setAttribute('aria-pressed',String(settings.mute))
  el('camera-btn').title=CAMERA_LABELS[settings.camera]+' · C 切换'
  if(persist)put('settings',settings)
}
prefs(false)
function syncAudio(){
  audio.setPaused(game.paused||document.hidden)
  const active=game.started&&!game.paused&&!game.rules.over&&!document.hidden
  audio.setGravity(active&&!!game.rules.gravity&&!game.rules.tilted)
  audio.setMode(settings.track,game.rules.musicTier,active)
}
const unlock=()=>{void audio.unlock().then(syncAudio)}
function archive(){
  if(saved||!game.rules.score)return
  saved=true;records=[...records,game.rules.score].sort((a,b)=>b-a).slice(0,5)
  put('records',records);renderRecords()
}
function renderRecords(){el('leaderboard').innerHTML=records.length?records.map(n=>`<li>${format(n)}</li>`).join(''):'<li class="empty">完成一局后记录成绩</li>'}
renderRecords()
function restart(){
  archive();releaseControls();audio.reset();game.reset(best);view.clearBalls()
  saved=false;unlock();game.start();signalUntil=majorUntil=rewardUntil=0;syncAudio()
}
function cycleCamera(){settings.camera=(settings.camera+1)%CAMERA_LABELS.length;prefs()}
function toggleMute(){settings.mute=!settings.mute;prefs()}
function pause(){
  if(!game.started||game.rules.over||game.fault)return
  game.paused=!game.paused
  if(game.paused)releaseControls()
  syncAudio()
}
startButton.onclick=()=>{if(game.started)restart();else {unlock();game.start()}}
pauseButton.onclick=pause
el('mute').onclick=toggleMute
el('camera-btn').onclick=cycleCamera
el('nudge').onclick=()=>game.nudge()
quality.onchange=()=>{settings.quality=Number(quality.value);prefs()}
track.onchange=()=>{settings.track=Number(track.value);prefs()}
multiball.onchange=()=>{settings.multiball=multiball.checked;prefs()}
bloom.onchange=()=>{settings.bloom=bloom.checked;prefs()}
bgm.oninput=()=>{settings.bgm=Number(bgm.value);prefs()}
sfx.oninput=()=>{settings.sfx=Number(sfx.value);prefs()}
app.addEventListener('click',e=>{
  if(e.target instanceof Element)e.target.closest<HTMLElement>('button,input[type="checkbox"]')?.blur()
})
app.addEventListener('change',e=>{
  if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement)e.target.blur()
})
app.addEventListener('pointerup',e=>{
  if(e.target instanceof HTMLInputElement&&e.target.type==='range')e.target.blur()
})
drawer.addEventListener('toggle',()=>el('settings-toggle').blur())

type Action = 'left' | 'right' | 'launch'
const keys:Record<string,Action>={
  KeyZ:'left',KeyA:'left',ArrowLeft:'left',ShiftLeft:'left',Slash:'right',KeyD:'right',ArrowRight:'right',ShiftRight:'right',
  Space:'launch',ArrowDown:'launch',Enter:'launch',
}
const held=new Set<string>(), pointers=new Map<number,Action>()
function sync(a:Action){
  const down=[...held].some(k=>keys[k]===a)||[...pointers.values()].includes(a)
  if(a==='launch')game.plunger(down);else game.flip(a==='left'?0:1,down)
}
function releaseControls(){
  held.clear();pointers.clear()
  game.charging=false;game.charge=0;sync('left');sync('right')
}
window.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement)return
  if((e.code==='Enter'||e.code==='Space')&&e.target instanceof HTMLButtonElement&&e.target.id!=='launch')return
  if(e.code==='Escape'&&drawer.matches(':popover-open'))return
  const a=keys[e.code]
  if(a){
    e.preventDefault();if(e.repeat)return
    if(game.rules.over){if(a==='launch')restart();return}
    unlock();held.add(e.code);sync(a);return
  }
  if(e.repeat)return
  switch(e.code){
    case 'KeyQ':e.preventDefault();game.nudge(-1);break
    case 'KeyE':e.preventDefault();game.nudge(1);break
    case 'KeyW':case 'KeyX':case 'ArrowUp':e.preventDefault();game.nudge();break
    case 'KeyC':cycleCamera();break
    case 'KeyM':toggleMute();break
    case 'KeyP':case 'Escape':pause();break
    case 'KeyR':restart();break
  }
})
window.addEventListener('keyup',e=>{if(held.delete(e.code)){e.preventDefault();sync(keys[e.code])}})
window.addEventListener('blur',releaseControls)
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
    if(game.started&&!game.paused&&!game.rules.over)pause()
    syncAudio();void audio.suspend()
  }else {syncAudio();void audio.resume()}
})
function hold(id:string,a:Action){
  const node=el(id)
  node.addEventListener('pointerdown',e=>{
    if(e.button!==0)return
    e.preventDefault();node.blur()
    if(game.rules.over){if(a==='launch')restart();return}
    unlock();node.setPointerCapture(e.pointerId);pointers.set(e.pointerId,a);sync(a)
  })
  node.addEventListener('pointerup',e=>{if(pointers.delete(e.pointerId))sync(a)})
  const cancel=(e:PointerEvent)=>{
    if(!pointers.delete(e.pointerId))return
    if(a==='launch'){game.charging=false;game.charge=0}
    sync(a)
  }
  node.addEventListener('pointercancel',cancel);node.addEventListener('lostpointercapture',cancel)
}
hold('launch','launch');hold('touch-left','left');hold('touch-right','right');hold('pad-left','left');hold('pad-right','right')

function display(now:number){
  const r=game.rules, ready=game.balls.some(b=>b.mode==='ready')
  const score=el('score')
  // Format a six-digit minimum without changing ordinary thousands grouping.
  const digits=String(r.score).padStart(6,'0')
  set('score',digits.replace(/\B(?=(\d{3})+(?!\d))/g,','))
  score.classList.toggle('long',digits.length>=8)
  set('best',format(r.best))
  if(r.best>best){best=r.best;put('best',best)}
  if(r.over)archive()
  set('mission-name',r.missionInfo.title);set('mission-hint',r.objective)
  set('ball-counter',r.ball+' / 3'+(r.onExtraBall?'\n额外球':''));set('factor','×'+r.scoringFactor);set('rank',RANKS[r.rank])
  el('ball-counter').classList.toggle('extra-ball',r.onExtraBall)
  const guarantee=game.guarantee,waiting=!!guarantee?.waiting
  const protection=guarantee?.active&&guarantee.handoffTime!==null?Math.max(0,guarantee.endSave-game.time):0
  set('revive-led',r.tilted?'● 复活停用':waiting?'● 等待接球':protection>0?`● 保球 ${Math.ceil(protection)}s`:r.reviveCharges?`● 复活×${r.reviveCharges}`:r.revivesUsed>=2?'○ 复活耗尽':`○ 充能 ${r.reviveEnergy}%`)
  set('shields-led',`左盾${game.shieldActive(0)?'●':'○'} 右盾${game.shieldActive(1)?'●':'○'}`)
  const postSeconds=Math.max(r.post,game.returnPostRemaining)
  set('post-led',game.postActive?(waiting?'● 防漏柱保护':`● 防漏柱 ${Math.ceil(postSeconds)}s`):(r.postRequested||game.returnPostRemaining>0)?'○ 防漏柱待升':'○ 防漏柱')
  for(const [id,on] of [['revive-led',!r.tilted&&(waiting||protection>0||r.reviveCharges>0)],['shields-led',game.shieldActive(0)||game.shieldActive(1)],['post-led',game.postActive]] as const)el(id).classList.toggle('lit',on)
  const deploying=game.pendingSpawns>0||game.balls.some(b=>['ready','shooter','orbit'].includes(b.mode))
  const deployed=game.balls.filter(b=>!['ready','shooter','orbit'].includes(b.mode)).length
  set('core-status',r.multiball?(deploying||r.countdown?`★ 三球增援 ${deployed}/3`:`★ 三球奖励 · 场上 ${deployed}/3`):r.armorLeft?`装甲 ${r.armorLeft}/3`:`核心充能 ${r.coreHits}/${CORE_HITS_FOR_MULTIBALL}`)
  el('core-status').classList.toggle('on',r.multiball)

  set('campaign-status',[0,1,2,3].map(i=>r.medals&(1<<i)?'●':'○').join(''))
  const idle=!game.started?'按 Space 或任一挡板开始':game.paused?'按 P 继续':r.over?'按 Space 重开':ready?`技巧球：${['高力度 → 01','中力度 → 02','低力度 → 03'][r.skillLane]} · 拉满高能发射`:''
  set('signal-text',now<signalUntil&&!game.paused&&!r.over?signal:idle)
  el('major-event').classList.toggle('reward',game.time<rewardUntil)
  el('major-event').classList.toggle('visible',(game.time<rewardUntil||now<majorUntil)&&!game.paused&&!r.over)
  const message=el('table-message')
  message.hidden=!game.paused&&!r.over
  if(!message.hidden)set('table-message',r.over?`游戏结束 · Space 重开${r.score>r.startingBest?' · 新纪录！':''}\n最高连击 ×${r.maxCombo} · 战役 ${r.campaignWins} 幕\n三球 ${r.totalMultiballs} 次 · 复活翻盘 ${r.totalRevives} 次`:game.fault?`设备暂停 · R 重开\n${game.fault}`:'已暂停 · P 继续')
  label(startButton,game.started?'重开':'开始',game.started?icons.restart:icons.start)
  launchButton.disabled=(!(ready&&game.director.current?.reason==='normal')&&!r.over)||game.paused
  launchButton.setAttribute('aria-pressed',String(game.charging))
  pauseButton.disabled=!game.started||r.over||!!game.fault
  label(pauseButton,game.paused?'继续':'暂停',game.paused?icons.start:icons.pause)
  pauseButton.setAttribute('aria-pressed',String(game.paused))
}

let previous=performance.now(), lastRender=0, captureHold=false, animationFrames=0, renderFrames=0
function loop(now:number){
  requestAnimationFrame(loop);animationFrames++
  const dt=Math.min(.24,(now-previous)/1000);previous=now
  if(!captureHold)game.update(dt)
  syncAudio()
  for(const e of game.rules.events.splice(0)){
    view.event(e);if(!game.paused&&!document.hidden)audio.play(e)
    if(e.reward&&e.headline){
      set('major-event',e.headline);rewardUntil=game.time+3.2;majorUntil=0
    }else if(game.time>=rewardUntil&&['revive','skill','jackpot','mission'].includes(e.cue)){
      set('major-event',e.cue==='revive'?'应急复活 · 双盾全开':e.headline??'超新星三球');majorUntil=now+1500
    }
    if(e.headline){
      const level=['tilt','multiball','countdown','revive','extra'].includes(e.cue)?3:['core','skill','mission','jackpot','drain'].includes(e.cue)?2:1
      if(now>=signalUntil||level>=priority){signal=e.headline;signalUntil=now+(level>=2?3100:2100);priority=level}
    }
  }
  if(!document.hidden&&(!game.paused||view.cameraMoving||now-lastRender>=80)){
    renderFrames++;display(now);view.render(game,Math.min(.10,(now-(lastRender||now-16))/1000));lastRender=now
  }
}
requestAnimationFrame(loop)

if(new URLSearchParams(location.search).has('verify')){
  const place=(x:number,y:number,vx:number,vy:number)=>{
    game.start()
    const b=game.balls[0]
    if(!b)throw Error('fixture requires an active physical ball')
    Object.assign(b,{x,y,z:0,vx,vy,mode:'play',t:0,cradle:0,idle:0})
  }
  Object.assign(window,{__pinballDebug:{
    snapshot:()=>({animationFrames,renderFrames,renderInfo:view.renderingStats,
      game:{inventory:game.director.inventory.map(b=>({id:b.id,mode:b.mode,serveId:b.serveId})),epoch:game.director.epoch,lane:game.director.lane,fault:game.fault,
        guarantee:game.guarantee?{state:game.guarantee.state,waiting:game.guarantee.waiting,firstEntry:game.guarantee.firstEntry,handoff:game.guarantee.handoffTime,deadline:game.guarantee.deadline}:null,
        shields:[game.shieldActive(0),game.shieldActive(1)],pending:game.pendingSpawns,countdown:game.rules.countdown,armor:game.rules.armorLeft,coreHits:game.rules.coreHits,
        reviveCharges:game.rules.reviveCharges,revives:game.rules.totalRevives,save:game.rules.save,entryPending:game.launchProtection,
        extras:game.rules.extraBalls,onExtraBall:game.rules.onExtraBall,started:game.started,over:game.rules.over,skillLane:game.rules.skillLane,paused:game.paused,launches:game.launches,charge:game.charge,
        flips:[...game.flips],charging:game.charging,angles:game.bats.map(b=>b.angle),ball:game.rules.ball,post:game.postActive,
        balls:game.balls.map(({id,x,y,z,mode,vx,vy})=>({id,x,y,z,mode,vx,vy})),score:game.rules.score,stage:game.rules.stage,progress:game.rules.progress,
        multiballEnabled:game.rules.multiballEnabled,overdrive:game.rules.overdrive,lamps:game.rules.guidance,multiball:game.rules.multiball,jackpot:game.rules.jackpot},
      camera:settings.camera,quality:settings.quality,bloom:settings.bloom,pixelRatio:view.pixelRatio,shadowSize:view.shadowSize,cameraMoving:view.cameraMoving,perspective:view.camera.isPerspectiveCamera,audio:audio.status(),
      webgl:view.renderer.getContext() instanceof WebGL2RenderingContext&&!view.renderer.getContext().isContextLost(),
    }),
    inspect:(target:'ramp'|'scoop'|'midfield'|null)=>{view.inspection=target},
    holdFrame:(hold:boolean)=>{captureHold=hold},
    endGame:()=>{while(!game.rules.over)game.rules.settle()},
    centerDrain:(revive=false)=>{game.guarantee?.finish(game.time);game.returnPostActive=false;game.launchProtection=false;game.rules.save=0;game.rules.post=game.rules.postRequested=0;game.rules.reviveCharges=revive?1:0;place(LOWER_CENTER,DRAIN_LINE+.1,0,-6)},
    upperSetup:()=>{
      const {a,b,dir}=batPose(2,UPPER_BAT.rest), t=.74
      place(a.x+(b.x-a.x)*t-dir*Math.sin(UPPER_BAT.rest)*.39,a.y+(b.y-a.y)*t+Math.cos(UPPER_BAT.rest)*.39,0,-9)
    },
    armorShot:(index:number)=>{const p=TARGETS[index];place(p.x,p.y-.43,0,8)},
    coreShot:()=>place(CORE.x,CORE.y-CORE.r-.25,0,8),
    rampShot:()=>place(RAMP_MOUTH.x,RAMP_MOUTH.y-.05,0,15),
    midfieldShot:()=>place(2.15,7.04,0,10),
    scoopShot:()=>place(SCOOP.x,SCOOP.y-.45,0,6),
    extraBall:()=>{game.rules.extraBalls++},
    advance:(seconds:number)=>{for(let i=0;i<seconds*600;i++)game.step()},
  }})
}
