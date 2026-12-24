import { channels, checklist } from '../shared/channels.js'
import { declarations, emptyDy, manualFields, visibility, downloads, needsReview } from '../shared/publish.js'
import { validateDyNativeScheduleAt, buildVideoLinkOption } from '../engine/rules.mjs'
export function check(ok, message) {
  if (!ok) throw Object.assign(new Error(message), { status: 400 })
}
export function str(value, max, label, required = false) {
  const s = String(value ?? '').trim()
  check(!required || s, '请填写' + label)
  check(!s.includes('\0') && [...s].length <= max, label + '最多 ' + max + ' 个字')
  return s
}
export function checkNative(at) {
  const result = validateDyNativeScheduleAt(at)
  check(result.ok, result.error)
}
export function dyOptions(body, kind) {
  const raw = body.dy ?? {},
    dy = emptyDy()
  check(typeof raw === 'object' && !Array.isArray(raw), '请核对抖音选项')
  dy.statement = body.ai === true ? 'ai_generated' : (raw.statement ?? 'none')
  check(typeof dy.statement === 'string' && Object.hasOwn(declarations, dy.statement), '声明不支持')
  for (const [k, name] of Object.entries(manualFields)) dy[k] = str(raw[k], k === 'note' ? 500 : 120, name)
  dy.manual = raw.manual === true
  dy.nativeAt = Number(raw.nativeAt ?? 0)
  check(Number.isSafeInteger(dy.nativeAt) && dy.nativeAt >= 0, '抖音定时时间无效')
  if (dy.nativeAt) {
    check(
      !Number(body.scheduled) && !needsReview(kind, dy),
      '仅自动提交的普通视频可用抖音定时，请改用本机定时'
    )
    checkNative(dy.nativeAt)
  }
  dy.visibility = raw.visibility ?? dy.visibility
  check(visibility.includes(dy.visibility), '请检查抖音可见范围')
  if (kind === 'video') {
    dy.download = raw.download ?? dy.download
    check(visibility.includes(dy.visibility) && downloads.includes(dy.download), '请检查可见范围和下载权限')
    dy.collection = str(raw.collection, 80, '合集')
    dy.horizontal = str(raw.horizontal, 64, '横版封面')
    dy.product = str(raw.product, 2048, '商品链接')
    dy.shortTitle = str(raw.shortTitle, 10, '商品短标题')
    if (dy.product || dy.shortTitle) {
      check(dy.product && !dy.anchor, '请填写商品链接，商品和其他关联组件只能选一项')
      const result = buildVideoLinkOption('抖音', 'product', dy.product, { shortTitle: dy.shortTitle })
      check(result.ok && result.value?.enabled, result.error || '请检查商品链接')
    }
  }
  return dy
}

export function channelOptions(body, pt, kind) {
  const raw = body.channels?.[pt] ?? {}
  check(typeof raw === 'object' && !Array.isArray(raw), '请核对平台设置')
  const o = { statement: raw.statement ?? (body.ai ? 'ai_generated' : 'none'), manual: raw.manual === true }
  check(
    typeof o.statement === 'string' && Object.hasOwn(channels[pt].statements, o.statement),
    pt + '不支持该创作声明'
  )
  if (pt === '小红书') {
    o.collection = str(raw.collection, 80, '小红书合集')
    if (kind === 'video' && raw.autoSubmit === true && !o.manual) {
      check(raw.visibility, '请为自动发布选择笔记可见范围')
      o.autoSubmit = true
    }
  }
  if (pt === '哔哩哔哩' && kind !== 'photo') {
    o.category = str(raw.category ?? body.category, 40, 'B 站分区')
    o.copyright = str(raw.copyright, 10, '稿件类型')
    check(['', '自制', '转载'].includes(o.copyright), '请选择稿件类型')
    if (o.statement === 'repost') {
      check(o.copyright !== '自制', '请检查稿件类型与转载声明')
      o.copyright = '转载'
    }
    if (o.copyright === '转载') {
      check(o.statement !== 'self_made_no_repost', '转载稿件不能声明为自制')
      o.source = str(raw.source, 500, '转载来源', true)
      if (o.statement === 'none') o.statement = 'repost'
    }
  }
  if (pt === '快手' && kind === 'video') {
    o.noDownload = raw.noDownload === true
    o.product = str(raw.product, 200, '快手货架商品名称')
    if (o.product) {
      const result = buildVideoLinkOption(pt, 'product', o.product)
      check(result.ok && result.value?.enabled, result.error || '请核对货架商品名称')
    }
  }
  for (const field of checklist(pt, kind)) {
    const v = str(raw[field.key], field.key === 'note' ? 500 : 200, field.name)
    if (!v) continue
    if (field.choices) check(field.choices.includes(v), '请核对' + field.name)
    o[field.key] = v
  }
  return o
}
export function channelCopy(body, pt, kind) {
  const custom = body.copies?.[pt]
  check(!custom || (typeof custom === 'object' && !Array.isArray(custom)), '平台文案格式有误')
  const read = (key) => custom?.[key] ?? body[key]
  const tags = [
    ...new Set(
      str(read('tags'), 500, pt + '标签')
        .split(/[\s#,，;；、|]+/)
        .filter(Boolean)
    ),
  ]
  const max = channels[pt].maxTags
  check(tags.length <= max, pt + '最多添加 ' + max + ' 个' + channels[pt].tag)
  const description = str(
    read('description'),
    kind === 'article' ? 50000 : 5000,
    pt + (kind === 'article' ? '文章正文' : channels[pt].body),
    kind === 'article'
  )
  const summary = kind === 'article' ? str(read('summary'), 200, '文章摘要') : ''
  const dynamic = kind === 'photo' && pt === '哔哩哔哩'
  const cover = dynamic ? null : read('cover') || null
  const titleOf = (f) =>
    str(
      dynamic
        ? String(read('title') || '').trim() || '图文动态'
        : kind === 'article' || kind === 'photo'
          ? read('title')
          : (custom?.titles?.[f.id] ?? custom?.title ?? f.title),
      kind === 'article' ? 100 : channels[pt].max,
      pt + '标题',
      true
    )
  return { tags, description, summary, cover, titleOf }
}
