import { chromium } from 'playwright-core'
import { serve } from '../server/index.mjs'
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
const driver = {
  sessions: new Map(),
  busy: new Set(),
  publish: async () => {
    throw Error('线上操作已禁用')
  },
}
mkdirSync(resolve('../checks'), { recursive: true })
const s = await serve({ port: 0, dir: mkdtempSync(resolve('../checks/ui-')), driver })
const browser = await chromium.launch({
  executablePath: process.env.XY_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
})
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const problems = []
page.setDefaultTimeout(5500)
page.on('pageerror', (e) => problems.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('400')) problems.push(m.text().slice(0, 130))
})
const base = 'http://127.0.0.1:' + s.port + '/'
await page.route('**/*', (r) =>
  r.request().url().startsWith(base) || r.request().url().startsWith('blob:') ? r.continue() : r.abort()
)
const button = (name, from = page) => from.getByRole('button', { name, exact: true })
const nav = async (name) => button(name, page.locator('nav')).click()
const snap = async (name, save = true) => {
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(Array.from(document.images, (i) => i.decode()))
  })
  await page.waitForTimeout(140)
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  if (extra > 1) problems.push(name + ' overflow ' + extra)
  if (save) await page.screenshot({ path: '../实机预览/网页-' + name + '.png', fullPage: true })
}
const pick = page.locator('form')
const video = (n) => ({
  name: n + '.mp4',
  mimeType: 'video/mp4',
  buffer: Buffer.from('text fixture only ' + n),
})
try {
  await page.goto(base)
  await page.locator('.pt').last().waitFor()
  assert.equal(await page.locator('.pt').count(), 4)
  await snap('工作台')
  await page.setViewportSize({ width: 390, height: 844 })
  await snap('窄屏')
  await page.setViewportSize({ width: 1024, height: 768 })
  await snap('平板', false)
  await page.setViewportSize({ width: 1440, height: 900 })
  await button('添加账号').click()
  await button('哔哩哔哩', pick).click()
  assert.equal(await page.locator('.pickgrid img').count(), 10)
  await snap('选择平台')
  await button('取消', pick).click()
  for (const [name, el] of [
    ['账号管理', '.group'],
    ['发布助手', '.compose'],
    ['发布管理', '.task,.empty.tall'],
    ['数据统计', '.stats'],
  ]) {
    await nav(name)
    await page.locator(el).first().waitFor()
    await snap(name)
    await page.setViewportSize({ width: 390, height: 844 })
    await snap(name + '-窄屏', false)
    await page.setViewportSize({ width: 1440, height: 900 })
  }
  for (const [pt, n] of [
    ['快手', 1],
    ['哔哩哔哩', 1],
    ['哔哩哔哩', 2],
  ]) {
    await button('添加账号', page.locator('header')).click()
    await button(pt, pick).click()
    assert.equal(await pick.locator('input').inputValue(), pt + '-' + n)
    await button('保存账号', pick).click()
    await pick.waitFor({ state: 'hidden' })
  }
  await page.locator('.account').nth(2).waitFor()
  await nav('发布助手')
  await button('全选').click()
  await page.locator('#videos').setInputFiles([video('作品甲'), video('作品乙'), video('作品乙')])
  await page.locator('.work').nth(1).waitFor()
  await page.locator('.upload').waitFor({ state: 'hidden' })
  await page.locator('textarea').fill('仅作测试')
  await page.reload()
  await page.locator('.work').nth(1).waitFor()
  assert.equal(await page.locator('textarea').inputValue(), '仅作测试')
  await button('保存草稿').click()
  await page.locator('.task').nth(5).waitFor()
  await button('选择本页草稿').click()
  await button('核对 6 条').click()
  await page.locator('.notice').filter({ hasText: '请先扫码' }).waitFor()
  await page.locator('.search input').fill('甲')
  await page.locator('.task').nth(3).waitFor({ state: 'detached' })
  assert.equal(await page.locator('.task').count(), 3)
  await page.locator('.task .row').first().click()
  await button('取消任务').click()
  await page.locator('.task').nth(2).waitFor({ state: 'detached' })
  await page.locator('.task .row').first().click()
  await button('编辑草稿').click()
  await page.locator('[aria-label="标题"]').fill('修改后的草稿')
  await button('保存草稿').click()
  await page.locator('.task').filter({ hasText: '修改后的草稿' }).waitFor()
  await nav('数据统计')
  await page.locator('.filters select').first().selectOption({ index: 1 })
  await button('录入数据').click()
  await page.locator('input[type=number]').first().fill('0')
  await page.locator('input[type=number]').nth(1).fill('123')
  await button('保存今日数据').click()
  await page.locator('.summary').first().waitFor()
  const download = page.waitForEvent('download')
  await button('导出 CSV').click()
  const file = await download
  assert.match(readFileSync(await file.path(), 'utf8'), /"0","123","",""/)
  await page.locator('.first-day').waitFor()
  const accounts = s.db.home().accounts
  const calls = []
  driver.collect = async (a, save) => {
    calls.push(a.id)
    if (a.id === accounts[1].id) return { metrics: {} }
    const metrics = { fans: 25, likes: 12, comments: 3 }
    return { metrics, ...(save && s.db.snapshot(a.id, metrics, '平台同步')) }
  }
  for (const a of accounts) s.db.markLogin(a.id, true)
  await page.getByLabel('统计账号').selectOption({ index: 0 })
  await page.getByText(/同步 3 个已验证账号/).waitFor()
  await button('同步全部账号').click()
  await page.getByText(/已更新 2 个账号，1 个未更新/).waitFor()
  assert.deepEqual(calls, accounts.map((a) => a.id))
  assert.deepEqual(await page.locator('.numbers strong').allTextContents(), ['25', '135', '6', '—'])
  assert.equal(await page.getByText('未读取到累计数据，可手动补录').count(), 1)
  await page.getByLabel('统计账号').selectOption({ index: 1 })
  assert.deepEqual(await page.locator('.numbers strong').allTextContents(), ['0', '123', '3', '—'])
  assert.equal(s.db.home().counts.drafts, 5)
  assert.deepEqual(problems, [])
  console.log(
    'PASS Chromium desktop, tablet, mobile · 10 icons · 3 accounts · 2 videos / 6 local tasks · editor persistence · login gate · filters · cancel · statistics & CSV'
  )
} catch (e) {
  console.log(
    problems,
    await page
      .locator('body')
      .innerText()
      .then((s) => s.slice(-350))
  )
  throw e
} finally {
  await browser.close()
  s.close()
}
