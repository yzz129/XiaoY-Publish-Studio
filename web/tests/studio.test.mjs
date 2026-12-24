import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { serve } from '../server/index.mjs'
import { metricsFromText, outcome, intact } from '../server/browser.mjs'
import { Studio } from '../server/store.mjs'
import { run } from '../assistant.mjs'
mkdirSync(resolve('../checks'), { recursive: true })
const scratch = () => mkdtempSync(resolve('../checks/test-'))
const fixture = async (
  t,
  publish = () => {
    throw Error('禁止联网')
  }
) => {
  const dir = scratch()
  const s = await serve({ port: 0, dir, driver: { publish, sessions: new Map(), busy: new Set() } })
  t.after(() => s.close())
  const base = 'http://127.0.0.1:' + s.port + '/api/'
  const send = (path, body, headers = {}) =>
    fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'X-Xiaoy': 'studio', ...headers },
      body: Buffer.isBuffer(body) ? body : JSON.stringify(body),
    })
  const api = async (path, body) => {
    const res = await send(path, body),
      v = await res.json()
    if (!res.ok) throw Error(v.error)
    return v
  }
  const add = (name = 'A', pt = '抖音') => api('account', { name, pt })
  const upload = (src = 'abcdef') => api('media?ext=.mp4', Buffer.from(src))
  const plan = async (accounts, options = {}) => ({
    accounts,
    files: [{ id: (await upload()).id, name: 'A.mp4', title: '示例' }],
    ...options,
  })
  return { dir, s, send, api, add, upload, plan, db: s.db }
}
test('仅允许本机来源，变更须带专用请求头', async (t) => {
  const { send, api } = await fixture(t)
  const home = await api('home')
  assert.equal(home.platforms.length, 10)
  assert.deepEqual(
    home.platforms.slice(0, 4).map((p) => p.goal),
    [3, 2, 2, 1]
  )
  assert.equal((await send('home', undefined, { origin: 'https://example.com' })).status, 403)
  assert.equal((await send('account', { pt: '快手', name: '1' }, { 'X-Xiaoy': '' })).status, 403)
})
test('小红书自动提交需显式开启和可见范围，恢复必须核实且不重发', async (t) => {
  const { api, db, plan, add, upload } = await fixture(t)
  const { id } = await add('双猫', '小红书')
  db.markLogin(id, true)
  const opt = { autoSubmit: true, statement: 'ai_generated' }
  const p = await plan([id], { channels: { 小红书: opt } })
  await assert.rejects(api('draft', p), /可见范围/)
  Object.assign(opt, { visibility: '公开' })
  const media = p.files[0]
  Object.assign(media, { width: 1440, height: 2560, name: '双猫2K.mp4' })
  const [job] = (await api('draft', p)).ids
  const fresh = db.task(job)
  assert.equal(videoOptions(fresh).manualFinish, false)
  assert.equal(videoOptions({ ...fresh, channel: { ...opt, autoSubmit: undefined } }).manualFinish, true)
  assert.equal(videoOptions({ ...fresh, channel: { ...opt, note: '补充设置' } }).manualFinish, true)
  assert.equal(videoOptions({ ...fresh, channel: { ...opt, manual: true } }).manualFinish, true)
  const restore = { id: job, confirm: job, updated: fresh.updated }
  await assert.rejects(api('restore-video', restore), /重新核对/)
  db.setState(job, 'review', '模拟执行中断')
  const last = db.task(job)
  restore.updated = last.updated
  await assert.rejects(api('restore-video', { ...restore, confirm: 'wrong' }), /重新核对/)
  await assert.rejects(api('restore-video', { ...restore, updated: 1 }), /重新核对/)
  p.files[0].id = (await upload('different')).id
  const [duplicate] = (await api('draft', p)).ids
  await assert.rejects(api('check', { ids: [duplicate] }), /同名任务/)
  await api('restore-video', restore)
  const restored = db.task(job)
  assert.equal(restored.video, fresh.video)
  assert.equal(restored.state, 'draft')
  assert.equal(restored.info.height, 2560)
  assert.equal(restored.channel.autoSubmit, false)
  assert.equal(restored.scheduled, 0)
  assert.equal(restored.channel.statement, 'ai_generated')
  assert.equal(restored.channel.visibility, '公开')
  await assert.rejects(api('restore-video', restore), /重新核对/)
  assert.equal(db.home().counts.queued, 0)
  assert.equal((await api('account-browser', { id, edge: true })).ready, 0)
  assert.equal(db.account(id).edge, 1)
  assert.equal(db.task(job).account, id)
  const dy = await add('其他账号')
  assert.equal((await api('account-browser', { id: dy.id, edge: true })).edge, 1)
})
test('流式导入按内容去重，支持分段读取并校验文件', async (t) => {
  const { upload, send, db, dir } = await fixture(t)
  const [one, two] = await Promise.all([upload(), upload()])
  assert.equal(one.id, two.id)
  assert.equal(readdirSync(join(dir, 'media')).length, 1)
  const r = await send('media?id=' + one.id, undefined, { Range: 'bytes=1-3' })
  assert.equal(r.status, 206)
  assert.equal(await r.text(), 'bcd')
  assert.equal((await send('media?id=' + one.id, undefined, { Range: 'bytes=8-' })).status, 416)
  const asset = db.asset(one.id)
  await intact(asset)
  writeFileSync(asset.path, 'xxxxxx')
  await assert.rejects(intact(asset), /素材内容/)
  assert.deepEqual(readdirSync(join(dir, 'temp')), [])
})
test('批量草稿事务回滚，编辑失败保留原稿，登录及明确确认拦截', async (t) => {
  const { plan, api, add, db } = await fixture(t)
  const a = await add(),
    b = await add('B', '哔哩哔哩')
  const p = await plan([a.id, b.id], { category: '生活' })
  const { ids } = await api('draft', p)
  assert.equal(db.task(ids[1]).category, '生活')
  assert.equal(db.task(ids[0]).category, '')
  await assert.rejects(api('draft', { ...p, replaces: ids[0] }), /相同视频/)
  assert.equal(db.task(ids[0]).state, 'draft')
  await assert.rejects(api('check', { ids }), /请先扫码/)
  db.markLogin(a.id, true)
  await assert.rejects(api('approve', { ids, confirm: ids.join(',') }), /请先扫码/)
  assert.equal(db.task(ids[0]).state, 'draft')
  db.markLogin(b.id, true)
  await assert.rejects(api('approve', { ids, confirm: ids[0] }), /明确确认/)
  const next = await api('draft', {
    ...p,
    accounts: [a.id],
    replaces: ids[0],
    scheduled: Date.now() + 300000,
  })
  assert.equal(db.task(ids[0]).state, 'cancelled')
  await api('approve', { ids: next.ids, confirm: next.ids[0] })
  assert.equal(db.home().counts.queued, 1)
  await api('cancel', { id: next.ids[0] })
  assert.equal(db.home().counts.queued, 0)
})
test('相同账号不重复发送，异常回执人工处理，单队列串行执行', async (t) => {
  let running = 0,
    peak = 0,
    total = 0
  const { plan, api, add, db } = await fixture(t, async (j) => {
    peak = Math.max(peak, ++running)
    total++
    await wait(15)
    running--
    if (j.name === 'A') throw Error('网络中断')
    return outcome({ status: true, publishVerified: true, publishWorkUrl: 'https://www.douyin.com/video/42' })
  })
  const a = await add(),
    b = await add('B')
  db.markLogin(a.id, true)
  db.markLogin(b.id, true)
  const p = await plan([a.id, b.id])
  const { ids } = await api('draft', p)
  await api('approve', { ids, confirm: ids.join(',') })
  for (let i = 0; i < 50 && db.home().counts.done < 1; i++) await wait(20)
  assert.equal(peak, 1)
  assert.equal(total, 2)
  assert.equal(db.task(ids[0]).state, 'review')
  assert.equal(db.task(ids[1]).state, 'verified')
  await assert.rejects(api('draft', p), /相同视频/)
  await api('resolve', { id: ids[0], state: 'confirmed' })
  assert.equal(db.list({ state: 'today' }).count, 1)
  assert.equal(db.list({ state: 'attention' }).count, 0)
  assert.equal(db.home().counts.done, 1)
})
test('服务重启后不重发中断任务，超时排期拦截', async (t) => {
  const { dir, api, add, plan, db } = await fixture(t)
  const a = await add(),
    b = await add('B')
  const { ids } = await api('draft', await plan([a.id, b.id]))
  db.setState(ids[0], 'running', '执行中')
  db.setState(ids[1], 'queued', '排期')
  db.run('UPDATE tasks SET scheduled=? WHERE id=?', Date.now() - 16 * 60000, ids[1])
  const restarted = new Studio(dir)
  try {
    restarted.recover()
    assert.equal(restarted.task(ids[0]).state, 'review')
    assert.equal(restarted.claim(), false)
    assert.equal(restarted.task(ids[1]).state, 'blocked')
    assert.equal(restarted.claim(), undefined)
  } finally {
    restarted.db.close()
  }
})
test('统计区分零和缺失，歧义跳过，同一天增量更新', async (t) => {
  const { api, add } = await fixture(t)
  const { id } = await add()
  assert.deepEqual(metricsFromText('粉丝\n0\n累计获赞\n2,300\n累计评论\n1.2万\n收藏总数\n1\n收藏总数\n2'), {
    fans: 0,
    likes: 2300,
  })
  await api('stats', { id, fans: 0 })
  await api('stats', { id, likes: 5 })
  const rows = await api('stats')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].fans, 0)
  assert.equal(rows[0].likes, 5)
  assert.equal(rows[0].comments, null)
  await assert.rejects(api('stats', { id, fans: -1 }), /非负/)
})
test('助手仅准备草稿，提交要核对任务 ID 和登录状态', async (t) => {
  const { dir, add, s, db } = await fixture(t)
  const a = await add()
  writeFileSync(join(dir, 'sample.mp4'), 'only text used in test')
  const plan = join(dir, 'plan.json')
  writeFileSync(plan, JSON.stringify({ accounts: [a.id], files: ['sample.mp4'], tags: ['a', 'b'] }))
  const { ids } = await run(['prepare', plan], s.port)
  const job = await run(['show', ids[0]], s.port)
  assert.equal(job.state, 'draft')
  assert.equal(job.tags, 'a b')
  await assert.rejects(run(['submit', ids[0]], s.port), /明确确认/)
  await assert.rejects(run(['submit', ids[0], '--confirm', ids[0]], s.port), /请先扫码/)
  assert.equal(db.home().counts.queued, 0)
})
test('四个平台引擎独立加载，未确认结果不能标为已核验', async () => {
  const { default: engine } = await import('../engine/publish.cjs')
  assert.deepEqual(Object.keys(engine).sort(), ['blbl', 'dy', 'ks', 'xhs'])
  const code = readFileSync('engine/publish.cjs', 'utf8')
  assert.doesNotMatch(code, /node_modules\/electron|puppeteer-in-electron/)
  for (const reply of [
    null,
    { manual: true },
    { manual: 'blbl' },
    { status: true },
    { status: true, publishVerified: true, needsAttention: true },
  ])
    assert.equal(outcome(reply).state, 'review')
  assert.equal(outcome({ status: true, publishVerified: true, publishWorkUrl: 'https://fake.com/' }).link, '')
})

