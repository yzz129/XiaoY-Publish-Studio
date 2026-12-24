import sites from '../engine/sites.json' with { type: 'json' }
import { profileMetrics, biliOverview, biliMetrics } from './stats.mjs'

// Only the signed-in creator's profile and cumulative metrics, never login payloads or browser storage.
const homeDomains = {
  抖音: ['creator.douyin.com'],
  小红书: ['creator.xiaohongshu.com', 'edith.xiaohongshu.com'],
  哔哩哔哩: ['member.bilibili.com', 'api.bilibili.com'],
  快手: ['cp.kuaishou.com'],
}
const selfRoutes = {
  抖音: /\/(?:creator(?:\/[^/]+){0,3}\/(?:user|account|creator)\/(?:info|profile|self)|web\/api\/media\/user\/info|user\/profile\/self|creator\/user_info|creator\/profile|creator\/common\/user_info|creator\/user\/base_info)\/?$/i,
  小红书:
    /\/(?:creator\/(?:home\/personal_info|user\/info|user_info|user\/profile|personal_info)|user\/(?:selfinfo|me|self)|galaxy\/(?:user\/info|creator\/info))\/?$/i,
  哔哩哔哩:
    /^\/(?:x\/web-interface\/nav|x\/member\/web\/(?:account|index|user\/info)|x\/space\/myinfo|x\/member\/web\/account\/info)\/?$/,
  快手: /\/(?:user\/(?:info|profile|current|brief)|creator\/(?:user\/info|profile|info)|account\/info|userInfo|getUserInfo|profile\/userInfo)\/?$/i,
}
export function isSelfRoute(pt, href) {
  try {
    const u = new URL(href)
    return (
      u.protocol === 'https:' &&
      homeDomains[pt]?.includes(u.hostname) &&
      selfRoutes[pt].test(u.pathname) &&
      !Array.from(u.searchParams.keys()).some((k) =>
        /^(?:mid|uid|user_?id|target_?id|author_?id|sec_uid)$/i.test(k)
      )
    )
  } catch {
    return false
  }
}
export function cleanName(value) {
  if (typeof value !== 'string') return ''
  const name = value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim()
  if (
    !name ||
    [...name].length > 80 ||
    /^(?:未登录|登录|登陆|请登录|扫码登录|登录注册|个人中心|个人主页|用户中心|创作者中心|创作服务平台|首页|发布作品|账号管理|退出登录|系统通知|暂无昵称|游客|undefined|null|--|UID[:： ]?\d+|1\d{10})$/i.test(
      name
    ) ||
    /https?:\/\//i.test(name)
  )
    return ''
  return name
}
function imageUrl(value) {
  const first = Array.isArray(value)
    ? value[0]
    : value?.url_list?.[0] || value?.urlList?.[0] || value?.url || value
  if (typeof first !== 'string' || first.length > 4096) return ''
  try {
    const u = new URL(first.startsWith('//') ? 'https:' + first : first)
    if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password) return ''
    u.protocol = 'https:'
    return u.href
  } catch {
    return ''
  }
}
export function readSelf(pt, body) {
  if (
    !body ||
    (body.code && String(body.code) !== '0' && String(body.code) !== '200') ||
    body.success === false ||
    body.result === 0
  )
    return null
  const base = body.data || body
  for (const p of [
    base.userInfo,
    base.basic_info,
    base.personalInfo?.userInfo,
    base.personal_info?.user_info,
    base.accountInfo,
    base.userBaseInfo,
    base.user_info,
    base.user,
    base.account,
    base.personalInfo,
    base.personal_info,
    base.creatorInfo,
    base.creator_info,
    base.profile,
    base.basicInfo,
    base.baseInfo,
    base,
  ]) {
    if (!p || p.isLogin === false || p.is_login === false || p.loggedIn === false) continue
    const nickname = cleanName(
      p.nickname || p.nickName || p.nick_name || p.uname || p.userName || p.user_name || p.name
    )
    if (!nickname) continue
    const url = imageUrl(
      p.avatar_thumb ||
        p.avatar_medium ||
        p.avatarThumb ||
        p.avatar_larger ||
        p.avatarLarge ||
        p.avatarMedium ||
        p.headImg ||
        p.headImage ||
        p.head_photo ||
        p.avatar_url ||
        p.avatarUrl ||
        p.avatar ||
        p.headUrl ||
        p.userHead ||
        p.headurl ||
        p.face ||
        p.imageb ||
        p.image ||
        p.portrait
    )
    const id =
      pt === '哔哩哔哩' ? p.mid : pt === '抖音' ? p.uid || p.user_id : p.userId || p.user_id || p.userid
    const reference =
      (!Number.isSafeInteger(id) && typeof id !== 'string') ||
      !id ||
      id === '0' ||
      !/^[-_a-zA-Z0-9]{2,90}$/.test(String(id))
        ? ''
        : String(id)
    if (url || reference) return { nickname, url, reference }
  }
  return null
}
export function onCreator(page, pt) {
  try {
    return (
      new URL(page.url()).origin === new URL(sites[pt].index).origin &&
      !/\/(?:login|passport|signin|auth)(?:\/|$)/i.test(new URL(page.url()).pathname)
    )
  } catch {
    return false
  }
}
// Executed in the creator UI. Consider account headers and profile cards, never posts or recommendations.
export function inspectHeader(pt) {
  const visible = (e) =>
    e &&
    e.getClientRects().length &&
    getComputedStyle(e).visibility !== 'hidden' &&
    getComputedStyle(e).display !== 'none'
  const gate = [...document.querySelectorAll('[class*="login" i],[class*="qrcode" i],[role=dialog]')].some(
    (el) =>
      visible(el) &&
      /扫码登录|手机号登录|验证码登录|请先登录|扫码登陆|扫码验证|安全验证|滑动验证/.test(el.innerText || '')
  )
  if (
    gate ||
    /扫码登录|验证码登录|手机扫码登陆|扫码后即可登录|短信登录|手机号登录|请先登录/.test(
      document.body?.innerText?.slice(0, 1600) || ''
    )
  )
    return { gate: true }
  const rejected =
    'article,[class*="recommend" i],[class*="comment" i],[class*="ranking" i],[class*="follower" i],[class*="message-list" i],[class*="video-card" i],[class*="work-item" i],[class*="feed-item" i],[class*="fans-list" i]'
  const pageReady = /发布作品|投稿管理|发布笔记|上传视频|作品管理|创作首页|粉丝总数|数据中心|内容管理/.test(
    document.body?.innerText?.slice(0, 3000) || ''
  )
  const precise = {
    抖音: '[data-e2e="user-info"],[data-e2e="creator-info"],[class*="creatorInfo"],[class*="account-info"],[class*="userInfo"]',
    小红书:
      '.creator-wrapper,.creator-info,.user-info,.user-profile,.personal-info,.account-info,.creator-header',
    哔哩哔哩:
      '.bcc-head,.user-info,.user-info-wrap,.home-user-info,.header-entry-mini,.nav-user-center,.header-avatar-wrap',
    快手: '.user-info,.userInfo,.profile-info,.account-info,.creator-info,[class*="userInfo"]',
  }[pt]
  const general =
    '[class*="user-info" i],[class*="userinfo" i],[class*="accountInfo" i],[class*="account-info" i],[class*="personalInfo" i],[class*="creator-info" i],[class*="profile-info" i],[class*="user-card" i],[class*="userCard" i],[class*="user_center" i],[class*="user-center" i],[class*="creator-card" i],[class*="user_info" i],[class*="profile-card" i],header,[role=banner],[class*="header" i]'
  const nameSel =
    '[data-e2e="user-name"],[class*="nickname" i],[class*="nick-name" i],[class*="nick_name" i],[class*="user-name" i],[class*="user_name" i],[class*="username" i],[class*="account-name" i],[class*="creator-name" i],[class*="author-name" i],[class*="profile-name" i],.uname,.user-nick,.name,[class^="name-"],[class^="name_"]'
  const avatarSel =
    'img[class*="avatar" i],[class*="avatar" i] img,img[alt*="头像"],img[class*="portrait" i],img[class*="head-img" i],img[class*="user-img" i],img[class*="headImg" i],img[class*="headIcon" i],img[class*="userHead" i],[class*="avatar" i]'
  const candidates = []
  function pair(root, name, face, priority) {
    if (
      !visible(root) ||
      root.closest(rejected) ||
      !name ||
      name.length > 80 ||
      name.includes('\n') ||
      /登录|扫码|我的主页|创作者中心|个人中心|关注我们|切换账号|头像|上传作品|发布作品|会员购/.test(name)
    )
      return
    let url = ''
    if (face && visible(face)) {
      const rect = face.getBoundingClientRect()
      if (
        rect.width >= 16 &&
        rect.width <= 240 &&
        rect.height >= 16 &&
        rect.width / rect.height < 1.4 &&
        rect.width / rect.height > 0.7
      ) {
        url =
          face.currentSrc ||
          face.src ||
          getComputedStyle(face).backgroundImage.match(/^url\(["']?([^"')]+)["']?\)$/)?.[1] ||
          ''
        if (/qr[-_]?code|sprite|favicon|placeholder|default-avatar|logo\./i.test(url)) url = ''
      }
    }
    if (!url && (!pageReady || priority < 12)) return
    candidates.push({
      nickname: name,
      url,
      score: priority + (url ? 32 : 0) + (root.getBoundingClientRect().top < 180 ? 4 : 0),
    })
  }
  const usable = (e) => visible(e) && !e.closest(rejected)
  const roots = new Set(document.querySelectorAll(precise + ',' + general))
  for (const el of document.querySelectorAll(nameSel + ',' + avatarSel)) {
    if (!usable(el)) continue
    for (
      let parent = el.parentElement, depth = 0;
      parent && parent !== document.body && depth < 4;
      depth++, parent = parent.parentElement
    ) {
      if (
        parent.getBoundingClientRect().height < 350 &&
        /抖音号[：:]|小红书号[：:]|快手号[：:]|UID[：:]|粉丝数|粉丝总数/.test(parent.innerText || '')
      )
        roots.add(parent)
    }
  }
  for (const root of [...roots].slice(0, 100)) {
    if (!usable(root)) continue
    let names = [...root.querySelectorAll(nameSel)].filter(usable)
    const score = root.matches(precise) ? 18 : root.matches(general) ? 8 : 12
    if (!names.length && score >= 12)
      names = [...root.querySelectorAll('h1,h2,h3,[class*="name" i]')].filter(usable)
    const face = [...root.querySelectorAll(avatarSel)]
      .filter(usable)
      .sort((a, b) => Number(b.tagName === 'IMG') - Number(a.tagName === 'IMG'))[0]
    const list = [...root.querySelectorAll('img')].filter(usable)
    const image = face || (score >= 12 && list.length === 1 ? list[0] : null)
    if (names.length === 1) {
      const el = names[0]
      const name = (el.title || el.innerText || '').trim()
      pair(root, name, image, score)
    } else if (!names.length && image && image.title && score >= 12)
      pair(root, image.title.trim(), image, score - 3)
  }
  candidates.sort((a, b) => b.score - a.score)
  const best = candidates[0]
  if (!best || candidates.some((x) => x.score === best.score && x.nickname !== best.nickname))
    return { pageReady }
  return { pageReady, nickname: best.nickname, url: best.url }
}

