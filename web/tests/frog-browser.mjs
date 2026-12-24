import puppeteer from 'puppeteer-core'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
const output = '../checks/frog/'
mkdirSync(output, { recursive: true })
const browser = await puppeteer.launch({
  headless: true,
  executablePath: process.env.XY_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling'],
})
const page = await browser.newPage()
const errors = []
page.on('pageerror', (e) => {
  errors.push(String(e))
  console.error(e)
})
page.on('console', (m) => {
  if (['error', 'warning'].includes(m.type())) console.log(m.text().slice(0, 150))
})
const base = process.env.FROG_URL || 'http://127.0.0.1:7818/'
const shot = async (n) => page.screenshot({ path: output + n + '.png' })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const btn = async (name) => {
  let q = 'button[aria-label="' + name + '"]'
  await page.waitForSelector(q, { timeout: 4500 })
  await page.click(q)
}
const open = async (route) => {
  await page.goto(base + route)
  await page.waitForSelector('.frogstart button:enabled', { timeout: 11000 })
  await page.evaluate(() => document.fonts.ready)
  await wait(200)
}
try {
  await page.setViewport({ width: 1370, height: 878 })
  await open('#frog')
  await shot('hub')
  await page.evaluate(() => document.querySelector('.frogmodes button:last-child').click())
  await page.waitForSelector('.mini .frogstart button:enabled')
  await wait(300)
  await shot('trial')
  await page.evaluate(() => {
    window.started = []
    document.addEventListener('playing', e => window.started.push(e.target.duration), true)
    const orig = Audio.prototype.play
    Audio.prototype.play = function () {
      this.onplayingCapture ||= (() => window.started.push(this.duration))
      this.addEventListener('playing',this.onplayingCapture)
      return orig.call(this)
    }
  })
  await page.click('.mini .frogstart button')
  await page.waitForSelector('.frogpad')
  await page.click('.pad-left')
  await wait(140)
  await page.click('.pad-right')
  await wait(175)
  await page.click('.pad-up')
  await wait(200)
  await page.click('.pad-down')
  await wait(140)
  await shot('trial-pads')
  const durations = await page.evaluate(() => window.started)
  console.log('Trial controls',durations)
  for (const d of [.100, .162, .441, .360, 16]) assert.ok(durations.some(v => Math.abs(v - d) < .005), 'missing clip '+d)
  await btn('暂停')
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true })
  await open('frog.html')
  await shot('cover')
  await page.tap('.frogstart button')
  await page.waitForSelector('.milk-hands-show')
  assert.equal(await page.$$eval('.milk-hand', (hands) => hands.length), 3)
  assert.equal(await page.$('.bubble, .gesture-lesson'), null)
  assert.equal(await page.$eval('.milk-hands', el => getComputedStyle(el).pointerEvents), 'none')
  assert.equal(await page.$('.frogpad'), null)
  assert.equal(await page.$eval('.milk-hands', el => getComputedStyle(el).animationDuration), '2s')
  await wait(240)
  await shot('start')
  await wait(1100)
  await shot('run')
  await btn('暂停')
  await shot('pause')
  await page.click('.frogresult .frogcta')
  await page.waitForSelector('[aria-label="暂停"]')
  assert.equal(await page.$('.milk-hands, .gesture-lesson, .bubble'), null)
  assert.equal(await page.$('.frogpad'), null)
  await page.waitForSelector('.frogresult', { timeout: 9500 })
  await shot('over')
  await page.click('.frogresult .frogcta')
  await page.waitForSelector('[aria-label="暂停"]')
  assert.equal(await page.$('.milk-hands, .gesture-lesson, .bubble'), null)
  assert.equal(await page.$('.frogpad'), null)
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowUp')
  await wait(260)
  await shot('jump')
  await btn('暂停')
  await btn('返回游戏首页')
  await page.waitForSelector('.frogstart')
  assert.deepEqual(errors, [])
  console.log('game screens, mode, start, pause, fail, retry, keyboard passed')
} finally {
  await browser.close()
}