test('网页快捷入口冷启动、重复打开复用同一服务和数据库', async (t) => {
  const { ensureStudio } = await import('../open.mjs')
  const dir = scratch()
  const { service, url } = await ensureStudio({ port: 0, dir })
  t.after(() => service.close())
  assert.equal((await fetch(url)).status, 200)
  const reuse = await ensureStudio({ port: service.port, dir })
  assert.equal(reuse.url, url)
  assert.equal(reuse.service, undefined)
  const entries = readdirSync(dir).filter((n) => n.endsWith('.db'))
  assert.equal(entries.length, 1)
})

test('图文保留顺序，文章可纯文本，多账号按作品而非图片计数', async (t) => {
  const { api, add, db } = await fixture(t)
  const a = await add(),
    b = await add('B'),
    third = await add('C', '快手')
  const pics = await Promise.all(
    ['壹', '贰'].map(async (name) => ({
      id: (await api('media?ext=.png', Buffer.from(name))).id,
      name: name + '.png',
    }))
  )
  const post = {
    kind: 'photo',
    accounts: [a.id, b.id],
    files: pics,
    title: '两幅图',
    description: '正文',
    dy: { friends: '测试', music: '配乐' },
  }
  const { ids } = await api('draft', post)
  assert.equal(ids.length, 2)
  assert.deepEqual(db.task(ids[0]).images, pics)
  assert.equal(db.task(ids[1]).dy.music, '配乐')
  assert.equal(db.list({ kind: 'photo' }).count, 2)
  await assert.rejects(api('draft', post), /相同图文/)
  const cross = await api('draft', { ...post, accounts: [third.id] })
  assert.equal(db.task(cross.ids[0]).dy, null)
  await assert.rejects(
    api('draft', { accounts: [third.id], kind: 'article', title: '题', description: '文' }),
    /不支持/
  )
  await assert.rejects(api('draft', { ...post, files: [] }), /一张图片/)
  const article = {
    kind: 'article',
    accounts: [a.id],
    title: '图文与长文',
    description: '第一段\n第二段',
    summary: '摘要',
  }
  const a1 = await api('draft', article)
  const item = db.task(a1.ids[0])
  assert.equal(item.video, null)
  assert.equal(item.summary, '摘要')
  assert.equal(item.description, article.description)
  db.markLogin(a.id, true)
  assert.equal((await api('check', { ids: a1.ids }))[0].kind, 'article')
  await assert.rejects(api('draft', { ...article, description: '' }), /文章正文/)
})
test('多平台隔离双封面、创作声明、权限、合集与商品', async (t) => {
  const { api, add, db, plan } = await fixture(t)
  const { dyPayload } = await import('../server/douyin.mjs')
  const a = await add(),
    b = await add('另一平台', '快手')
  const horizontal = (await api('media?ext=.jpg', Buffer.from('横向'))).id
  const cover = (await api('media?ext=.jpg', Buffer.from('竖向'))).id
  const dy = {
    horizontal,
    statement: 'fiction',
    download: '允许',
    visibility: '好友可见',
    collection: '旅行',
    product: 'https://haohuo.jinritemai.com/views/product/item2?id=12345',
    shortTitle: '好物',
  }
  const p = await plan([a.id, b.id], { dy, cover })
  await assert.rejects(api('draft', { ...p, dy: { ...dy, shortTitle: '' } }), /短标题/)
  await assert.rejects(api('draft', { ...p, dy: { ...dy, visibility: '其他' } }), /可见范围/)
  const { ids } = await api('draft', p)
  const first = db.task(ids[0]),
    second = db.task(ids[1])
  assert.equal(first.cover, cover)
  assert.equal(first.dy.horizontal, horizontal)
  assert.equal(first.dy.visibility, '好友可见')
  assert.equal(second.dy, null)
  const data = dyPayload(first, db.asset(horizontal), 'test')
  assert.equal(data.metadata.horizontalCoverPath, db.asset(horizontal).path)
  assert.equal(data.metadata.creativeStatement, 'fiction')
  assert.equal(data.metadata.collection, '旅行')
  assert.equal(data.publishOptions.link.shortTitle, '好物')
  assert.equal(data.manualFinish, false)
  first.dy.location = '长沙'
  assert.equal(dyPayload(first, db.asset(horizontal), 'test').manualFinish, true)
})
test('抖音定时立即交给平台，排期回执与公开状态分开', async (t) => {
  const { api, add, db, plan } = await fixture(t)
  const a = await add()
  const p = await plan([a.id])
  const at = Math.floor(Date.now() / 60000) * 60000 + 3 * 3600000
  for (const nativeAt of [at - 2 * 3600000, at + 15 * 86400000, at + 1000]) {
    await assert.rejects(api('draft', { ...p, dy: { nativeAt } }), /定时/)
  }
  await assert.rejects(api('draft', { ...p, dy: { nativeAt: at, location: '某地' } }), /自动提交/)
  await assert.rejects(api('draft', { ...p, dy: { nativeAt: at }, scheduled: at }), /自动提交/)
  const { ids } = await api('draft', { ...p, dy: { nativeAt: at } })
  assert.equal(db.task(ids[0]).scheduled, 0)
  assert.equal(db.list().rows[0].nativeAt, at)
  assert.equal(
    outcome({ status: true, nativeScheduleAt: at, nativeScheduleVerified: true }).state,
    'scheduled'
  )
  assert.equal(outcome({ status: true, nativeScheduleAt: at, nativeScheduleVerified: false }).state, 'review')
})
test('全景视频单独归类，禁止超时和非视频替代', async (t) => {
  const { plan, api, db, add } = await fixture(t)
  const a = await add(),
    p = await plan([a.id], { kind: 'panorama' })
  p.files[0].duration = 3601
  await assert.rejects(api('draft', p), /1 小时/)
  p.files[0].duration = 45
  const { ids } = await api('draft', p)
  assert.equal(db.task(ids[0]).kind, 'panorama')
  const pic = await api('media?ext=.jpg', Buffer.from('not a video'))
  p.files[0].id = pic.id
  await assert.rejects(api('draft', p), /素材/)
})