// Decode only the matching avatar the platform already displayed, downsample to PNG, and discard the URL.
export async function avatarPng(page, url, response) {
  if (!url) return null
  let encoded = ''
  if (
    response &&
    response.ok() &&
    /^image\/(?:png|jpe?g|webp|avif|gif|x-icon)(?:;|$)/i.test(response.headers()['content-type'] || '') &&
    Number(response.headers()['content-length'] || 0) < 3 * 1024 * 1024
  ) {
    const buf = await response.buffer().catch(() => null)
    if (buf && buf.length < 3 * 1024 * 1024) encoded = Buffer.from(buf).toString('base64')
  }
  const image = await page
    .evaluate(
      async ({ url, encoded }) => {
        try {
          let source = [...document.images].find(
            (img) => (img.currentSrc || img.src) === url && img.complete && img.naturalWidth
          )
          if (encoded) {
            const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
            source = await createImageBitmap(new Blob([bytes]), { resizeWidth: 128, resizeHeight: 128 })
          }
          if (!source) return ''
          const c = document.createElement('canvas')
          c.width = 128
          c.height = 128
          c.getContext('2d').drawImage(source, 0, 0, 128, 128)
          source.close?.()
          return c.toDataURL('image/png').split(',')[1]
        } catch {
          return ''
        }
      },
      { url, encoded }
    )
    .catch(() => '')
  return image ? Buffer.from(image, 'base64') : null
}
export function watchProfile(page, pt) {
  let current = null,
    metrics = {},
    stopped = false,
    revision = 0
  const images = new Map()
  function reset(frame) {
    if (frame === page.mainFrame()) {
      current = null
      metrics = {}
      revision++
      images.clear()
    }
  }
  async function listen(r) {
    if (stopped || !r.ok() || r.frame() !== page.mainFrame()) return
    const kind = r.request().resourceType()
    if (kind === 'image') {
      if (images.size >= 160) images.delete(images.keys().next().value)
      images.set(r.url(), r)
      return
    }
    if (!['xhr', 'fetch'].includes(kind) || !onCreator(page, pt) || !isSelfRoute(pt, r.url())) return
    const version = revision
    const body = await r.json().catch(() => null)
    if (stopped || version !== revision || !onCreator(page, pt)) return
    Object.assign(metrics, profileMetrics(pt, body))
    const p = readSelf(pt, body)
    if (!stopped && version === revision && p) {
      if (current?.nickname === p.nickname) {
        p.reference ||= current.reference
        p.url ||= current.url
      }
      current = p
    }
  }
  function observe(r) {
    listen(r).catch(() => {})
  }
  page.on('framenavigated', reset)
  page.on('response', observe)
  return {
    async metrics() {
      if (stopped || !onCreator(page, pt)) return {}
      if (pt === '哔哩哔哩') return biliMetrics(await page.evaluate(biliOverview).catch(() => []))
      return { ...metrics }
    },
    async read() {
      if (!onCreator(page, pt)) return { gate: true }
      const ui = await page.evaluate(inspectHeader, pt).catch(() => ({ gate: true }))
      if (ui.gate || !onCreator(page, pt)) return { gate: true }
      const nickname = cleanName(current?.nickname || ui.nickname)
      const url = ui.nickname === nickname && ui.url ? ui.url : current?.url
      return { nickname, reference: current?.reference || '', url, pageReady: ui.pageReady || !!current }
    },
    async picture(data) {
      if (!onCreator(page, pt) || !data?.nickname) return null
      for (const url of new Set([data.url, current?.url])) {
        if (!url) continue
        const key = url.split('#')[0]
        const response =
          images.get(key) ||
          (pt === '哔哩哔哩' && key.includes('.hdslb.com/bfs/face/')
            ? [...images.entries()].find(([s]) => s.split('@')[0] === key.split('@')[0])?.[1]
            : null)
        const pic = await avatarPng(page, url, response)
        if (pic) return pic
      }
      return null
    },
    stop() {
      stopped = true
      page.off('framenavigated', reset)
      page.off('response', observe)
      current = null
      images.clear()
    },
  }
}
