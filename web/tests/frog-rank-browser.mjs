// Run node src/frog/portable.mjs --ranked first. Test rounds never reach a persistent database.
import { room } from '../server/frog-room.mjs'
import { readFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import puppeteer from 'puppeteer-core'
const out = '../checks/frog/'
mkdirSync(out, { recursive: true })
const app = room(':memory:', readFileSync('../奶蛙快跑/排行榜试玩/game.html'))
await new Promise((r) => app.listen(0, '127.0.0.1', r))
const url = 'http://127.0.0.1:' + app.address().port + '/frog.html'
const browser = await puppeteer.launch({
  headless: true,
  executablePath: process.env.XY_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling'],
})
const errors = []
async function player(width = 390, height = 844) {
  const context = await browser.createBrowserContext()
  const p = await context.newPage()
  p.on('pageerror', (e) => errors.push(String(e)))
  p.on('response', (r) => {
    if (r.status() > 399) errors.push(r.status() + ' ' + r.url().slice(0, 80))
  })
  await p.setViewport({ width, height, isMobile: true, hasTouch: true, deviceScaleFactor: 1 })
  await p.goto(url)
  await p.waitForSelector('.frogstart button:not([disabled])')
  return p
}
const list = async (p) => p.$$eval('.rank-item', (list) => list.map((x) => x.textContent))
async function open(p, count) {
  await p.tap('.town-trigger')
  await p.waitForSelector('.town-board[open] .rank-self')
  assert.equal((await list(p)).length, count)
}
async function die(p, selector = '.frogstart button') {
  const result = p.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/standings'))
  await p.tap(selector)
  const response = await result
  assert.equal(response.status(), 200)
  const board = await response.json()
  await p.waitForSelector('.frogshade.crashed')
  const points = await p.$eval('.frogresult strong', (el) => Number(el.textContent.match(/(\d+) 分/)[1]))
  assert.equal(points, board.self.score)
  assert.ok(!JSON.stringify(board).includes('frogGuest'))
  return { ...board.self, replay: response.request().postData() }
}
try {
  const a = await player()
  await a.screenshot({ path: out + 'rank-start.png' })
  await open(a, 0)
  await a.screenshot({ path: out + 'rank-empty.png' })
  await a.tap('[aria-label="关闭排行榜"]')
  const first = await die(a)
  await a.screenshot({ path: out + 'rank-death.png' })
  const second = await die(a, '.frog-revive')
  assert.ok(second.score > first.score)
  await open(a, 1)
  await a.keyboard.press('Escape')
  await a.waitForSelector('.town-board:not([open])')
  await a.tap('[aria-label="返回游戏首页"]')
  await a.reload()
  await a.waitForSelector('.frogstart button:not([disabled])')
  await open(a, 1)
  assert.equal(await a.$eval('.my-place', (el) => el.textContent), '第 1 名')
  const b = await player(360, 720)
  await open(b, 1)
  assert.equal(await b.$eval('.my-place', (el) => el.textContent), '暂无成绩')
  await b.tap('[aria-label="关闭排行榜"]')
  const third = await die(b)
  assert.equal(third.place, 2)
  await open(b, 2)
  for (const name of ['日榜', '周榜', '月榜', '总榜']) {
    const el = await b.$('::-p-text(' + name + ')')
    await el.tap()
    await b.waitForFunction(
      (n) =>
        document.querySelector('.town-tabs [aria-pressed=true]')?.textContent === n &&
        document.querySelector('.rank-self') &&
        document.querySelectorAll('.rank-item').length === 2,
      {},
      name,
    )
    assert.equal(await b.$eval('.my-place', (el) => el.textContent), '第 2 名')
    assert.equal(await b.$$eval('.mine', (els) => els.length), 1)
  }
  await b.screenshot({ path: out + 'rank-two.png' })
  await a.bringToFront()
  await a.tap('[aria-label="刷新成绩"]')
  await a.waitForSelector('.rank-item:nth-child(2)')
  assert.equal(await a.$eval('.my-place', (el) => el.textContent), '第 1 名')
  await a.screenshot({ path: out + 'rank-one.png' })
  // Reuse a verified run with new test clients only in the throwaway database to check paging.
  const origin = new URL(url).origin
  for (let n = 0; n < 5; n++) {
    const cookie = (await fetch(url)).headers.get('set-cookie').split(';')[0]
    const put = await fetch(origin + '/standings', {
      method: 'POST',
      headers: { cookie, origin, 'Content-Type': 'application/json' },
      body: third.replay,
    })
    assert.equal(put.status, 200)
  }
  await a.tap('[aria-label="刷新成绩"]')
  await a.waitForSelector('.rank-item:nth-child(5)')
  await a.screenshot({ path: out + 'rank-page.png' })
  await a.tap('[aria-label="下一页"]')
  await a.waitForSelector('[data-place="6"]')
  assert.equal((await list(a)).length, 2)
  await a.tap('[aria-label="上一页"]')
  await a.waitForSelector('[data-place="1"]')
  await a.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 })
  if (!(await a.$('.town-board[open]'))) await open(a, 5)
  await a.screenshot({ path: out + 'rank-wide.png' })
  await a.waitForFunction(
    () => {
      const d = document.querySelector('dialog')
      return d.scrollWidth <= d.clientWidth && d.scrollHeight <= d.clientHeight
    },
    { timeout: 2500 },
  )
  assert.deepEqual(errors, [])
  console.log(
    'Passed',
    first.score,
    '→',
    second.score,
    third.score,
    'second player, 4 periods, independent identities, refresh',
  )
} finally {
  await browser.close()
  app.close()
}