import { videoOptions } from '../server/channels.mjs'
import { taskOptions, requiresManual } from '../shared/channels.js'
test('同一素材分别保存四个平台的标题、标签、封面、声明和执行方式', async (t) => {
  const { plan, api, add, db } = await fixture(t)
  const ids = []
  for (const pt of ['抖音', '小红书', '哔哩哔哩', '快手']) ids.push((await add(pt, pt)).id)
  const image = (await api('media?ext=.jpg', Buffer.from('local cover fixture'))).id
  const p = await plan(ids, {
    description: '通用介绍',
    tags: '共用',
    dy: { statement: 'ai_generated' },
    cover: image,
    channels: {
      小红书: { statement: 'marketing', collection: '读书', group: '分享群' },
      哔哩哔哩: { category: '音乐', copyright: '自制', statement: 'self_made_no_repost' },
      快手: { statement: 'fiction', product: '小Y的手工礼盒', noDownload: true },
    },
    copies: {
      小红书: { title: '笔记', tags: '春 夏 秋 冬 音乐', description: '仅小红书', cover: '' },
      哔哩哔哩: { title: '完整稿件' },
    },
  })
  const res = await api('draft', p)
  const [d, x, b, k] = res.ids.map((id) => db.task(id))
  assert.equal(d.ai, 1)
  assert.equal(d.channel, null)
  assert.equal(x.ai, 0)
  assert.equal(x.cover, null)
  assert.equal(x.title, '笔记')
  assert.equal(x.description, '仅小红书')
  assert.equal(x.tags, '春 夏 秋 冬 音乐')
  assert.equal(videoOptions(x).metadata.collection, '读书')
  assert.equal(videoOptions(x).manualFinish, true)
  assert.equal(b.title, '完整稿件')
  assert.equal(b.cover, image)
  assert.equal(videoOptions(b).manualFinish, false)
  assert.equal(k.title, '示例')
  assert.equal(k.description, '通用介绍')
  assert.equal(k.tags, '共用')
  assert.equal(k.category, '')
  assert.equal(videoOptions(k).metadata.creativeStatement, 'fiction')
  assert.equal(videoOptions(k).metadata.noDownload, true)
  assert.equal(videoOptions(k).publishOptions.link.enabled, true)
  assert.equal(videoOptions(k).manualFinish, false)
  assert.equal(outcome({ manual: 'ks' }).state, 'review')
  assert.match(taskOptions(x).join(' '), /分享群/)
  assert.doesNotMatch(taskOptions(b).join(' '), /分享群|手工礼盒/)
})
test('B 站转载来源必填，未选稿件类型、分区或选择人工项时停在平台核对', async (t) => {
  const { plan, add, api, db } = await fixture(t)
  const b = await add('B', '哔哩哔哩')
  const option = { category: '动画', copyright: '转载' }
  const p = await plan([b.id], { channels: { 哔哩哔哩: option } })
  await assert.rejects(api('draft', p), /转载来源/)
  option.source = '原作者与原作品链接'
  option.statement = 'self_made_no_repost'
  await assert.rejects(api('draft', p), /自制/)
  option.statement = 'none'
  const job = db.task((await api('draft', p)).ids[0])
  assert.equal(job.channel.statement, 'repost')
  assert.equal(videoOptions(job).manualFinish, true)
  assert.match(taskOptions(job).join(' '), /原作者/)
  for (const v of [
    { category: '音乐' },
    { copyright: '自制' },
    { copyright: '自制', category: '音乐', danmaku: '关闭弹幕' },
  ]) {
    assert.equal(requiresManual('哔哩哔哩', 'video', v), true)
  }
})
test('按平台拦截标题和话题超限，校验专属选项并保证整批回滚', async (t) => {
  const { plan, add, api, db } = await fixture(t)
  const x = await add('X', '小红书'),
    k = await add('K', '快手')
  const p = await plan([x.id, k.id], { tags: '一 二 三 四 五' })
  await assert.rejects(api('draft', p), /快手最多添加 4/)
  p.copies = { 快手: { tags: '一' }, 小红书: { title: '字'.repeat(21) } }
  await assert.rejects(api('draft', p), /小红书标题/)
  p.copies.小红书.title = '合规标题'
  p.channels = { 快手: { visibility: '未知' } }
  await assert.rejects(api('draft', p), /谁可以看/)
  p.channels.快手 = { statement: 'marketing' }
  await assert.rejects(api('draft', p), /快手不支持/)
  assert.equal(db.home().counts.drafts, 0)
  p.channels.快手 = { visibility: '仅自己可见', nearby: '不在同城展示' }
  const kTask = db.task((await api('draft', p)).ids[1])
  assert.equal(videoOptions(kTask).manualFinish, true)
  assert.match(taskOptions(kTask).join(' '), /不在同城展示/)
})
test('命令行支持各平台独立封面路径和按视频顺序覆盖标题', async (t) => {
  const { dir, add, s, db } = await fixture(t)
  const a = await add('X', '小红书')
  for (const f of ['1.mp4', '2.mp4', 'cover.jpg']) writeFileSync(join(dir, f), 'fixture ' + f)
  const plan = join(dir, 'plan.json')
  writeFileSync(
    plan,
    JSON.stringify({
      accounts: [a.id],
      files: ['1.mp4', '2.mp4'],
      channels: { 小红书: { collection: '收藏' } },
      copies: { 小红书: { titles: ['第一篇', '第二篇'], cover: 'cover.jpg', tags: ['一', '二'] } },
    })
  )
  const { ids } = await run(['prepare', plan], s.port)
  const job = db.task(ids[1])
  assert.ok(job.cover)
  assert.equal(job.title, '第二篇')
  assert.equal(job.tags, '一 二')
  assert.equal(job.channel.collection, '收藏')
})

