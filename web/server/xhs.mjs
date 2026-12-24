import { setTimeout as wait } from 'node:timers/promises'
import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { channels, requiresManual } from '../shared/channels.js'
import { watchProfile } from './profile.mjs'
import sites from '../engine/sites.json' with { type: 'json' }

const site = sites.小红书
const review = (message) => ({ state: 'review', message })
const editorURL = new URL(site.upload)
const editor = (page) => {
  const url = new URL(page.url())
  return (
    url.origin === editorURL.origin &&
    url.pathname === editorURL.pathname &&
    url.searchParams.get('target') === 'video' &&
    !url.searchParams.has('noteId') &&
    !url.searchParams.has('id')
  )
}

export function automaticXhs(t) {
  return t.pt === '小红书' && t.kind === 'video' && !requiresManual(t.pt, t.kind, t.channel)
}

// A separate page checks the existing platform binding. Never switch to a different account.
export async function checkIdentity(probe, matches, pt = '小红书') {
  const profile = watchProfile(probe, pt)
  try {
    await probe.goto(sites[pt].index, { waitUntil: 'domcontentloaded', timeout: 25000 })
    for (let i = 0; i < 16; i++) {
      const who = await profile.read()
      if (who.gate) return false
      if (who.pageReady && who.nickname && matches(who)) return true
      await wait(400)
    }
    return false
  } finally {
    profile.stop()
  }
}

// Work only inside visibility settings. In particular, never read preview, caption or menu text as the selected value.
export async function visibilityControl(page, desired, action, scope = '', submit = null, names = []) {
  return page.evaluate(
    ({ desired, action, scope, url, names }, submit) => {
      const clean = (s) => String(s || '').replace(/\s/g, '')
      const visible = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'
      const find = (root, selector) => [...root.querySelectorAll(selector)].filter(visible)
      const context = scope ? find(document, scope)[0] : document.body
      if (!context) return 'unknown'
      const accepted = () => {
        if (!submit) return 'ok'
        if (
          action !== 'read' ||
          desired !== '仅自己可见' ||
          location.href !== url ||
          !submit.isConnected ||
          !visible(submit) ||
          (scope && !context.contains(submit)) ||
          submit.matches(':disabled,.disabled,[aria-disabled=true]') ||
          getComputedStyle(submit).pointerEvents === 'none' ||
          !names.includes(submit.innerText.replace(/\s/g, '')) ||
          find(
            document,
            '[role=dialog],.d-modal,.semi-modal,.ant-modal,.bcc-dialog,iframe[src*=captcha]'
          ).some(
            (e) =>
              !(
                e.matches('[role=dialog][class*=recharge_root]') &&
                !e.innerText.trim() &&
                !e.querySelector('button,input,iframe')
              )
          )
        )
          return 'unknown'
        submit.click()
        return 'clicked'
      }
      const labelled = (s) =>
        /^(谁可以看|谁能看|作品可见|谁可以看这个作品|谁可以看这篇笔记|可见范围|可见权限|笔记可见范围|笔记可见|权限设置|笔记权限|谁能看这篇笔记)[:：？?]?$/.test(
          clean(s)
        )
      const isLabel = (e) => labelled(e.innerText || e.getAttribute('aria-label'))
      const canonical = (s) =>
        ({
          公开可见: '公开',
          所有人可见: '公开',
          仅互关好友可见: '仅互相关注的好友可见',
          仅互相关注可见: '仅互相关注的好友可见',
          私密: '仅自己可见',
          私密可见: '仅自己可见',
        })[clean(s)] || clean(s)
      const wanted = (s) => canonical(s) === desired
      const groups = new Set()
      for (const e of find(
        context,
        'fieldset,[role=radiogroup],[class*=visibility],[class*=privacy],[class*=permission]'
      )) {
        if (labelled(e.getAttribute('aria-label')) || find(e, 'label,span,div,p,legend').some(isLabel))
          groups.add(e)
      }
      for (const label of find(context, 'label,span,div,p,legend,h3,h4').filter(isLabel)) {
        let el = label.parentElement
        for (let i = 0; i < 3 && el && el !== document.body; i++, el = el.parentElement) {
          if (!context.contains(el)) break
          if (
            find(
              el,
              '.d-select, [role=combobox], [role=radio],input[type=radio],label:has(input[type=radio]),label:has(input[type=checkbox]),select'
            ).length
          ) {
            groups.add(el)
            break
          }
        }
      }
      const roots = [...groups].filter((el) => ![...groups].some((g) => g !== el && el.contains(g)))
      if (roots.length !== 1) return 'unknown'
      const root = roots[0]
      if (action === 'pick') {
        const choices = find(
          document,
          '[role=option],.d-option,.d-select-option,.d-dropdown-item,.d-select-dropdown-item'
        ).filter((el) => wanted(el.innerText) && !el.closest('[aria-disabled=true],.disabled'))
        if (choices.length === 1) {
          choices[0].click()
          return 'changed'
        }
        return 'unknown'
      }
      const radios = find(root, 'label,[role=radio]').filter(
        (el) =>
          wanted(el.innerText) &&
          (el.querySelector('input[type=radio],input[type=checkbox]') || el.matches('[role=radio]'))
      )
      if (radios.length === 1) {
        const r = radios[0],
          input = r.querySelector('input[type=radio],input[type=checkbox]') || r
        if (input.checked || input.getAttribute('aria-checked') === 'true') {
          if (
            input.indeterminate ||
            input.getAttribute('aria-checked') === 'false' ||
            [...root.querySelectorAll('input:checked,[role=radio][aria-checked=true]')].some(
              (e) => e !== input && !r.contains(e) && !e.contains(r)
            )
          )
            return 'unknown'
          return accepted()
        }
        if (action === 'set' && !input.disabled && r.getAttribute('aria-disabled') !== 'true') {
          r.click()
          return 'changed'
        }
        return 'unknown'
      }
      const selects = find(root, '.d-select,[role=combobox],select').filter(
        (el) => !el.parentElement.closest('.d-select,[role=combobox]')
      )
      if (selects.length !== 1) return 'unknown'
      const el = selects[0]
      const value =
        el.selectedOptions?.[0]?.text ||
        el.querySelector('.d-select-description,.d-select-selected-item')?.innerText ||
        el.value ||
        el.innerText
      if (
        wanted(value) &&
        !el.querySelector('.d-select-placeholder') &&
        !el.multiple &&
        el.getAttribute('aria-expanded') !== 'true'
      )
        return accepted()
      if (action !== 'set' || el.disabled || el.getAttribute('aria-disabled') === 'true') return 'unknown'
      if (el.tagName === 'SELECT') {
        const opts = [...el.options].filter((o) => wanted(o.text) && !o.disabled)
        if (opts.length !== 1) return 'unknown'
        el.value = opts[0].value
        el.dispatchEvent(new Event('change', { bubbles: true }))
        return 'changed'
      }
      el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      el.click()
      return 'opened'
    },
    { desired, action, scope, url: page.url(), names },
    submit
  )
}
export async function setXhsVisibility(page, desired) {
  if (!desired || !editor(page)) return false
  let result = await visibilityControl(page, desired, 'set')
  if (result === 'opened') {
    await wait(320)
    result = await visibilityControl(page, desired, 'pick')
  }
  if (result === 'changed') await wait(300)
  return (
    result === 'ok' || (result === 'changed' && (await visibilityControl(page, desired, 'read')) === 'ok')
  )
}

