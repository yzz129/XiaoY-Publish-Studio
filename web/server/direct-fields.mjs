import { setTimeout as wait } from 'node:timers/promises'
import { basename } from 'node:path'
import { channels, creatorUrl } from '../shared/channels.js'
import { visibilityControl } from './xhs.mjs'
import { check } from './options.mjs'

export const dynamic = (t) => t.pt === '哔哩哔哩' && t.kind === 'photo'
export const publisher =
  '.bili-dyn-publisher, .bili-dyn-publishing, .bili-dyn-publisher__container, .dynamic-publish, .publish-panel, .bili-dyn-publisher__inner'
export const scopeFor = (t) => (dynamic(t) ? publisher : '')
export function editorURL(page, t) {
  const url = new URL(page.url())
  if (
    url.origin !== new URL(creatorUrl(t.pt, t.kind)).origin ||
    /(?:^|[?&])(?:noteId|id|aid|bvid|editId|itemId|articleId|draftId)=/i.test(url.search)
  )
    return false
  const path = url.pathname
  if (t.pt === '抖音') return /^\/creator-micro\/content\/(?:post|publish|upload)(?:\/|$)/.test(path)
  if (t.pt === '小红书') return /^\/publish\/(?:publish|article|long-article)(?:\/|$)/.test(path)
  if (t.pt === '快手') return /^\/article\/publish(?:\/|$)/.test(path)
  return dynamic(t) ? path === '/' : /^\/platform\/upload\/(?:text|article|video)\//.test(path)
}
export async function ensureEditor(page, t) {
  check(editorURL(page, t), '未进入对应的新建作品页')
  const issue = await page.evaluate((scope) => {
    const visible = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'
    const root = scope ? [...document.querySelectorAll(scope)].filter(visible)[0] : document.body
    if (!root) return '未识别到动态编辑器'
    if (
      [
        ...document.querySelectorAll(
          'iframe[src*="captcha"],[class*="captcha"],[role=dialog],.d-modal,.semi-modal,.ant-modal,.bcc-dialog'
        ),
      ].some(
        (e) =>
          visible(e) &&
          !(
            e.matches('[role=dialog][class*=recharge_root]') &&
            !e.innerText.trim() &&
            !e.querySelector('button,input,iframe')
          )
      )
    )
      return '平台弹窗或验证未完成'
    const s = root.innerText
    if (/请先登录|扫码登录|安全验证|滑动验证|拖动滑块|账号异常|操作过于频繁|没有发布权限/.test(s))
      return '需验证登录或发布权限'
    if (
      /上传失败|转码失败|处理失败|文件格式不支持|上传出错|图片加载失败|发布失败|字数超限|超出字数限制/.test(s)
    )
      return '素材处理或表单校验失败'
    return ''
  }, scopeFor(t))
  check(!issue, issue)
}

const selectors = {
  title:
    'input[placeholder*="标题"],textarea[placeholder*="标题"],[contenteditable=true][data-placeholder*="标题"],[contenteditable=true][aria-label*="标题"],.title-input input,.title-input textarea,.title-container input,.title-container textarea',
  summary:
    'input[placeholder*="摘要"],textarea[placeholder*="摘要"],[contenteditable=true][data-placeholder*="摘要"]',
  source:
    'input[placeholder*="转载来源"],textarea[placeholder*="转载来源"],input[placeholder*="原文链接"],input[placeholder*="原作者"]',
  body: 'textarea[placeholder*="正文"],textarea[placeholder*="描述"],textarea[placeholder*="内容"],textarea[placeholder*="动态"],[contenteditable=true][data-placeholder*="正文"],[contenteditable=true][data-placeholder*="描述"],.ProseMirror[contenteditable=true],.ql-editor[contenteditable=true],.zone-container [contenteditable=true],.public-DraftEditor-content[contenteditable=true],.editor [contenteditable=true],.editor-area[contenteditable=true],.syl-editor[contenteditable=true],.ck-editor__editable[contenteditable=true],.editor-content[contenteditable=true],.article-content[contenteditable=true]',
  dynamic: '[contenteditable=true],textarea:not([placeholder*="搜索"]):not([placeholder*="评论"])',
}
const labels = { title: '标题', summary: '摘要', source: '转载来源', body: '正文', dynamic: '动态正文' }
const normalize = (s) =>
  String(s || '')
    .normalize('NFC')
    .replace(/[\u200b\ufeff\r]/g, '')
    .replace(/\n+/g, '\n')
    .trim()
