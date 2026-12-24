// Offline SDK test. The actual mini-program device preview requires a Douyin draft.
import puppeteer from 'puppeteer-core'
import { build } from 'esbuild'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
mkdirSync('../checks/frog', { recursive: true })
const bundle = async (file) => (
  await build({
    entryPoints: [file],
    nodePaths: [process.cwd() + '/node_modules'],
    write: false,
    bundle: true,
    format: 'iife',
    globalName: 'FrogCard',
    platform: 'browser',
  })
).outputFiles[0].text
const dir = '../奶蛙快跑/card-app/'
const cardScript = await bundle(dir + 'opencard/src/game/card.js')
const landingScript = await bundle(dir + 'src/game/card.js')
const browser = await puppeteer.launch({
  headless: true,
  executablePath: process.env.XY_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(String(e))
    console.error(e)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text())
  })
  await page.setContent(
    '<style>body{background:#94deff;margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas/>',
  )

  for (const [width, height, trial] of [
    [343, 436, true],
    [343, 300, true],
    [390, 844, false],
  ]) {
    await page.addScriptTag({ content: trial ? cardScript : landingScript })
    await page.setViewport({ width, height })
    await page.evaluate(
      ({ width, height, trial }) => {
        const canvas = document.querySelector('canvas')
        const node = {
          getContext: (k) => canvas.getContext(k, { alpha: true, antialias: true }),
          get width() {
            return canvas.width
          },
          get height() {
            return canvas.height
          },
          set width(w) {
            canvas.width = w
          },
          set height(h) {
            canvas.height = h
          },
          createImage: () => new Image(),
          requestAnimationFrame: (fn) => requestAnimationFrame(fn),
          cancelAnimationFrame: (n) => cancelAnimationFrame(n),
        }
        const api = { getSystemInfoSync: () => ({ pixelRatio: 1, windowWidth: width, windowHeight: height }) }
        window.events = []
        window.game = FrogCard.attachCard({
          sound: (name) => window.events.push(name),
          api,
          node,
          viewport: { left: 0, top: 0, width, height },
          trial,
          onState: (s) => (window.current = s),
        })
        if (trial && game.touch) throw Error('Card should have no gesture listener')
        game.input('start')
        window.flick = (dx, dy) => {
          game.touch('start', 110, 230, 18)
          game.touch('move', 110 + dx, 230 + dy, 18)
          game.touch('end', 110 + dx, 230 + dy, 18)
        }
      },
      { width, height, trial },
    )
    await page.waitForFunction(() => window.current.metres >= 2, { timeout: 7000 })
    if (trial && height === 436) {
      await page.evaluate(() => window.game.input('left'))
      await page.waitForFunction(() => window.current.metres >= 125, {timeout: 28000})
      const hud=await page.evaluate(()=>window.current)
      assert.equal(hud.phase, 'running')
      assert.ok(hud.stars>0 && hud.score>125)
      console.log('Card SDK still running', hud.metres, hud.score, hud.stars)
    }
    if (!trial) {
      const until = async (n) => page.waitForFunction((m) => window.current.metres >= m, { timeout: 5800 }, n)
      await page.evaluate(() => {
        window.flick(0, -4)
        window.flick(3, 3)
        game.touch('start', 280, 400, 8)
        game.touch('move', 281, 470, 9)
        game.touch('end', 280, 400, 8)
        game.touch('start', 130, 400)
        game.touch('cancel')
        game.touch('end', 130, 400)
      })
      await until(15)
      assert.deepEqual(await page.evaluate(() => events.filter(e=>['left','right','jump','slide'].includes(e))), [])
      await until(22)
      await page.evaluate(() => window.flick(5, -69))
      await until(42)
      await page.evaluate(() => {
        game.touch('start', 78, 456, 7)
        game.touch('end', 80, 520, 7)
      })
      await until(52)
      await page.evaluate(() => window.flick(-17, 0))
      await until(86)
      assert.ok(await page.evaluate(() => window.current.rush > 0))
      await page.evaluate(() => window.flick(20, 1))
      const actions = await page.evaluate(() => events.filter(e=>['left','right','jump','slide'].includes(e)))
      assert.deepEqual(actions, ['jump', 'slide', 'left', 'right'])
      console.log('Mini app SDK: four swipes: passed both obstacles, climbed to milk and returned', actions)
    }
    await page.evaluate(() => game.hide())
    await page.screenshot({ path: '../checks/frog/sdk-' + height + '.png' })
    assert.equal(await page.evaluate(() => window.current.phase), 'paused')
    await page.evaluate(() => {
      game.show()
      game.input('start')
      game.resize({ width: innerWidth, height: innerHeight, top: 0, left: 0 })
      game.dispose()
      document.querySelector('canvas').replaceWith(document.createElement('canvas'))
    })
    console.log('official SDK browser canvas adapter OK', width, height)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
