import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const cwd = fileURLToPath(new URL('../', import.meta.url))
const dest = resolve(cwd, '.verify')
const port = Number(process.env.PREVIEW_PORT ?? 4179)
const origin = `http://127.0.0.1:${port}`
const shots = []
await mkdir(dest, { recursive: true })
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd })
let browser
try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('vite preview 未在 15 秒内就绪')), 15000)
    vite.stdout.on('data', chunk => {
      if (String(chunk).includes(origin)) { clearTimeout(timer); resolve() }
    })
    vite.stderr.on('data', chunk => process.stderr.write(chunk))
    vite.once('exit', code => { clearTimeout(timer); reject(new Error(`vite preview 退出：${code}`)) })
    vite.once('error', error => { clearTimeout(timer); reject(error) })
  })
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
    headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
  })
  const errors = [], foreign = []
  const attach = async context => {
    await context.route('**/*', route => {
      if (!route.request().url().startsWith(origin + '/')) {
        foreign.push(route.request().url());return route.abort()
      }
      return route.continue()
    })
    const p = await context.newPage()
    p.setDefaultTimeout(120000)
    p.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
    p.on('pageerror', error => errors.push(error.message))
    return p
  }
  const context = await browser.newContext({ viewport: { width: 1360, height: 914 }, deviceScaleFactor: 1 })
  const page = await attach(context)
  const noFocus = () => page.evaluate(()=>document.activeElement === document.body)
  const state = () => page.evaluate(() => window.__pinballDebug.snapshot())
  const wait = async (fn,arg) => {
    try { await page.waitForFunction(fn, arg, { timeout: 120000, polling: 80 }) }
    catch (error) { console.error('页面状态:', await state(), '浏览器报错:', errors); throw error }
  }
  const screen = async filename => {
    const path = resolve(dest, filename)
    const frame=(await state()).renderFrames
    await wait(f=>window.__pinballDebug.snapshot().renderFrames>=f+2,frame)
    const image=await page.screenshot({path,fullPage:false,timeout:120000})
    shots.push(path)
    console.log('截图:', path)
    return image
  }
  await page.goto(origin + '/?verify', { waitUntil: 'networkidle' })
  await wait(() => window.__pinballDebug?.snapshot().webgl && document.querySelector('#table-view canvas')?.width > 500)
  const idleBefore=await state()
  await wait(before=>window.__pinballDebug.snapshot().renderFrames-before>=5,idleBefore.renderFrames)
  const idleAfter=await state()
  assert.equal(idleAfter.renderFrames-idleBefore.renderFrames,idleAfter.animationFrames-idleBefore.animationFrames,'待机逐 rAF 渲染，不再节流至 80ms')
  const initial = await state()
  console.log('初始渲染预算:',initial.renderInfo)
  assert.equal(initial.camera, 0)
  assert(initial.perspective && initial.pixelRatio <= 1.75 && initial.shadowSize===1024)
  assert.match(await page.locator('#camera-btn').getAttribute('title'), /街机俯角/)
  assert(!initial.bloom)
  assert.equal(initial.game.angles.length, 3)
  assert.deepEqual(initial.game.inventory.map(b=>b.id),[0,1,2])
  assert(initial.renderInfo.mainCalls<=100,`主色通道绘制超预算: ${initial.renderInfo.mainCalls}`)
  assert(initial.renderInfo.triangles<=180000)
  assert(initial.renderInfo.transparentMaterials<=3&&initial.renderInfo.transparentCalls<=12)
  assert.equal(await page.locator('#shield .defense-pill').count(),3)
  const reserved=await page.evaluate(()=>{
    const canvas=document.querySelector('#table-view').getBoundingClientRect()
    return [...document.querySelectorAll('.theater-strip')].every(n=>{const b=n.getBoundingClientRect();return b.bottom<=canvas.top||b.top>=canvas.bottom})
  })
  assert(reserved,'提示条必须在球台画布外')
  assert.equal(await page.locator('.status > div').count(),3)
  assert.equal(initial.game.lamps.core,'gold');assert.equal(initial.game.lamps.orbit,'gold')
  const cabinet=await page.locator('.cabinet').boundingBox()
  const backbox=await page.locator('.backbox').boundingBox()
  assert(backbox.width>=260&&backbox.width<=300&&cabinet.height===914)
  assert(await page.evaluate(()=>document.documentElement.scrollHeight===innerHeight))
  assert.equal(await page.locator('#theater [class*=reticle], .mast, .deckbar, .deckcontrols').count(),0)
  assert(!await page.locator('#settings').isVisible())
  assert.equal(initial.game.balls[0].mode, 'ready')
  const crop = await page.locator('#table-view canvas').boundingBox()
  const sample = await screen('01-initial.png')
  const painted = await page.evaluate(async ({ b64, crop }) => {
    const im = new Image()
    im.src = 'data:image/png;base64,' + b64
    await im.decode()
    const c = document.createElement('canvas'); c.width = 140; c.height = 100
    const g = c.getContext('2d'); g.drawImage(im, crop.x, crop.y, crop.width, crop.height, 0, 0, c.width, c.height)
    const data = g.getImageData(0, 0, c.width, c.height).data
    let lit = 0
    const hues = new Set()
    for (let i = 0; i < data.length; i += 4) {
      if (Math.max(data[i], data[i+1], data[i+2]) > 111) lit++
      hues.add([data[i]>>3, data[i+1]>>3, data[i+2]>>3].join(','))
    }
    return { lit, colors: hues.size }
  }, { b64: sample.toString('base64'), crop })
  assert(painted.lit > 140 && painted.colors > 125, `WebGL 画面为空或过暗：${JSON.stringify(painted)}`)
  await page.locator('#settings-toggle').click()
  assert(await page.getByRole('heading', { name:'设置与榜单' }).isVisible())
  await page.locator('#quality').focus()
  await page.locator('#quality').selectOption('0')
  assert(await noFocus())
  const standard=await state()
  assert(standard.pixelRatio<=1.25&&standard.shadowSize===512)
  const slider=page.locator('#sfx')
  await slider.focus()
  await slider.fill('45')
  assert(await noFocus())
  const drag=await slider.boundingBox()
  await page.mouse.move(drag.x+drag.width*.45,drag.y+drag.height*.5)
  await page.mouse.down()
  await page.mouse.move(drag.x+drag.width*.29,drag.y+drag.height*.5,{steps:5})
  await page.mouse.up()
  assert(Number(await slider.inputValue())<42&&await noFocus())
  await page.locator('#track').selectOption('1')
  assert(await noFocus())
  await page.getByRole('button',{name:'关闭设置'}).click()
  assert(!await page.locator('#settings').isVisible())
  await page.keyboard.press('z')
  await wait(() => {
    const s=window.__pinballDebug.snapshot()
    return s.game.started && s.game.skillLane===0 && s.audio.state==='running'
  })
  await page.keyboard.press('d')
  await wait(() => window.__pinballDebug.snapshot().game.skillLane===1)
  await page.evaluate(()=>window.__pinballDebug.holdFrame(true))
  await page.keyboard.down('Space')
  await page.evaluate(()=>window.__pinballDebug.advance(.52))
  await page.keyboard.up('Space')
  await page.evaluate(()=>window.__pinballDebug.holdFrame(false))
  await wait(() => window.__pinballDebug.snapshot().game.launches===1 && window.__pinballDebug.snapshot().game.score>=8150)
  await page.keyboard.down('z')
  await page.keyboard.down('d')
  await wait(() => window.__pinballDebug.snapshot().game.angles.every(n=>n>.15))
  const playing=await state()
  assert(playing.audio.steps>0 && playing.audio.track===1)
  assert.notEqual(await page.locator('#score').textContent(),'000,000')
  await page.keyboard.up('z')
  await page.keyboard.up('d')
  await wait(()=>window.__pinballDebug.snapshot().game.angles[2]<-.53)

  // Seed a physical feed and use the real right-flipper key.
  await page.evaluate(()=>{const api=window.__pinballDebug;api.holdFrame(true);api.upperSetup()})
  const baseline=(await state()).game.score
  await page.keyboard.down('d')
  await page.evaluate(()=>window.__pinballDebug.advance(.065))
  const upper=await state()
  assert(upper.game.balls[0].vx<0&&upper.game.angles[2]>.15)
  await page.evaluate(()=>{const a=window.__pinballDebug;a.midfieldShot();a.advance(.06);a.inspect('midfield')})
  await screen('02-midfield.png')
  await page.evaluate(()=>window.__pinballDebug.inspect(null))
  await page.keyboard.up('d')
  await page.keyboard.press('c')
  await wait(()=>window.__pinballDebug.snapshot().camera===1)
  assert.match(await page.locator('#camera-btn').getAttribute('title'),/经典全景/)
  await page.locator('#camera-btn').click()
  assert(await noFocus())
  await wait(()=>window.__pinballDebug.snapshot().camera===2)
  assert.match(await page.locator('#camera-btn').getAttribute('title'),/动感追球/)
  await page.locator('#settings-toggle').click()
  await page.locator('#quality').selectOption('2')
  assert(await noFocus())
  await page.getByRole('button',{name:'关闭设置'}).click()
  await wait(()=>{
    const s=window.__pinballDebug.snapshot()
    return s.quality===2&&s.pixelRatio===2&&s.shadowSize===2048&&!s.bloom&&!s.cameraMoving
  })
  await page.evaluate(()=>{const a=window.__pinballDebug;a.rampShot();a.advance(.7);a.inspect('ramp')})
  await screen('03-ramp-3d.png')
  await page.evaluate(()=>window.__pinballDebug.inspect(null))
  await page.locator('#settings-toggle').click()
  await page.locator('#quality').selectOption('0')
  await page.locator('#bloom').check()
  assert(await noFocus())
  await page.getByRole('button',{name:'关闭设置'}).click()
  await page.keyboard.press('c')
  await wait(()=>{
    const s=window.__pinballDebug.snapshot()
    return s.camera===0&&s.bloom&&!s.cameraMoving
  })
  await page.keyboard.press('p')
  await wait(()=>window.__pinballDebug.snapshot().game.paused)
  await page.getByRole('button',{name:'继续'}).click()
  await wait(()=>!window.__pinballDebug.snapshot().game.paused)
  await page.keyboard.press('m')
  assert.equal(await page.locator('#mute').getAttribute('aria-pressed'),'true')
  await page.keyboard.press('m')

  const ballBefore=(await state()).game.ball
  await page.evaluate(()=>{const a=window.__pinballDebug;a.centerDrain();a.advance(.4)})
  assert.equal((await state()).game.ball,ballBefore+1)
  assert.equal((await state()).game.balls.length,1)

  // Strike the actual armor and exposed circle, one cooldown apart.
  await page.keyboard.press('r')
  await page.evaluate(()=>window.__pinballDebug.holdFrame(true))
  for(let i=0;i<3;i++)await page.evaluate(index=>{const a=window.__pinballDebug;a.armorShot(index);a.advance(.10)},i)
  assert.equal((await state()).game.armor,0)
  const coreStrike=()=>page.evaluate(()=>{const a=window.__pinballDebug;a.coreShot();a.advance(.46)})
  for(let n=1;n<=3;n++){
    await coreStrike()
    await wait(n=>document.querySelector('#core-status').textContent==='核心充能 '+n+'/4',n)
    assert(!(await state()).game.multiball)
  }
  await coreStrike()
  const melted=await state()
  assert(melted.game.countdown>0&&melted.game.multiball)
  assert.equal(melted.game.balls.length+melted.game.pending,3)
  const rewardBanner='★ 奖励模式 · 超新星三球（3 球同场 · 大奖开启）'
  const waitReward=()=>wait(title=>document.querySelector('#major-event.reward.visible')?.textContent===title,rewardBanner)
  await waitReward()
  await wait(()=>document.querySelector('#core-status').textContent==='★ 三球增援 1/3')
  await page.evaluate(()=>window.__pinballDebug.advance(.8))
  await wait(()=>window.__pinballDebug.snapshot().game.countdown===0)
  await waitReward()
  await page.evaluate(()=>{const a=window.__pinballDebug;a.advance(2);a.rampShot();a.advance(.66)})
  await wait(()=>document.querySelector('#core-status').textContent==='★ 三球奖励 · 场上 3/3')
  const multi=await state()
  assert(multi.game.multiball&&multi.game.balls.some(b=>b.z>.45)&&multi.game.post&&multi.game.save===0)
  await waitReward()
  assert(await page.evaluate(()=>document.querySelector('#major-event').getBoundingClientRect().bottom<=document.querySelector('#table-view canvas').getBoundingClientRect().top))
  assert(await page.evaluate(()=>{const value=document.querySelector('#campaign-status'),label=value.previousElementSibling,range=document.createRange();range.selectNodeContents(value);const r=range.getBoundingClientRect();return r.left>=label.getBoundingClientRect().right+4&&r.right<=value.parentElement.getBoundingClientRect().right+.1}),'战役文字必须与状态值分开')
  await screen('05-multiball.png')
  await page.evaluate(()=>window.__pinballDebug.advance(3))
  assert((await state()).game.jackpot>0)
  await page.evaluate(()=>{const a=window.__pinballDebug;a.centerDrain();a.advance(.1)})
  await wait(()=>document.querySelector('#core-status').textContent==='★ 三球奖励 · 场上 2/3')
  assert.equal((await state()).game.pending,0)

  // Both restart entry points must synchronously clear old scheduled audio.
  for(const method of ['key','button']){
    const restarted=await page.evaluate(method=>{
      if(method==='key')window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyR'}))
      else document.querySelector('#start').click()
      return window.__pinballDebug.snapshot()
    },method)
    assert.equal(restarted.audio.voices,0)
    assert.equal(restarted.audio.steps,0)
    assert.equal(restarted.audio.gravity,false)
    assert.equal(restarted.game.balls[0].mode,'ready')
  }
  await page.evaluate(()=>window.__pinballDebug.holdFrame(true))
  await page.keyboard.down('Space')
  await page.evaluate(()=>window.__pinballDebug.advance(1.15))
  await page.keyboard.up('Space')
  // The Rules intent is consumed by the director at the next fixed physics step.
  await page.evaluate(()=>window.__pinballDebug.advance(1/600))
  const hyperLaunch=await state();assert(hyperLaunch.game.score>=3000)
  assert(hyperLaunch.game.entryPending&&hyperLaunch.game.save===0)
  await page.evaluate(()=>window.__pinballDebug.advance(3))
  assert(!(await state()).game.entryPending)
  await page.evaluate(()=>{const a=window.__pinballDebug;a.scoopShot();a.advance(.04)})
  assert.equal((await state()).game.balls[0].mode,'scoop')
  await page.evaluate(()=>{const a=window.__pinballDebug;a.advance(.29);a.inspect('scoop')})
  await screen('04-scoop-closeup.png')
  await page.evaluate(()=>{const a=window.__pinballDebug;a.inspect(null);a.advance(1.81)})
  assert.equal((await state()).game.balls.length,1)

  // Background suspension stops scheduled notes as well as continuous sources.
  await page.keyboard.press('p')
  await wait(()=>window.__pinballDebug.snapshot().audio.voices===0)
  assert.deepEqual(await page.evaluate(()=>{
    const a=window.__pinballDebug.snapshot().audio;return [a.playing,a.gravity,a.silenced,a.voices]
  }),[false,false,true,0])
  await page.keyboard.press('p')
  const hiddenAudio=await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,get:()=>true})
    document.dispatchEvent(new Event('visibilitychange'));return window.__pinballDebug.snapshot().audio
  })
  assert(!hiddenAudio.playing&&!hiddenAudio.gravity&&hiddenAudio.silenced&&hiddenAudio.voices===0)
  await wait(()=>window.__pinballDebug.snapshot().audio.state==='suspended')
  await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))})
  await wait(()=>window.__pinballDebug.snapshot().audio.state==='running')
  assert((await state()).game.paused&&!(await state()).audio.playing)
  await page.keyboard.press('p')
  await page.locator('#settings-toggle').click()
  await page.locator('#quality').selectOption('2')
  await page.locator('#bloom').uncheck()
  await page.getByRole('button',{name:'关闭设置'}).click()
  for(let i=0;i<3;i++)await page.evaluate(index=>{const a=window.__pinballDebug;a.armorShot(index);a.advance(.10)},i)
  await page.evaluate(()=>{const a=window.__pinballDebug;a.centerDrain(true);a.advance(.55)})
  const revived=await state()
  assert.equal(revived.game.revives,1);assert.equal(revived.game.balls.length,1)
  assert.equal(revived.game.balls[0].mode,'shooter');assert.equal(revived.game.armor,0)
  assert(revived.game.guarantee.waiting);assert.deepEqual(revived.game.shields,[true,true])
  await wait(()=>document.querySelector('#revive-led').textContent.includes('等待接球'))
  await screen('06-revive-shields.png')
  await page.evaluate(()=>window.__pinballDebug.advance(3))
  assert((await state()).game.launches>=2)
  await page.evaluate(()=>{const a=window.__pinballDebug;a.extraBall();a.centerDrain();a.advance(.1)})
  await wait(()=>window.__pinballDebug.snapshot().game.onExtraBall&&document.querySelector('#ball-counter').textContent.includes('额外球'))
  await page.evaluate(()=>window.__pinballDebug.endGame())
  await wait(()=>window.__pinballDebug.snapshot().game.over&&!document.querySelector('#table-message').hidden)
  assert.match(await page.locator('#table-message').textContent(),/最高连击/)
  assert.match(await page.locator('#table-message').textContent(),/战役/)
  assert.match(await page.locator('#table-message').textContent(),/三球.*复活翻盘/)
  await page.locator('#settings-toggle').click()
  assert.match(await page.locator('#leaderboard').textContent(),/[0-9]/)
  await page.keyboard.press('Escape')
  await page.keyboard.down('Space')
  await wait(()=>{const g=window.__pinballDebug.snapshot().game;return g.started&&!g.over&&!g.charging})
  await page.keyboard.up('Space');assert.equal((await state()).game.launches,0)
  await page.locator('#settings-toggle').click()
  assert(await page.getByLabel('多球模式').isChecked())
  await page.getByLabel('多球模式').uncheck()
  await page.reload()
  await wait(()=>window.__pinballDebug?.snapshot().game.multiballEnabled===false)
  await page.locator('#settings-toggle').click()
  assert(!await page.getByLabel('多球模式').isChecked())
  await page.getByRole('button',{name:'关闭设置'}).click()
  await page.evaluate(()=>{const a=window.__pinballDebug;a.holdFrame(true)
    for(let i=0;i<3;i++){a.armorShot(i);a.advance(.10)}
    for(let i=0;i<4;i++){a.coreShot();a.advance(.46)}
  })
  await wait(()=>document.querySelector('#major-event.reward.visible')?.textContent.includes('星核过载'))
  const single=(await state()).game
  assert(!single.multiball&&single.pending===0&&single.balls.length===1&&single.overdrive>14&&single.score>=25000&&single.post&&single.shields.every(Boolean))
  await page.evaluate(()=>window.__pinballDebug.advance(3.21))
  await wait(()=>!document.querySelector('#major-event.reward.visible'))
  await context.close()

  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true })
  const phone = await attach(mobile)
  await phone.goto(origin + '/?verify')
  await phone.waitForFunction(() => window.__pinballDebug?.snapshot().webgl)
  const cdp = await mobile.newCDPSession(phone)
  const touch = async (locator, hold) => {
    const b = await locator.boundingBox()
    assert(b && b.width > 0)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{x:b.x+b.width/2,y:b.y+b.height/2}] })
    await phone.waitForTimeout(hold)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  await touch(phone.locator('#pad-left'), 110)
  await touch(phone.locator('#pad-right'), 110)
  await touch(phone.locator('#launch'), 520)
  assert(await phone.evaluate(()=>document.documentElement.scrollHeight===innerHeight))
  await phone.waitForFunction(() => {
    const g=window.__pinballDebug.snapshot().game
    return g.started && g.launches === 1 && g.flips.every(n=>n>0)
  }, undefined, { timeout: 12000 })
  await phone.goto(origin+'/')
  assert.equal(await phone.evaluate(()=>typeof window.__pinballDebug), 'undefined')
  assert.deepEqual(errors, [])
  assert.deepEqual(foreign, [])
  const report={chrome:browser.version(),painted,desktop:{firstScore:playing.game.score,flips:playing.game.flips,
    upperVelocity:upper.game.balls[0],centerDrain:[ballBefore,ballBefore+1],multiballScore:multi.game.score,balls:multi.game.balls.length},
    v6:{inventory:initial.game.inventory,renderInfo:initial.renderInfo,rewardBanner,fieldCounts:[3,2],singleOverload:true,multiballPreferencePersisted:true,restartAudioReset:true,backgroundAudioSilent:true,extraBallBadge:true,revives:revived.game.revives,exposedArmor:revived.game.armor,launchScore:hyperLaunch.game.score},
    mobile:'触屏开局、挡板、发球通过',errors,foreign,shots}
  await writeFile(resolve(dest, 'runtime.json'), JSON.stringify(report, null, 2)+'\n')
  console.log(JSON.stringify(report, null, 2))
} finally {
  await browser?.close()
  vite.kill('SIGTERM')
}