export async function field(page, t, key, text, verify = false) {
  check(editorURL(page, t), '编辑页面已切换')
  const selector =
    selectors[key] +
    (t.pt === '快手' && key === 'body' ? ',#work-description-edit' : '') +
    (t.pt === '抖音' && key === 'body' ? ',.zone-container.editor-kit-container[contenteditable=true]' : '') +
    (t.pt === '小红书' && key === 'title'
      ? ',.publish-page-content-base .edit-container .d-input input.d-text'
      : '')
  const h = await page
    .waitForFunction(
      ({ selector, scope, exclude }) => {
        const found = [...document.querySelectorAll(selector)].filter(
          (el) =>
            el.getClientRects().length &&
            getComputedStyle(el).visibility !== 'hidden' &&
            !el.disabled &&
            !el.readOnly &&
            (!scope || el.closest(scope)) &&
            (!exclude || !el.matches(exclude)) &&
            !el.closest(
              '[aria-hidden=true],[class*="comment-reply"],[class*="preview"],[class*="search-box"]'
            )
        )
        return found.length === 1 && found[0]
      },
      { timeout: verify ? 1400 : 5800, polling: 180 },
      {
        selector,
        scope: scopeFor(t),
        exclude: key === 'body' ? selectors.title + ',' + selectors.summary : '',
      }
    )
    .catch(() => null)
  check(h, '无法唯一定位' + labels[key])
  try {
    const read = async () =>
      normalize(await h.evaluate((el) => (el.isConnected ? (el.value ?? el.innerText) : null)))
    const expected = normalize(text)
    const initial = await read()
    if (!verify && !initial && expected) {
      await h.asElement().focus()
      check(await h.evaluate((e) => e.isConnected && document.activeElement === e), '未能聚焦' + labels[key])
      await page.keyboard.sendCharacter(text)
    }
    check((await read()) === expected, labels[key] + '与本次任务不一致，请检查平台草稿')
  } finally {
    await h.dispose()
  }
}

