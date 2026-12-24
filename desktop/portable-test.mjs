// Only use the throwaway, freshly extracted release directory.
import assert from 'node:assert/strict'
import { existsSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const dir = resolve(process.argv[2])
assert.equal(realpathSync.native(dirname(dir)).toLowerCase(), realpathSync.native(tmpdir()).toLowerCase())
assert.match(basename(dir), /^XiaoY-Portable-[a-f0-9]{32}$/)
const data = join(dir, 'web-data')
assert.equal(existsSync(data), false)
process.env.PATH = join(process.env.SystemRoot, 'System32')
delete process.env.NODE_PATH
const { startDesktop, openWindow } = await import(pathToFileURL(join(dir, 'desktop-runtime/worker.mjs')).href)
const first = await startDesktop(data)
const secret = first.secret
const origin = first.origin
try {
  assert.equal(first.db.home().accounts.length, 0)
  await assert.rejects(startDesktop(data), /另一个工坊/)
  let n = 0
  for (const pt of ['抖音', '抖音', '抖音', '小红书', '小红书', '哔哩哔哩', '哔哩哔哩', '快手'])
    first.db.saveAccount({ pt, name: '模拟账号' + ++n })
  const { browser, page } = await openWindow(first, data, true)
  try {
    first.activate()
    await page.evaluate(() => localStorage.setItem('xy-test-state', 'only-this-app'))
    assert.equal(
      await page.evaluate(() => document.querySelector('footer span').textContent.includes('桌面版')),
      true
    )
  } finally {
    await browser.close()
  }
  await first.drain()
} finally {
  first.close()
}
const second = await startDesktop(data)
try {
  assert.equal(second.origin, origin)
  assert.notEqual(second.secret, secret)
  assert.equal(
    (await fetch(origin + '/api/home', { headers: { cookie: 'xy_session=' + secret } })).status,
    403
  )
  const { page, browser } = await openWindow(second, data, true)
  try {
    second.activate()
    assert.equal(await page.evaluate(() => localStorage.getItem('xy-test-state')), 'only-this-app')
    await page.click('nav button:nth-child(3)')
    await page.waitForSelector('.account-board .account')
    assert.equal((await page.$$('.account-board .account')).length, 8)
    assert.doesNotMatch(await page.$eval('main', (el) => el.innerText), /Edge/)
    assert.equal(second.db.home().accounts.filter((a) => a.ready).length, 0)
    assert.equal(second.browsers.sessions.size, 0)
  } finally {
    await browser.close()
  }
  await second.drain()
} finally {
  second.close()
}
console.log(
  'PASS extracted app restart, 8 mock accounts, profile persistence, service isolation and session expiry'
)