test('B 站图文动态可省略本地标题，忽略视频封面、类型和分区', async (t) => {
  const { add, api, db } = await fixture(t)
  const { id } = await add('哔哩', '哔哩哔哩')
  const img = (await api('media?ext=.jpg', Buffer.from('local image fixture'))).id
  const { ids } = await api('draft', {
    accounts: [id],
    kind: 'photo',
    files: [{ id: img, name: '图.jpg' }],
    cover: img,
    description: '动态正文',
    channels: { 哔哩哔哩: { copyright: '转载', category: '音乐', topic: '小Y' } },
  })
  const job = db.task(ids[0])
  assert.equal(job.title, '图文动态')
  assert.equal(job.cover, null)
  assert.equal(job.category, '')
  assert.equal(job.channel.copyright, undefined)
  assert.match(taskOptions(job).join(' '), /小Y/)
  assert.equal(requiresManual(job.pt, job.kind, job.channel), true)
})

test('一键发布 · 8 个独立账号、12 类组合、队列回执且不重发', async (t) => {
  const sent = []
  const { api, db, add, upload } = await fixture(t, async (job) => {
    sent.push(job)
    return { state: 'submitted', message: '已收稿' }
  })
  const all = ['抖音', '抖音', '抖音', '小红书', '小红书', '哔哩哔哩', '哔哩哔哩', '快手']
  const ids = []
  for (const [i, pt] of all.entries()) {
    const account = await add('模拟' + i, pt)
    db.markLogin(account.id, true)
    ids.push(account.id)
  }
  const channels = {
    小红书: { visibility: '仅自己可见' },
    哔哩哔哩: { category: '动物圈', copyright: '自制' },
    快手: { visibility: '公开' },
  }
  const image = await api('media?ext=.png', Buffer.from('offline-image'))
  for (const [kind, n] of [
    ['video', 8],
    ['photo', 8],
    ['article', 7],
    ['panorama', 3],
  ]) {
    const media = kind === 'photo' ? image : await upload(kind)
    const body = {
      action: 'publish',
      kind,
      accounts: ids.slice(0, n),
      title: kind,
      description: '正文',
      channels,
      files: kind === 'article' ? [] : [{ id: media.id, name: kind, title: kind }],
    }
    const batch = await api('publish', body)
    assert.equal(batch.ids.length, n)
    await assert.rejects(api('publish', body), /相同/)
  }
  for (let n = 0; n < 100 && sent.length < 26; n++) await wait(20)
  assert.equal(sent.length, 26)
  assert.equal(new Set(sent.map((j) => j.pt + j.kind)).size, 12)
  assert.equal(new Set(sent.map((j) => j.id)).size, 26)
  for (const j of sent) {
    assert.equal(j.direct, true)
    assert.equal(db.task(j.id).state, 'submitted')
    if (j.pt === '小红书' && j.kind === 'video') assert.equal(j.channel.autoSubmit, true)
  }
  assert.equal(db.home().counts.attention, 0)
})

