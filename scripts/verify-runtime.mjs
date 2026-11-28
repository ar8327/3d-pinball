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
  const wait = async fn => {
    try { await page.waitForFunction(fn, undefined, { timeout: 30000, polling: 80 }) }
    catch (error) { console.error('页面状态:', await state(), '浏览器报错:', errors); throw error }
  }
  const screen = async filename => {
    const path = resolve(dest, filename)
    const image=await page.screenshot({ path, fullPage: false, timeout: 50000 })
    shots.push(path)
    console.log('截图:', path)
    return image
  }
  await page.goto(origin + '/?verify', { waitUntil: 'networkidle' })
  await wait(() => window.__pinballDebug?.snapshot().webgl && document.querySelector('#table-view canvas')?.width > 500)
  await page.waitForTimeout(270)
  const initial = await state()
  assert.equal(initial.camera, 0)
  assert(initial.perspective && initial.pixelRatio <= 1.75 && initial.shadowSize===1024)
  assert.equal(await page.locator('#camera-name').textContent(), '街机俯角')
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
  await page.locator('#quality').focus()
  await page.locator('#quality').selectOption('0')
  assert(await noFocus())
  const standard = await state()
  assert(standard.pixelRatio<=1.25 && standard.shadowSize===512)
  await page.keyboard.press('z')
  await wait(() => {
    const s=window.__pinballDebug.snapshot()
    return s.game.started && s.game.skillLane===0 && s.audio.state==='running'
  })
  await page.keyboard.press('d')
  await wait(() => window.__pinballDebug.snapshot().game.skillLane===1)
  await page.keyboard.down('Space')
  await wait(() => window.__pinballDebug.snapshot().game.charge > .39 && document.querySelector('#launch-label')?.textContent.includes('蓄力'))
  await page.keyboard.up('Space')
  await wait(() => window.__pinballDebug.snapshot().game.launches === 1 && window.__pinballDebug.snapshot().game.score > 0)
  await page.keyboard.down('z')
  await page.keyboard.down('d')
  await wait(() => window.__pinballDebug.snapshot().game.angles.every(n => n > .15))
  const playing = await state()
  assert(playing.game.score >= 8150)
  assert.equal(playing.audio.state, 'running')
  assert(playing.audio.steps > 0)
  assert.notEqual(await page.locator('#score').textContent(), '000,000')
  await screen('02-gameplay.png')
  await page.keyboard.up('z')
  await page.keyboard.up('d')

  await page.keyboard.press('c')
  await wait(() => window.__pinballDebug.snapshot().camera === 1)
  assert(await page.getByText('经典全景', { exact: true }).isVisible())
  await page.locator('#camera-btn').click()
  assert(await noFocus())
  await wait(() => window.__pinballDebug.snapshot().camera === 2)
  assert(await page.getByText('动感追球', { exact: true }).isVisible())
  await page.locator('#bloom').uncheck()
  assert(await noFocus())
  await page.locator('#quality').selectOption('2')
  await wait(() => {
    const s=window.__pinballDebug.snapshot()
    return s.quality === 2 && s.pixelRatio === 2 && s.shadowSize===2048 && s.bloom === false && !s.cameraMoving
  })
  await screen('03-angled-3d.png')
  await page.locator('#quality').selectOption('0')
  await page.locator('#bloom').check()
  await page.keyboard.press('c')
  await wait(() => {
    const s=window.__pinballDebug.snapshot()
    return s.camera===0&&!s.cameraMoving
  })
  await page.keyboard.press('p')
  await wait(() => window.__pinballDebug.snapshot().game.paused)
  await page.getByRole('button', { name: '恢复飞行' }).click()
  await wait(() => !window.__pinballDebug.snapshot().game.paused)
  await page.keyboard.press('m')
  assert.equal(await page.locator('#mute').getAttribute('aria-pressed'), 'true')
  await page.locator('#track').selectOption('1')
  await page.locator('#sfx').focus()
  await page.locator('#sfx').fill('45')
  assert(await noFocus())
  await wait(() => window.__pinballDebug.snapshot().audio.track===1)

  await page.evaluate(() => window.__pinballDebug.multiball())
  await wait(() => {
    const x=window.__pinballDebug.snapshot().game
    return x.multiball && x.balls.length === 3 && x.jackpot > 0 && x.balls.some(b=>b.z>.36) && window.__pinballDebug.snapshot().audio.intense
  })
  const multi = await state()
  assert.match(await page.locator('#signal-text').textContent(), /MULTIBALL|JACKPOT/)
  await screen('04-multiball.png')
  assert(Number(await page.evaluate(() => JSON.parse(localStorage.getItem('cadet:best')))) >= multi.game.score)
  await page.evaluate(()=>window.__pinballDebug.endGame())
  await wait(() => window.__pinballDebug.snapshot().game.over && !document.querySelector('#splash').hidden)
  await page.keyboard.down('Space')
  await wait(() => {
    const g=window.__pinballDebug.snapshot().game
    return g.started && !g.over && !g.charging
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
  await phone.waitForFunction(() => {
    const g=window.__pinballDebug.snapshot().game
    return g.started && g.launches === 1 && g.flips.every(n=>n>0)
  }, undefined, { timeout: 12000 })
  await phone.goto(origin+'/')
  assert.equal(await phone.evaluate(()=>typeof window.__pinballDebug), 'undefined')
  assert.deepEqual(errors, [])
  assert.deepEqual(foreign, [])
  const report = { chrome: browser.version(), painted, desktop: { firstScore: playing.game.score, flips: playing.game.flips, multiballScore: multi.game.score, balls: multi.game.balls.length, jackpot: multi.game.jackpot }, mobile: 'touch starts game, flippers change lanes, plunger launches', errors, foreign, shots }
  await writeFile(resolve(dest, 'runtime.json'), JSON.stringify(report, null, 2)+'\n')
  console.log(JSON.stringify(report, null, 2))
} finally {
  await browser?.close()
  vite.kill('SIGTERM')
}
