import { declarations, describeDy, needsReview, pendingItems } from './publish.js'

export const channels = {
  抖音: {
    short: '抖音',
    title: '标题',
    body: '作品描述',
    tag: '话题',
    max: 30,
    maxTags: 4,
    modes: { video: '发布视频', photo: '发布图文', panorama: '发布全景视频', article: '发布文章' },
    url: 'https://creator.douyin.com/creator-micro/content/post/video?enter_from=publish_page',
    statements: declarations,
  },
  小红书: {
    short: '小红书',
    title: '笔记标题',
    body: '笔记正文',
    tag: '笔记话题',
    max: 20,
    maxTags: 10,
    modes: { video: '视频笔记', photo: '图文笔记', article: '长文笔记' },
    url: 'https://creator.xiaohongshu.com/publish/publish?from=menu&target=video',
    statements: {
      none: '不添加声明',
      ai_generated: '笔记含 AI 合成内容',
      fiction: '虚构演绎，仅供娱乐',
      marketing: '内容包含营销广告',
    },
  },
  哔哩哔哩: {
    short: 'B 站',
    title: '稿件标题',
    body: '稿件简介',
    tag: '稿件标签',
    max: 80,
    maxTags: 10,
    modes: { video: '视频投稿', photo: '图文动态', article: '专栏文章' },
    url: 'https://member.bilibili.com/platform/upload/video/frame/',
    statements: {
      none: '内容无需标注',
      ai_generated: '含 AI 生成内容',
      fiction: '含虚构演绎内容',
      marketing: '内容含营销信息',
      personal_opinion: '个人观点，仅供参考',
      repost: '内容为转载',
      self_made_no_repost: '自制，未经允许禁止转载',
    },
  },
  快手: {
    short: '快手',
    title: '作品标题',
    body: '作品描述',
    tag: '作品话题',
    max: 80,
    maxTags: 4,
    modes: { video: '发布视频', photo: '发布图文' },
    url: 'https://cp.kuaishou.com/article/publish/video?tabType=1',
    statements: {
      none: '不添加声明',
      ai_generated: '含 AI 生成内容',
      fiction: '演绎情节，仅供娱乐',
      personal_opinion: '个人观点，仅供参考',
      repost: '素材来源于网络',
    },
  },
}
export function supports(pt, kind) {
  return Object.hasOwn(channels, pt) && Object.hasOwn(channels[pt].modes, kind)
}
export function typeLabel(pt, kind) {
  return channels[pt]?.modes[kind] || ''
}
export function creatorUrl(pt, kind) {
  if (pt === '抖音' && kind !== 'video') return 'https://creator.douyin.com/creator-micro/content/upload'
  if (pt === '哔哩哔哩' && kind === 'photo') return 'https://t.bilibili.com/'
  if (pt === '哔哩哔哩' && kind === 'article') return 'https://member.bilibili.com/platform/upload/text/edit'
  if (pt === '小红书' && kind === 'photo')
    return 'https://creator.xiaohongshu.com/publish/publish?from=menu&target=image'
  return channels[pt]?.url
}
export const blankSettings = () => ({
  statement: 'none',
  manual: false,
  autoSubmit: false,
  category: '',
  copyright: '',
  source: '',
  collection: '',
  product: '',
  noDownload: false,
  visibility: '',
  friends: '',
  place: '',
  music: '',
  activity: '',
  comments: '',
  group: '',
  partnership: '',
  downloads: '',
  topic: '',
  dynamic: '',
  subtitle: '',
  danmaku: '',
  collaborators: '',
  charging: '',
  chapters: '',
  duet: '',
  nearby: '',
  original: '',
  note: '',
})
export const emptySettings = () => ({
  小红书: blankSettings(),
  哔哩哔哩: blankSettings(),
  快手: blankSettings(),
})
const people = { key: 'friends', name: '@ 好友', hint: '填写昵称或账号' }
const place = { key: 'place', name: '添加地点', hint: '地点或门店' }
const music = { key: 'music', name: '配乐', hint: '音乐名或原声' }
const activity = { key: 'activity', name: '参加活动', hint: '活动名称' }
const comments = { key: 'comments', name: '评论权限', choices: ['所有人', '仅好友', '关闭评论'] }
const note = { key: 'note', name: '其他要求', hint: '需要在平台完成的设置' }
const originality = { key: 'original', name: '原创保护', choices: ['申请原创保护', '声明原创'] }
export function checklist(pt, kind) {
  const video = kind === 'video'
  if (pt === '小红书')
    return [
      { key: 'visibility', name: '笔记可见范围', choices: ['公开', '仅互相关注的好友可见', '仅自己可见'] },
      people,
      place,
      ...(kind === 'article' ? [] : [music]),
      activity,
      { key: 'group', name: '关联群聊', hint: '填写群聊名称' },
      { key: 'partnership', name: '品牌合作', hint: '合作品牌或报备信息' },
      { key: 'product', name: '关联商品', hint: '商品名或链接' },
      comments,
      { key: 'downloads', name: '允许保存', choices: ['允许', '不允许'] },
      originality,
      note,
    ]
  if (pt === '哔哩哔哩')
    return [
      { key: 'visibility', name: '谁可以看', choices: ['公开', '仅自己可见'] },
      { key: 'topic', name: '参与话题', hint: '官方话题或活动名称' },
      people,
      ...(kind === 'photo'
        ? []
        : [
            { key: 'collection', name: '加入合集', hint: '合集名称' },
            { key: 'dynamic', name: '同步动态', hint: '填写动态文案' },
          ]),
      ...(video
        ? [
            { key: 'collaborators', name: '联合投稿', hint: '合作 UP 主和分工' },
            { key: 'subtitle', name: '字幕设置', choices: ['允许观众投稿字幕', '关闭字幕投稿'] },
            { key: 'danmaku', name: '弹幕设置', choices: ['开启弹幕', '关闭弹幕'] },
            { key: 'chapters', name: '视频章节', hint: '时间点与章节标题' },
            { key: 'charging', name: '充电设置', choices: ['开启充电', '充电专属'] },
          ]
        : []),
      { key: 'comments', name: '评论设置', choices: ['开启评论', '关闭评论'] },
      note,
    ]
  if (pt === '快手')
    return [
      { key: 'visibility', name: '谁可以看', choices: ['公开', '好友可见', '仅自己可见'] },
      { key: 'nearby', name: '同城展示', choices: ['允许同城展示', '不在同城展示'] },
      place,
      people,
      music,
      activity,
      { key: 'collection', name: '加入合集', hint: '填写合集名称' },
      ...(video
        ? [{ key: 'duet', name: '允许同框', choices: ['允许同框', '不允许同框'] }]
        : [{ key: 'product', name: '挂载商品', hint: '填写商品名' }]),
      comments,
      originality,
      note,
    ]
  return []
}
export function manualLines(pt, kind, o) {
  return checklist(pt, kind)
    .filter((f) => o?.[f.key] && !(pt === '小红书' && kind === 'video' && f.key === 'visibility'))
    .map((f) => f.name + ' · ' + o[f.key])
}
export function requiresManual(pt, kind, o) {
  if (pt === '抖音') return needsReview(kind, o)
  return (
    kind !== 'video' ||
    (pt === '小红书' && (o?.autoSubmit !== true || !o.visibility)) ||
    !!o?.manual ||
    manualLines(pt, kind, o).length > 0 ||
    (pt === '哔哩哔哩' && (!o?.category || !o?.copyright || o?.copyright === '转载'))
  )
}
export function describeChannel(pt, kind, o, direct = false) {
  if (pt === '抖音') return describeDy(kind, o, direct)
  if (!o || !channels[pt]) return []
  const lines = ['声明 · ' + (channels[pt].statements[o.statement] || '未指定')]
  if (pt === '哔哩哔哩' && kind !== 'photo') {
    lines.push('分区 · ' + (o.category || '在 B 站选择'))
    lines.push('稿件类型 · ' + (o.copyright || '在 B 站选择'))
    if (o.source) lines.push('转载来源 · ' + o.source)
  }
  if (pt === '小红书' && o.collection) lines.push('笔记合集 · ' + o.collection)
  if (pt === '小红书' && (kind === 'video' || direct)) {
    lines.push('笔记可见范围 · ' + (o.visibility || '平台默认'))
    if (!direct && !requiresManual(pt, kind, o)) lines.push('自动发布 · 确认后提交一次，自动核验笔记管理记录')
  }
  if (pt === '快手' && kind === 'video') {
    if (o.product) lines.push('货架商品 · ' + o.product)
    if (o.noDownload) lines.push('禁止下载此作品')
  }
  if (direct && ['快手', '哔哩哔哩'].includes(pt) && o.visibility) lines.push('谁可以看 · ' + o.visibility)
  if (!direct && requiresManual(pt, kind, o))
    lines.push('需在' + channels[pt].short + '页面完成确认', ...manualLines(pt, kind, o))
  return lines
}
export function taskOptions(t) {
  const options = t.pt === '抖音' ? t.dy : t.channel
  const lines = describeChannel(t.pt, t.kind, options, t.direct)
  return t.direct ? ['工坊直发 · 单次提交', ...lines] : lines
}

// Only an explicit direct dispatch uses these rules. Old drafts and the CLI
// keep their saved review and confirmation semantics.
export function directIssue(pt, kind, o = {}) {
  if (!supports(pt, kind)) return '此平台未接入该作品类型'
  if (o?.manual) return '请关闭手动确认'
  if (pt === '小红书' && !o?.visibility) return '请选择笔记可见范围'
  if (pt === '哔哩哔哩' && kind !== 'photo') {
    if (!o?.copyright || !o.category?.trim()) return '请选择稿件类型并填写分区'
    if (o.copyright === '转载' && !o.source?.trim()) return '请填写转载来源'
  }
  const extras = pt === '抖音' ? pendingItems(o) : manualLines(pt, kind, { ...o, visibility: '' })
  if (extras.length) return '直发暂不支持「' + extras[0].split(' · ')[0] + '」，请清空该项或保存草稿'
  return ''
}
