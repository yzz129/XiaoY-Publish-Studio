import { setTimeout as wait } from 'node:timers/promises'
import { basename } from 'node:path'
import { creatorUrl, directIssue, typeLabel } from '../shared/channels.js'
import { check } from './options.mjs'
import { checkIdentity, publishButton, visibilityControl } from './xhs.mjs'
import { openEditor } from './channels.mjs'
import { selectTab } from './douyin.mjs'
import {
  dynamic,
  scopeFor,
  editorURL,
  ensureEditor,
  media,
  uploaded,
  field,
  settings,
} from './direct-fields.mjs'

const review = (message) => ({ state: 'review', message })
const blocked = (message) => ({ state: 'blocked', message })
const submitted = () => ({
  state: 'submitted',
  message: '已收到平台收稿提示。审核与展示状态以平台为准，无需再次提交。',
})
const buttonNames = {
  抖音: ['发布', '立即发布', '发布作品', '发布文章'],
  快手: ['发布', '立即发布', '发布作品'],
  小红书: ['发布', '立即发布', '发布笔记'],
  哔哩哔哩: ['投稿', '立即投稿', '提交投稿', '发布专栏', '发布文章', '发布'],
}

async function navigate(page, t) {
  if (t.pt === '抖音' || dynamic(t) || t.pt === '哔哩哔哩') {
    await page.goto(creatorUrl(t.pt, t.kind), { waitUntil: 'domcontentloaded', timeout: 45000 })
    check(editorURL(page, t), '平台未进入新建作品页')
    if (t.pt === '抖音')
      check(await selectTab(page, t.kind), '无法确认抖音「' + typeLabel(t.pt, t.kind) + '」标签')
    if (dynamic(t)) {
      // Never use the comment editor of an item in the public feed.
      const input = await page
        .waitForSelector(scopeFor(t), { visible: true, timeout: 9500 })
        .catch(() => null)
      check(input, '未找到 B 站动态投稿区')
      await input.evaluate((e) => e.querySelector('[contenteditable=true],textarea')?.focus())
    }
  } else {
    check(await openEditor(page, t.pt, t.kind, true), '未识别「' + typeLabel(t.pt, t.kind) + '」编辑器')
    if (t.pt === '小红书' && t.kind === 'article') {
      await transition(page, t, ['新的创作', '新建长文', '开始创作'])
    }
  }
  await ensureEditor(page, t)
}

// Only named editorial steps. A missing or ambiguous control is never replaced with a positional click.
async function transition(page, t, labels) {
  check(editorURL(page, t), '填写中页面已切换')
  const moved = await page.evaluate((labels) => {
    const choices = [
      ...document.querySelectorAll('button,[role=button],.d-button,[class*=next-btn],[class*=new-article]'),
    ].filter(
      (e) =>
        e.getClientRects().length &&
        labels.includes(e.innerText.trim()) &&
        !e.matches(':disabled,[aria-disabled=true],.disabled') &&
        !e.closest('[role=dialog]')
    )
    if (choices.length !== 1) return false
    choices[0].click()
    return true
  }, labels)
  if (moved) await wait(650)
  return moved
}

async function fillPost(page, t, { video, images, cover }) {
  await navigate(page, t)
  const article = t.kind === 'article'
  const files = video ? [video] : images
  if (!article) await media(page, t, files, t.kind)
  const inlineTags = (t.tags || '')
    .split(' ')
    .filter(Boolean)
    .map((v) => '#' + v)
    .join(' ')
  const titleInBody =
    t.pt === '快手' && !(await page.$('input[placeholder*="标题"],textarea[placeholder*="标题"]'))
  const body = [titleInBody && !t.description?.startsWith(t.title) ? t.title : '', t.description, inlineTags]
    .filter(Boolean)
    .join('\n')
  const copy = async (verify = false) => {
    if (!dynamic(t) && !titleInBody) await field(page, t, 'title', t.title, verify)
    if (t.summary) await field(page, t, 'summary', t.summary, verify)
    await field(page, t, dynamic(t) ? 'dynamic' : 'body', body, verify)
  }
  await copy()
  if (article && images.length) {
    await page.evaluate(() => {
      const found = [...document.querySelectorAll('[contenteditable=true]')].filter(
        (e) => e.getClientRects().length && e === document.activeElement
      )
      if (found.length === 1) {
        const range = document.createRange()
        range.selectNodeContents(found[0])
        range.collapse(false)
        const selection = getSelection()
        selection.removeAllRanges()
        selection.addRange(range)
      }
    })
    await media(page, t, images, 'article')
  }
  if (cover) await media(page, t, [cover], 'cover')
  // Long-form editors can have a format step before the final settings.
  if (article && t.pt === '小红书') {
    const formatted = await transition(page, t, ['一键排版'])
    if (formatted) await wait(700)
    await transition(page, t, ['下一步'])
  }
  await settings(page, t)
  return async () => {
    await ensureEditor(page, t)
    await copy(true)
    await uploaded(
      page,
      t,
      t.kind,
      files.map((f) => basename(f.path))
    )
    if (cover) await uploaded(page, t, 'cover', [basename(cover.path)])
    await settings(page, t, true)
  }
}