export async function media(page, t, files, kind) {
  if (!files.length) return
  const video = kind === 'panorama'
  const cover = kind === 'cover'
  const scope = scopeFor(t)
  await ensureEditor(page, t)
  const args = { video, cover, scope, n: files.length, dyPhoto: t.pt === '抖音' && kind === 'photo' }
  const input = await page
    .waitForFunction(
      ({ video, cover, scope, n, dyPhoto }) => {
        const found = [...document.querySelectorAll('input[type=file]')].filter((el) => {
          if (el.disabled || el.webkitdirectory || (n > 1 && !el.multiple) || (scope && !el.closest(scope)))
            return false
          const photoArea = dyPhoto && !el.accept && el.multiple && el.closest('[class*=container-drag]')
          const typedPhoto =
            photoArea &&
            photoArea.getClientRects().length &&
            photoArea.innerText.includes('上传图文') &&
            photoArea.innerText.includes('图片')
          if (
            !typedPhoto &&
            (video
              ? !/video|\.mp4|\.mov/i.test(el.accept)
              : !/image|\.jpg|\.jpeg|\.png|\.webp/i.test(el.accept) || /video/i.test(el.accept))
          )
            return false
          const isCover = !!el.closest('[class*="cover" i],[aria-label*="封面"]')
          if (isCover !== cover || el.closest('[class*=avatar i],[class*=comment i]')) return false
          for (let p = el.parentElement; p && p !== document.body; p = p.parentElement)
            if (
              p.hidden ||
              p.getAttribute('aria-hidden') === 'true' ||
              (getComputedStyle(p).display === 'none' && !p.matches('input+div,[class*="upload-input"]'))
            )
              return false
          return true
        })
        return found.length === 1 && found[0]
      },
      { timeout: 8500, polling: 240 },
      args
    )
    .catch(() => null)
  check(input, cover ? '未找到唯一的封面上传框' : '未找到唯一的素材上传框，请检查类型及图片数量')
  const names = files.map((f) => basename(f.path))
  const paths = files.map((f) => f.path)
  try {
    check(editorURL(page, t), '上传前页面已改变')
    check(await input.evaluate((el) => !el.files?.length), '平台有未清空的素材')
    // Retain the browser's FileList at change time: some editors replace their input immediately.
    await input.evaluate((el) => {
      el.addEventListener(
        'change',
        () => {
          el.__xySelectedFiles = Array.from(el.files, (f) => f.name)
        },
        { once: true, capture: true }
      )
    })
    await input.asElement().uploadFile(...paths)
    const actual = await input.evaluate((el) => el.__xySelectedFiles || Array.from(el.files, (f) => f.name))
    check(JSON.stringify(actual) === JSON.stringify(names), '未核实素材数量或顺序')
  } finally {
    await input.dispose()
  }
  await wait(400)
  await uploaded(page, t, kind, names, video ? 30 * 60 * 1000 : t.privateTest ? 18000 : 90000)
}
export async function uploaded(page, t, kind, names, timeout = 2200) {
  if (!names.length) return
  const ok = await page
    .waitForFunction(
      ({ scope, kind, names, dyCard, dyPhoto }) => {
        const visible = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'
        const root = scope ? [...document.querySelectorAll(scope)].find(visible) : document.body
        if (!root) return false
        if (
          /上传失败|转码失败|处理失败|格式不支持|安全验证|滑动验证/.test(
            root.innerText.replace(/图片格式不支持\s*gif\s*格式/gi, '')
          )
        )
          return 'error'
        if (
          /上传中|正在上传|转码中|处理中|加载中|正在转码/.test(root.innerText) ||
          [...root.querySelectorAll('[role=progressbar]')].some(
            (e) => visible(e) && e.getAttribute('aria-valuenow') !== '100'
          )
        )
          return false
        if (kind === 'panorama')
          return (
            /重新上传|上传完成|上传成功|更换视频/.test(root.innerText) &&
            (root.innerText.includes(names[0]) ||
              [...root.querySelectorAll('video')].some((v) => visible(v) && v.readyState >= 1))
          )
        if (dyPhoto) {
          const cards = [...root.querySelectorAll('[class^=img-] > img')].filter(
            (el) =>
              visible(el) &&
              !el.closest('[class*=phone-screen],[class*=carousel],[class*=avatar],[class*=preview]')
          )
          if (cards.length || dyCard)
            return (
              cards.length === names.length &&
              cards.every(
                (card, i) =>
                  card.complete &&
                  card.naturalWidth &&
                  card.naturalHeight &&
                  (!card.dataset.filename || card.dataset.filename === names[i]) &&
                  (!dyCard || (card.naturalWidth === 900 && card.naturalHeight === 1200))
              ) &&
              !!root.querySelector('input[placeholder*=标题]')
            )
        }
        const region =
          kind === 'cover'
            ? '[class*=cover i]'
            : kind === 'article'
              ? '[contenteditable=true]'
              : '[class*="upload" i],[class*="image" i],[class*="picture" i],[class*="photo" i],[class*="img-list" i],[class*="pic-list" i],[class*="media-list" i],[class*="pic-item" i],[class*="sortable" i],[class*="draggable" i]'
        const previews = [...root.querySelectorAll('img,[style*="background-image"]')].filter((el) => {
          if (
            !visible(el) ||
            !el.closest(region) ||
            el.closest(
              '[class*=avatar i],[class*=icon i],[class*=recommend i],[class*=example i],[class*=phone-preview i],[class*=emoji i]'
            ) ||
            (kind !== 'cover' && el.closest('[class*=cover i]'))
          )
            return false
          if (el.tagName === 'IMG' && (!el.complete || !el.naturalWidth)) return false
          const box = el.getBoundingClientRect()
          return box.width >= 32 && box.height >= 32
        })
        const exactCard =
          kind === 'photo' &&
          names.length === 1 &&
          previews.filter((e) => e.tagName === 'IMG' && e.currentSrc && e.naturalWidth && e.naturalHeight)
        if (previews.length !== names.length) {
          if (
            !exactCard ||
            !exactCard.length ||
            !previews.every((el) => el.tagName === 'IMG' && el.currentSrc === exactCard[0].currentSrc)
          )
            return false
          previews.splice(1)
        }
        return previews.every((e, i) => {
          const name =
            e.getAttribute('data-filename') || e.closest('[data-file-name]')?.getAttribute('data-file-name')
          return !name || name === names[i]
        })
      },
      { timeout: t.privateTest ? Math.max(timeout, 6500) : timeout, polling: 250 },
      {
        scope: scopeFor(t),
        kind,
        names,
        dyCard: !!t.privateTest && t.pt === '抖音' && kind === 'photo' && names.length === 1,
        dyPhoto: t.pt === '抖音' && kind === 'photo',
      }
    )
    .catch(() => null)
  check(
    ok && (await ok.jsonValue()) === true,
    kind === 'cover' ? '未核实封面预览' : '素材未上传完成或预览与任务不符'
  )
}

