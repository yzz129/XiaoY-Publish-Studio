// Isolated HTML fixtures. No network requests are forwarded to any creator site.
import puppeteer from 'puppeteer-core'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { creatorUrl } from '../shared/channels.js'
import { stageOther, videoOptions, prepareVisibility } from '../server/channels.mjs'
const browser = await puppeteer.launch({
  headless: true,
  pipe: true,
  executablePath: process.env.XY_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
try {
  const page = await browser.newPage()
  await page.setRequestInterception(true)
  let html = ''
  page.on('request', (r) =>
    r.resourceType() === 'document'
      ? r.respond({ status: 200, contentType: 'text/html; charset=utf-8', body: html })
      : r.abort()
  )
  await page.setOfflineMode(true)
  const bili = videoOptions({ pt: '哔哩哔哩', channel: { category: '音乐', copyright: '自制' } })
  html =
    '<label><input type="radio" name="source">自制</label><label><input type="radio" name="source">转载</label><input placeholder="转载来源"><div class="video-human-type"><div class="select-container">音乐</div></div>'
  await page.goto(creatorUrl('哔哩哔哩', 'video'))
  assert.equal(await bili.verifySubmission(page), false)
  assert.equal(await bili.checkCopyright(page), true)
  assert.equal(await bili.verifySubmission(page), true)
  await page.$eval('.select-container', (el) => (el.textContent = '生活'))
  assert.equal(await bili.verifySubmission(page), false)
  const repost = videoOptions({
    pt: '哔哩哔哩',
    channel: { category: '音乐', copyright: '转载', source: '作品原出处' },
  })
  assert.equal(repost.manualFinish, true)
  assert.equal(await repost.checkCopyright(page), true)
  assert.equal(await page.$eval('[placeholder]', (el) => el.value), '作品原出处')
  const visibility =
    '<fieldset><legend>谁可以看</legend><label><input name="scope" type="radio" checked>公开</label><label><input name="scope" type="radio">仅自己可见</label></fieldset>'
  const photo = {
    pt: '小红书',
    kind: 'photo',
    title: '本地测试',
    description: '正文',
    tags: '春 夏',
    channel: { visibility: '仅自己可见' },
  }
  html =
    '<div role="tab" aria-selected="true">上传图文</div><input type="file" multiple accept="image/png"><input placeholder="标题"><textarea placeholder="正文"></textarea>' +
    visibility
  const result = await stageOther(page, photo, [
    { path: resolve('public/art/agent-focused.png') },
    { path: resolve('public/art/agent-thinking.png') },
  ])
  assert.equal(result.state, 'review')
  assert.match(result.message, /已选「仅自己可见」/)
  assert.equal(await page.$eval('textarea', (el) => el.value), '正文\n#春 #夏')
  assert.equal(await page.$eval('input[type=file]', (el) => el.files.length), 2)
  assert.equal(await page.$eval('[placeholder=标题]', (el) => el.value), '本地测试')
  const ks = { pt: '快手', kind: 'video', channel: { visibility: '仅自己可见' } }
  assert.match(await prepareVisibility(page, ks), /手动设置/)
  html = visibility + visibility
  await page.goto(creatorUrl('快手', 'video'))
  assert.match(await prepareVisibility(page, ks), /手动设置/)
  html = visibility
  await page.reload()
  assert.match(await prepareVisibility(page, ks), /已选/)
  console.log('PASS 离线模拟投稿页 · B 站类型与分区回读 · 转载来源 · 小红书图文预填 · 快手可见范围及歧义拦截')
} finally {
  await browser.close()
}