async function actionButton(page, t) {
  if (t.pt === '小红书') {
    const shadow = await publishButton(page)
    if (shadow) return shadow
  }
  const labels = dynamic(t) ? ['发布动态', '发布', '发送动态'] : buttonNames[t.pt]
  const scope = scopeFor(t)
  const h = await page
    .waitForFunction(
      ({ scope, labels }) => {
        const candidates = [
          ...document.querySelectorAll(
            'button,[role=button],.submit-add,.bili-dyn-publisher__action__btn,.bili-dyn-publisher__action__btn--enabled,.publish-btn,.submit-btn,#popover-tip-container,#setting-tours + div > div'
          ),
        ].filter(
          (e) =>
            e.getClientRects().length &&
            getComputedStyle(e).visibility !== 'hidden' &&
            getComputedStyle(e).pointerEvents !== 'none' &&
            labels.includes(e.innerText.replace(/\s/g, '')) &&
            (!scope || e.closest(scope)) &&
            !e.closest(
              '[role=dialog],header,nav,[role=tab],[role=tablist],[aria-disabled=true],.disabled,:disabled,[class*=comment-reply],[class*=preview],.creator-tab'
            )
        )
        const innermost = candidates.filter((e) => !candidates.some((o) => o !== e && e.contains(o)))
        return innermost.length === 1 && innermost[0]
      },
      { timeout: 5200, polling: 180 },
      { scope, labels }
    )
    .catch(() => null)
  check(h, '未找到唯一且可用的发布按钮')
  return h.asElement()
}

// Accept only a new explicit success receipt on this platform. A redirect, an upload
// completion, an old toast, or a transport-level 200 is not a submission receipt.
async function receipt(page, t, confirm) {
  if (new URL(page.url()).origin !== new URL(creatorUrl(t.pt, t.kind)).origin) return 'unknown'
  return page.evaluate((confirm) => {
    const shown = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'
    const find = (s, r = document) => [...r.querySelectorAll(s)].filter(shown)
    const dialogs = find(
      '[role=dialog],.d-modal,.semi-modal,.ant-modal,.bcc-dialog,.el-dialog,.modal-content'
    ).filter(
      (e) =>
        !(
          e.matches('[role=dialog][class*=recharge_root]') &&
          !e.innerText.trim() &&
          !e.querySelector('button,input,iframe')
        )
    )
    const messages = find(
      '[role=status],[role=alert],.semi-toast-content,.ant-message-notice,.d-message,.el-message,.bcc-message,[class*=toast i],[class*=message i],[class*=result-title],[class*=success i],h1,h2'
    )
      .filter(
        (e) =>
          !e.closest(
            'article,[contenteditable=true],.bili-dyn-item,[class*=preview],[class*=comment],[class*=feed-item]'
          )
      )
      .map((e) => e.innerText.trim())
      .filter((s) => s && s.length < 140)
    const clean = (s) => s.replace(/\s/g, '')
    if (
      messages.some((s) =>
        /发布失败|投稿失败|提交失败|未发布成功|未投稿成功|禁止发布|不符合|未通过|请重试/.test(s)
      )
    )
      return 'rejected'
    if (
      messages.some((s) =>
        /^(?:恭喜[你您]?[,，！!]?|[你您]的)?(?:作品|视频|动态|文章|图文|稿件|笔记|专栏)?(?:发布成功|投稿成功|提交成功|已投稿|已提交审核|已成功发布|已成功投稿|已发布成功|已提交，等待审核)(?:$|[。！!，,～~·]|正在审核|审核中|等待审核|去查看|\d秒)/.test(
          clean(s)
        )
      )
    )
      return 'ok'
    if (dialogs.length) {
      if (dialogs.length !== 1 || !confirm) return 'dialog'
      const dialog = dialogs[0]
      if (
        find('input,select,textarea,[contenteditable=true],iframe,[role=checkbox],[role=radio],a', dialog)
          .length
      )
        return 'dialog'
      const text = clean(dialog.innerText)
      if (
        text.length > 90 ||
        /协议|版权|授权|声明|验证|付费|扣除|违规|风险|可见|提示|失败|忽略|继续|替换|覆盖|修改|草稿|删除|同步|不再/.test(
          text
        )
      )
        return 'dialog'
      const list = find('button,[role=button]', dialog)
      const actions = list.filter(
        (b) =>
          /^(确认发布|确定发布|确认投稿|确定投稿|确认提交)$/.test(clean(b.innerText)) &&
          !b.matches(':disabled,[aria-disabled=true]')
      )
      if (
        actions.length !== 1 ||
        !/^(是否|确认|确定|请确认|即将)(要|立即)?(发布|投稿|提交)(此|该|这条|这篇|本次)?(作品|稿件|视频|图文|文章|动态|笔记|专栏)?(吗)?[?？]/.test(
          text
        )
      )
        return 'dialog'
      actions[0].click()
      return 'confirmed'
    }
    return 'none'
  }, confirm)
}
export async function submitEditor(page, t, verify, identity, progress, pause = wait) {
  let started = false,
    button
  try {
    await verify()
    check(await identity(), '提交前账号身份已变化')
    button = await actionButton(page, t)
    await verify()
    check((await receipt(page, t, false)) === 'none', '存在未处理的弹窗或历史回执')
    check(editorURL(page, t), '提交前页面已变化')
    progress('设置和账号已核对，正在单次提交')
    started = true
    const privateOnly = (t.dy || t.channel)?.visibility === '仅自己可见'
    const clicked = privateOnly
      ? (await visibilityControl(
          page,
          '仅自己可见',
          'read',
          scopeFor(t),
          button,
          dynamic(t) ? ['发布动态', '发布', '发送动态'] : buttonNames[t.pt]
        )) === 'clicked'
      : await button.evaluate(
          (el, { url, names }) => {
            if (
              location.href !== url ||
              !el.isConnected ||
              !el.getClientRects().length ||
              getComputedStyle(el).pointerEvents === 'none' ||
              getComputedStyle(el).visibility === 'hidden' ||
              el.matches(':disabled,.disabled,[aria-disabled=true]') ||
              !names.includes(el.innerText.replace(/\s/g, ''))
            )
              return false
            el.click()
            return true
          },
          { url: page.url(), names: dynamic(t) ? ['发布动态', '发布', '发送动态'] : buttonNames[t.pt] }
        )
    if (!clicked) return blocked('按钮状态已变化，未点击发布')
    let confirmed = false
    for (let i = 0; i < 46; i++) {
      await pause(i < 12 ? 180 : 540)
      const state = await receipt(page, t, !confirmed && !privateOnly).catch(() => 'unknown')
      if (state === 'ok') {
        if (!(await identity())) return review('已看到收稿提示，但账号身份核对失败，不会重复提交')
        return submitted()
      }
      if (state === 'confirmed') {
        confirmed = true
        continue
      }
      if (state === 'rejected') return review('平台提示发布失败，请核对任务详情，不会重复提交')
      if (state === 'dialog' && !confirmed) return review('平台需要额外验证或授权，已停止，不会重复提交')
    }
  } catch (err) {
    if (!started) return blocked((err.status === 400 ? err.message : '无法完成投稿前检查') + '，未点击发布')
  } finally {
    await button?.dispose().catch(() => {})
  }
  return review('已尝试一次提交，未取得明确收稿回执，不会重发')
}