export async function checkEditor(page, t, filename) {
  if (!editor(page)) return '当前页面不是新建视频笔记'
  const issue = await page.evaluate(
    ({ title, description, tags, statement, filename }) => {
      const flat = (s) =>
        String(s || '')
          .normalize('NFC')
          .replace(/[\s\u200b\ufeff]/g, '')
      const visible = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'
      const all = (selector) => [...document.querySelectorAll(selector)].filter(visible)
      const text = document.body.innerText
      if (
        /请先登录|扫码登录|安全验证|验证码登录|滑动验证|上传失败|上传中|转码中|发布失败|正在上传|操作过于频繁/.test(
          text
        )
      )
        return '平台需要验证，或视频尚未完成上传'
      const actions = all('.video-plugin-title-action').filter((el) =>
        flat(el.innerText).includes('重新上传')
      )
      const filenameVisible = text.split('\n').some((line) => line.trim() === filename)
      const uploadMatches = [...document.querySelectorAll('input.upload-input[type=file]')].some(
        (el) => el.files?.length === 1 && el.files[0].name === filename
      )
      if (actions.length !== 1 || !(filenameVisible || (uploadMatches && text.includes(filename))))
        return '视频文件名或上传完成状态未核实'
      const titles = all('.publish-page-content-base .edit-container .d-input input.d-text')
      if (titles.length !== 1 || titles[0].value.trim() !== title.trim()) return '标题与任务不一致'
      const editors = all('.tiptap.ProseMirror')
      if (editors.length !== 1) return '无法定位正文'
      const actual = flat(editors[0].innerText).replace(/\[话题\]#/g, '')
      const expected = flat(description) + tags.map((tag) => '#' + flat(tag)).join('')
      if (actual !== expected) return '正文或话题与任务不一致'
      const controls = all(
        '.d-select[id^="__xhs_stmt_"],[id^="__xhs_stmt_"]:not(.d-select),[class*=statement] .d-select'
      )
      const value = (e) =>
        flat(
          e.querySelector('.d-select-description')?.innerText ||
            e.querySelector('.d-select-placeholder')?.innerText ||
            e.innerText
        )
      if (statement) {
        if (controls.length !== 1 || value(controls[0]) !== flat(statement)) return '未核实内容类型声明'
      } else if (
        controls.some((e) => value(e) && value(e) !== '添加内容类型声明') ||
        !all('.d-select-placeholder').some((e) => flat(e.innerText) === '添加内容类型声明')
      )
        return '未核实无声明状态'
      if (all('[role=dialog],.d-modal,.d-dialog').length) return '平台有待处理弹窗'
      return ''
    },
    {
      title: t.title,
      description: t.description,
      tags: t.tags.split(' ').filter(Boolean),
      statement: t.channel.statement === 'none' ? '' : channels.小红书.statements[t.channel.statement],
      filename,
    }
  )
  if (issue) return issue
  if ((await visibilityControl(page, t.channel.visibility, 'read')) !== 'ok') return '可见范围未核实'
  return ''
}

// The video adapter leaves the platform's first frame selected. An explicit cover must
// match the visible 3:4 thumbnail, never an unrelated recommendation or hidden input.
export async function checkCover(page, cover) {
  const selector = '[class*=cover] img,[class*=cover] canvas,[class*=cover][style*="background-image"]'
  const candidates = await page.$$(selector)
  const visible = []
  try {
    for (const el of candidates) {
      const good = await el.evaluate((e) => {
        const r = e.getBoundingClientRect()
        return (
          !e.closest(
            '[class*=recommend],[class*=suggest],[class*=example],[class*=phone-preview],[class*=note-preview]'
          ) &&
          getComputedStyle(e).visibility !== 'hidden' &&
          r.width >= 60 &&
          r.height >= 80 &&
          Math.abs(r.width / r.height - 0.75) < 0.055 &&
          (e.tagName !== 'IMG' || e.naturalWidth > 0)
        )
      })
      if (good) visible.push(el)
    }
    if (visible.length !== 1) return false
    if (!cover) return true
    // Direct readback works even in background tabs. Only cross-origin images need a rendered crop.
    const local = await visible[0].evaluate((el) => {
      if (!['CANVAS', 'IMG'].includes(el.tagName)) return ''
      try {
        const c = document.createElement('canvas')
        c.width = 240
        c.height = 320
        c.getContext('2d').drawImage(el, 0, 0, 240, 320)
        return c.toDataURL().split(',')[1]
      } catch {
        return ''
      }
    })
    const shot =
      local ||
      (await Promise.race([
        visible[0].screenshot({ type: 'png', encoding: 'base64' }),
        wait(8000, '', { ref: false }),
      ]))
    if (!shot) return false
    return await page.evaluate(
      async ([file, preview]) => {
        async function sample(data) {
          const image = await createImageBitmap(
            new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))])
          )
          const cv = document.createElement('canvas')
          cv.width = 24
          cv.height = 32
          const ctx = cv.getContext('2d')
          ctx.drawImage(image, 0, 0, 24, 32)
          image.close()
          return ctx.getImageData(2, 2, 20, 28).data
        }
        const a = await sample(file),
          b = await sample(preview)
        let sum = 0,
          large = 0
        for (let i = 0; i < a.length; i += 4) {
          const err =
            (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3
          sum += err
          if (err > 34) large++
        }
        return sum / 560 < 13 && large < 42
      },
      [(await readFile(cover.path)).toString('base64'), shot]
    )
  } catch {
    return false
  } finally {
    await Promise.all(candidates.map((e) => e.dispose().catch(() => {})))
  }
}

