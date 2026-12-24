import sites from '../engine/sites.json' with { type: 'json' }
import { setTimeout as wait } from 'node:timers/promises'
import { check } from './options.mjs'

// Only creator management pages and the verified Bilibili author's own space.
export function manager(pt, kind, uid) {
  const home = sites[pt].listIndex
  if (pt === '哔哩哔哩' && kind === 'photo') {
    check(/^\d{1,20}$/.test(uid), '无法核对本人空间，动态查询已停止')
    return 'https://space.bilibili.com/' + uid + '/dynamic'
  }
  return home
}

export async function openList(page, spec) {
  const { pt, kind, url, query } = spec
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })
  check(here(page, spec), '作品管理页已跳转，请检查登录')
  const tabs =
    pt === '快手' && kind === 'photo'
      ? ['图文', '图文作品', '图文管理']
      : pt === '哔哩哔哩' && kind === 'article'
        ? ['专栏管理', '专栏', '专栏稿件', '文章管理']
        : []
  if (tabs.length) {
    const changed = await page
      .waitForFunction(
        (labels) => {
          const found = [
            ...document.querySelectorAll('a,button,[role=tab],.tab-item,[class*=tab-item]'),
          ].filter(
            (e) =>
              e.getClientRects().length &&
              labels.includes(e.innerText.trim()) &&
              !e.closest('article,[role=dialog]')
          )
          const only = found.filter((e) => !found.some((x) => x !== e && e.contains(x)))
          if (only.length !== 1 || only[0].target === '_blank') return false
          only[0].click()
          return true
        },
        { timeout: 6500 },
        tabs
      )
      .catch(() => null)
    check(changed, '此账号的管理页未找到对应类型的作品列表')
    await wait(800)
    check(here(page, spec), '未能核对作品列表地址')
    const selected = await page.evaluate(
      (labels) =>
        [
          ...document.querySelectorAll('[aria-selected=true],.active,[class*=active i],[class*=selected i]'),
        ].some((e) => e.getClientRects().length && labels.includes(e.innerText.trim())),
      tabs
    )
    check(selected, '未能确认已切换到指定作品类型')
  }
  let view = await loaded(page, spec)
  const initial = view.rows
  if (query && pt !== '哔哩哔哩' && !/^工坊自检 [A-F0-9]{12}$/.test(query)) {
    const search = await page.$$(
      'input[placeholder*="搜索作品"],input[placeholder*="搜索笔记"],input[placeholder*="搜索标题"],input[placeholder*="搜索稿件"]'
    )
    if (
      search.length === 1 &&
      (await search[0].isVisible()) &&
      (await search[0].evaluate((e) => !e.disabled && !e.value && !e.closest('article,dialog,[role=dialog]')))
    ) {
      await search[0].focus()
      await page.keyboard.sendCharacter(query)
      if (await search[0].evaluate((e, q) => e.value === q && document.activeElement === e, query)) {
        await page.keyboard.press('Enter')
        await wait(950)
        view = await loaded(page, spec)
        view.searched = true
        if (
          pt === '抖音' &&
          /^[A-F0-9]{12}$/.test(query) &&
          !view.rows.length &&
          !initial.some((r) => r.title.includes(query)) &&
          view.noResult === query
        )
          view.absent = query
      }
    }
  }
  return view
}
function here(page, { pt, url }) {
  const u = new URL(page.url()),
    expected = new URL(url)
  if (u.origin !== expected.origin) return false
  if (u.pathname.replace(/\/$/, '') === expected.pathname) return true
  if (pt === '快手') return /^\/article\/manage\/(photo|image|picture|video|atlas)\/?$/.test(u.pathname)
  return (
    pt === '哔哩哔哩' &&
    expected.hostname === 'member.bilibili.com' &&
    /^\/platform\/upload-manager\/(text|article|column|video)\/?$/.test(u.pathname)
  )
}
async function loaded(page, spec) {
  await wait(1200)
  for (let i = 0; i < 25; i++) {
    const v = await scan(page, spec)
    if (v.ready) {
      await wait(320)
      const next = await scan(page, spec)
      if (next.ready) return next
    }
    await wait(350)
  }
  check(false, '未能识别平台作品列表，请检查账号登录和作品类型')
}

