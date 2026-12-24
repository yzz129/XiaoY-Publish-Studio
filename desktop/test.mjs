import assert from 'node:assert/strict'
import { mkdtempSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { pathToFileURL } from 'node:url'
const base = process.env.XIAOY_STAGE
  ? resolve(process.env.XIAOY_STAGE, 'desktop-runtime')
  : fileURLToPath(new URL('./out/desktop-runtime/', import.meta.url))
const load = (name) => import(pathToFileURL(join(base, 'server', name + '.mjs')).href)
const { Studio } = await load('store')
const { Browsers } = await load('browser')
const { claimWorkspace } = await load('workspace')
const { visibilityControl } = await load('xhs')
const { scan, removalReceipt } = await load('works-page')
const { default: handlers } = await import(pathToFileURL(join(base, 'engine/publish.cjs')).href)
for (const code of ['dy', 'blbl', 'ks', 'xhs']) assert.equal(typeof handlers[code], 'function')
const engine = join(base, 'browser/chrome.exe')
const temp = mkdtempSync(join(tmpdir(), 'Studio-Offline-'))
const unlock = claimWorkspace(temp)
assert.throws(() => claimWorkspace(temp), /使用/)
const original = new Studio(temp)
const a = original.saveAccount({ pt: '抖音', name: '账号一' })
const b = original.saveAccount({ pt: '抖音', name: '账号二' })
original.chooseEdge(a.id, true)
original.syncProfile(a.id, { nickname: '原账号', reference: '123456' })
const data = {
  accounts: [a.id],
  kind: 'article',
  description: '自检内容，禁止外发',
  title: '网页版任务',
  dy: { visibility: '仅自己可见' },
}
const webJob = original.create(data, true).ids[0]
original.db.close()
const desktop = new Studio(temp, { desktop: true })
assert.equal(desktop.account(a.id).ready, 0)
assert.match(desktop.syncProfile(b.id, { nickname: '' }), /未能读到/)
assert.equal(desktop.account(b.id).ready, 0)
assert.equal(
  desktop.get("SELECT count(*) AS n FROM tasks WHERE state='queued' AND NOT (" + desktop.queueScope + ')').n,
  1
)
assert.match(desktop.syncProfile(a.id, { nickname: '换了账号', reference: '987654' }), /不一致/)
assert.equal(desktop.syncProfile(a.id, { nickname: '原账号', reference: '123456' }), '')
assert.equal(desktop.account(a.id).ready, 1)
assert.equal(desktop.claim(), undefined)
const nativeJob = desktop.create({ ...data, title: '桌面版任务' }, true).ids[0]
assert.equal(desktop.claim(new Set([a.id])), undefined)
assert.equal(desktop.task(nativeJob).state, 'queued')
assert.equal(desktop.claim().id, nativeJob)
desktop.setState(nativeJob, 'blocked', '离线测试未执行')
desktop.markLogin(a.id, false)
assert.equal(desktop.account(a.id).ready, 0)
console.log('PASS desktop authentication, queue and workspace isolation')
const driver = new Browsers(desktop, { executable: engine })
await assert.rejects(
  new Browsers(desktop, { executable: join(temp, 'missing.exe') }).open(desktop.account(a.id), true),
  /浏览器不可用/
)
const spec = { pt: '抖音', kind: 'photo', url: 'https://creator.douyin.com/creator-micro/content/manage' }
async function synthetic(account) {
  const browser = await driver.open(desktop.account(account.id), true)
  assert.equal(browser.process().spawnfile, engine)
  const page = await browser.newPage()
  await page.setRequestInterception(true)
  await page.setOfflineMode(true)
  page.on('request', (req) =>
    req.url() === spec.url
      ? req.respond({ status: 200, contentType: 'text/html; charset=utf-8', body: '<main>离线测试</main>' })
      : req.abort()
  )
  await page.goto(spec.url)
  return { page, browser }
}
try {
  const first = await synthetic(a)
  await first.page.evaluate(() => localStorage.setItem('offline-marker', 'only-a'))
  const second = await synthetic(b)
  assert.equal(await second.page.evaluate(() => localStorage.getItem('offline-marker')), null)
  await first.browser.close()
  const fresh = await synthetic(a)
  assert.equal(await fresh.page.evaluate(() => localStorage.getItem('offline-marker')), 'only-a')
  assert.ok(existsSync(join(temp, 'profiles-desktop', a.id)))
  assert.ok(existsSync(join(temp, 'profiles-desktop', b.id)))
  assert.ok(!existsSync(join(temp, 'profiles', a.id)))
  console.log('PASS embedded browser, isolated profiles and restart', await fresh.browser.version())
  const p = fresh.page
  await p.setContent(
    '<fieldset><legend>谁可以看</legend><label><input type="checkbox" checked>公开</label><label><input type="checkbox" checked>仅自己可见</label></fieldset><button onclick="document.title=\'clicked\'">发布</button>'
  )
  const btn = await p.$('button')
  const posting = () => visibilityControl(p, '仅自己可见', 'read', '', btn, ['发布'])
  assert.equal(await posting(), 'unknown')
  assert.notEqual(await p.title(), 'clicked')
  await p.evaluate(() => (document.querySelector('input').checked = false))
  assert.equal(await posting(), 'clicked')
  assert.equal(await p.title(), 'clicked')
  const card =
    '<article class="creator-work-card-XYZ"><button class="creator-work-card__title-demo">独立浏览器自检</button><div>2026年12月23日 16:16</div><div>私密</div><button onclick="document.querySelector(\'.semi-modal\').hidden=false">删除作品</button></article>'
  await p.setContent(card + card)
  const view = await scan(p, spec)
  assert.equal(view.rows.length, 2)
  const target = { action: 'delete', label: '删除作品', key: view.rows[0].key, status: '私密' }
  assert.equal((await scan(p, spec, target)).changed, true)
  await p.setContent(
    card +
      '<div class="semi-modal" hidden>确定要移除此作品吗<button>取消</button><button onclick="this.parentNode.hidden=true;document.querySelector(\'article\').remove();document.querySelector(\'output\').textContent=\'移除成功\'">确定</button></div><output role="status"></output>'
  )
  assert.equal((await scan(p, spec, { ...target, status: '公开' })).changed, true)
  assert.equal((await scan(p, spec, target)).clicked, true)
  assert.equal(await removalReceipt(p, spec, 'withdraw', true), 'unknown')
  assert.equal(await removalReceipt(p, spec, 'delete', true), 'confirmed')
  assert.equal(await removalReceipt(p, spec, 'delete', false), 'ok')
  console.log(
    'PASS ambiguous privacy, explicit private selection, duplicate titles, changed permissions and removal dialog'
  )
} finally {
  for (const br of [...driver.sessions.values()]) await br.close().catch(() => {})
  desktop.db.close()
  unlock()
}
const again = claimWorkspace(temp)
const web = new Studio(temp)
assert.equal(web.account(a.id).ready, 1)
assert.equal(web.claim().id, webJob)
web.db.close()
again()
const { startDesktop } = await import(pathToFileURL(join(base, 'worker.mjs')).href)
const app = await startDesktop(join(temp, 'browser-ui'))
try {
  app.browsers.open = async () => {
    throw Error('Offline fixture cannot open a platform')
  }
  const url = app.origin + '/api/'
  const auth = { Cookie: 'xy_session=' + app.secret, 'X-Xiaoy': 'studio' }
  const rpc = async (endpoint, args) => {
    const result = await fetch(url + endpoint, {
      method: args ? 'POST' : 'GET',
      headers: auth,
      body: args ? JSON.stringify(args) : undefined,
    })
    const content = await result.json()
    if (!result.ok) throw Error(content.error)
    return content
  }
  assert.equal((await fetch(url + 'home')).status, 403)
  assert.equal(
    (await fetch(url + 'home', { headers: { ...auth, Origin: 'https://example.org' } })).status,
    403
  )
  const importFile = async (ext) => {
    const result = await fetch(url + 'media?ext=.' + ext, {
      method: 'POST',
      headers: auth,
      body: 'inert offline fixture ' + ext,
    })
    const x = await result.json()
    assert.ok(x.id)
    return [{ ...x, name: '本地模拟.' + ext, title: '素材' + ext }]
  }
  const files = {
    article: [],
    photo: await importFile('png'),
    video: await importFile('mp4'),
    panorama: await importFile('mov'),
  }
  let n = 0
  for (const pt of ['抖音', '小红书', '哔哩哔哩', '快手']) {
    const a = await rpc('account', { pt, name: '模拟' + pt })
    await assert.rejects(rpc('account-browser', { id: a.id, edge: true }), /内置浏览器/)
    await assert.rejects(rpc('login', { ids: [a.id], action: 'connect-edge' }), /内置浏览器/)
    const options = { visibility: '仅自己可见', category: '动物圈', copyright: '自制' }
    for (const kind of [
      'video',
      'photo',
      ...(pt === '快手' ? [] : ['article']),
      ...(pt === '抖音' ? ['panorama'] : []),
    ]) {
      const payload = {
        accounts: [a.id],
        kind,
        title: '草稿' + kind,
        description: '仅在测试资料夹执行',
        files: files[kind],
        dy: options,
        channels: { [pt]: options },
        scheduled: Date.now() + 600000,
      }
      app.db.markLogin(a.id, false)
      const draft = await rpc('draft', payload)
      const original = await rpc('task?id=' + draft.ids[0])
      const edit = await rpc('draft', { ...payload, title: '编辑后的草稿', replaces: original.id })
      assert.equal((await rpc('task?id=' + original.id)).state, 'cancelled')
      const { id, updated, account } = await rpc('task?id=' + edit.ids[0])
      const queue = (stamp) =>
        rpc('publish-drafts', { action: 'publish', rows: [{ id, updated: stamp, account }] })
      await assert.rejects(queue(updated), /验证账号|扫码/)
      app.db.markLogin(a.id, true)
      await assert.rejects(queue(-1), /已变化/)
      await queue(updated)
      const job = await rpc('task?id=' + id)
      assert.equal(job.desktop, true)
      assert.equal(job.state, 'queued')
      assert.equal(job.scheduled, payload.scheduled)
      assert.equal((job.channel || job.dy).visibility, '仅自己可见')
      await rpc('cancel', { id })
      n++
    }
  }
  assert.equal(n, 12)
  assert.equal((await rpc('home')).counts.queued, 0)
  assert.equal(app.browsers.sessions.size, 0)
  console.log(
    'PASS protected desktop service, media, 12 combinations, draft edits, readiness, queues and cancellation'
  )
} finally {
  app.close()
  if (temp.startsWith(join(tmpdir(), 'Studio-Offline-')))
    rmSync(temp, { recursive: true, force: true, maxRetries: 5 })
}
