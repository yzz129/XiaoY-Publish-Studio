import { types, needsReview } from '../shared/publish.js'
import { buildVideoLinkOption } from '../engine/rules.mjs'
import { checkNative, check } from './options.mjs'
const origin = 'https://creator.douyin.com'
const here = (page) => new URL(page.url()).origin === origin
// Within a labeled setting use only exact, unique choices, then read the actual checked state.
export async function permissions(page, dy, verify = false) {
  if (!here(page)) throw Error('创作者页面已跳转')
  for (const [headings, want] of [
    [['保存权限', '允许保存'], dy.download],
    [['谁可以看', '谁可以看这个作品', '可见范围', '观看权限'], dy.visibility],
  ]) {
    if (!want || want === '平台默认') continue
    const result = await page.waitForFunction(
      ({ headings, want, verify }) => {
        const text = (e) => e.innerText?.replace(/\s/g, '').replace(/[：:？?]$/, '')
        const shown = (e) => e.getClientRects().length > 0
        const names = [...document.querySelectorAll('span,p,div,h3,h4,label,legend')].filter(
          (e) => shown(e) && headings.includes(text(e))
        )
        for (const title of names) {
          let parent = title.parentElement
          for (
            let level = 0;
            parent && level < 6 && parent !== document.body;
            level++, parent = parent.parentElement
          ) {
            const options = [...parent.querySelectorAll('label,[role=radio]')].filter(
              (e) => shown(e) && !e.closest('label [role=radio]')
            )
            const matches = options.filter((el) => text(el) === want)
            if (matches.length !== 1 || options.length > 6) continue
            const el = matches[0],
              radio = el.querySelector('input[type=radio],input[type=checkbox]') || el
            if (
              radio.checked ||
              radio.getAttribute('aria-checked') === 'true' ||
              el.getAttribute('aria-checked') === 'true'
            )
              return 'ok'
            if (!verify && !radio.disabled) {
              el.click()
              return 'clicked'
            }
          }
        }
        return false
      },
      { timeout: 8000, polling: 250 },
      { headings, want, verify }
    )
    if ((await result.jsonValue()) === 'clicked')
      await permissions(page, headings[0] === '保存权限' ? { download: want } : { visibility: want }, true)
  }
}
export async function selectTab(page, kind) {
  if (!here(page) || !Object.hasOwn(types, kind)) return false
  if (kind === 'video') return true
  const title = '发布' + types[kind]
  const match = await page
    .waitForFunction(
      (label) => {
        const choices = [...document.querySelectorAll('[role=tab],button,a,span,div,li')].filter(
          (el) =>
            el.getClientRects().length &&
            el.innerText?.trim() === label &&
            !el.closest('aside,[role=tooltip],[role=menuitem],[role=menu]')
        )
        const nodes = choices.filter((el) => !choices.some((other) => el !== other && el.contains(other)))
        if (nodes.length !== 1) return false
        nodes[0].click()
        return true
      },
      { timeout: 6000 },
      title
    )
    .catch(() => null)
  if (!match) return false
  const selected = await page
    .waitForFunction(
      (label) => {
        const titles = [...document.querySelectorAll('[role=tab],button,a,span,div,li')].filter(
          (el) => el.getClientRects().length && el.innerText?.trim() === label
        )
        return titles.some(
          (el) =>
            el.getAttribute('aria-selected') === 'true' ||
            el.getAttribute('data-state') === 'active' ||
            /(?:^|[-_ ])(?:active|selected|checked)(?:$|[-_ ])/i.test(el.className)
        )
      },
      { timeout: 5000 },
      title
    )
    .catch(() => null)
  return !!selected && here(page)
}
export function dyPayload(t, horizontal, dir) {
  const dy = t.dy || { statement: t.ai ? 'ai_generated' : 'none', download: '不允许', visibility: '平台默认' }
  if (dy.nativeAt) checkNative(dy.nativeAt)
  let publishOptions = {}
  if (dy.product) {
    const product = buildVideoLinkOption('抖音', 'product', dy.product, { shortTitle: dy.shortTitle })
    check(product.ok && product.value.enabled, '商品信息不完整')
    publishOptions.link = product.value
  }
  return {
    manualFinish: needsReview('video', dy),
    scheduleDirectory: dir,
    partition: t.account,
    nativeScheduleAt: dy.nativeAt || 0,
    applyPermissions: (page, verify) => permissions(page, dy, verify),
    publishOptions,
    metadata: {
      creativeStatement: dy.statement,
      collection: dy.collection || '',
      horizontalCoverPath: horizontal?.path || '',
    },
  }
}
// A switched tab may keep hidden editors in the DOM. Refuse ambiguous controls. Never submit here.
async function mediaInput(page, kind, paths) {
  const h = await page
    .waitForFunction(
      ({ kind, count }) => {
        const candidates = [...document.querySelectorAll('input[type=file]')].filter((el) => {
          if (el.disabled || el.webkitdirectory || (count > 1 && !el.multiple)) return false
          const accept = (el.accept || '').toLowerCase()
          if (!(kind === 'photo' ? /image|\.png|\.jpe?g/ : /video|\.mp4|\.mov/).test(accept)) return false
          for (let p = el.parentElement; p && p !== document.body; p = p.parentElement)
            if (
              p.hidden ||
              p.getAttribute('aria-hidden') === 'true' ||
              getComputedStyle(p).display === 'none'
            )
              return false
          return true
        })
        return candidates.length === 1 ? candidates[0] : false
      },
      { timeout: 6500 },
      { kind, count: paths.length }
    )
    .catch(() => null)
  if (!h || !here(page)) return false
  await h.asElement().uploadFile(...paths)
  return true
}
async function fillIfEmpty(page, selector, text) {
  if (!text) return true
  const ok = await page
    .waitForFunction(
      (sel) => {
        const fields = [...document.querySelectorAll(sel)].filter(
          (e) => e.getClientRects().length && !e.disabled && !e.readOnly
        )
        if (fields.length !== 1) return false
        const f = fields[0]
        return (f.value ?? f.innerText ?? '').trim() ? false : f
      },
      { timeout: 4000 },
      selector
    )
    .catch(() => null)
  if (!ok || !here(page)) return false
  const field = ok.asElement()
  await field.focus()
  await page.keyboard.sendCharacter(text)
  return field
    .evaluate((el, s) => (el.value ?? el.innerText ?? '').trim() === s.trim(), text)
    .catch(() => false)
}
export async function stagePost(page, t, assets) {
  const review = (message) => ({ state: 'review', message })
  const name = types[t.kind]
  await page.bringToFront()
  if (!(await selectTab(page, t.kind)))
    return review('未能确认「发布' + name + '」页签，未上传。请核对账号和权限，按任务详情手动填写。')
  if (
    t.kind !== 'article' &&
    !(await mediaInput(
      page,
      t.kind,
      assets.map((a) => a.path)
    ))
  )
    return review('未识别唯一的' + name + '上传框，未上传。请从任务详情下载素材后在抖音继续。')
  const a = await fillIfEmpty(page, 'input[placeholder*="标题"],textarea[placeholder*="标题"]', t.title)
  const desc = [
    t.description,
    t.tags
      ? t.tags
          .split(' ')
          .map((x) => '#' + x)
          .join(' ')
      : '',
  ]
    .filter(Boolean)
    .join('\n')
  if (t.kind === 'article' && t.summary)
    await fillIfEmpty(page, 'textarea[placeholder*="摘要"],input[placeholder*="摘要"]', t.summary)
  const b = await fillIfEmpty(
    page,
    '[contenteditable=true][data-placeholder*="描述"], [contenteditable=true][data-placeholder*="正文"], .zone-container [contenteditable=true], .ProseMirror[contenteditable=true], textarea[placeholder*="描述"]',
    desc
  )
  return review(
    (t.kind === 'article' ? '已打开文章编辑页' : '已选择' + name + '素材') +
      '。' +
      (a && b ? '已填标题和正文。' : '请对照任务补填标题或正文。') +
      (t.kind === 'article'
        ? '摘要、配图、封面和声明需在抖音核对补齐后手动发布。'
        : '封面、声明及其余选项需在抖音核对后手动发布。')
  )
}