export async function publishDirect(driver, account, t, assets, runVideo) {
  if (
    t.privateTest &&
    (!(account.desktop || account.edge) ||
      t.kind !== 'photo' ||
      (t.dy || t.channel)?.visibility !== '仅自己可见' ||
      t.account !== account.id)
  )
    return blocked('私密测试的账号或可见范围已变化，未提交')
  const issue = directIssue(t.pt, t.kind, t.dy || t.channel)
  if (issue) return blocked(issue)
  const active = driver.sessions.get(account.id)?.connected
  let browser,
    page,
    probe,
    attempted = false
  const progress = (message) => {
    driver.db.setState(t.id, 'running', message)
    driver.db.changed()
  }
  try {
    browser = await driver.open(account, true)
    probe = await browser.newPage()
    const identity = () => checkIdentity(probe, (info) => driver.db.matchesProfile(account, info), t.pt)
    check(await identity(), '未能核对绑定账号，请在账号管理验证登录')
    page = await browser.newPage()
    await page.setViewport({ width: 1440, height: 1080 })
    progress('已核对账号，正在准备' + typeLabel(t.pt, t.kind))
    if (t.kind !== 'video') {
      if (t.privateTest) progress('已核对真实账号，正在进入私密图文编辑器')
      const verify = await fillPost(page, t, assets)
      progress('正在核对正文、素材、声明和发布范围')
      const ack = await submitEditor(page, t, verify, identity, progress)
      if (t.privateTest && ack.state === 'blocked') check(false, ack.message.replace('，未点击发布', ''))
      return ack
    }
    await page.goto(creatorUrl(t.pt, t.kind), { waitUntil: 'domcontentloaded', timeout: 45000 })
    check(await driver.checkUpload(account, page), '未找到已登录的视频上传页')
    const verify = async () => {
      await ensureEditor(page, t)
      await settings(page, t, true)
    }
    const result = await runVideo(page, async () => {
      check(!attempted, '任务已提交')
      await settings(page, t)
      if (t.dy?.nativeAt) {
        await verify()
        check(await identity(), '提交排期前账号身份已变化')
        attempted = true
        return
      }
      const response = await submitEditor(page, t, verify, identity, (msg) => {
        attempted = true
        progress(msg)
      })
      return response
    })
    if (!attempted && result.state === 'review') return blocked('视频上传或必填设置未核实，未点击发布')
    return result
  } catch (err) {
    return attempted
      ? review('提交期间连接中断，请核对平台记录，不会重发')
      : blocked((err.status === 400 ? err.message : '浏览器连接或编辑器加载中断') + '，未点击发布')
  } finally {
    if (browser && !active) await browser.close().catch(() => {})
    else for (const p of [page, probe]) await p?.close().catch(() => {})
  }
}