// Resolve a control only by its labeled setting. Never select a matching option in an unrelated menu.
async function choose(page, t, name, desired, verify) {
  const groups = {
    声明: [
      '创作声明',
      '内容类型声明',
      '作者声明',
      '作品声明',
      '自主声明',
      '添加内容类型声明',
      '声明',
      '添加作品声明',
      '添加自主声明',
      '请选择自主声明',
    ],
    分区: ['投稿分区', '分区', '分类', '文章分类', '专栏分类'],
    稿件类型: ['稿件类型', '类型', '版权', '创作类型', '来源'],
    合集: ['合集', '笔记合集', '添加合集', '选择合集', '加入合集'],
  }
  const scope = scopeFor(t)
  const run = async (action) =>
    page.evaluate(
      ({ scope, labels, want, action }) => {
        const clean = (s) => String(s || '').replace(/[\s：:*]/g, '')
        const visible = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'
        const all = (root, s) => [...root.querySelectorAll(s)].filter(visible)
        const root = scope ? all(document, scope)[0] : document.body
        if (!root) return false
        const matches = (e) => clean(e.innerText || e.getAttribute('aria-label')) === clean(want)
        const labelled = (s) => labels.includes(clean(s))
        if (action === 'pick') {
          const options = all(
            document,
            '[role=option],.d-option,.d-select-option,.d-options-wrapper .d-option-name,.d-dropdown-item,.semi-select-option,.ant-select-item-option,.bcc-select-option,.bcc-select-list-wrap li.bcc-option,.select-list-item,[role=menuitem],.el-select-dropdown__item'
          ).filter((e) => matches(e) && !e.closest('[aria-disabled=true],.disabled'))
          const items = options.filter((e) => !options.some((c) => e !== c && e.contains(c)))
          if (items.length === 1) {
            items[0].click()
            return 'changed'
          }
          return false
        }
        const roots = new Set()
        const selectors =
          'select,[role=combobox],.d-select,.semi-select,.ant-select,.bcc-select,.el-select,.select-container,[role=radio],label,input[type=radio],[role=checkbox]'
        for (const e of all(
          root,
          'fieldset,[role=group],[role=radiogroup],select,[role=combobox],.d-select,.semi-select,.ant-select,.bcc-select,.el-select,.select-container'
        )) {
          if (labelled(e.getAttribute('aria-label')) || labelled(e.labels?.[0]?.innerText)) roots.add(e)
        }
        for (const label of all(root, 'b,span,div,p,label,h3,h4,legend').filter((e) =>
          labelled(e.innerText)
        )) {
          for (let p = label.parentElement, i = 0; p && p !== root && i < 4; p = p.parentElement, i++) {
            if (all(p, selectors).length) {
              roots.add(p)
              break
            }
          }
        }
        const marked = all(root, '[data-xy-selection]').filter((e) => e.dataset.xySelection === labels[0])
        if (marked.length === 1) roots.add(marked[0])
        for (const el of all(
          root,
          '.d-select-placeholder,.semi-select-placeholder,.ant-select-selection-placeholder'
        )) {
          const group = el.closest('.d-select,.semi-select,.ant-select')
          if (group && labelled(el.innerText)) roots.add(group)
        }
        const list = [...roots].filter((e) => ![...roots].some((x) => e !== x && e.contains(x)))
        if (list.length !== 1) return false
        const g = list[0]
        const radios = all(g, 'label,[role=radio],[role=checkbox]').filter(
          (e) => matches(e) && !e.closest('label [role=radio]')
        )
        if (radios.length === 1) {
          const r = radios[0],
            input = r.querySelector('input') || r
          if (
            input.checked ||
            input.getAttribute('aria-checked') === 'true' ||
            r.getAttribute('aria-checked') === 'true'
          )
            return 'ok'
          if (action !== 'set' || input.disabled || r.getAttribute('aria-disabled') === 'true') return false
          r.click()
          return 'changed'
        }
        const drop =
          'select,[role=combobox],.semi-select,.ant-select,.d-select,.bcc-select,.select-container,.el-select'
        const controls = g.matches(drop) ? [g] : all(g, drop).filter((e) => !e.parentElement.closest(drop))
        if (controls.length !== 1) return false
        const c = controls[0]
        const value =
          c.selectedOptions?.[0]?.text ||
          c.querySelector('input')?.value ||
          c.querySelector('.d-select-description,.ant-select-selection-item,.semi-select-selection-text')
            ?.innerText ||
          c.value ||
          c.innerText
        if (clean(value) === clean(want)) return 'ok'
        if (action !== 'set' || c.disabled || c.getAttribute('aria-disabled') === 'true') return false
        if (c.tagName === 'SELECT') {
          const choices = Array.from(c.options).filter((o) => !o.disabled && clean(o.text) === clean(want))
          if (choices.length !== 1) return false
          c.value = choices[0].value
          for (const k of ['input', 'change']) c.dispatchEvent(new Event(k, { bubbles: true }))
          return 'changed'
        }
        c.dataset.xySelection = labels[0]
        c.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
        c.click()
        return 'opened'
      },
      { scope, labels: groups[name], want: desired, action }
    )
  let result = await run(verify ? 'read' : 'set')
  if (result === 'opened') {
    await wait(320)
    result = await run('pick')
  }
  if (result === 'changed') {
    await wait(350)
    result = await run('read')
  }
  check(result === 'ok', '未核实' + name + '「' + desired + '」')
}

