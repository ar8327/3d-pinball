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
    p.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
    p.on('pageerror', error => errors.push(error.message))
    return p
  }
  const context = await browser.newContext({ viewport: { width: 1360, height: 914 }, deviceScaleFactor: 1 })
  const page = await attach(context)
  const noFocus = () => page.evaluate(()=>document.activeElement === document.body)
  const state = () => page.evaluate(() => window.__pinballDebug.snapshot())
  const wait = async (fn,arg) => {
    try { await page.waitForFunction(fn, arg, { timeout: 30000, polling: 80 }) }
    catch (error) { console.error('页面状态:', await state(), '浏览器报错:', errors); throw error }
  }
  const screen = async filename => {
    const path = resolve(dest, filename)
    let clip
    if(filename==='05-gravity-wormhole.png'){
      const cdp=await context.newCDPSession(page)
      await cdp.send('Emulation.setDeviceMetricsOverride',{width:1360,height:914,deviceScaleFactor:2,mobile:false})
      const frame=(await state()).renderFrames
      await wait(before=>window.__pinballDebug.snapshot().renderFrames-before>=3,frame)
      const box=await page.locator('#table-view canvas').boundingBox()
      clip={x:Math.round(box.width*.17),y:64,width:Math.round(box.width*.68),height:604}
    }
    const image=await page.screenshot({ path, fullPage: false, clip, timeout: 50000 })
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
  assert.equal(initial.camera, 0)
  assert(initial.perspective && initial.pixelRatio <= 1.75 && initial.shadowSize===1024)
  assert.match(await page.locator('#camera-btn').getAttribute('title'), /街机俯角/)
  assert(!initial.bloom)
  assert.equal(initial.game.angles.length, 3)
  assert.deepEqual(Object.entries(initial.game.lamps).filter(([,lamp])=>lamp!=='off'), [['attack','gold']])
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

  // Seed a descending feed, then hit it using the real keyboard, solver and mission scoring.
  const baseline=await page.evaluate(()=>{
    const api=window.__pinballDebug
    api.holdFrame(true);api.upperSetup()
    const g=api.snapshot().game
    return {mission:g.mission,progress:g.progress,score:g.score}
  })
  await page.keyboard.down('d')
  await page.evaluate(()=>window.__pinballDebug.holdFrame(false))
  await wait(before=>{
    const api=window.__pinballDebug,g=api.snapshot().game
    if(g.score<=before.score||g.mission===before.mission&&g.progress<=before.progress)return false
    api.holdFrame(true)
    return true
  },baseline)
  const upper=await state()
  assert(upper.game.angles[2]>.15 && upper.game.flips[1]>playing.game.flips[1])
  await screen('02-gameplay.png')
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
  await screen('03-angled-3d.png')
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
  assert(ballBefore<3)
  await page.evaluate(()=>{window.__pinballDebug.centerDrain();window.__pinballDebug.holdFrame(false)})
  await wait(()=>window.__pinballDebug.snapshot().game.balls[0].mode==='ready')
  assert.equal((await state()).game.ball,ballBefore+1)
  await page.evaluate(()=>{const a=window.__pinballDebug;a.holdFrame(true);a.lockShot();a.advance(.035)})
  let locked=await state()
  assert.equal(locked.game.lock,1);assert.equal(locked.game.balls.length+locked.game.pending,1)
  await page.evaluate(()=>window.__pinballDebug.advance(.33))
  assert.equal((await state()).game.balls[0].mode,'ready')
  await page.evaluate(()=>{const a=window.__pinballDebug;a.lockShot();a.advance(.035)})
  locked=await state()
  assert.equal(locked.game.lock,2);assert(locked.game.countdown>1.1)
  assert.equal(locked.game.balls.length+locked.game.pending,3)
  await page.evaluate(()=>{const a=window.__pinballDebug;a.advance(1.95);a.rampShot();a.advance(.8)})
  await wait(()=>{
    const g=window.__pinballDebug.snapshot().game
    return g.multiball&&g.balls.length===3&&g.jackpot>0&&g.balls.some(b=>b.z>.45)&&document.querySelector('#lock-status').textContent.includes('三球')
  })
  const multi=await state()
  assert.match(await page.locator('#lock-status').textContent(), /三球/)
  await screen('04-multiball.png')
  // Fresh single-ball table: use actual keyboard charging and real capture sensors.
  await page.keyboard.press('r')
  await page.evaluate(()=>window.__pinballDebug.holdFrame(false))
  await page.keyboard.down('Space')
  await wait(()=>window.__pinballDebug.snapshot().game.charge>=.99)
  await page.keyboard.up('Space')
  await wait(()=>window.__pinballDebug.snapshot().game.launches===1)
  const hyperLaunch=await state()
  assert(hyperLaunch.game.score>=3000)
  await page.evaluate(()=>{const a=window.__pinballDebug;a.holdFrame(true);a.fuelShot();a.advance(.3)})
  const fuel=await state();assert(fuel.game.fuel>.99)
  await page.evaluate(()=>{const a=window.__pinballDebug;a.wormShot();a.advance(.035)})
  assert.equal((await state()).game.balls[0].mode,'worm')
  await page.evaluate(()=>window.__pinballDebug.advance(.45))
  const worm=await state()
  assert(worm.game.teleports>=2&&worm.game.balls.length===1&&worm.game.balls[0].x>3)
  for(let i=0;i<3;i++)await page.evaluate(()=>{const a=window.__pinballDebug;a.hyperShot();a.advance(.56)})
  const gravity=await state();assert(gravity.game.gravity>11&&gravity.game.hyper===3)
  await page.evaluate(()=>{const a=window.__pinballDebug;a.gravityShot();a.advance(.18)})
  const well=await state()
  assert(Math.hypot(well.game.balls[0].vx,well.game.balls[0].vy)>1)
  await wait(()=>window.__pinballDebug.snapshot().audio.gravity)
  await page.keyboard.press('p')
  assert.deepEqual(await page.evaluate(()=>{
    const a=window.__pinballDebug.snapshot().audio
    return [a.playing,a.gravity,a.silenced,a.voices]
  }),[false,false,true,0])
  await page.keyboard.press('p')
  await wait(()=>window.__pinballDebug.snapshot().audio.gravity)
  const hiddenAudio=await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,get:()=>true})
    document.dispatchEvent(new Event('visibilitychange'))
    return window.__pinballDebug.snapshot().audio
  })
  assert(!hiddenAudio.playing&&!hiddenAudio.gravity&&hiddenAudio.silenced&&hiddenAudio.voices===0)
  await wait(()=>window.__pinballDebug.snapshot().audio.state==='suspended')
  await page.evaluate(()=>{
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await wait(()=>window.__pinballDebug.snapshot().audio.state==='running')
  const foreground=await state()
  assert(foreground.game.paused&&!foreground.audio.playing&&!foreground.audio.gravity&&foreground.audio.voices===0)
  await page.keyboard.press('p')
  await wait(()=>window.__pinballDebug.snapshot().audio.gravity)
  await page.locator('#settings-toggle').click()
  await page.locator('#quality').selectOption('2')
  await page.locator('#bloom').uncheck()
  await page.getByRole('button',{name:'关闭设置'}).click()
  await wait(()=>window.__pinballDebug.snapshot().quality===2)
  await screen('05-gravity-wormhole.png')
  for(let i=0;i<2;i++)await page.evaluate(()=>{const a=window.__pinballDebug;a.hyperShot();a.advance(.56)})
  assert.equal((await state()).game.extras,1)
  await page.evaluate(()=>{const a=window.__pinballDebug;a.centerDrain();a.advance(.5)})
  await wait(()=>window.__pinballDebug.snapshot().game.onExtraBall&&document.querySelector('#ball-counter').textContent.includes('额外球'))
  await page.evaluate(()=>{window.__pinballDebug.holdFrame(false);window.__pinballDebug.endGame()})
  await wait(()=>window.__pinballDebug.snapshot().game.over&&!document.querySelector('#table-message').hidden)
  assert(Number(await page.evaluate(()=>JSON.parse(localStorage.getItem('cadet:best'))))>=multi.game.score)
  await page.locator('#settings-toggle').click()
  assert.match(await page.locator('#leaderboard').textContent(), /[0-9]/)
  await page.keyboard.press('Escape')
  await page.keyboard.down('Space')
  await wait(()=>{
    const g=window.__pinballDebug.snapshot().game
    return g.started&&!g.over&&!g.charging
  })
  await page.keyboard.up('Space')
  assert.equal((await state()).game.launches,0)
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
  const report = { chrome: browser.version(), painted, desktop: { firstScore: playing.game.score, flips: playing.game.flips, upperShotScore: upper.game.score-baseline.score, centerDrain: [ballBefore,ballBefore+1], multiballScore: multi.game.score, balls: multi.game.balls.length, jackpot: multi.game.jackpot }, v3:{backgroundAudioSilent:true,extraBallBadge:true,idleFrames:idleAfter.renderFrames-idleBefore.renderFrames,hyperLaunchScore:hyperLaunch.game.score,fuel:fuel.game.fuel,wormExit:worm.game.balls[0],gravitySeconds:gravity.game.gravity,gravityVelocity:well.game.balls[0],lockWarning:locked.game.countdown}, mobile: 'touch starts game, flippers change lanes, plunger launches', errors, foreign, shots }
  await writeFile(resolve(dest, 'runtime.json'), JSON.stringify(report, null, 2)+'\n')
  console.log(JSON.stringify(report, null, 2))
} finally {
  await browser?.close()
  vite.kill('SIGTERM')
}
