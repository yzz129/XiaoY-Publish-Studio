import puppeteer from 'puppeteer-core'
import { resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const checks = '../checks/frog/'
mkdirSync(checks, { recursive: true })
const b = await puppeteer.launch({
  headless: true,
  executablePath: process.env.XY_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--enable-unsafe-swiftshader'],
})
const errors = []
try {
  const page = await b.newPage()
  page.on('pageerror', (e) => {
    console.error(e)
    errors.push(String(e))
  })
  const offline = pathToFileURL(resolve('../奶蛙快跑/奶蛙快跑.html')).href
  const capture = async (n) => page.screenshot({ path: checks + n + '.png' })
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true })
  await page.setOfflineMode(true)
  await page.goto(offline)
  await page.waitForSelector('.frogstart button:enabled', { timeout: 6000 })
  await page.tap('.frogstart button')
  const swipe = async (x, y, x2, y2) => {
    const f = await page.touchscreen.touchStart(x, y)
    await f.move(x2, y2)
    await f.end()
  }
  const distance = async (target) =>
    page.waitForFunction(
      (n) => parseInt(document.querySelector('.metrics-frog')?.textContent) >= n,
      { timeout: 4600 },
      target,
    )
  await distance(22)
  await swipe(177, 470, 177, 382)
  await distance(26)
  await capture('clear')
  await distance(42)
  await swipe(200, 506, 200, 584)
  await distance(46)
  await capture('duck')
  await distance(52)
  await swipe(280, 559, 125, 560)
  await distance(87)
  await capture('milk')
  await page.tap('[aria-label="暂停"]')
  await page.tap('[aria-label="返回游戏首页"]')
  console.log('offline mobile swipes, jump, slide and backwards rush passed')
  await page.setOfflineMode(false)
  await page.setViewport({ width: 1200, height: 850, hasTouch: true })
  await page.goto('http://127.0.0.1:7818/#frog')
  await page.waitForSelector('.frogstart button:enabled')
  await page.click('.frogmodes button:last-child')
  await page.waitForSelector('.mini .frogstart button:enabled')
  await page.tap('.tap-trial')
  await distance(22)
  await page.tap('[aria-label="跳跃"]')
  await distance(42)
  await page.tap('[aria-label="翻滚"]')
  await distance(50)
  await page.tap('[aria-label="左移"]')
  await distance(90)
  await page.tap('[aria-label="右移"]')
  await distance(125)
  assert.equal(await page.$('.frogresult'),null)
  await page.waitForSelector('.frogpad button')
  await capture('endless-card')
  await page.tap('[aria-label="暂停"]')
  const metres = await page.$eval('.metrics-frog',el=>parseInt(el.textContent))
  assert.ok(metres>120)
  console.log('Card beyond old finish at', metres)
  await page.click('[aria-label="返回游戏首页"]')
  for (let width of [320, 375, 412, 720, 768, 940, 950, 1024, 1130, 1221, 1300]) {
    await page.setViewport({ width, height: 820 })
    await page.evaluate(() => document.fonts.ready)
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    assert.ok(extra < 2, 'overflow at ' + width + ' +' + extra)
  }
  assert.deepEqual(errors, [])
  console.log('Endless tap controls and 11 viewports passed.')
} finally {
  await b.close()
}
