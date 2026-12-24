// No account profiles and no traffic to Xiaohongshu: Chromium responds from in-memory HTML only.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import puppeteer from 'puppeteer-core'
import {
  publishXhs,
  submitOnce,
  readManager,
  verifyReceipt,
  checkIdentity,
  checkEditor,
  checkCover,
  setXhsVisibility,
} from '../server/xhs.mjs'
import sites from '../engine/sites.json' with { type: 'json' }

const site = sites.小红书
const engine = readFileSync('engine/publish.cjs', 'utf8')
assert.equal(engine.includes('xhs-publish-btn'), false)
assert.match(engine, /manual: "xhs"/)
const browser = await puppeteer.launch({
  executablePath: process.env.XY_CHROME || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
  pipe: true,
  protocolTimeout: 8000,
})
const date = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ')
const t = {
  title: '说嫌挤的是你，抱紧的也是你',
  description: '两只小猫\n挤纸箱🐾',
  tags: '小猫咪 AI萌宠',
  pt: '小红书',
  kind: 'video',
  channel: { visibility: '公开', statement: 'ai_generated', autoSubmit: true },
}
const file = { path: 'asset-id.mp4' }
const form =
  '<div>视频文件<div>asset-id.mp4</div><span class="video-plugin-title-action">重新上传</span></div>' +
  '<div class="publish-page-content-base"><div class="edit-container"><div class="d-input"><input class="d-text" value="' +
  t.title +
  '"></div></div></div>' +
  '<div class="tiptap ProseMirror" contenteditable><p>两只小猫</p><p>挤纸箱🐾</p><p>#小猫咪 #AI萌宠</p></div>' +
  '<div class="d-select" id="__xhs_stmt_2"><span class="d-select-description">笔记含 AI 合成内容</span></div>' +
  '<fieldset><legend>谁可以看</legend><label><input name="see" type="radio">公开</label><label><input name="see" type="radio" checked>仅自己可见</label></fieldset>' +
  '<div class="cover"><canvas width="120" height="160"></canvas></div>' +
  '<xhs-publish-btn is-publish="true" submit-text="发布"></xhs-publish-btn><output>0</output>' +
  '<script>const c=document.querySelector("canvas").getContext("2d");c.fillStyle="orange";c.fillRect(0,0,120,160);' +
  'const sh=document.querySelector("xhs-publish-btn").attachShadow({mode:"closed"});const btn=document.createElement("button");btn.innerText="发布";btn.onclick=()=>{document.querySelector("output").textContent=String(Number(document.querySelector("output").textContent)+1)}; sh.append(btn)</script>'
