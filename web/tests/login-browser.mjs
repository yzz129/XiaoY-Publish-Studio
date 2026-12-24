// Exercise isolated login windows on synthetic pages. Every request is satisfied locally or aborted.
import puppeteer from 'puppeteer-core'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { serve } from '../server/index.mjs'
import { Browsers } from '../server/browser.mjs'
import { LoginFlow } from '../server/login.mjs'
import sites from '../engine/sites.json' with { type: 'json' }

mkdirSync('../checks', { recursive: true })
const dir = mkdtempSync(resolve('../checks/login-'))
const b = await puppeteer.launch({
  headless: true,
  pipe: true,
  executablePath: process.env.XY_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
const photo = readFileSync('public/art/agent-focused.png')
const driver = new Browsers(null)
const srv = await serve({ port: 0, dir, driver })
driver.db = srv.db
driver.login = new LoginFlow(driver, srv.db, { interval: 100, limit: 17000 })
const base = 'http://127.0.0.1:' + srv.port + '/'
const site = await b.newPage()
const all = [],
  logged = new Set(),
  errors = []
const classes = { 抖音: 'userInfo', 小红书: 'creator-info', 哔哩哔哩: 'bcc-head', 快手: 'profile-info' }
const inputs = {
  抖音: '<input name="upload-btn" type="file">',
  小红书: '<input class="upload-input" type="file">',
  哔哩哔哩: '<div class="bcc-upload"><input type="file"></div>',
  快手: '<div id="joyride-wrapper"><input type="file"></div>',
}
const profiles = {
  抖音: '/aweme/v1/creator/user/info/',
  小红书: '/api/galaxy/creator/home/personal_info',
  哔哩哔哩: '/x/web-interface/nav',
  快手: '/rest/cp/creator/user/info',
}
const stage = async (fn, limit = 5000) => {
  const start = Date.now()
  while (!fn()) {
    if (Date.now() - start > limit) throw Error('timeout ' + JSON.stringify(driver.login.state))
    await wait(60)
  }
}
driver.open = async (a) => {
  const idx = all.findIndex((x) => x.id === a.id)
  const name = '小云朵' + (idx + 1)
  const ctx = await b.createBrowserContext()
  const helper = {
    connected: true,
    pages: () => ctx.pages(),
    close: async () => {
      await ctx.close()
      driver.sessions.delete(a.id)
    },
    async newPage() {
      const p = await ctx.newPage()
      await p.setRequestInterception(true)
      await p.setOfflineMode(true)
      p.on('request', async (r) => {
        const path = new URL(r.url()).pathname
        if (r.resourceType() === 'image')
          return r.respond({ status: 200, contentType: 'image/png', body: photo })
        if (path === profiles[a.pt])
          return r.respond({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              data: {
                nickname: name,
                user_id: 80000 + idx,
                mid: 80000 + idx,
                uid: 80000 + idx,
                fans_count: idx,
                coreUserInfo: { fansNum: idx },
                user_profile: { follower_count: idx, total_favorited: 21 },
                avatar: 'https://cdn.example.test/face.png',
              },
            }),
          })
        if (r.resourceType() !== 'document') return r.abort()
        let html =
          '<div class="login">请先登录，扫码登录</div><article><div class="user-info"><span class="nickname">其他作者</span></div></article>'
        if (logged.has(a.id)) {
          if (path === new URL(sites[a.pt].upload).pathname) html = inputs[a.pt]
          else {
            const person =
              idx % 2
                ? '<span class="nickname">' + name + '</span>'
                : '<script>fetch("' + profiles[a.pt] + '")</script>'
            html =
              '<div class="' +
              classes[a.pt] +
              '"><img width="44" height="44" class="avatar" src="https://cdn.example.test/face.png">' +
              person +
              '</div>作品管理<article><div class="user-info"><span class="nickname">其他作者</span></div></article>' +
              (a.pt === '哔哩哔哩'
                ? '<div class="do-video__grid"><div class="do-metric"><span class="do-metric__label">粉丝数</span>2<span class="do-metric__value" title="' +
                  idx +
                  '">' +
                  idx +
                  '</span></div></div>'
                : '')
          }
        }
        return r.respond({ status: 200, contentType: 'text/html; charset=utf-8', body: html })
      })
      p.on('pageerror', (e) => errors.push(e.message))
      return p
    },
  }
  driver.sessions.set(a.id, helper)
  return helper
}
try {
  for (const [pt, num] of [
    ['抖音', 3],
    ['小红书', 2],
    ['哔哩哔哩', 2],
    ['快手', 1],
  ]) {
    for (let n = 1; n <= num; n++) all.push(srv.db.saveAccount({ pt, name: pt + '-' + n }))
  }
  site.on('pageerror', (e) => errors.push(e.message))
  await site.setViewport({ width: 1420, height: 938 })
  await site.goto(base + '#accounts')
  await site.waitForSelector('.scan-guide .primary')
  assert.equal(await site.$$eval('.account', (els) => els.length), 8)
  await site.screenshot({ path: '../checks/slots.png', fullPage: true })
  await site.click('.scan-guide .primary')
  await stage(() => driver.login.state?.phase === 'waiting')
  assert.equal(srv.db.account(all[0].id).ready, 0)
  assert.throws(() => driver.login.start([all[1].id]), /已有窗口/)
  await site.waitForSelector('.scan-actions .link')
  await site.click('.scan-actions .link')
  await driver.login.pending
  assert.equal(driver.login.state.phase, 'stopped')
  await driver.sessions.get(all[0].id).close()
  driver.login.start([all[1].id])
  await stage(() => driver.login.state.phase === 'waiting')
  await driver.login.active.page.close()
  await driver.login.pending
  assert.equal(driver.login.state.phase, 'error')
  await driver.sessions.get(all[1].id).close()
  driver.login.start(all.map((a) => a.id))
  for (const [idx, a] of all.entries()) {
    await stage(() => driver.login.state?.id === a.id && driver.login.state.phase === 'waiting', 10500)
    await wait(150)
    assert.equal(srv.db.account(a.id).ready, 0)
    logged.add(a.id)
    await driver.login.active.page.reload({ waitUntil: 'domcontentloaded' })
  }
  await driver.login.pending
  assert.equal(driver.login.state.phase, 'finished', driver.login.state.message)
  for (const [i, a] of srv.db.home().accounts.entries()) {
    assert.equal(a.name, '小云朵' + (i + 1))
    assert.ok(a.avatarAt)
    assert.equal(a.ready, 1)
    const snapshot = srv.db.get('SELECT * FROM snapshots WHERE account=?', a.id)
    if (i % 2 === 0 || a.pt === '哔哩哔哩') assert.equal(snapshot?.fans, i, a.pt)
    else assert.equal(snapshot, undefined)
  }
  await site.waitForFunction(
    () =>
      document.querySelectorAll('.face img').length === 8 &&
      [...document.querySelectorAll('.face img')].every((el) => el.naturalWidth === 128),
    { timeout: 5000 }
  )
  await site.screenshot({ path: '../checks/synced.png', fullPage: true })
  await site.setViewport({ width: 390, height: 844 })
  assert.ok(await site.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  await site.screenshot({ path: '../checks/accounts-mobile.png', fullPage: true })
  await site.goto(base + '#compose')
  await site.waitForSelector('img.target-avatar')
  assert.equal(await site.$$eval('img.target-avatar', (imgs) => imgs.length), 8)
  driver.login.start(
    all.map((a) => a.id),
    true
  )
  await driver.login.pending
  assert.equal(driver.login.state.phase, 'finished', driver.login.state.message)
  for (const a of all) assert.equal(srv.db.account(a.id).edge, 1)
  console.log('PASS 8 个模拟账号分批核对后接入 Edge')
  assert.deepEqual(errors, [])
  console.log(
    'PASS four offline creator pages, 8 independent browser contexts, cancellation, closed window, live updates, nicknames, avatars, mobile and composer'
  )
} finally {
  srv.close()
  await b.close()
}