export async function settings(page, t, verify = false) {
  const o = t.dy || t.channel
  check(editorURL(page, t), '编辑器已跳转')
  if (o.visibility && o.visibility !== '平台默认') {
    const scope = scopeFor(t)
    let status = await visibilityControl(page, o.visibility, verify ? 'read' : 'set', scope)
    if (status === 'opened') {
      await wait(330)
      status = await visibilityControl(page, o.visibility, 'pick', scope)
    }
    if (status === 'changed') {
      await wait(300)
      status = await visibilityControl(page, o.visibility, 'read', scope)
    }
    check(status === 'ok', '未核实可见范围「' + o.visibility + '」')
  }
  if (t.kind === 'video') return
  if (o.copyright) {
    await choose(page, t, '稿件类型', o.copyright, verify)
    if (o.copyright === '转载') await field(page, t, 'source', o.source, verify)
  }
  if (o.category) await choose(page, t, '分区', o.category, verify)
  if (o.collection) await choose(page, t, '合集', o.collection, verify)
  const statement = channels[t.pt].statements[o.statement || 'none']
  if (t.pt === '抖音' && (await douyinStatement(page, statement, verify))) return
  if (o.statement && o.statement !== 'none') await choose(page, t, '声明', statement, verify)
}

// Douyin also uses a dedicated choice dialog, shared by the different kinds
// of post. Confirm only the selected radio in the declaration dialog.
async function douyinStatement(page, wanted, verify) {
  const read = (click) =>
    page.evaluate(
      ({ wanted, click }) => {
        const clean = (s) => String(s || '').replace(/\s/g, '')
        const candidates = [
          ...document.querySelectorAll('[class*="selectText-"],[class*="statement" i] .semi-select'),
        ].filter((el) => {
          if (!el.getClientRects().length) return false
          const text = clean(el.innerText)
          return /^(添加|请选择)?自主声明$/.test(text) || text === clean(wanted)
        })
        if (!candidates.length) return 'missing'
        if (candidates.length !== 1) return 'ambiguous'
        const el = candidates[0]
        if (clean(el.innerText) === clean(wanted)) return 'ok'
        if (!click) return 'changed'
        el.click()
        return 'opened'
      },
      { wanted, click }
    )
  const status = await read(!verify)
  if (status === 'missing') return false
  if (status === 'ok') return true
  check(status === 'opened', '未核实抖音自主声明')
  const selected = await page
    .waitForFunction(
      (label) => {
        const dialogs = [...document.querySelectorAll('.semi-modal')].filter(
          (e) => e.getClientRects().length && e.innerText.includes('声明')
        )
        if (dialogs.length !== 1) return false
        const items = [...dialogs[0].querySelectorAll('label.semi-radio .semi-radio-addon')].filter(
          (e) => e.getClientRects().length && e.innerText.replace(/\s/g, '') === label.replace(/\s/g, '')
        )
        if (items.length !== 1) return false
        const option = items[0].closest('label')
        if (option.querySelector('input:disabled')) return false
        option.click()
        return option
      },
      { timeout: 4000 },
      wanted
    )
    .catch(() => null)
  check(selected, '未找到抖音声明选项')
  try {
    await wait(300)
    const done = await selected.evaluate((el) => {
      if (!el.isConnected || !el.querySelector('input[type=radio]:checked,[aria-checked=true]')) return false
      const dialog = el.closest('.semi-modal')
      const ok = [...dialog.querySelectorAll('button.semi-button-primary')].filter(
        (b) => b.getClientRects().length && !b.disabled && /^(确认|确定)$/.test(b.innerText.trim())
      )
      if (ok.length !== 1 || dialog.querySelector('input[type=checkbox]')) return false
      ok[0].click()
      return true
    })
    check(done, '未能应用抖音声明')
    await wait(350)
    check((await read(false)) === 'ok', '抖音自主声明回读不符')
    return true
  } finally {
    await selected.dispose()
  }
}