test('直发 · 账号未就绪、设置不全、过期草稿、同名拦截均不产生半批任务', async (t) => {
  const { api, db, add, plan } = await fixture(t)
  const a = await add(),
    b = await add('猫', '小红书')
  db.markLogin(a.id, true)
  const body = await plan([a.id, b.id], {
    action: 'publish',
    scheduled: Date.now() + 900000,
    channels: { 小红书: { visibility: '公开' } },
  })
  await assert.rejects(api('publish', { ...body, action: '' }), /一键发布/)
  await assert.rejects(api('publish', body), /验证账号/)
  db.markLogin(b.id, true)
  await assert.rejects(api('publish', { ...body, channels: {} }), /可见范围/)
  await assert.rejects(api('publish', { ...body, dy: { manual: true } }), /手动确认/)
  await assert.rejects(api('publish', { ...body, dy: { music: '指定音乐' } }), /配乐/)
  assert.equal(db.list({}).count, 0)
  const draft = await api('draft', body)
  const rows = draft.ids.map((id) => db.task(id))
  assert.equal(rows[0].direct, undefined)
  await assert.rejects(
    api('publish-drafts', { action: 'publish', rows: [rows[0], { ...rows[1], updated: 0 }] }),
    /草稿已变化/
  )
  assert.equal(db.home().counts.drafts, 2)
  assert.equal(db.home().counts.queued, 0)
  await api('publish-drafts', { action: 'publish', rows })
  assert.equal(db.home().counts.queued, 2)
  await assert.rejects(api('publish-drafts', { action: 'publish', rows }), /已处理|已变化/)
  db.setState(rows[1].id, 'review', '提交结果不确定')
  await assert.rejects(
    api('publish', {
      ...body,
      accounts: [b.id],
      files: [
        { id: (await api('media?ext=.mp4', Buffer.from('2K'))).id, name: '2k.mp4', title: rows[1].title },
      ],
    }),
    /同名任务/
  )
  assert.equal(db.list({}).count, 2)
})