// Match the actual accessible button, including inside a custom element with a closed shadow root.
export async function publishButton(page) {
  const tree = await page.accessibility.snapshot({ interestingOnly: false })
  const nodes = []
  function visit(node) {
    if (node?.role === 'button' && node.name?.trim() === '发布' && !node.disabled) nodes.push(node)
    for (const child of node?.children || []) visit(child)
  }
  visit(tree)
  const valid = []
  for (const node of nodes) {
    const handle = await node.elementHandle()
    if (!handle) continue
    const ok = await handle.evaluate((el) => {
      const host = el.getRootNode().host
      const owner =
        el.closest('xhs-publish-btn,.publish-page-publish-btn') ||
        host?.closest('xhs-publish-btn,.publish-page-publish-btn')
      if (
        !owner ||
        owner.getAttribute('is-publish') === 'false' ||
        el.matches(':disabled,[aria-disabled=true],.disabled')
      )
        return false
      const r = el.getBoundingClientRect()
      return (
        r.width > 0 &&
        r.height > 0 &&
        getComputedStyle(el).visibility !== 'hidden' &&
        getComputedStyle(el).pointerEvents !== 'none' &&
        el.innerText.trim() === '发布'
      )
    })
    if (ok) valid.push(handle)
    else await handle.dispose()
  }
  if (valid.length === 1) return valid[0]
  for (const h of valid) await h.dispose()
  return null
}

