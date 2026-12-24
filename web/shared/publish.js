export const types = { video: '视频', photo: '图文', panorama: '全景视频', article: '文章' }
export const declarations = {
  none: '无需添加自主声明',
  ai_generated: '内容由 AI 生成',
  fiction: '虚构演绎，仅供娱乐',
  marketing: '内容含营销推广信息',
  personal_opinion: '内容为个人观点或见解',
  repost: '内容为转载信息',
}
export const visibility = ['平台默认', '公开', '好友可见', '仅自己可见']
export const downloads = ['不允许', '允许', '平台默认']
export const manualFields = {
  friends: '@ 好友',
  location: '添加位置',
  music: '配乐',
  activity: '参与活动',
  anchor: '关联组件',
  rights: '原创声明',
  duet: '合拍权限',
  comments: '评论权限',
  sync: '同步发布',
  note: '其他设置',
}
export const emptyDy = () => ({
  statement: 'none',
  collection: '',
  horizontal: '',
  visibility: '平台默认',
  download: '不允许',
  product: '',
  shortTitle: '',
  manual: false,
  nativeAt: 0,
  friends: '',
  location: '',
  music: '',
  activity: '',
  anchor: '',
  rights: '',
  duet: '',
  comments: '',
  sync: '',
  note: '',
})
export function pendingItems(o) {
  return Object.entries(manualFields)
    .filter(([k]) => o?.[k])
    .map(([k, v]) => v + ' · ' + o[k])
}
export function needsReview(kind, o) {
  return kind !== 'video' || o?.manual === true || pendingItems(o).length > 0
}
export function describeDy(kind, o, direct = false) {
  if (!o) return []
  const lines = [declarations[o.statement]]
  if (kind !== 'video' && o.visibility && o.visibility !== '平台默认')
    lines.push('可见范围 · ' + o.visibility)
  if (kind === 'video') {
    lines.push('可见范围 · ' + o.visibility, '允许保存 · ' + o.download)
    if (o.collection) lines.push('合集 · ' + o.collection)
    if (o.product) lines.push('商品 · ' + o.shortTitle + ' ' + o.product)
    if (o.horizontal) lines.push('已选择横版封面')
  }
  if (o.nativeAt)
    lines.push('抖音定时 · ' + new Date(o.nativeAt).toLocaleString('zh-CN') + '，确认后立即上传')
  if (!direct && needsReview(kind, o)) lines.push('抖音页面需手动确认', ...pendingItems(o))
  return lines
}