export async function scan(page, spec, target = null) {
  check(here(page, spec), '已离开作品管理页')
  const result = await page.evaluate(
    ({ pt, kind, uid, target, url }) => {
      const shown = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'
      const find = (root, s) => [...root.querySelectorAll(s)].filter(shown)
      const text = (e) =>
        String(e?.innerText || '')
          .trim()
          .replace(/\s+/g, ' ')
      const all = document.body?.innerText || ''
      if (
        location.href !== url ||
        /扫码登录|密码登录|账号登录|请先登录|滑动验证|安全验证|验证后继续/.test(all.slice(0, 900)) ||
        find(
          document,
          'iframe[src*=captcha],[class*=captcha],[role=dialog],.semi-modal,.d-modal,.ant-modal,.el-dialog,.bcc-dialog'
        ).some(
          (e) =>
            !(
              e.matches('[role=dialog][class*=recharge_root]') &&
              !e.innerText.trim() &&
              !e.querySelector('button,input,iframe')
            )
        )
      )
        return { blocked: true }
      if (find(document, '[aria-busy=true],.loading-mask,.el-loading-mask,.ant-spin-spinning').length)
        return { ready: false }
      const dyn = pt === '哔哩哔哩' && kind === 'photo'
      const cards = {
        抖音: 'article[class*=creator-work-card],.work-item,.content-item',
        小红书: '.note-item,.note-card,.note-list-item,[class*=note-item-],[class*=note-card-],article',
        快手: '.work-item,.video-item,.photo-item,.article-item,tbody tr,[class*=work-card],article',
        哔哩哔哩: dyn
          ? '.bili-dyn-item'
          : '.article-card,.article-item,.video-card,.article-list-item,.manuscript-card,.video-item,.article-card-wrap,.bcc-table-row,article',
      }[pt]
      const titles = dyn
        ? '.bili-rich-text,.bili-dyn-content__orig__desc'
        : '[class*=creator-work-card__title],.note-title,.work-title,.video-title,.article-title,.title,.title-text,.title-wrap a,[class*=noteTitle],[class*=note-title],h3,[data-work-title],a[title],[class*=title]'
      const labels = {
        withdraw: [
          '撤回',
          '撤回作品',
          '撤回投稿',
          '撤回审核',
          '撤稿',
          '下架',
          '下架作品',
          '取消发布',
          '取消投稿',
          '撤销发布',
        ],
        delete: ['删除作品', '删除', '删除稿件', '删除笔记', '删除动态', '删除文章', '删除视频', '删除图文'],
      }
      const rows = []
      const allCards = find(document, cards).filter(
        (e) =>
          !e.closest('aside,header,[role=dialog],.bili-dyn-content__orig__reference,.bili-dyn-item__forward')
      )
      for (const c of allCards) {
        if (allCards.some((other) => other !== c && c.contains(other) && find(other, titles).length)) continue
        if (dyn) {
          const author = c.querySelector(
            '.bili-dyn-title a[href],.bili-dyn-item__author a[href],a.bili-dyn-title__text[href]'
          )
          if (
            !author ||
            new URL(author.href).origin !== 'https://space.bilibili.com' ||
            new URL(author.href).pathname.split('/')[1] !== uid
          )
            continue
        }
        const titleEl = find(c, titles).find(
          (e) => text(e) && !e.closest('[class*=comment],[class*=operation]')
        )
        const title = text(titleEl)
        if (!title || title.length > 3000) continue
        const lines = c.innerText
          .split(/\n/)
          .map((s) => s.trim())
          .filter(Boolean)
        const stamp =
          lines
            .filter((line) => !title.includes(line))
            .join(' ')
            .match(/(?:20\d\d[年./-])?\d{1,2}[月./-]\d{1,2}日?\s+\d{1,2}:\d{2}(?::\d{2})?/)?.[0] || ''
        const ref = [...c.querySelectorAll('a[href]')]
          .map((a) => {
            const u = new URL(a.href)
            if (
              u.protocol !== 'https:' ||
              !/(^|\.)(douyin\.com|xiaohongshu\.com|bilibili\.com|kuaishou\.com)$/.test(u.hostname)
            )
              return ''
            return (
              u.pathname.match(
                /^\/(?:video|explore|note|short-video|read|opus|dynamic)\/([a-zA-Z0-9_-]{6,})\/?$/
              )?.[1] || ''
            )
          })
          .filter(Boolean)
        const data = [
          'data-work-id',
          'data-note-id',
          'data-item-id',
          'data-bvid',
          'data-aid',
          'data-did',
          'data-photo-id',
        ]
          .map((a) => c.getAttribute(a))
          .find((id) => id && /^[a-zA-Z0-9_-]{5,80}$/.test(id))
        const id = data || (new Set(ref).size === 1 ? ref[0] : '')
        const status = lines
          .filter((l) => l !== title)
          .flatMap(
            (l) =>
              l.match(
                /已撤回|已撤稿|已下架|已删除|私密可见|仅自己可见|私密|公开可见|审核中|已发布|未通过|待发布|定时发布|已公开|好友可见/g
              ) || []
          )
          .slice(0, 5)
          .join(' · ')
        const key = JSON.stringify([id, title, stamp])
        const controls = find(
          c,
          'button,a,[role=button],[role=menuitem],.operation-item,.action-item,.d-button,[class*=delete-btn],[class*=withdraw-btn],[class*=creator-work-card__actions] div[class*=op-btn-]'
        ).filter(
          (e) =>
            !e.matches(':disabled,.disabled,[aria-disabled=true]') &&
            !e.closest('[class*=comment],[class*=title],[class*=desc],[contenteditable=true]')
        )
        const list = Object.fromEntries(
          Object.entries(labels).map(([mode, names]) => {
            const choices = controls.filter((e) => names.includes(text(e) || e.getAttribute('aria-label')))
            return [mode, choices.length === 1 ? choices[0] : null]
          })
        )
        const safe =
          !!(id || (/^20/.test(stamp) && title.length >= 3 && !/(…|\.{3})$/.test(title))) &&
          !/已撤回|已下架|已删除|已撤稿/.test(status)
        const options = {}
        if (safe)
          for (const [mode, el] of Object.entries(list))
            if (el) options[mode] = text(el) || el.getAttribute('aria-label')
        rows.push({ key, id, title, stamp, status, options, list })
      }
      if (target) {
        const matches = rows.filter((r) => r.key === target.key)
        const r = matches[0]
        if (
          matches.length !== 1 ||
          !r.options[target.action] ||
          r.options[target.action] !== target.label ||
          r.status !== target.status
        )
          return { changed: true }
        const btn = r.list[target.action]
        if (btn.closest('a[href]') || btn.getAttribute('aria-disabled') === 'true') return { changed: true }
        btn.click()
        return { clicked: true }
      }
      const empty =
        /(^|\n)\s*(暂无(相关|任何|发布的|符合条件的)?(作品|笔记|稿件|动态|数据|内容)|还没有(发布)?(作品|笔记|稿件)|没有找到(相关|匹配的)?(作品|笔记|稿件)|无搜索结果|暂无搜索结果)\s*[。~～！!]?\s*(\n|$)/.test(
          all
        )
      const input = find(document, 'input[placeholder*="搜索作品"]')
      const word = input.length === 1 && input[0].value
      const noResult =
        word && all.split('\n').some((line) => line.trim() === '没有“' + word + '”相关作品') ? word : ''
      return { ready: !!rows.length || empty || !!noResult, noResult, rows: rows.map(({ list, ...r }) => r) }
    },
    { pt: spec.pt, kind: spec.kind, uid: spec.uid, target, url: page.url() }
  )
  check(!result.blocked, '登录、验证或弹窗阻止了操作，请重新核对')
  return result
}

