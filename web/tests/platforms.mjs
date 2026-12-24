import { chromium } from 'playwright-core'
import { serve } from '../server/index.mjs'
import { mkdirSync, mkdtempSync } from 'node:fs'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
mkdirSync(resolve('../checks'), { recursive: true })
const simulated = []
const driver = {
  sessions: new Map(),
  busy: new Set(),
  publish: async (t) => {
    simulated.push(t)
    return { state: 'submitted', message: '模拟收稿' }
  },
}
const s = await serve({ port: 0, dir: mkdtempSync(resolve('../checks/ui-')), driver })
const browser = await chromium.launch({
  executablePath: process.env.XY_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
})
const base = 'http://127.0.0.1:' + s.port + '/'
const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
p.setDefaultTimeout(3600)
await p.route('**/*', (r) =>
  r.request().url().startsWith(base) || r.request().url().startsWith('blob:') ? r.continue() : r.abort()
)
const locator = (sel) => p.locator(sel)
const btn = (name) => p.getByRole('button', { name, exact: true })
const platforms = ['抖音', '小红书', '哔哩哔哩', '快手']
const core = ['input[name=visibility]', '#xhs-collection', '#bili', '#ks-product']
const tab = async (i) => {
  await btn('编辑' + platforms[i] + '发布设置').click()
  assert.equal(await btn('编辑' + platforms[i] + '发布设置').getAttribute('aria-pressed'), 'true')
  for (let j = 0; j < 4; j++) assert.equal(await locator(core[j]).first().isVisible(), i === j)
  assert.equal(await locator('.mode-row button').count(), [4, 3, 3, 2][i])
  assert.equal(
    await locator('input[value=native]').count(),
    i === 0 && !(await locator('.pick input:checked').count()) ? 1 : 0
  )
}
const fits = async () =>
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '页面超宽')
try {
  for (const pt of platforms.slice(1)) {
    const { id } = s.db.saveAccount({ pt, name: pt + '测试' })
    s.db.markLogin(id, true)
  }
  await p.goto(base + '#compose')
  await locator('.platform-strip').waitFor()
  for (const width of [1440, 1024, 390]) {
    await p.setViewportSize({ width, height: 900 })
    for (let i = 0; i < 4; i++) {
      await tab(i)
      if ((await locator('.dy-expand').getAttribute('aria-expanded')) !== 'true')
        await locator('.dy-expand').click()
      await fits()
    }
  }
  await p.setViewportSize({ width: 1440, height: 900 })
  await tab(1)
  await btn('图文笔记').click()
  await locator('#post-title').fill('图文草稿')
  await btn('编辑哔哩哔哩发布设置').click()
  assert.equal(await btn('图文动态').getAttribute('aria-pressed'), 'true')
  assert.equal(await locator('#bili').count(), 0)
  await btn('专栏文章').click()
  await locator('#post-body').fill('测试专栏')
  await btn('编辑快手发布设置').click()
  await locator('#ks-product').waitFor()
  await tab(2)
  await btn('专栏文章').click()
  assert.equal(await locator('#post-body').inputValue(), '测试专栏')
  await btn('图文动态').click()
  assert.equal(await locator('#post-title').inputValue(), '图文草稿')
  await btn('视频投稿').click()
  const account = (i) => locator('.targets .pick input').nth(i)
  await account(0).check()
  await locator('#xhs-collection').waitFor()
  await locator('#videos').setInputFiles({
    name: '测试.mp4',
    mimeType: 'video/mp4',
    buffer: Buffer.from('only local test fixture'),
  })
  await locator('.work').waitFor()
  await locator('#post-title').fill('共用标题')
  await locator('#post-body').fill('共用正文')
  await locator('#xhs-collection').fill('成长记录')
  await locator('#xhs-scope').selectOption({ label: '仅自己可见' })
  assert.equal(await locator('#xhs-auto').isChecked(), false)
  await locator('#xhs-auto').check()
  assert.match(await locator('.post-check').innerText(), /自动发布.*仅自己可见/)
  await locator('#statement').selectOption('ai_generated')
  await locator('.copy-toggle input').check()
  await locator('#post-title').fill('独立笔记')
  await locator('#topics').fill('一 二 三 四 五')
  await account(1).check()
  await locator('#bili').waitFor()
  assert.equal(await locator('#post-title').inputValue(), '共用标题')
  await locator('input[name=copyright][value=转载]').check()
  await locator('#bili-source').waitFor()
  assert.equal(await locator('#statement').inputValue(), 'repost')
  await locator('input[name=copyright][value=自制]').check()
  assert.equal(await locator('#bili-source').count(), 0)
  await locator('#bili').fill('音乐')
  await locator('.dy-expand').click()
  await locator('#ch-chapters').fill('00:00 开始')
  await account(2).check()
  await locator('#ks-product').fill('快手手作礼盒')
  await p.getByLabel('禁止下载此作品').check()
  await locator('#statement').selectOption('personal_opinion')
  await p.reload()
  await locator('#ks-product').waitFor()
  assert.equal(await locator('#ks-product').inputValue(), '快手手作礼盒')
  assert.equal(await locator('.plan-chips button').count(), 3)
  await tab(1)
  assert.equal(await locator('#post-title').inputValue(), '独立笔记')
  assert.equal(await locator('#xhs-auto').isChecked(), true)
  assert.equal(await locator('#statement').inputValue(), 'ai_generated')
  await tab(2)
  assert.equal(await locator('#ch-chapters').inputValue(), '00:00 开始')
  assert.equal(await locator('#statement').inputValue(), 'none')
  await btn('核对发布').click()
  await locator('.review').nth(2).waitFor()
  const review = await locator('.review').allTextContents()
  assert.match(
    review.find((x) => x.includes('小红书测试')),
    /自动发布.*确认后提交一次/
  )
  assert.match(
    review.find((x) => x.includes('小红书测试')),
    /成长记录/
  )
  assert.match(
    review.find((x) => x.includes('哔哩哔哩测试')),
    /00:00 开始/
  )
  assert.match(
    review.find((x) => x.includes('快手测试')),
    /快手手作礼盒/
  )
  await btn('返回').click()
  await locator('.task .row').filter({ hasText: '独立笔记' }).click()
  await btn('编辑草稿').click()
  assert.equal(await locator('#post-title').inputValue(), '独立笔记')
  assert.equal(await locator('#xhs-scope').inputValue(), '仅自己可见')
  assert.equal(await locator('#xhs-collection').inputValue(), '成长记录')
  assert.equal(s.db.home().counts.drafts, 3)
  assert.equal(s.db.home().counts.queued, 0)
  const xhs = s.db.all("SELECT id FROM tasks WHERE title='独立笔记'")[0]
  s.db.setState(xhs.id, 'review', '模拟中断')
  await p.goto(base + '#tasks')
  await p.reload()
  await locator('.task .row').filter({ hasText: '独立笔记' }).click()
  p.once('dialog', (d) => d.accept())
  await btn('核对未发布后恢复草稿').click()
  await btn('编辑草稿').waitFor()
  assert.equal(s.db.task(xhs.id).state, 'draft')
  assert.equal(s.db.task(xhs.id).channel.autoSubmit, false)
  await p.goto(base + '#accounts')
  await p.reload()
  p.once('dialog', (d) => d.accept())
  await btn('小红书测试 切换到独立 Edge').click()
  await btn('小红书测试 切换到默认浏览器').waitFor()
  assert.equal(s.db.account(s.db.task(xhs.id).account).edge, 1)
  assert.equal(s.db.account(s.db.task(xhs.id).account).ready, 0)
  assert.equal(s.db.home().counts.queued, 0)
  assert.deepEqual(errors, [])
  await p.goto(base + '#tasks')
  await p.reload()
  await locator('.task').filter({ hasText: '哔哩哔哩测试' }).locator('input').check()
  await btn('一键发布 1 条').click()
  await p.getByText(/直发暂不支持「视频章节」/).waitFor()
  assert.equal(simulated.length, 0)
  await locator('.task').filter({ hasText: '哔哩哔哩测试' }).locator('input').uncheck()
  await locator('.task').filter({ hasText: '快手测试' }).locator('input').check()
  await btn('一键发布 1 条').click()
  await locator('.tag.submitted').waitFor()
  assert.equal(simulated.length, 1)
  assert.equal(simulated[0].direct, true)
  await btn('发布助手').click()
  await btn('编辑哔哩哔哩发布设置').click()
  await btn('专栏文章').click()
  await locator('#post-title').fill('一键提交专栏')
  await locator('#post-body').fill('这里只使用离线假账号')
  await locator('.targets .pick').filter({ hasText: '哔哩哔哩测试' }).locator('input').check()
  assert.equal(await locator('.direct-publish').isEnabled(), false)
  await locator('input[name=copyright][value=自制]').check()
  await locator('#bili').fill('知识')
  await locator('.direct-publish').click()
  await locator('.task .row').filter({ hasText: '一键提交专栏' }).locator('.tag.submitted').waitFor()
  assert.equal(simulated.length, 2)
  assert.equal(simulated[1].kind, 'article')
  assert.equal(simulated[1].direct, true)
  assert.equal(await locator('.review').count(), 0)
  assert.deepEqual(errors, [])
  console.log('PASS 工坊直接发布选中草稿与新文章，无二次确认')
  console.log('PASS 四平台动态选项 · 3种屏幕宽度 · 类型切换 · 独立文案 · 3账号混合核对 · 草稿回填')
} catch (e) {
  console.log(errors, (await locator('body').innerText()).slice(-370))
  throw e
} finally {
  await browser.close()
  s.close()
}
