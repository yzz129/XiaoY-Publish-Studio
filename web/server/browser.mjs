import { videoOptions, stageOther, openEditor, prepareVisibility } from './channels.mjs'
import { creatorUrl, supports } from '../shared/channels.js'
import { LoginFlow } from './login.mjs'
import { automaticXhs, publishXhs } from './xhs.mjs'
import { publishDirect } from './direct.mjs'
import { onCreator, watchProfile } from './profile.mjs'
import { join } from 'node:path'
import { existsSync, createReadStream } from 'node:fs'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import sites from '../engine/sites.json' with { type: 'json' }
import { check, definitions } from './store.mjs'

import { dyPayload, selectTab, stagePost } from './douyin.mjs'
const require = createRequire(import.meta.url)
const selectors = {
  抖音: 'input[name="upload-btn"]',
  小红书: 'input.upload-input[type=file]',
  快手: '#joyride-wrapper input[type=file]',
  哔哩哔哩: '.bcc-upload input[type=file]',
}
const delay = (ms) => new Promise((r) => setTimeout(r, ms))
export function metricsFromText(text) {
  const lines = text
      .split(/\n/)
      .map((s) => s.trim())
      .filter(Boolean),
    out = {}
  const aliases = {
    fans: ['粉丝总数', '总粉丝数', '粉丝数', '粉丝', '粉丝总量'],
    likes: ['获赞总数', '累计获赞', '获赞数', '获赞'],
    comments: ['累计评论', '评论总数'],
    favorites: ['收藏总数', '累计收藏', '被收藏数'],
  }
  for (const [key, labels] of Object.entries(aliases)) {
    const candidates = new Set()
    for (const [i, line] of lines.entries()) {
      if (!labels.includes(line)) continue
      const value = lines[i + 1]?.replace(/,/g, '')
      if (/^\d{1,12}$/.test(value)) candidates.add(Number(value))
    }
    if (candidates.size === 1) out[key] = [...candidates][0]
  }
  return out
}
export async function intact(asset) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(asset.path)) hash.update(chunk)
  check(hash.digest('hex') === asset.id, '素材内容已变化，请重新上传')
}
export function outcome(reply) {
  if (reply?.manual === 'dy')
    return { state: 'review', message: '已进入抖音人工确认环节。请完成任务详情中的待选项并在平台发布。' }
  if (reply?.nativeScheduleVerified === true && reply.status === true && !reply.needsAttention)
    return { state: 'scheduled', message: '抖音后台已核对排期，尚未确认作品公开' }
  if (reply?.nativeScheduleAt)
    return { state: 'review', message: '未能核实抖音定时结果，请查看平台排期，勿重复提交' }
  if (reply?.manual === 'ks')
    return { state: 'review', message: '快手作品待确认，请在创作者服务平台核对其余设置并提交' }
  if (reply?.manual === 'blbl')
    return { state: 'review', message: '请在 B 站核对分区、自制或转载来源、声明及其余投稿选项后提交' }
  if (reply?.manual)
    return { state: 'review', message: '小红书已进入人工确认环节，请在创作者页面核对封面、声明与文案后发布' }
  if (
    reply?.status === true &&
    reply.publishVerified === true &&
    !reply.publishAbnormal &&
    !reply.needsAttention
  ) {
    return {
      state: 'verified',
      message: '平台作品列表已核验',
      link: /^https:\/\/(?:[a-z0-9-]+\.)*(?:douyin\.com|kuaishou\.com|bilibili\.com|xiaohongshu\.com)\//i.test(
        reply.publishWorkUrl
      )
        ? reply.publishWorkUrl
        : '',
    }
  }
  return {
    state: 'review',
    message:
      reply?.status && !reply.publishAbnormal
        ? '收到提交信号，作品是否公开请在创作者中心核对'
        : '上传或回执未确认，请先核对平台记录，不自动重发',
  }
}
export class Browsers {
  constructor(db, { executable = '' } = {}) {
    this.db = db
    this.executable = executable
    this.sessions = new Map()
    this.busy = new Set()
    this.login = new LoginFlow(this, db)
  }
  async exclusive(id, fn) {
    check(!this.busy.has(id), '此账号正在操作，请稍后再试')
    this.busy.add(id)
    try {
      return await fn()
    } finally {
      this.busy.delete(id)
    }
  }
  async open(a, headless = false) {
    if (this.db.desktop)
      check(
        this.executable && existsSync(this.executable) && a.desktop,
        '工坊自带浏览器不可用，请检查程序目录'
      )
    const active = this.sessions.get(a.id)
    if (active?.connected) return active
    const edge = [
      'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    ]
    const exe = this.db.desktop
      ? this.executable
      : (a.edge
          ? edge
          : [process.env.XY_CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', ...edge]
        ).find((v) => v && existsSync(v))
    check(exe, a.edge ? '未找到 Microsoft Edge，请检查安装路径' : '未找到 Chrome 或 Edge')
    const { default: puppeteer } = await import('puppeteer-core')
    const browser = await puppeteer.launch({
      executablePath: exe,
      headless,
      pipe: true,
      defaultViewport: null,
      userDataDir: join(
        this.db.root,
        this.db.desktop ? 'profiles-desktop' : a.edge ? 'profiles-edge' : 'profiles',
        a.id
      ),
      args: ['--no-first-run', '--no-default-browser-check'],
      timeout: 30000,
    })
    this.sessions.set(a.id, browser)
    browser.once('disconnected', () => {
      if (this.sessions.get(a.id) === browser) this.sessions.delete(a.id)
    })
    return browser
  }
  async page(a, url) {
    const browser = await this.open(a)
    const page = (await browser.pages()).find((p) => p.url() === 'about:blank') || (await browser.newPage())
    // Don't use an old editor tab for another job.
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 })
    return page
  }
  async visit(a, area) {
    if (!area && !a.ready && selectors[a.pt]) return this.login.start([a.id])
    return this.exclusive(a.id, async () => {
      const site = sites[a.pt]
      const kind = typeof area === 'string' && area.startsWith('publish:') ? area.slice(8) : ''
      if (kind) check(supports(a.pt, kind), '此平台没有相应入口')
      const p = await this.page(
        a,
        kind ? creatorUrl(a.pt, kind) : area === 'works' ? site.listIndex || site.index : site.index
      )
      if (kind) {
        if (a.pt === '抖音') await selectTab(p, kind)
        else await openEditor(p, a.pt, kind)
      }
      await p.bringToFront()
      return { ok: true }
    })
  }
  async checkUpload(a, p, signal) {
    const selector = selectors[a.pt]
    check(selector, '请在该平台的创作者中心管理登录')
    try {
      await p.waitForSelector(selector, { timeout: 16000, signal })
      if (new URL(p.url()).origin !== new URL(sites[a.pt].upload).origin) return false
      return await p.evaluate(
        () =>
          !/(?:扫码登录|手机号登录|验证码登录|请先登录|安全验证|扫码登陆|滑动验证)/.test(
            document.body?.innerText?.slice(0, 2500) || ''
          )
      )
    } catch {
      return false
    }
  }
  async validate(a, p) {
    const ready = await this.checkUpload(a, p)
    this.db.markLogin(a.id, ready)
    return ready
  }
  async verify(a) {
    return this.login.start([a.id])
  }
  async collect(a, save = false) {
    return this.exclusive(a.id, async () => {
      const supported = !!selectors[a.pt]
      if (save) check(supported && a.ready, '请先验证账号')
      const active = this.sessions.get(a.id)?.connected
      const browser = await this.open(a, true)
      let p, profile
      try {
        p = await browser.newPage()
        if (supported) profile = watchProfile(p, a.pt)
        await p.goto(sites[a.pt].index, { waitUntil: 'domcontentloaded', timeout: 30000 })
        let matched = false
        for (let i = 0; i < 12; i++) {
          await delay(800)
          check(onCreator(p, a.pt), '请在账号管理中重新验证登录')
          if (!profile) {
            const metrics = metricsFromText(await p.evaluate(() => document.body?.innerText || ''))
            if (Object.keys(metrics).length) return { metrics }
            continue
          }
          const info = await profile.read()
          matched = this.db.matchesProfile(a, info)
          if (!matched) continue
          const metrics = await profile.metrics()
          if (!Object.keys(metrics).length || !onCreator(p, a.pt)) continue
          if (metrics.fans == null && i < 11) continue
          if (!save) return { metrics }
          return { metrics, ...this.db.snapshot(a.id, metrics, '平台同步') }
        }
        check(!supported || matched, '无法核对登录身份，请到账号管理同步资料')
        return { metrics: {} }
      } finally {
        profile?.stop()
        if (active) await p?.close().catch(() => {})
        else await browser.close().catch(() => {})
      }
    })
  }
  async publish(t) {
    const a = this.db.account(t.account)
    check(!this.db.desktop || (a.desktop && a.ready && t.desktop), '请先在桌面版连接此账号的独立浏览器')
    return this.exclusive(a.id, async () => {
      const video = t.video && this.db.asset(t.video, 'video'),
        cover = t.cover && this.db.asset(t.cover, 'image')
      const horizontal = t.dy?.horizontal && this.db.asset(t.dy.horizontal, 'image')
      const images = (t.images || []).map((i) => this.db.asset(i.id, 'image'))
      for (const asset of images) await intact(asset)
      if (horizontal) await intact(horizontal)
      if (video) await intact(video)
      if (cover) await intact(cover)
      if (t.direct && t.kind !== 'video') return publishDirect(this, a, t, { video, cover, images })
      const code = definitions.find((p) => p.pt === a.pt)?.code
      const fn = require('../engine/publish.cjs')[code]
      check(fn, '平台暂未接入自动发布')
      const active = this.sessions.has(a.id)
      let page
      if (!t.direct && !automaticXhs(t)) {
        page = await this.page(a, sites[a.pt].upload)
        if (!(await this.validate(a, page)))
          return { state: 'blocked', message: '未识别到登录后的上传入口，未上传' }
        if (a.pt === '抖音' && t.kind !== 'video') return stagePost(page, t, video ? [video] : images)
        if (t.kind !== 'video') return stageOther(page, t, images)
      }
      const data = {
        taskId: t.id,
        pt: a.pt,
        category: t.category,
        manualFinish: true,
        filePath: video.path,
        phone: a.name,
        textType: 'local',
        closeWindowAfterPublish: false,
        publishMode: 'publish',
        publishToDraft: false,
        show: true,
        publishOptions: {},
        data: {
          title: t.title,
          description: t.description,
          tags: t.tags.split(' ').filter(Boolean),
          coverPath: cover?.path || '',
          creativeStatement: t.ai ? 'ai_generated' : 'none',
          bt1: t.title,
          bdText: t.description,
          bq: t.tags,
        },
      }
      if (a.pt === '抖音') {
        const { metadata, ...dy } = dyPayload(t, horizontal, join(this.db.root, 'native-locks'))
        Object.assign(data, dy)
        Object.assign(data.data, metadata)
      } else {
        const { metadata, ...options } = videoOptions(t)
        Object.assign(data, options)
        Object.assign(data.data, metadata)
      }
      // Also force staging with older engine bundles during a rolling update.
      if (a.pt === '小红书') data.manualFinish = true
      const runHandler = async (tab) => {
        if (!tab.waitForTimeout) tab.waitForTimeout = delay
        let reply, timeout
        try {
          const expired = new Promise((_, reject) => {
            timeout = setTimeout(() => reject(Error('上传超时')), 45 * 60 * 1000)
          })
          await Promise.race([
            fn(
              tab,
              data,
              { isDestroyed: () => tab.isClosed() },
              {
                reply: (_, v) => {
                  reply ??= v
                },
              }
            ),
            expired,
          ])
          return reply
        } catch (err) {
          if (err.message === '上传超时') await tab.close().catch(() => {})
          throw err
        } finally {
          clearTimeout(timeout)
        }
      }
      if (automaticXhs(t)) {
        return publishXhs(this, a, t, video, cover, async (tab) => (await runHandler(tab))?.manual === 'xhs')
      }
      if (t.direct) {
        return publishDirect(this, a, t, { video, cover, images }, async (tab, submit) => {
          let result,
            attempted = false
          data.submitDirect = async () => {
            check(!attempted, '任务已处理')
            attempted = true
            result = await submit()
          }
          const reply = await runHandler(tab)
          return result || outcome(reply)
        })
      }
      const reply = await runHandler(page)
      const result = outcome(reply)
      if (reply?.manual) result.message += await prepareVisibility(page, t)
      if (result.state === 'verified' || result.state === 'scheduled') {
        await page.close().catch(() => {})
        if (!active) await this.sessions.get(a.id)?.close()
      }
      return result
    })
  }
}
export function scheduler(db, driver) {
  let running = false,
    closed = false,
    paused = false,
    timer
  async function tick() {
    if (running || closed || paused) return
    running = true
    clearTimeout(timer)
    try {
      for (;;) {
        if (closed || paused) break
        const task = db.claim(driver.busy)
        if (task === undefined) break
        db.changed()
        if (!task) continue
        let result
        try {
          result = await driver.publish(task)
        } catch (e) {
          result =
            e.status === 400
              ? { state: 'blocked', message: e.message }
              : { state: 'review', message: '浏览器操作中断，请先查看平台记录，避免重复发布' }
        }
        if (closed) break
        db.txn(() => db.setState(task.id, result.state, result.message, result.link))
        db.changed()
      }
    } finally {
      running = false
      if (!closed && !paused) {
        const next = db.get(
          "SELECT min(scheduled) AS at FROM tasks WHERE state='queued' AND " + (db.queueScope || '1')
        ).at
        if (next != null)
          timer = setTimeout(
            tick,
            Math.max(driver.busy?.size ? 1000 : 10, Math.min(next - Date.now(), 60000))
          )
      }
    }
  }
  const wake = () => {
    if (!running && !closed && !paused) {
      clearTimeout(timer)
      timer = setTimeout(tick, 15)
    }
  }
  db.on('update', wake)
  db.recover()
  wake()
  function pause() {
    paused = true
    clearTimeout(timer)
    db.off('update', wake)
  }
  const stop = () => {
    closed = true
    pause()
  }
  stop.pause = pause
  return stop
}