export async function removalReceipt(page, spec, action, allowConfirm) {
  if (!here(page, spec)) return 'unknown'
  return page.evaluate(
    ({ action, allowConfirm }) => {
      const shown = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'
      const trim = (e) => e.innerText.replace(/\s/g, '')
      const find = (s, r = document) => [...r.querySelectorAll(s)].filter(shown)
      const del = action === 'delete'
      const messages = find(
        '[role=status],[role=alert],.semi-toast-content,.d-message,.el-message,.ant-message-notice,.bcc-message,[class*=toast i],[class*=message i]'
      )
        .filter((e) => !e.closest('article,.note-item,.bili-dyn-item'))
        .map(trim)
      if (messages.some((m) => /失败|异常|重试|未成功/.test(m))) return 'error'
      if (
        messages.some((m) =>
          (del
            ? /^(作品|稿件|笔记|动态|视频|文章|图文)?(已删除|删除成功|已成功删除|已移除|移除成功|已成功移除)[！!。]?$/
            : /^(作品|稿件|笔记|动态|视频|文章|图文)?(已撤回|已下架|已撤稿|撤回成功|撤稿成功|下架成功|取消发布成功|取消投稿成功|撤销发布成功)[！!。]?$/
          ).test(m)
        )
      )
        return 'ok'
      const dialogs = find(
        '[role=dialog],[role=alertdialog],.semi-modal,.d-modal,.ant-modal,.bcc-dialog,.el-dialog,.modal-content,.semi-modal-confirm,.d-dialog,[class*=dialog_card],[class*=confirm-modal]'
      )
      const outer = dialogs.filter(
        (d) =>
          !(
            d.matches('[role=dialog][class*=recharge_root]') &&
            !d.innerText.trim() &&
            !d.querySelector('button,input,iframe')
          ) && !dialogs.some((s) => d !== s && s.contains(d))
      )
      if (!outer.length) return 'none'
      if (!allowConfirm || outer.length !== 1) return 'unknown'
      const d = outer[0],
        s = trim(d)
      if (
        s.length > 220 ||
        /全部|批量|多篇|多条|关联|同时|同步|付费|验证|协议|授权|一并|清空|不再提示|其他作品/.test(s) ||
        find('input,select,a,textarea,iframe,[role=checkbox]', d).length
      )
        return 'unknown'
      if (
        del
          ? !/删除/.test(s) && !/^确定要移除此作品吗[?？]?取消确定$/.test(s)
          : !/撤回|下架|撤稿|取消发布|取消投稿|撤销发布/.test(s) ||
            /删除|不可恢复|无法恢复|永久|不可撤销/.test(s)
      )
        return 'unknown'
      const confirm = find('button,[role=button],.d-button,.bcc-button', d).filter(
        (e) =>
          !e.matches(':disabled,[aria-disabled=true],.disabled') &&
          (del
            ? /^(确定|确认|删除|确定删除|确认删除)$/
            : /^(确定|确认|撤回|撤稿|下架|确定撤回|确认撤回|确认下架|取消发布|取消投稿)$/
          ).test(trim(e))
      )
      if (confirm.length !== 1) return 'unknown'
      confirm[0].click()
      return 'confirmed'
    },
    { action, allowConfirm }
  )
}
