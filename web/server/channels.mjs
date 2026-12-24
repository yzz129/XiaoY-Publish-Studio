import { creatorUrl, requiresManual, supports, typeLabel } from '../shared/channels.js'
import { buildVideoLinkOption } from '../engine/rules.mjs'
import { check } from './options.mjs'
const origin = (p, pt, kind) => new URL(p.url()).origin === new URL(creatorUrl(pt, kind)).origin
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// Select only labeled, unambiguous controls. A missing choice never falls back to a positional click.
export async function setCopyright(page, o, verifyOnly = false) {
  if (!o.copyright || !origin(page, '哔哩哔哩', 'video')) return false
  const read = async (click) =>
    page.evaluate(
      ({ name, click }) => {
        const items = Array.from(
          document.querySelectorAll('label,[role=radio],.copyright-item,.copyright-type-item')
        ).filter((el) => el.getClientRects().length && el.innerText.trim() === name)
        if (items.length !== 1) return false
        const el = items[0],
          control = el.querySelector('input[type=radio]') || el
        if (
          control.checked ||
          control.getAttribute('aria-checked') === 'true' ||
          el.classList.contains('active')
        )
          return true
        if (click && !control.disabled) el.click()
        return false
      },
      { name: o.copyright, click }
    )
  if (verifyOnly) {
    if (!(await read(false))) return false
    if (o.copyright !== '转载') return true
    return page.evaluate((source) => {
      const fields = [
        ...document.querySelectorAll(
          'input[placeholder*="转载来源"],input[placeholder*="视频来源"],textarea[placeholder*="转载来源"]'
        ),
      ].filter((e) => e.getClientRects().length)
      return !!source && fields.length === 1 && fields[0].value.trim() === source
    }, o.source)
  }
  if (!(await read(true))) {
    await pause(350)
    if (!(await read(false))) return false
  }
  if (o.copyright !== '转载') return true
  return fill(
    page,
    'input[placeholder*="转载来源"],input[placeholder*="视频来源"],textarea[placeholder*="转载来源"]',
    o.source
  )
}
export function videoOptions(task) {
  const { pt } = task
  const o = task.channel || { category: task.category, statement: task.ai ? 'ai_generated' : 'none' }
  const result = {
    manualFinish: !task.direct && requiresManual(pt, 'video', o),
    category: o.category || task.category || '',
    publishOptions: {},
    metadata: {
      creativeStatement: o.statement || 'none',
      collection: pt === '小红书' ? o.collection || '' : '',
      noDownload: pt === '快手' && o.noDownload === true,
    },
  }
  if (pt === '哔哩哔哩') {
    result.checkCopyright = (page) => setCopyright(page, o)
    result.verifySubmission = async (page) => {
      if (!o.category || !(await setCopyright(page, o, true))) return false
      return page.evaluate((name) => {
        const controls = Array.from(document.querySelectorAll('.video-human-type .select-container')).filter(
          (el) => el.getClientRects().length
        )
        if (controls.length !== 1) return false
        const box = controls[0]
        const input = box.querySelector('input')
        const selected = (input?.value || box.innerText).trim()
        return selected === name
      }, o.category)
    }
  }
  if (pt === '快手' && o.product) {
    const item = buildVideoLinkOption('快手', 'product', o.product)
    check(item.ok && item.value?.enabled, '请检查快手货架商品名称')
    result.publishOptions.link = item.value
  }
  return result
}
// A visibility preference always keeps the job in review. Only operate on an
// unambiguous, labelled group in an editor, and report the observed state.
export async function prepareVisibility(page, t) {
  const setting = t.channel?.visibility
  if (!setting || !['小红书', '快手'].includes(t.pt)) return ''
  const fallback = ' 请手动设置可见范围为「' + setting + '」。'
  if (!origin(page, t.pt, t.kind)) return fallback
  const inspect = (click) =>
    page.evaluate(
      ({ setting, click, expected }) => {
        if (location.origin !== expected || !location.pathname.includes('publish')) return false
        const visible = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'
        const choices = Array.from(document.querySelectorAll('label,[role=radio]')).filter((el) => {
          if (!visible(el) || el.innerText.trim() !== setting) return false
          const group = el.closest(
            'fieldset,[role=radiogroup],[class*=visibility],[class*=privacy],[class*=permission]'
          )
          if (
            !group ||
            !/(可见范围|谁可以看|笔记可见|作品可见|谁能看|权限设置)/.test(
              [group.getAttribute('aria-label'), group.innerText].join(' ')
            )
          )
            return false
          return !!el.querySelector('input[type=radio]') || el.getAttribute('role') === 'radio'
        })
        if (choices.length !== 1) return false
        const el = choices[0]
        const input = el.querySelector('input[type=radio]') || el
        if (input.checked || input.getAttribute('aria-checked') === 'true') return true
        if (click && !input.disabled && input.getAttribute('aria-disabled') !== 'true') el.click()
        return false
      },
      { setting, click, expected: new URL(creatorUrl(t.pt, t.kind)).origin }
    )
  try {
    if (!(await inspect(true))) await pause(300)
    if (await inspect(false)) return ' 已选「' + setting + '」，请在提交前复核可见范围。'
  } catch {}
  return fallback
}
const tabLabels = {
  小红书: {
    photo: ['上传图文', '发布图文', '图文笔记'],
    article: ['写长文', '创作长文', '发布长文', '长文'],
  },
  哔哩哔哩: { photo: ['发布动态', '发动态'], article: ['专栏投稿', '发布专栏', '写专栏'] },
  快手: { photo: ['发布图文', '图文发布', '上传图文', '发布图片'] },
}
export async function openEditor(page, pt, kind, background = false) {
  check(supports(pt, kind), '平台不支持此类型')
  const url = creatorUrl(pt, kind)
  if (page.url() !== url) await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 })
  if (!background) await page.bringToFront()
  if (!origin(page, pt, kind)) return false
  if (kind === 'video') return true
  const labels = tabLabels[pt]?.[kind] || []
  const tab = await page
    .waitForFunction(
      (names) => {
        const visible = (e) => e.getClientRects().length && names.includes(e.innerText?.trim())
        const elems = [...document.querySelectorAll('[role="tab"],button,a,span,li,div')].filter(visible)
        const deepest = elems.filter((el) => !elems.some((child) => child !== el && el.contains(child)))
        if (deepest.length !== 1) return false
        const node = deepest[0].closest('[role=tab],li,[class*="tab"],[class*="Tab"]')
        if (!node || !visible(node)) return false
        const active =
          node.getAttribute('aria-selected') === 'true' ||
          /(?:^|[-_ ])(?:active|selected|checked)(?:$|[-_ ])/i.test(node.className)
        if (!active) node.click()
        return true
      },
      { timeout: 3200 },
      labels
    )
    .catch(() => null)
  if (tab) await pause(600)
  if (!origin(page, pt, kind)) return false
  // Never fill an unrelated home/feed editor, even when a different editor happens to be visible.
  if (pt === '哔哩哔哩') return kind === 'article' && new URL(page.url()).pathname.includes('/upload/text/')
  if (pt === '小红书' && kind === 'photo' && new URL(page.url()).searchParams.get('target') === 'image')
    return true
  return page
    .evaluate(
      (names) =>
        [
          ...document.querySelectorAll(
            '[aria-selected=true],[data-state=active],.active,[class*=active],[class*=selected]'
          ),
        ].some((e) => e.getClientRects().length && names.includes(e.innerText?.trim())),
      labels
    )
    .catch(() => false)
}
async function fill(page, selector, text) {
  if (!text) return true
  const field = await page
    .waitForFunction(
      (s) => {
        const els = [...document.querySelectorAll(s)].filter(
          (e) => e.getClientRects().length && !e.readOnly && !e.disabled
        )
        if (els.length !== 1) return false
        return (els[0].value ?? els[0].innerText ?? '').trim() ? false : els[0]
      },
      { timeout: 3500 },
      selector
    )
    .catch(() => null)
  if (!field) return false
  await field.asElement().focus()
  await page.keyboard.sendCharacter(text)
  return field
    .evaluate((el, v) => (el.value ?? el.innerText ?? '').trim() === v.trim(), text)
    .catch(() => false)
}
export async function stageOther(page, t, images) {
  const review = (message) => ({ state: 'review', message })
  const name = typeLabel(t.pt, t.kind)
  if (!(await openEditor(page, t.pt, t.kind)))
    return review('已打开平台入口，未自动填入内容。请确认账号和「' + name + '」权限，按任务详情手动发布。')
  if (t.kind === 'photo') {
    const field = await page
      .waitForFunction(
        (n) => {
          const inputs = Array.from(document.querySelectorAll('input[type=file]')).filter((el) => {
            if (
              el.disabled ||
              el.webkitdirectory ||
              (n > 1 && !el.multiple) ||
              !/image|\.jpg|\.png/i.test(el.accept) ||
              /video/i.test(el.accept)
            )
              return false
            for (let a = el.parentElement; a && a !== document.body; a = a.parentElement)
              if (
                a.hidden ||
                a.getAttribute('aria-hidden') === 'true' ||
                getComputedStyle(a).display === 'none'
              )
                return false
            return true
          })
          return inputs.length === 1 ? inputs[0] : false
        },
        { timeout: 5000 },
        images.length
      )
      .catch(() => null)
    if (!field || !origin(page, t.pt, t.kind))
      return review('未识别到唯一的图片上传框，未自动上传，请在平台选择图片并核对顺序。')
    await field.asElement().uploadFile(...images.map((a) => a.path))
  }
  if (!origin(page, t.pt, t.kind)) return review('平台已跳转，请核对素材和登录状态')
  const title = await fill(page, 'input[placeholder*="标题"],textarea[placeholder*="标题"]', t.title)
  const linked = [
    t.description,
    t.tags
      ?.split(' ')
      .filter(Boolean)
      .map((v) => '#' + v)
      .join(' '),
  ]
    .filter(Boolean)
    .join('\n')
  const body =
    origin(page, t.pt, t.kind) &&
    (await fill(
      page,
      '[contenteditable=true][data-placeholder*="正文"],[contenteditable=true].ProseMirror,[contenteditable=true].ql-editor,textarea[placeholder*="正文"],textarea[placeholder*="描述"]',
      linked
    ))
  const visibilityNote = await prepareVisibility(page, t)
  return review(
    '已进入' +
      name +
      '。' +
      (title && body ? '已填写标题和正文。' : '请对照任务补齐文案。') +
      '请在平台核对图片、话题、声明及其他选项后手动提交。' +
      visibilityNote
  )
}
