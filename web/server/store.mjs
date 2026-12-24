import { channelOptions, channelCopy } from './options.mjs'
import { supports, requiresManual, directIssue } from '../shared/channels.js'
import { DatabaseSync } from 'node:sqlite'
import { types } from '../shared/publish.js'
import { check, str, checkNative, dyOptions } from './options.mjs'
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, statSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import sites from '../engine/sites.json' with { type: 'json' }
import { EventEmitter } from 'node:events'
export const definitions = [
  ['抖音', 'dy.png', 3, 'dy'],
  ['小红书', 'xhs.png', 2, 'xhs'],
  ['哔哩哔哩', 'tv.svg', 2, 'blbl'],
  ['快手', 'ks.png', 1, 'ks'],
  ['视频号', 'sph.png'],
  ['百家号', 'bjh.png'],
  ['头条', 'tt.png'],
  ['知乎', 'zhihu.svg'],
  ['掘金', 'juejin.svg'],
  ['番茄视频', 'fq.svg'],
].map(([pt, icon, goal = 0, code = '']) => ({ pt, icon: '/art/' + icon, goal, code, site: sites[pt].index }))
export const day = (time = Date.now()) => new Date(time + 28800000).toISOString().slice(0, 10)
export { check }
export const uuid = () => randomUUID().replaceAll('-', '').slice(0, 16)
const profileId = (pt, reference) =>
  reference
    ? createHash('sha256')
        .update(pt + '\n' + reference)
        .digest('hex')
    : null
