import puppeteer from 'puppeteer-core'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
const output = '../checks/frog/'
mkdirSync(output, { recursive: true })
const browser = await puppeteer.launch({
  headless: true,
  executablePath: process.env.XY_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--enable-unsafe-swiftshader'],
})
const page = await browser.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
await page.evaluateOnNewDocument(() => {
  window.clips = []
  const A = window.Audio
  window.Audio = class extends A {
    constructor(src) {
      super(src)
      this.addEventListener('playing', () =>
        window.clips.push([
          this.loop ? 'theme' : 'cue',
          this.duration,
        ]),
      )
    }
  }
})
try {
  for (const [name, url, w, h] of [
    ['web', 'http://127.0.0.1:7818/frog.html', 390, 844],
    ['offline', pathToFileURL('../奶蛙快跑/奶蛙快跑.html').href, 343, 436],
  ]) {
    await page.setViewport({ width: w, height: h, hasTouch: true, isMobile: true })
    await page.goto(url)
    await page.waitForSelector('.frogstart button:enabled')
    await page.tap('.frogstart button')
    await page.waitForFunction(() => window.clips.some(([type,d])=>type==='cue' && d>2.8), { timeout: 12000 })
    await new Promise((r) => setTimeout(r, 960))
    assert.ok(await page.$('.frogresult .frog-revive'))
    assert.ok(await page.$('.frogresult .frogcta'))
    await page.screenshot({ path: output + 'laugh-' + name + '.png' })
    await new Promise((r) => setTimeout(r, 425))
    await page.screenshot({ path: output + 'heave-' + name + '.png' })
    await page.waitForSelector('.frogresult', { timeout: 9000 })
    const clips = await page.evaluate(() => window.clips)
    console.log(name, clips)
    assert.equal(clips.filter(([type,d])=>type==='theme' && d > 15).length,1)
    assert.equal(clips.filter(([type,d])=>type==='cue' && d > 2.8).length,1)
    assert.ok(clips.some(([type,d])=>type==='cue' && d < .25))
    assert.ok(clips.some(([type,d])=>type==='cue' && d > .5 && d < .7))
    await page.tap('.frog-revive')
    await page.waitForSelector('[aria-label="暂停"]')
    assert.equal(await page.$('.bubble, .milk-hands'), null)
    assert.ok(parseInt(await page.$eval('.metrics-frog', el => el.textContent)) >= 25)
    await page.waitForSelector('.crashed .frogcta', { timeout: 8500 })
    assert.equal(await page.$('.frog-revive'), null)
    await page.tap('.crashed .frogcta')
    await page.waitForSelector('[aria-label="暂停"]')
    assert.ok(parseInt(await page.$eval('.metrics-frog', (el) => el.textContent)) < 12)
    assert.deepEqual(errors, [])
  }
} finally {
  await browser.close()
}
