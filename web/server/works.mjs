import { randomUUID, createHash } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { supports } from '../shared/channels.js'
import { check, str } from './options.mjs'
import { checkIdentity } from './xhs.mjs'
import { manager, openList, scan, removalReceipt } from './works-page.mjs'

const digest = (r) =>
  createHash('sha256')
    .update(r.id ? 'id:' + r.id : r.key)
    .digest('hex')
const testTitle = (r) => /^(工坊自检 [A-F0-9]{12})(?:。\1)?$/.exec(r.title)?.[1]
export class PlatformWorks {
  constructor(db, browsers) {
    this.db = db
    this.browsers = browsers
    this.tickets = new Map()
  }
  async session(id, kind, query, run) {
    const driver = this.browsers
    const a = this.db.account(id)
    check(a.ready && (a.desktop || a.edge), '请先在账号管理连接此账号的独立浏览器')
    check(supports(a.pt, kind), '平台未接入这个作品类型')
    check(
      !this.db.get("SELECT 1 FROM tasks WHERE account=? AND state IN ('queued','running')", id),
      '该账号有待处理的发布，请稍后查询'
    )
    return driver.exclusive(id, async () => {
      const existing = driver.sessions.get(id)?.connected
      let browser,
        page,
        probe,
        uid = ''
      try {
        browser = await driver.open(a, true)
        probe = await browser.newPage()
        const identity = () =>
          checkIdentity(
            probe,
            (who) => {
              if (!this.db.matchesProfile(a, who)) return false
              uid = String(who.reference || '')
              return true
            },
            a.pt
          )
        check(await identity(), '登录状态已变化或账号不符，请先重新核对登录')
        const spec = { pt: a.pt, kind, query, url: manager(a.pt, kind, uid), uid }
        page = await browser.newPage()
        await page.setViewport({ width: 1536, height: 1050 })
        const view = await openList(page, spec)
        check((await identity()) && manager(a.pt, kind, uid) === spec.url, '查询期间账号已变化，操作已停止')
        return await run({ page, spec, view, identity })
      } finally {
        if (browser && !existing) await browser.close().catch(() => {})
        else for (const p of [page, probe]) await p?.close().catch(() => {})
      }
    })
  }
  match(id, r) {
    const title = testTitle(r)
    if (!title) return
    return this.db.get(
      "SELECT id,state FROM tasks WHERE account=? AND title=? AND json_extract(options,'$.privateTest')=1 AND state IN ('submitted','review','verified')",
      id,
      title
    )
  }
  async query({ id, kind = 'video', query }) {
    const q = str(query, 100, '搜索词')
    return this.session(id, kind, q, async ({ view }) => {
      const now = Date.now()
      for (const [key, t] of this.tickets) if (t.expires < now || t.id === id) this.tickets.delete(key)
      const counts = new Map()
      for (const r of view.rows) counts.set(digest(r), (counts.get(digest(r)) || 0) + 1)
      const rows = view.rows
        .filter((r) => !q || r.title.toLowerCase().includes(q.toLowerCase()))
        .slice(0, 100)
        .map((r) => {
          const k = digest(r)
          const prev = this.db.get('SELECT * FROM work_actions WHERE account=? AND key=?', id, k)
          const duplicate = counts.get(k) !== 1
          const task = this.match(id, r)
          const privateOK = /私密|仅自己可见/.test(r.status) && !/公开|好友可见/.test(r.status)
          if (
            task &&
            privateOK &&
            !duplicate &&
            task.state !== 'verified' &&
            !prev &&
            !/已撤回|已下架|已删除|已撤稿/.test(r.status)
          ) {
            this.db.txn(() =>
              this.db.setState(task.id, 'verified', '平台列表已查到对应测试编号，显示「' + r.status + '」')
            )
            this.db.changed()
          }
          const ticket = randomUUID()
          const retry =
            prev?.state === 'review' &&
            prev.title === r.title &&
            now - prev.at > 60000 &&
            r.options[prev.action]
          const options = duplicate ? {} : retry ? { [prev.action]: retry } : prev ? {} : r.options
          if (Object.keys(options).length)
            this.tickets.set(ticket, {
              id,
              kind,
              query: q,
              r: { ...r, options },
              retryAt: retry ? prev.at : null,
              expires: now + 5 * 60 * 1000,
            })
          return {
            ticket,
            title: r.title,
            stamp: r.stamp,
            ref: r.id,
            status: r.status,
            options,
            reason: duplicate ? '存在重复记录，无法唯一识别' : prev ? prev.message : '',
            task: task?.id,
          }
        })
      let proof = ''
      if (view.absent && view.absent === q && view.searched && !view.rows.length) {
        proof = '平台显示没有“' + q + '”相关作品，最新列表也未查到该编号。'
        const title = '工坊自检 ' + q
        const action = this.db
          .all(
            "SELECT key,title,at FROM work_actions WHERE account=? AND state='review' AND action='delete'",
            id
          )
          .filter((r) => testTitle(r) === title)
        const job = this.match(id, { title })
        if (action.length === 1 && job?.state === 'verified' && now - action[0].at > 30000) {
          proof = '已移除 ' + q + '。删除前已核实私密作品，删除后平台编号搜索和最新列表均无此作品。'
          this.db.txn(() => {
            this.db.run(
              "UPDATE work_actions SET state='deleted',message=? WHERE account=? AND key=? AND state='review'",
              proof,
              id,
              action[0].key
            )
            this.db.setState(job.id, 'deleted', proof)
          })
          this.db.changed()
        }
      }
      const history = this.db.all(
        'SELECT title,action,state,message,at FROM work_actions WHERE account=? ORDER BY at DESC LIMIT 10',
        id
      )
      return { rows, history, at: Date.now(), searched: !!view.searched, proof }
    })
  }
  async remove({ id, ticket, action, confirm }) {
    const t = this.tickets.get(ticket)
    check(t && t.expires > Date.now() && t.id === id, '作品信息已过期，请重新查询')
    const del = action === 'delete'
    check(
      (del || action === 'withdraw') &&
        t.r.options[action] &&
        confirm === (del ? 'delete-permanently' : 'withdraw') &&
        t.r.title,
      '请核对平台操作'
    )
    this.tickets.delete(ticket)
    const r = t.r,
      key = digest(r)
    return this.session(id, t.kind, t.query, async ({ page, spec, view, identity }) => {
      const prev = this.db.get('SELECT * FROM work_actions WHERE account=? AND key=?', id, key)
      check(
        !prev ||
          (t.retryAt === prev.at &&
            prev.state === 'review' &&
            prev.action === action &&
            prev.title === r.title),
        '已处理过该作品，请核对上次回执'
      )
      const matches = view.rows.filter((x) => digest(x) === key)
      check(matches.length === 1 && matches[0].key === r.key, '作品信息已变化或存在同名记录，未执行')
      check((await removalReceipt(page, spec, action, false)) === 'none', '页面有其他弹窗或旧回执，未执行')
      const label = r.options[action]
      const uncertain = '未能核实「' + label + '」结果，需重新查询，不会自动重试'
      this.db.run(
        'INSERT INTO work_actions VALUES(?,?,?,?,?,?,?) ON CONFLICT(account,key) DO UPDATE SET at=excluded.at,message=excluded.message',
        id,
        key,
        r.title,
        action,
        Date.now(),
        'review',
        uncertain
      )
      let ok = false
      try {
        const sent = await scan(page, spec, { key: r.key, label, action, status: r.status })
        if (!sent.clicked) {
          this.db.run('DELETE FROM work_actions WHERE account=? AND key=?', id, key)
          check(false, '作品状态或操作按钮已变化，未执行')
        }
        let confirmed = false
        for (let i = 0; i < 42; i++) {
          await wait(180)
          const result = await removalReceipt(page, spec, action, !confirmed)
          if (result === 'confirmed') {
            confirmed = true
            continue
          }
          if (result === 'ok') {
            const fresh = await openList(page, spec)
            const current = fresh.rows.filter((x) => digest(x) === key)
            ok =
              (!current.length ||
                (current.length === 1 &&
                  (del ? /已删除/ : /已下架|已撤稿|已撤回/).test(current[0].status))) &&
              (!view.searched || fresh.searched || !t.query) &&
              (await identity())
            break
          }
          if (result !== 'none' && !(confirmed && result === 'unknown')) break
        }
      } catch (e) {
        if (!this.db.get('SELECT 1 FROM work_actions WHERE account=? AND key=?', id, key)) throw e
      }
      if (!ok) return { state: 'review', message: uncertain }
      const state = del ? 'deleted' : 'withdrawn'
      const message = '平台已确认「' + label + '」，已复查作品列表'
      this.db.txn(() => {
        this.db.run(
          'UPDATE work_actions SET state=?,message=?,at=? WHERE account=? AND key=?',
          state,
          message,
          Date.now(),
          id,
          key
        )
        const job = this.match(id, r)
        if (job) this.db.setState(job.id, state, message)
      })
      this.db.changed()
      return { state, message }
    })
  }
}