const header = '<div>全部 22</div><span>已发布</span><span>审核中</span>'
const list = header + '<article><div>原来的笔记</div><span>2022-01-01 01:01</span></article>'
const newRow = '<article><span>' + t.title + '</span><div>' + date() + '</div></article>'
let manager = list
try {
  const page = await browser.newPage()
  const probe = await browser.newPage()
  for (const p of [page, probe]) {
    await p.setRequestInterception(true)
    await p.setOfflineMode(true)
    p.on('request', (r) => {
      const url = r.url()
      if (![site.index, site.listIndex, site.upload].includes(url) || r.resourceType() !== 'document')
        return r.abort()
      return r.respond({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body:
          url === site.listIndex
            ? manager
            : url === site.index
              ? '<header class="creator-info"><span class="nickname">双猫</span>发布笔记</header>'
              : form,
      })
    })
  }
  assert.equal(await checkIdentity(probe, (p) => p.nickname === '双猫'), true)
  await page.goto(site.upload)
  const count = () => page.$eval('output', (el) => Number(el.innerText))
  const read = async () => {
    await probe.goto(site.listIndex)
    return readManager(probe, t.title)
  }
  const old = await read()
  assert.deepEqual(old, { total: 22, rows: [] })
  manager = list.replace('22', '23') + newRow
  const updated = await read()
  assert.equal(verifyReceipt(old, updated, Date.now()).state, 'verified')
  assert.equal(verifyReceipt(old, { ...updated, total: 22 }, Date.now()), null)
  assert.equal(verifyReceipt(old, { ...updated, rows: [{ date: '2024-05-02 20:01' }] }, Date.now()), null)
  assert.equal(verifyReceipt(old, { ...updated, rows: [...updated.rows, ...updated.rows] }, Date.now()), null)
  manager = list.replace('22', '23') + newRow.replace('<article>', '<article><p>审核中</p>')
  const pending = await read()
  assert.equal(verifyReceipt(old, pending, Date.now()).state, 'review')
  assert.equal(verifyReceipt(old, pending, Date.now(), Date.now(), true).state, 'submitted')
  mkdirSync(resolve('../checks'), { recursive: true })
  const dir = mkdtempSync(resolve('../checks/xhs-'))
  const cover = { path: join(dir, 'cover.png') }
  writeFileSync(
    cover.path,
    Buffer.from(await page.$eval('canvas', (e) => e.toDataURL().split(',')[1]), 'base64')
  )
  assert.equal(await checkCover(page, cover), true)
  console.log('PASS 账号、笔记管理记录、时间及封面比对')
  assert.equal(await setXhsVisibility(page, '公开'), true)
  assert.equal(await checkEditor(page, t, file.path), '')
  const run = async ({ after = updated, before = old, identity = true, task = t } = {}) => {
    let calls = 0
    return submitOnce(page, task, file, cover, {
      identity: async () => identity,
      list: async () => (calls++ ? after : before),
      progress: () => {},
      pause: async () => {},
    })
  }
  const success = await run()
  console.log(success.message)
  assert.equal(success.state, 'verified', success.message)
  assert.equal(await count(), 1)
  assert.match((await run({ before: updated })).message, /同名/)
  assert.match((await run({ identity: false })).message, /账号/)
  assert.match((await run({ task: { ...t, tags: '错的话题' } })).message, /话题/)
  assert.match(
    (await run({ task: { ...t, channel: { ...t.channel, statement: 'fiction' } } })).message,
    /声明/
  )
  assert.match(
    (await run({ task: { ...t, channel: { ...t.channel, visibility: '错误范围' } } })).message,
    /范围/
  )
  assert.equal(await count(), 1)
  assert.equal((await run({ after: old })).state, 'review')
  assert.equal(await count(), 2, '未查到投稿也只能尝试一次')
  assert.equal((await run({ after: pending })).state, 'review')
  assert.equal(await count(), 3)
  await page.evaluate(() => {
    const c = document.querySelector('canvas').getContext('2d')
    c.fillStyle = 'black'
    c.fillRect(0, 0, 120, 160)
  })
  assert.match((await run()).message, /封面/)
  assert.equal(await count(), 3)
  await page.goto(site.upload)
  await page.evaluate(() =>
    document.body.insertAdjacentHTML(
      'beforeend',
      '<div class="publish-page-publish-btn"><button>发布</button></div>'
    )
  )
  assert.match((await run()).message, /唯一/)
  assert.equal(await count(), 0)
  await page.evaluate(() => document.querySelector('.video-plugin-title-action').remove())
  assert.match((await run()).message, /上传完成/)
  assert.equal(await count(), 0)
  // The full flow gets a fresh editor and an independent manager page in one test-only session.
  manager = list
  const pages = [probe, page]
  let presses = 0
  const log = []
  const driver = {
    sessions: new Map([['fixture', { connected: true }]]),
    open: async (_, headless) => {
      assert.equal(headless, true)
      return { newPage: () => pages.shift() }
    },
    db: {
      matchesProfile: (_, info) => info.nickname === '双猫',
      setState: (_, state, message) => {
        assert.equal(state, 'running')
        log.push(message)
      },
      changed() {},
    },
    checkUpload: async (a, p) => p.url() === site.upload,
  }
  await page.exposeFunction('mockSubmission', () => {
    presses++
    manager = list.replace('22', '23') + newRow
  })
  const integrated = await publishXhs(driver, { id: 'fixture' }, t, file, cover, async (p) => {
    await p.evaluate(() =>
      document.querySelector('xhs-publish-btn').addEventListener('click', () => window.mockSubmission())
    )
    return true
  })
  assert.equal(integrated.state, 'verified', integrated.message)
  assert.equal(presses, 1)
  assert.equal(log.length, 4)
  console.log(
    'PASS 小红书离线测试 · 闭合组件单击发布、同名拦截、异常回执、身份、声明、封面、可见范围和上传校验'
  )
} finally {
  await browser.close()
}