// The notes manager must have loaded its own list, not a search page or the editor preview.
export async function readManager(page, title) {
  if (page.url().split(/[?#]/)[0] !== site.listIndex) return null
  return page.evaluate((title) => {
    const visible = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'
    const text = document.body.innerText
    const count = text.match(/(?:^|\n)\s*全部\s*[（(]?\s*(\d+)/)
    if (
      !count ||
      !text.includes('审核中') ||
      !text.includes('已发布') ||
      /扫码登录|安全验证|加载中|加载失败|滑动验证/.test(text)
    )
      return null
    if ([...document.querySelectorAll('input[placeholder*=搜索]')].some((e) => e.value)) return null
    const time = /20\d\d[-/.]\d{1,2}[-/.]\d{1,2}\s+\d{1,2}:\d{2}/
    if (Number(count[1]) > 0 && !time.test(text)) return null
    if (Number(count[1]) === 0 && !/没有找到相关笔记|暂无笔记|还没有|暂无数据|没有笔记/.test(text))
      return null
    const same = [...document.querySelectorAll('div,span,p,h3,h4,a,strong')].filter(
      (el) => visible(el) && el.innerText.trim() === title
    )
    const hits = same.filter((el) => !same.some((child) => el !== child && el.contains(child)))
    const rows = hits.map((el) => {
      let card = el
      for (let i = 0; i < 8 && card && card !== document.body; i++, card = card.parentElement) {
        const t = card.innerText
        if (t.length > 900) break
        if (!time.test(t)) continue
        const dates = t.match(new RegExp(time, 'g'))
        if (dates.length !== 1) break
        const link = [...card.querySelectorAll('a[href]')]
          .map((a) => a.href)
          .find((s) =>
            /^https:\/\/www\.xiaohongshu\.com\/(?:explore|discovery\/item)\/[a-fA-F0-9]{24}(?:[?#]|$)/.test(s)
          )
        return {
          date: dates[0],
          accepted: /审核中|待审核/.test(t) && !/未通过|草稿|不予展示|已下架/.test(t),
          link: link?.split(/[?#]/)[0] || '',
          pending: /审核中|待审核|审核未通过|未通过|草稿|定时发布|仅自己可见|私密|已下架|不予展示/.test(t),
        }
      }
      return { pending: true }
    })
    return { total: Number(count[1]), rows }
  }, title)
}
async function loadList(probe, title) {
  await probe.goto(site.listIndex, { waitUntil: 'domcontentloaded', timeout: 20000 })
  for (let i = 0; i < 22; i++) {
    const data = await readManager(probe, title)
    if (data) return data
    await wait(360)
  }
  return null
}
export function verifyReceipt(before, after, started, now = Date.now(), direct = false) {
  if (!before || before.rows.length || !after || after.rows.length !== 1 || after.total !== before.total + 1)
    return null
  const row = after.rows[0]
  const stamp = Date.parse(String(row.date).replace(/[/.]/g, '-').replace(' ', 'T') + ':00+08:00')
  if (!Number.isFinite(stamp) || stamp < started - 60000 || stamp > now + 60000) return null
  if (direct && row.accepted) return { state: 'submitted', message: '小红书已收稿，正在审核，无需再次提交。' }
  if (row.pending) return review('笔记管理已出现同名新记录，审核或可见状态需核对。请勿重复提交。')
  return {
    state: 'verified',
    message: '笔记管理已核验新增投稿、标题和时间。审核与展示状态以小红书为准。',
    link: row.link || '',
  }
}

// Only the caller may retry a confirmed-unpublished task. After a possible click we only read.
export async function submitOnce(page, t, video, cover, { identity, list, progress, pause = wait }) {
  let started = 0,
    button
  try {
    const before = await list()
    if (!before) return review('无法核对笔记管理列表，未点击发布。')
    if (before.rows.length) return review('笔记管理中已有同名记录，未点击发布。请核对是否为同一条视频。')
    if (!(await setXhsVisibility(page, t.channel.visibility)))
      return review('无法确认「' + t.channel.visibility + '」，未点击发布。')
    const file = basename(video.path)
    let problem = await checkEditor(page, t, file)
    if (problem) return review(problem + '，未点击发布。')
    if (!(await checkCover(page, cover)))
      return review('平台竖版封面未能与任务核对，未点击发布。请检查封面或改为手动提交。')
    if (!(await identity())) return review('提交前未能确认原小红书账号，未点击发布。')
    button = await publishButton(page)
    if (!button) return review('未找到唯一且可用的「发布」按钮，未提交。')
    problem = await checkEditor(page, t, file)
    if (problem) return review(problem + '，未点击发布。')
    progress('已核对账号、视频、封面、文案、声明和可见范围，即将单次提交')
    started = Date.now()
    // One click at most, including during navigation, renderer crashes and ambiguous timeouts.
    const delivered = await button
      .evaluate((el) => {
        if (
          !el.isConnected ||
          !el.getClientRects().length ||
          el.matches(':disabled,[aria-disabled=true],.disabled') ||
          el.innerText.trim() !== '发布'
        )
          return false
        el.click()
        return true
      })
      .catch(() => null)
    if (delivered === false) return review('提交前按钮已变化，未点击发布。')
    progress('已尝试提交一次，正在核对笔记管理。请勿重复发布。')
    for (const delay of [2200, 4200, 8000, 12000]) {
      await pause(delay)
      const after = await list()
      const receipt = verifyReceipt(before, after, started, Date.now(), t.direct)
      if (receipt) {
        if (!(await identity())) return review('提交后的账号身份无法确认，请在原账号核对，不会重发。')
        if (!delivered) return review('提交过程中页面已切换，查到同名新记录，请核对投稿。')
        return receipt
      }
    }
  } catch {
    if (!started) return review('核对编辑器时中断，未点击发布。请检查平台设置。')
  } finally {
    await button?.dispose().catch(() => {})
  }
  return review('已尝试提交，未能核实新增投稿。请检查已发布、审核中和草稿，工坊不会自动重发。')
}

export async function publishXhs(driver, account, t, video, cover, stage) {
  if (!automaticXhs(t)) return review('未启用自动发布，未提交。')
  const hadSession = driver.sessions.get(account.id)?.connected
  let browser, page, probe
  const progress = (message) => {
    driver.db.setState(t.id, 'running', message)
    driver.db.changed()
  }
  try {
    // Reuse only this account's managed session. No OS mouse, focus changes or system clipboard.
    browser = await driver.open(account, true)
    probe = await browser.newPage()
    const identity = () => checkIdentity(probe, (who) => driver.db.matchesProfile(account, who))
    if (!(await identity())) return review('无法核对绑定账号，请在账号管理同步资料或重新验证。尚未上传。')
    page = await browser.newPage()
    await page.setViewport({ width: 1440, height: 1050 })
    await page.goto(site.upload, { waitUntil: 'domcontentloaded', timeout: 30000 })
    if (!editor(page) || !(await driver.checkUpload(account, page)))
      return review('未进入已登录的视频编辑器，尚未上传。')
    progress('已核对小红书账号，正在上传视频并填写文案')
    if (!(await stage(page))) return review('视频或合集没有就绪，未点击发布。请检查上传状态和合集设置。')
    progress('正在核对平台已有笔记、封面、话题和声明')
    return await submitOnce(page, t, video, cover, {
      identity,
      list: () => loadList(probe, t.title),
      progress,
    })
  } catch {
    return review(
      !browser
        ? '工坊未能启动账号浏览器，请检查该账号的独立窗口是否仍被占用。尚未上传。'
        : '小红书登录检查、上传或填写中断，尚未进入自动提交。请先核对平台草稿。'
    )
  } finally {
    if (browser && !hadSession) await browser.close().catch(() => {})
    else for (const p of [probe, page]) await p?.close().catch(() => {})
  }
}