export class Studio extends EventEmitter {
  constructor(root, { desktop = false } = {}) {
    super()
    this.desktop = desktop
    this.readyFields = desktop ? 'desktop_ready=?,desktop_checked=?' : 'ready=?,checked=?'
    this.queueScope = "COALESCE(json_extract(options,'$.desktop'),0)=" + Number(desktop)
    this.root = root
    for (const folder of ['media', 'profiles', 'temp']) mkdirSync(join(root, folder), { recursive: true })
    this.db = new DatabaseSync(join(root, 'studio.db'))
    this.db.exec(`PRAGMA foreign_keys=ON;PRAGMA busy_timeout=3000;PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY, pt TEXT NOT NULL,name TEXT NOT NULL,ready INTEGER DEFAULT 0,checked INTEGER, created INTEGER,UNIQUE(pt,name));
  CREATE TABLE IF NOT EXISTS account_profiles(
    account TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    nickname TEXT, avatar BLOB, synced INTEGER, reference TEXT, auto_label TEXT);
  CREATE TABLE IF NOT EXISTS media(id TEXT PRIMARY KEY,kind TEXT,ext TEXT,size INTEGER,created INTEGER);
  CREATE TABLE IF NOT EXISTS tasks(id TEXT PRIMARY KEY,account TEXT REFERENCES accounts(id),video TEXT REFERENCES media(id),cover TEXT REFERENCES media(id),filename TEXT,title TEXT,description TEXT,tags TEXT,ai INTEGER,scheduled INTEGER,state TEXT,created INTEGER,updated INTEGER,message TEXT,link TEXT);
  CREATE INDEX IF NOT EXISTS queue ON tasks(state,scheduled);
  CREATE INDEX IF NOT EXISTS recent ON tasks(updated DESC);
  CREATE INDEX IF NOT EXISTS byAccount ON tasks(account,updated);
  CREATE UNIQUE INDEX IF NOT EXISTS no_repeat ON tasks(account,video) WHERE state NOT IN ('cancelled','blocked');
  CREATE TABLE IF NOT EXISTS snapshots(account TEXT REFERENCES accounts(id),day TEXT,at INTEGER,fans INTEGER,likes INTEGER,comments INTEGER,favorites INTEGER,source TEXT,PRIMARY KEY(account,day));
  CREATE TABLE IF NOT EXISTS log(id INTEGER PRIMARY KEY,task TEXT,at INTEGER,state TEXT,message TEXT);
  CREATE TABLE IF NOT EXISTS work_actions(account TEXT REFERENCES accounts(id),key TEXT,title TEXT,action TEXT,at INTEGER,state TEXT,message TEXT,PRIMARY KEY(account,key));
  CREATE INDEX IF NOT EXISTS log_task ON log(task,id);`)
    if (!this.all('PRAGMA table_info(accounts)').some((c) => c.name === 'edge'))
      this.db.exec('ALTER TABLE accounts ADD COLUMN edge INTEGER NOT NULL DEFAULT 0')
    for (const key of ['desktop_ready', 'desktop_checked'])
      if (!this.all('PRAGMA table_info(accounts)').some((c) => c.name === key))
        this.db.exec('ALTER TABLE accounts ADD COLUMN ' + key + ' INTEGER DEFAULT 0')
    if (!this.all('PRAGMA table_info(tasks)').some((c) => c.name === 'category'))
      this.db.exec("ALTER TABLE tasks ADD COLUMN category TEXT DEFAULT ''")
    if (!this.all('PRAGMA table_info(snapshots)').some((c) => c.name === 'manual_fields'))
      this.db.exec('ALTER TABLE snapshots ADD COLUMN manual_fields TEXT')
    const fields = this.all('PRAGMA table_info(tasks)').map((c) => c.name)
    for (const [name, def] of [
      ['kind', "TEXT NOT NULL DEFAULT 'video'"],
      ['options', "TEXT NOT NULL DEFAULT '{}'"],
      ['fingerprint', 'TEXT'],
    ]) {
      if (!fields.includes(name)) this.db.exec('ALTER TABLE tasks ADD COLUMN ' + name + ' ' + def)
    }
    this.db.exec(
      "CREATE UNIQUE INDEX IF NOT EXISTS no_repeat_post ON tasks(account,fingerprint) WHERE fingerprint IS NOT NULL AND state NOT IN ('cancelled','blocked')"
    )
    this.setMaxListeners(50)
  }
  get(sql, ...args) {
    return this.db.prepare(sql).get(...args)
  }
  all(sql, ...args) {
    return this.db.prepare(sql).all(...args)
  }
  run(sql, ...args) {
    return this.db.prepare(sql).run(...args)
  }
  txn(cb) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = cb()
      this.db.exec('COMMIT')
      return result
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
  changed() {
    this.emit('update')
  }
  account(id) {
    const a = this.get('SELECT * FROM accounts WHERE id=?', id)
    check(a, '账号不存在')
    if (this.desktop) Object.assign(a, { ready: a.desktop_ready, checked: a.desktop_checked, desktop: true })
    return a
  }
  saveAccount(body) {
    const id = body.id || uuid(),
      pt = body.id ? this.account(id).pt : body.pt
    check(
      definitions.some((p) => p.pt === pt),
      '请选择平台'
    )
    const name = str(body.name, 32, '账号名称', true)
    check(
      !this.get('SELECT 1 FROM accounts WHERE pt=? AND name=? AND id<>?', pt, name, id),
      '同平台已有此名称，请区分不同账号'
    )
    if (body.id) this.run('UPDATE accounts SET name=? WHERE id=?', name, id)
    else this.run('INSERT INTO accounts(id,pt,name,created) VALUES(?,?,?,?)', id, pt, name, Date.now())
    this.changed()
    return this.account(id)
  }
  chooseEdge(id, enabled) {
    const a = this.account(id)
    check(supports(a.pt, 'video') && typeof enabled === 'boolean', '请核对平台账号及浏览器')
    if (!!a.edge === enabled) return a
    check(
      !this.get("SELECT 1 FROM tasks WHERE account=? AND state IN ('queued','running')", id),
      '有正在执行或排队的任务，暂时不能切换浏览器'
    )
    this.run('UPDATE accounts SET edge=?,ready=0,checked=? WHERE id=?', Number(enabled), Date.now(), id)
    this.changed()
    return this.account(id)
  }
  removeAccount(id) {
    const a = this.account(id)
    check(
      !existsSync(join(this.root, 'profiles', id)) &&
        !existsSync(join(this.root, 'profiles-edge', id)) &&
        !existsSync(join(this.root, 'profiles-desktop', id)) &&
        !a.desktop_checked &&
        !a.ready &&
        !a.checked &&
        !this.get('SELECT 1 FROM tasks WHERE account=?', id) &&
        !this.get('SELECT 1 FROM snapshots WHERE account=?', id),
      '已有登录或历史数据，保留账号以供核对'
    )
    this.run('DELETE FROM accounts WHERE id=?', id)
    this.changed()
    return { ok: true }
  }
  markLogin(id, ready) {
    this.run('UPDATE accounts SET ' + this.readyFields + ' WHERE id=?', ready ? 1 : 0, Date.now(), id)
    this.changed()
  }
  matchesProfile(a, profile) {
    const bound = this.get('SELECT nickname,reference FROM account_profiles WHERE account=?', a.id)
    if (!bound || profile.gate) return false
    return bound.reference
      ? bound.reference === profileId(a.pt, profile.reference)
      : !!bound.nickname && bound.nickname === profile.nickname
  }
  // Store only the display fields. A local label remains editable and is never the profile directory key.
  syncProfile(id, profile, ready = true) {
    const a = this.account(id)
    const old = this.get('SELECT nickname,reference,auto_label FROM account_profiles WHERE account=?', id)
    const nickname = str(profile?.nickname, 80, '平台昵称')
    const ref = profileId(a.pt, profile?.reference)
    if (this.desktop && (!nickname || profile?.gate)) {
      this.markLogin(id, false)
      return '未能读到平台账号身份，请在独立浏览器重新验证。'
    }
    if (this.desktop && old && (old.reference || old.nickname) && !this.matchesProfile(a, profile)) {
      this.markLogin(id, false)
      return '独立浏览器与原账号身份不一致或无法核对，请切换到原账号。'
    }
    if (ref && old?.reference && old.reference !== ref) {
      this.markLogin(id, false)
      return '登录账号与之前绑定的身份不同，请在平台切回原账号。'
    }
    if (ref && this.get('SELECT 1 FROM account_profiles WHERE reference=? AND account<>?', ref, id)) {
      this.markLogin(id, false)
      return '这个平台账号已经绑定在另一个位置，请在平台切换账号后重试。'
    }
    if (!nickname) {
      this.markLogin(id, ready)
      return ''
    }
    const avatar = profile.avatar
    if (avatar)
      check(
        Buffer.isBuffer(avatar) &&
          avatar.length <= 524288 &&
          avatar.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')),
        '头像格式异常'
      )
    const stamp = Date.now()
    const managed =
      old?.auto_label === a.name ||
      (!old && a.name.startsWith(a.pt + '-') && /^[1-9]\d*$/.test(a.name.slice(a.pt.length + 1)))
    let label = a.name
    if (managed) {
      const truncate = (n) => Array.from(nickname).slice(0, n).join('')
      label = truncate(32)
      for (
        let i = 2;
        this.get('SELECT 1 FROM accounts WHERE pt=? AND name=? AND id<>?', a.pt, label, id);
        i++
      ) {
        const suffix = ' · ' + i
        label = truncate(32 - suffix.length) + suffix
      }
    }
    this.txn(() => {
      this.run(
        'UPDATE accounts SET name=?,' + this.readyFields + ' WHERE id=?',
        label,
        ready ? 1 : 0,
        stamp,
        id
      )
      this.run(
        `INSERT INTO account_profiles(account,nickname,avatar,synced,reference,auto_label) VALUES(?,?,?,?,?,?)
        ON CONFLICT(account) DO UPDATE SET nickname=excluded.nickname,
        avatar=COALESCE(excluded.avatar,account_profiles.avatar),synced=excluded.synced,
        reference=COALESCE(excluded.reference,account_profiles.reference),auto_label=excluded.auto_label`,
        id,
        nickname,
        avatar || null,
        stamp,
        ref,
        managed ? label : null
      )
    })
    this.changed()
    return ''
  }
  asset(id, kind) {
    const row = this.get('SELECT * FROM media WHERE id=?', id || '')
    check(row && (!kind || row.kind === kind), '本地素材不存在，请重新选择')
    const path = join(this.root, 'media', row.id + row.ext)
    check(existsSync(path) && statSync(path).size === row.size, '素材已移动或发生变化')
    return { ...row, path }
  }
  privateTest({ id, marker, image, confirm }) {
    const a = this.account(id)
    check(a.ready && (a.desktop || a.edge), '请先连接独立浏览器并验证登录')
    check(
      typeof marker === 'string' && /^[A-F0-9]{12}$/.test(marker) && confirm === 'private-photo',
      '请确认仅自己可见的图文测试'
    )
    const title = '工坊自检 ' + marker
    check(!this.get('SELECT 1 FROM tasks WHERE title=?', title), '该编号已使用，请先查询原任务')
    check(
      !this.get("SELECT 1 FROM tasks WHERE account=? AND state IN ('queued','running')", id),
      '请先等待账号任务完成'
    )
    const options = { visibility: '仅自己可见', statement: 'none' }
    return this.create(
      {
        accounts: [id],
        kind: 'photo',
        title,
        description: title,
        files: [{ id: image, name: marker + '.png' }],
        dy: options,
        channels: { [a.pt]: options },
      },
      true,
      true
    )
  }
  create(body, direct = false, privateTest = false) {
    const { accounts, files = [] } = body
    const kind = body.kind ?? 'video'
    check(typeof kind === 'string' && Object.hasOwn(types, kind), '未知的作品类型')
    const isClip = kind === 'video' || kind === 'panorama'
    check(Array.isArray(files), '素材列表有误')
    check(
      Array.isArray(accounts) &&
        accounts.length &&
        accounts.length <= 24 &&
        new Set(accounts).size === accounts.length,
      '请选择目标账号'
    )
    if (isClip)
      check(files.length && files.length * accounts.length <= 100, '请添加视频，每批最多 100 条任务')
    else {
      check(kind === 'article' || files.length, '图文至少需要一张图片')
      check(
        files.length <= 30 && new Set(files.map((f) => f.id)).size === files.length,
        '请使用不重复的图片，最多 30 张'
      )
    }
    const images = isClip
      ? []
      : files.map((f) => {
          const asset = this.asset(f.id, 'image')
          check(asset.size <= 20 * 1024 ** 2, '单张图片请控制在 20 MB 以内')
          return { id: f.id, name: str(f.name, 260, '文件名', true) }
        })
    const units = isClip
      ? files
      : [{ id: null, name: kind === 'article' ? '文章正文' : images.length + ' 张图片', title: body.title }]
    const targets = accounts.map((id) => this.account(id))
    check(
      targets.every((a) => supports(a.pt, kind)),
      kind === 'panorama' ? '全景视频仅支持抖音账号' : '包含不支持此类型的平台'
    )
    check(!body.dy?.nativeAt || targets.every((a) => a.pt === '抖音'), '抖音平台定时请只选择抖音账号')
    const dy = targets.some((a) => a.pt === '抖音') ? dyOptions(body, kind) : null
    if (dy?.horizontal) this.asset(dy.horizontal, 'image')

    const scheduled = Number(body.scheduled ?? 0)
    check(
      Number.isSafeInteger(scheduled) &&
        (!scheduled || (scheduled > Date.now() && scheduled <= 8640000000000000)),
      '定时时间应晚于现在'
    )

    const ids = this.txn(() => {
      if (body.replaces) {
        const prev = this.task(body.replaces)
        check(prev.state === 'draft', '原草稿已有变更，请核对后重新编辑')
        this.setState(prev.id, 'cancelled', '由新草稿替换，未提交')
      }
      const jobs = []
      for (const id of accounts) {
        const a = this.account(id)
        check(definitions.find((p) => p.pt === a.pt)?.code, '该平台仅支持在创作者中心操作')
        const channel = a.pt === '抖音' ? null : channelOptions(body, a.pt, kind)
        const { description, summary, tags, cover, titleOf } = channelCopy(body, a.pt, kind)
        if (cover) this.asset(cover, 'image')
        for (const f of units) {
          const douyin = a.pt === '抖音' ? dy : null
          if (isClip) {
            const video = this.asset(f.id, 'video')
            if (douyin) {
              check(video.size <= 16 * 1024 ** 3, '抖音视频请控制在 16 GB 以内')
              check(!f.duration || Number(f.duration) <= 3600, '抖音视频请控制在 1 小时以内')
            }
          }
          const title = titleOf(f)
          const fingerprint = isClip
            ? null
            : createHash('sha256')
                .update(
                  JSON.stringify(
                    kind === 'photo' ? [kind, images.map((i) => i.id)] : [kind, title, description]
                  )
                )
                .digest('hex')
          const old = this.get(
            "SELECT id FROM tasks WHERE account=? AND (video=? OR fingerprint=?) AND state NOT IN ('cancelled','blocked')",
            id,
            f.id,
            fingerprint
          )
          check(!old, a.name + ' 已有相同' + types[kind] + '的任务，请先核对 ' + old?.id)
          const key = uuid(),
            now = Date.now()
          const info = {}
          if (isClip)
            for (const key of ['width', 'height', 'size', 'duration']) {
              if (typeof f[key] === 'number' && Number.isFinite(f[key]) && f[key] > 0) info[key] = f[key]
            }
          const extra = JSON.stringify({
            ...(privateTest ? { privateTest: true } : {}),
            ...(this.desktop ? { desktopDraft: true } : {}),
            dy: douyin,
            images,
            info,
            summary,
            channel,
          })
          const ai = (douyin || channel).statement === 'ai_generated'
          this.run(
            "INSERT INTO tasks(id,account,video,cover,filename,title,description,tags,ai,scheduled,state,created,updated,message,link,category,kind,options,fingerprint) VALUES(?,?,?,?,?,?,?,?,?,?,'draft',?,?,?,?,?,?,?,?)",
            key,
            id,
            f.id,
            cover,
            str(f.name, 260, '文件名', true),
            title,
            description,
            tags.join(' '),
            ai ? 1 : 0,
            scheduled,
            now,
            now,
            '仅保存到本地',
            '',
            channel?.category || '',
            kind,
            extra,
            fingerprint
          )
          this.log(key, 'draft', '创建本地草稿')
          jobs.push(key)
        }
      }
      if (direct) this.enqueueDirect(jobs)
      return jobs
    })
    this.changed()
    return { ids }
  }
  task(id) {
    const row = this.get(
      'SELECT t.*,a.pt,a.name,' +
        (this.desktop ? 'a.desktop_ready' : 'a.ready') +
        ' AS ready FROM tasks t JOIN accounts a ON a.id=t.account WHERE t.id=?',
      id
    )
    check(row, '任务不存在')
    const extra = JSON.parse(row.options)
    delete row.options
    delete row.fingerprint
    return { ...row, images: [], summary: '', ...extra }
  }
  // Create/replace and queue the entire selection in a single SQLite transaction.
  // Never promote a pending, stale, or already dispatched job.
  enqueueDirect(ids) {
    for (const id of ids) {
      const t = this.task(id)
      check(t.state === 'draft', '任务已处理，请刷新后核对')
      const issue = directIssue(t.pt, t.kind, t.dy || t.channel)
      if (t.privateTest)
        check(
          (t.dy || t.channel).visibility === '仅自己可见' && (this.desktop || this.account(t.account).edge),
          '私密测试未锁定仅自己可见'
        )
      check(!issue, t.pt + ' · ' + t.name + '，' + issue)
      const opts = JSON.parse(this.get('SELECT options FROM tasks WHERE id=?', id).options)
      opts.direct = true
      if (this.desktop) opts.desktop = true
      else delete opts.desktop
      if (t.pt === '小红书' && t.kind === 'video') opts.channel.autoSubmit = true
      this.run('UPDATE tasks SET options=? WHERE id=?', JSON.stringify(opts), id)
      this.preflight(id)
      this.setState(
        id,
        'queued',
        t.scheduled ? '已安排定时直发' : t.dy?.nativeAt ? '已安排提交抖音排期' : '一键发布，等待执行'
      )
    }
  }
  publishDrafts(rows) {
    check(Array.isArray(rows) && rows.length && rows.length <= 100, '请选择 1 至 100 份草稿')
    const ids = this.txn(() => {
      const selected = rows.map((row) => {
        check(typeof row?.id === 'string', '请重新选择草稿')
        const t = this.task(row.id)
        check(t.updated === row.updated && t.account === row.account, '草稿已变化，请刷新后重新选择')
        return t.id
      })
      this.enqueueDirect(selected)
      return selected
    })
    this.changed()
    return { ids }
  }
  preflight(id) {
    const t = this.task(id)
    check(t.state === 'draft', '任务已处理，请刷新后核对')
    check(t.ready, '请先扫码并验证账号 ' + t.name)
    if (t.pt === '小红书' && (t.direct || !requiresManual(t.pt, t.kind, t.channel))) {
      const other = this.get(
        "SELECT id,filename FROM tasks WHERE account=? AND title=? AND id<>? AND state IN ('queued','running','review','verified','submitted','confirmed') LIMIT 1",
        t.account,
        t.title,
        t.id
      )
      check(!other, '此账号另有同名任务，请先核对「' + other?.filename + '」或更换标题')
    }
    check(!t.scheduled || t.scheduled > Date.now(), '排期已过，请重新安排')
    if (t.video) this.asset(t.video, 'video')
    for (const img of t.images) this.asset(img.id, 'image')
    if (t.dy?.horizontal) this.asset(t.dy.horizontal, 'image')
    if (t.dy?.nativeAt) checkNative(t.dy.nativeAt)
    if (t.cover) this.asset(t.cover, 'image')
    return t
  }
  approve(ids, confirm) {
    check(
      Array.isArray(ids) &&
        ids.length &&
        ids.length <= 100 &&
        ids.every((k) => typeof k === 'string') &&
        ids.join(',') === confirm,
      '请核对并明确确认这批任务'
    )
    this.txn(() => {
      for (const id of ids) {
        const t = this.preflight(id)
        this.run(
          "UPDATE tasks SET options=json_set(options, '$.desktop', ?) WHERE id=?",
          Number(this.desktop),
          id
        )
        this.setState(
          id,
          'queued',
          t.dy?.nativeAt ? '已确认提交抖音排期' : t.scheduled ? '已确认本机定时' : '已确认，等待执行'
        )
      }
    })
    this.changed()
    return { ids }
  }
  log(id, state, msg) {
    this.run('INSERT INTO log(task,at,state,message) VALUES(?,?,?,?)', id, Date.now(), state, msg)
  }
  setState(id, state, message, link = '') {
    this.run(
      'UPDATE tasks SET state=?,updated=?,message=?,link=? WHERE id=?',
      state,
      Date.now(),
      message,
      link,
      id
    )
    this.log(id, state, message)
  }
  cancel(id) {
    const t = this.task(id)
    check(['draft', 'queued'].includes(t.state), '任务已经执行，无法取消')
    this.txn(() => this.setState(id, 'cancelled', '已取消，不再执行'))
    this.changed()
    return { ok: true }
  }
  restoreVideo(id, confirmed, updated) {
    this.txn(() => {
      const t = this.task(id)
      check(t.pt === '小红书' && t.kind === 'video' && t.video, '仅支持小红书视频笔记')
      check(t.state === 'review' && t.updated === updated && confirmed === t.id, '请重新核对任务和未发布状态')
      this.asset(t.video, 'video')
      if (t.cover) this.asset(t.cover, 'image')
      const options = JSON.parse(this.get('SELECT options FROM tasks WHERE id=?', id).options)
      delete options.direct
      options.channel = { statement: t.ai ? 'ai_generated' : 'none', ...t.channel, autoSubmit: false }
      this.run('UPDATE tasks SET options=?, scheduled=0 WHERE id=?', JSON.stringify(options), id)
      this.setState(id, 'draft', '已核对未发布，恢复为草稿。未重新排期或提交。')
    })
    this.changed()
    return { id }
  }
  resolveTask(id, state) {
    const current = this.task(id)
    check(['review', 'blocked'].includes(current.state), '该任务无需核对')
    check((state === 'confirmed' && current.state === 'review') || state === 'cancelled', '请选择核对结果')
    this.txn(() =>
      this.setState(
        id,
        state,
        state === 'confirmed' ? '用户已在平台核实提交' : '用户核实未发布，已结束任务',
        current.link
      )
    )
    this.changed()
    return { ok: true }
  }
  recover() {
    this.txn(() => {
      for (const t of this.all("SELECT id FROM tasks WHERE state='running'"))
        this.setState(t.id, 'review', '上次执行中断，请先到平台核对，不自动重试')
    })
  }
  claim(busy = new Set()) {
    return this.txn(() => {
      const skip = busy.size ? ' AND account NOT IN (' + Array.from(busy, () => '?').join(',') + ')' : ''
      const t = this.get(
        "SELECT id FROM tasks WHERE state='queued' AND " +
          this.queueScope +
          ' AND scheduled<=?' +
          skip +
          ' ORDER BY CASE WHEN scheduled=0 THEN updated ELSE scheduled END,created,rowid LIMIT 1',
        Date.now(),
        ...busy
      )
      if (!t) return
      const job = this.task(t.id)
      if (job.scheduled && Date.now() - job.scheduled > 15 * 60000) {
        this.setState(t.id, 'blocked', '已错过定时时间，未上传')
        return false
      }
      if (!job.ready) {
        this.setState(t.id, 'blocked', '请验证登录后重新准备任务')
        return false
      }
      this.setState(t.id, 'running', '正在检查素材和平台登录状态')
      return job
    })
  }
  snapshot(id, body, source = '手动录入') {
    this.account(id)
    const now = Date.now()
    const today = day(now)
    const existing = this.get('SELECT * FROM snapshots WHERE account=? AND day=?', id, today)
    const fields = ['fans', 'likes', 'comments', 'favorites']
    // Older manual snapshots predate per-field protection. Keep all their non-empty values.
    const manual = new Set(
      existing?.manual_fields?.split(',').filter(Boolean) ??
        fields.filter((k) => existing?.source === '手动录入' && existing[k] != null)
    )
    const values = fields.map((k) => {
      const v = body[k]
      if (v == null || v === '') return null
      check(
        (typeof v === 'number' || (typeof v === 'string' && /^\d+$/.test(v))) &&
          Number.isSafeInteger(+v) &&
          +v >= 0,
        '数据需要填写非负整数'
      )
      if (source === '平台同步' && manual.has(k)) return null
      if (source === '手动录入') manual.add(k)
      return +v
    })
    if (source === '平台同步' && values.every((n) => n === null)) return { saved: false }
    check(
      values.some((n) => n !== null),
      '尚未读到数据，请核对平台页面或手动录入'
    )
    this.run(
      `INSERT INTO snapshots(account,day,at,fans,likes,comments,favorites,source,manual_fields)
  VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(account,day) DO UPDATE SET at=excluded.at,
  fans=COALESCE(excluded.fans,fans),likes=COALESCE(excluded.likes,likes),comments=COALESCE(excluded.comments,comments),
  favorites=COALESCE(excluded.favorites,favorites),source=excluded.source,manual_fields=excluded.manual_fields`,
      id,
      today,
      now,
      ...values,
      source,
      [...manual].join(',')
    )
    this.changed()
    return { ok: true, saved: true }
  }
  list(query = {}) {
    let where = ' WHERE 1=1',
      params = []
    if (query.state === 'waiting') {
      where +=
        " AND (t.state='queued' OR (t.state='scheduled' AND json_extract(t.options,'$.dy.nativeAt')>?))"
      params.push(Date.now())
    } else if (query.state === 'today') {
      where += " AND t.state='verified' AND t.updated>=?"
      params.push(Date.parse(day() + 'T00:00:00+08:00'))
    } else if (query.state === 'attention') where += " AND t.state IN ('review','blocked')"
    else if (query.state) {
      where += ' AND t.state=?'
      params.push(query.state)
    }
    if (query.kind) {
      where += ' AND t.kind=?'
      params.push(query.kind)
    }
    if (query.account) {
      where += ' AND t.account=?'
      params.push(query.account)
    }
    if (query.q) {
      where += ' AND (instr(t.title,?)>0 OR instr(a.name,?)>0 OR instr(t.id,?)>0 OR instr(a.pt,?)>0)'
      params.push(...Array(4).fill(String(query.q).slice(0, 100)))
    }
    const base = ' FROM tasks t JOIN accounts a ON a.id=t.account' + where
    const count = this.get('SELECT count(*) AS n' + base, ...params).n
    const page = Math.max(1, Math.min(parseInt(query.page) || 1, Math.ceil(count / 20)))
    return {
      count,
      page,
      rows: this.all(
        "SELECT t.id,t.kind,t.title,t.account,t.state,t.scheduled,json_extract(t.options,'$.dy.nativeAt') AS nativeAt,json_extract(t.options,'$.info.width') AS width,json_extract(t.options,'$.info.height') AS height,t.updated,t.message,t.link,a.name,a.pt" +
          base +
          ' ORDER BY t.updated DESC,t.rowid DESC LIMIT 20 OFFSET ?',
        ...params,
        (page - 1) * 20
      ),
    }
  }
  home() {
    const start = Date.parse(day() + 'T00:00:00+08:00')
    const counts = this.get(
      `SELECT count(*) FILTER(WHERE state='verified' AND updated>=?) AS done,
     count(*) FILTER(WHERE state='queued' OR (state='scheduled' AND json_extract(options,'$.dy.nativeAt')>?)) AS queued, count(*) FILTER(WHERE state IN ('blocked','review')) AS attention,
     count(*) FILTER(WHERE state='running') AS running,count(*) FILTER(WHERE state='draft') AS drafts FROM tasks`,
      start,
      Date.now()
    )
    return {
      counts,
      otherQueue: this.get(
        "SELECT count(*) AS n FROM tasks WHERE state='queued' AND NOT (" + this.queueScope + ')'
      ).n,
      accounts: this.all(
        'SELECT a.*,p.nickname,p.synced,CASE WHEN p.avatar IS NOT NULL THEN p.synced END AS avatarAt FROM accounts a LEFT JOIN account_profiles p ON p.account=a.id ORDER BY a.created,a.rowid'
      ).map((a) =>
        this.desktop ? { ...a, ready: a.desktop_ready, checked: a.desktop_checked, desktop: true } : a
      ),
      platforms: definitions,
      recent: this.all(
        `SELECT t.id,t.kind,t.title,t.state,t.updated,coalesce(nullif(t.scheduled,0),json_extract(t.options,'$.dy.nativeAt'),0) AS scheduled,a.name,a.pt FROM tasks t JOIN accounts a ON t.account=a.id WHERE t.state!='cancelled' ORDER BY t.updated DESC,t.rowid DESC LIMIT 4`
      ),
    }
  }
}
