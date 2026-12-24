import sites from '../engine/sites.json' with { type: 'json' }
import { check, definitions } from './store.mjs'
import { watchProfile, onCreator } from './profile.mjs'
import { setTimeout as delay } from 'node:timers/promises'

const intro = '请在弹出的创作者中心扫码，登录后保留窗口，工坊会自动读取昵称和头像。'
export class LoginFlow {
  constructor(browser, db, { interval = 1800, limit = 600000 } = {}) {
    this.browser = browser
    this.db = db
    this.interval = interval
    this.limit = limit
    this.active = null
    this.state = null
  }
  update(run, phase, message) {
    if (this.active !== run) return
    this.state = {
      id: run.ids[run.i],
      index: run.i + 1,
      total: run.ids.length,
      phase,
      message,
      running: !['finished', 'stopped', 'error', 'partial'].includes(phase),
    }
    this.db.changed()
  }
  start(ids, connectEdge = false) {
    check(!this.active, '已有窗口正在等待扫码，请先完成或结束本次登录')
    check(
      Array.isArray(ids) && ids.length > 0 && ids.length <= 24 && new Set(ids).size === ids.length,
      '请选择待登录账号'
    )
    for (const id of ids) {
      const a = this.db.account(id)
      check(definitions.find((p) => p.pt === a.pt)?.code, '此平台需要手动管理登录')
      check(!this.browser.busy.has(id), '此账号正在操作中')
      if (connectEdge) {
        check(
          !a.edge && !this.browser.sessions.get(id)?.connected,
          '请先关闭该账号的工坊窗口，或跳过已连接 Edge 的账号'
        )
        check(
          !this.db.get("SELECT 1 FROM tasks WHERE account=? AND state IN ('queued','running')", id),
          '请等待账号排队任务完成'
        )
      } else if (ids.length > 1) check(!a.ready, '请只选择待登录的账号')
    }
    const run = { ids: [...ids], i: 0, page: null, controller: new AbortController(), connectEdge }
    this.active = run
    this.update(run, 'opening', '正在打开独立的登录窗口…')
    this.pending = this.run(run)
    return { ok: true }
  }
  cancel() {
    const run = this.active
    if (run) {
      run.controller.abort()
      this.update(run, 'stopping', '正在停止识别，已同步的资料会保留。')
    } else {
      this.state = null
      this.db.changed()
    }
    return { ok: true }
  }
  async focus() {
    const page = this.active?.page
    check(page && !page.isClosed(), '登录窗口尚未打开或已关闭')
    await page.bringToFront()
    return { ok: true }
  }
  close() {
    const run = this.active
    this.active = null
    run?.controller.abort()
  }
  async run(run) {
    const cancelled = () => run.controller.signal.aborted
    try {
      for (; run.i < run.ids.length; run.i++) {
        if (cancelled()) break
        this.update(run, 'opening', '正在打开独立的登录窗口…')
        const a = this.db.account(run.ids[run.i])
        const result = await this.browser.exclusive(a.id, () =>
          this.follow(run, run.connectEdge ? { ...a, edge: 1 } : a)
        )
        if (cancelled()) break
        if (result.error) {
          this.update(run, 'error', result.error)
          return
        }
        if (result.partial) {
          this.update(run, 'partial', result.partial)
          return
        }
        if (run.i === run.ids.length - 1) {
          this.update(
            run,
            'finished',
            run.connectEdge
              ? '已核对原账号并连接独立 Edge。'
              : run.ids.length > 1
                ? this.db.desktop
                  ? '本轮账号均已验证，昵称已同步。'
                  : '本轮账号均已验证，昵称和头像已同步。'
                : '昵称和头像已同步，发布前请核对账号。'
          )
          return
        }
      }
    } catch (e) {
      if (!cancelled())
        this.update(
          run,
          'error',
          e?.status === 400 ? e.message : '登录窗口已关闭或页面暂时无法访问，请重新扫码或同步资料。'
        )
    } finally {
      if (cancelled()) this.update(run, 'stopped', '已停止自动识别，未更改其他账号。')
      if (this.active === run) this.active = null
    }
  }
  async follow(run, a) {
    const driver = this.browser
    const signal = run.controller.signal
    const wait = (ms) => delay(ms, undefined, { signal })
    const wasOpen = driver.sessions.has(a.id)
    if (run.connectEdge) check(!wasOpen, '请先关闭该账号的工坊窗口')
    const browser = await driver.open(a)
    if (signal.aborted) {
      if (!wasOpen && (run.connectEdge || this.db.desktop)) await browser.close().catch(() => {})
      return {}
    }
    const page = (await browser.pages()).find((p) => p.url() === 'about:blank') || (await browser.newPage())
    run.page = page
    const source = watchProfile(page, a.pt)
    const endpoint = sites[a.pt]
    const start = Date.now()
    let verified = false,
      successful = false,
      expires = 0,
      attempt = 0,
      nextTry = 0
    let probe, upload
    try {
      await page.goto(endpoint.index, { waitUntil: 'domcontentloaded', timeout: 45000, signal })
      await page.bringToFront()
      this.update(
        run,
        'waiting',
        run.connectEdge
          ? '请用「' + a.pt + ' · ' + a.name + '」在手机上扫码。核对通过前保留原浏览器设置。'
          : intro
      )
      for (; Date.now() - start < this.limit && !signal.aborted; ) {
        if (page.isClosed()) return { error: '登录窗口已关闭。重新扫码后请保留窗口，等待资料同步。' }
        const info = await source.read()
        if (signal.aborted) return {}
        if (info.gate) {
          if (verified) return { error: '平台需要重新登录，请完成验证后重试。' }
          await wait(this.interval)
          continue
        }
        // Check the uploader in a separate tab only after the creator page is present.
        // Keep the user-facing QR page intact throughout the handoff.
        if (
          !verified &&
          Date.now() >= nextTry &&
          (info.nickname || info.pageReady || Date.now() - start > 12000)
        ) {
          this.update(run, 'checking', '正在核对上传入口，请保留登录窗口。')
          probe = await browser.newPage()
          upload = watchProfile(probe, a.pt)
          await page.bringToFront().catch(() => {})
          try {
            await probe.goto(endpoint.upload, { waitUntil: 'domcontentloaded', timeout: 30000, signal })
            verified = await driver.checkUpload(a, probe, signal)
          } catch {
            verified = false
          }
          if (signal.aborted) return {}
          if (!verified) {
            const self = await source.read()
            if (self.nickname && self.reference && self.pageReady && !self.gate) {
              const avatar = await source.picture(self)
              if (signal.aborted || page.isClosed()) return {}
              if (run.connectEdge) return { error: 'Edge 尚未通过上传页验证，原绑定保持不变。' }
              const error = this.db.syncProfile(a.id, { ...self, avatar }, false)
              if (error) return { error }
              return { partial: '已识别平台账号，上传入口暂未通过验证。请确认投稿权限后点击「重新验证」。' }
            }
            upload.stop()
            upload = null
            await probe.close().catch(() => {})
            probe = null
            attempt++
            this.update(run, 'waiting', '还未识别到上传入口。请在平台完成扫码及验证，工坊会自动重试。')
            nextTry = Date.now() + Math.min(60000, 15000 * attempt)
          } else {
            expires = Date.now() + Math.max(this.interval * 4, 6000)
            this.update(run, 'syncing', '已识别上传入口，正在同步昵称和头像…')
          }
        }
        if (verified) {
          const main = await source.read()
          if (main.gate || signal.aborted || !onCreator(probe, a.pt))
            return { error: '登录状态发生变化，请重新验证。' }
          const secondary = await upload.read()
          if (secondary.gate) return { error: '平台要求进一步验证，请完成后再试。' }
          const profile = main.nickname ? main : secondary
          if (main.reference && secondary.reference && main.reference !== secondary.reference) {
            if (!run.connectEdge) this.db.markLogin(a.id, false)
            return { error: '两个页面显示的账号不同，请核对后再登录。' }
          }
          let avatar = profile.nickname ? await (main.nickname ? source : upload).picture(profile) : null
          if (!avatar && main.nickname && secondary.nickname === main.nickname)
            avatar = await upload.picture(secondary)
          if ((profile.nickname && avatar) || Date.now() >= expires) {
            if (signal.aborted || page.isClosed() || probe.isClosed()) return { error: '识别中断，请重试。' }
            if (run.connectEdge) {
              const who = { ...profile, reference: main.reference || secondary.reference }
              check(
                who.nickname && this.db.matchesProfile(a, who),
                'Edge 身份和原绑定不一致，请用对应账号扫码。原浏览器设置已保留。'
              )
              check(
                !this.db.get("SELECT 1 FROM tasks WHERE account=? AND state IN ('queued','running')", a.id),
                '有待执行的任务，请稍后再试'
              )
              this.db.run('UPDATE accounts SET edge=1, ready=1, checked=? WHERE id=?', Date.now(), a.id)
              this.db.changed()
              successful = true
              return {}
            }
            const error = this.db.syncProfile(a.id, {
              ...profile,
              reference: main.reference || secondary.reference,
              avatar,
            })
            if (error) return { error }
            if (this.db.matchesProfile(a, main)) {
              const metrics = await source.metrics()
              if (!signal.aborted && Object.keys(metrics).length) this.db.snapshot(a.id, metrics, '平台同步')
            }
            if (!profile.nickname || (!avatar && !(this.db.desktop && run.ids.length > 1)))
              return {
                partial: profile.nickname
                  ? this.db.desktop
                    ? '账号身份已核对，可以使用。暂时没有读到头像。'
                    : '已验证并同步昵称。头像尚未读取，点击「同步资料」可重试。'
                  : '上传入口已验证，未识别到本人昵称。请核对个人主页后点击「同步资料」。',
              }
            successful = true
            return {}
          }
        }
        await wait(this.interval)
      }
      return { error: '等待登录超时，请刷新平台二维码后重新扫码。' }
    } finally {
      source.stop()
      upload?.stop()
      if (probe && !probe.isClosed()) await probe.close().catch(() => {})
      run.page = null
      if ((run.connectEdge || this.db.desktop) && !wasOpen && browser.connected) {
        await browser.close().catch(() => {})
      } else if (successful && !wasOpen && run.ids.length > 1 && !signal.aborted && browser.connected) {
        const tabs = await browser.pages().catch(() => [])
        if (tabs.length === 1 && tabs[0] === page && onCreator(page, a.pt))
          await browser.close().catch(() => {})
      }
    }
  }
}
