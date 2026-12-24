import http from 'node:http'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { join, extname, resolve } from 'node:path'
import { createReadStream, createWriteStream, existsSync, statSync } from 'node:fs'
import { link, unlink } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { Transform } from 'node:stream'
import { Studio, check, uuid } from './store.mjs'
import { Browsers, scheduler } from './browser.mjs'
import { PlatformWorks } from './works.mjs'
import { claimWorkspace } from './workspace.mjs'
const root = fileURLToPath(new URL('../', import.meta.url)),
  dist = process.env.XY_TEST_SITE === '1' ? resolve(root, '../checks/site') : join(root, 'dist')
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.m4v': 'video/mp4',
}
const respond = (res, v, code = 200) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(v))
}
export async function upload(req, db, ext, length = Number(req.headers?.['content-length'])) {
  const kind = /^\.(mp4|webm|mov|mkv|avi|m4v)$/.test(ext)
    ? 'video'
    : /^\.(png|webp|jpg|jpeg)$/.test(ext)
      ? 'image'
      : ''
  check(kind, '不支持该格式')
  const limit = kind === 'video' ? 20 * 1024 ** 3 : 25 * 1024 ** 2
  check(length > 0 && length <= limit, '文件为空或超过大小上限')
  const temp = join(db.root, 'temp', uuid()),
    hash = createHash('sha256')
  let size = 0
  try {
    await pipeline(
      req,
      new Transform({
        transform(b, _, next) {
          size += b.length
          hash.update(b)
          next(null, b)
        },
      }),
      createWriteStream(temp, { flags: 'wx' })
    )
    check(size === length, '导入过程中文件大小发生变化，请重新选择')
    const id = hash.digest('hex'),
      existing = db.get('SELECT * FROM media WHERE id=?', id)
    check(!existing || existing.kind === kind, '素材类型冲突')
    const path = join(db.root, 'media', id + (existing?.ext || ext))
    try {
      await link(temp, path)
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
    }
    db.run('INSERT OR IGNORE INTO media VALUES(?,?,?,?,?)', id, kind, ext, size, Date.now())
    db.asset(id, kind)
    return { id, kind, size }
  } finally {
    await unlink(temp).catch(() => {})
  }
}
async function body(req) {
  let n = 0,
    parts = []
  for await (const c of req) {
    n += c.length
    check(n < 512 * 1024, '请求内容过长')
    parts.push(c)
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString() || '{}')
  } catch {
    check(false, '请求格式错误')
  }
}
function stream(req, res, path, privateFile = false) {
  const ext = extname(path).toLowerCase()
  if (!mime[ext] || !existsSync(path) || !statSync(path).isFile())
    return respond(res, { error: '未找到文件' }, 404)
  const compress = !privateFile && ['.css', '.js', '.svg'].includes(ext) && existsSync(path + '.br')
  const brotli = compress && /(?:^|,\s*)br(?:\s*,|$)/.test(req.headers['accept-encoding'] || '')
  if (compress) res.setHeader('Vary', 'Accept-Encoding')
  if (brotli) {
    path += '.br'
    res.setHeader('Content-Encoding', 'br')
  }
  const size = statSync(path).size
  let start = 0,
    end = size - 1,
    code = 200
  if (privateFile) {
    res.setHeader('Accept-Ranges', 'bytes')
    const m = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
    if (m) {
      start = Number(m[1])
      if (m[2]) end = Math.min(end, +m[2])
      if (start > end) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + size })
        return res.end()
      }
      res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
      code = 206
    }
  } else if (path !== join(dist, 'index.html')) {
    res.setHeader(
      'Cache-Control',
      path.startsWith(join(dist, 'assets')) ? 'public,max-age=31536000,immutable' : 'private,max-age=86400'
    )
  }
  res.writeHead(code, { 'Content-Type': mime[ext], 'Content-Length': end - start + 1 })
  if (req.method === 'HEAD') return res.end()
  pipeline(createReadStream(path, { start, end }), res).catch(() => {})
}
export async function serve({ port = 7818, dir = resolve(root, '../web-data'), driver, desktop } = {}) {
  if (desktop)
    check(
      desktop.secret && desktop.executable && existsSync(desktop.executable),
      '工坊内置浏览器缺失，请检查程序目录。'
    )
  const release = claimWorkspace(dir)
  let db
  try {
    db = new Studio(dir, { desktop: !!desktop })
  } catch (e) {
    release()
    throw e
  }
  const browsers = driver || new Browsers(db, desktop),
    works = new PlatformWorks(db, browsers),
    clients = new Set()
  let draining = false
  const server = http.createServer(async (req, res) => {
    try {
      const host = '127.0.0.1:' + server.address().port,
        origin = 'http://' + host
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:"
      )
      if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== origin))
        return respond(res, { error: '仅允许本机工作台访问' }, 403)
      const url = new URL(req.url, origin),
        route = url.pathname,
        q = Object.fromEntries(url.searchParams)
      const get = req.method === 'GET' || req.method === 'HEAD'
      if (desktop) {
        if (get && route === '/launch') {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
          return res.end('<!doctype html><title>小Y发布工坊</title><body style="background:#f6fcfb"></body>')
        }
        if (draining || !req.headers.cookie?.split(/;\s*/).includes('xy_session=' + desktop.secret))
          return respond(res, { error: '请从桌面程序进入工坊' }, 403)
        if (get && route === '/desktop') return stream(req, res, join(dist, 'index.html'))
      }
      if (!route.startsWith('/api/')) {
        if (!get || !/^\/(?:[a-zA-Z0-9_.-]+\/)*[a-zA-Z0-9_.-]*$/.test(route) || route.includes('..'))
          return respond(res, {}, 404)
        return stream(req, res, join(dist, route === '/' ? 'index.html' : route))
      }
      if (
        ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site']) ||
        (!get && (req.method !== 'POST' || req.headers['x-xiaoy'] !== 'studio'))
      )
        return respond(res, { error: '请求来源不符' }, 403)
      if (get && route === '/api/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', Connection: 'keep-alive' })
        res.write('event: ready\ndata: 1\n\n')
        clients.add(res)
        res.on('close', () => clients.delete(res))
        return
      }
      if (get && route === '/api/media') return stream(req, res, db.asset(q.id).path, true)
      if (get && route === '/api/health')
        return respond(res, { service: 'xiaoy-web', version: 1, directPublish: true, platformWorks: true })
      if (get && route === '/api/home')
        return respond(res, { ...db.home(), login: browsers.login?.state || null, statsSync: true })
      if (get && route === '/api/avatar') {
        const item = db.get('SELECT avatar FROM account_profiles WHERE account=?', q.id || '')
        if (!item?.avatar) return respond(res, {}, 404)
        res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': item.avatar.byteLength })
        return res.end(req.method === 'HEAD' ? undefined : item.avatar)
      }
      if (get && route === '/api/tasks') return respond(res, db.list(q))
      if (get && route === '/api/task')
        return respond(res, {
          ...db.task(q.id),
          log: db.all('SELECT state,message,at FROM log WHERE task=? ORDER BY id', q.id),
        })
      if (get && route === '/api/stats')
        return respond(
          res,
          db.all(
            'SELECT s.account,s.day,s.at,s.fans,s.likes,s.comments,s.favorites,s.source,a.pt,a.name FROM snapshots s JOIN accounts a ON a.id=s.account ORDER BY day DESC,at DESC LIMIT 4000'
          )
        )
      if (!get && route === '/api/media') return respond(res, await upload(req, db, q.ext || ''))
      if (get) return respond(res, {}, 404)
      const v = await body(req)
      check(v && typeof v === 'object', '请检查输入')
      switch (route) {
        case '/api/platform-works':
          return respond(res, await works.query(v))
        case '/api/platform-remove':
          return respond(res, await works.remove(v))
        case '/api/account':
          return respond(res, db.saveAccount(v))
        case '/api/account-browser':
          check(!desktop, '桌面版使用工坊内置浏览器')
          check(
            !browsers.sessions.get(v.id)?.connected &&
              !browsers.busy.has(v.id) &&
              !browsers.login?.state?.running,
            '请先完成登录并关闭该账号的工坊浏览器窗口'
          )
          return respond(res, db.chooseEdge(v.id, v.edge))
        case '/api/remove':
          check(!browsers.sessions.has(v.id) && !browsers.busy.has(v.id), '请先关闭账号浏览器')
          return respond(res, db.removeAccount(v.id))
        case '/api/login':
          check(browsers.login, '当前服务未启用扫码登录')
          check(!desktop || v.action !== 'connect-edge', '请在内置浏览器中扫码')
          if (v.action === 'focus') return respond(res, await browsers.login.focus())
          if (v.action === 'stop') return respond(res, browsers.login.cancel())
          if (v.action === 'connect-edge') return respond(res, browsers.login.start(v.ids, true))
          check(v.action === 'start', '请选择登录操作')
          return respond(res, browsers.login.start(v.ids))
        case '/api/open':
          return respond(res, await browsers.visit(db.account(v.id), v.area))
        case '/api/verify':
          return respond(res, await browsers.verify(db.account(v.id)))
        case '/api/collect':
          return respond(res, await browsers.collect(db.account(v.id), v.save === true))
        case '/api/stats':
          return respond(res, db.snapshot(v.id, v))
        case '/api/draft':
          return respond(res, db.create(v))
        case '/api/private-test':
          check(!browsers.busy.has(v.id), '该账号正在操作')
          return respond(res, db.privateTest(v))
        case '/api/publish':
          check(v.action === 'publish', '请使用工坊的一键发布入口')
          return respond(res, db.create(v, true))
        case '/api/publish-drafts':
          check(v.action === 'publish', '请明确选择发布草稿')
          return respond(res, db.publishDrafts(v.rows))
        case '/api/check':
          check(Array.isArray(v.ids) && v.ids.length && v.ids.length <= 100, '未选择任务')
          return respond(
            res,
            v.ids.map((id) => db.preflight(id))
          )
        case '/api/approve':
          return respond(res, db.approve(v.ids, v.confirm))
        case '/api/resolve':
          return respond(res, db.resolveTask(v.id, v.state))
        case '/api/restore-video':
          return respond(res, db.restoreVideo(v.id, v.confirm, v.updated))
        case '/api/cancel':
          return respond(res, db.cancel(v.id))
        default:
          return respond(res, {}, 404)
      }
    } catch (e) {
      if (!res.headersSent)
        respond(
          res,
          { error: e.status ? e.message : '操作未完成，请检查本地服务或浏览器窗口' },
          e.status || 500
        )
    }
  })
  server.requestTimeout = 0
  await new Promise((ok, fail) => {
    server.once('error', (e) => {
      if (!server.listening) {
        db.db.close()
        release()
      }
      fail(e)
    })
    server.listen(port, '127.0.0.1', ok)
  })
  let stop = desktop ? null : scheduler(db, browsers)
  db.on('update', () => {
    for (const c of clients) c.write('data: update\n\n')
  })
  return {
    port: server.address().port,
    db,
    browsers,
    activate() {
      if (!draining && !stop) stop = scheduler(db, browsers)
    },
    async drain() {
      draining = true
      browsers.login?.close()
      // Do not start another queued submission once the last app window is gone.
      // Let an existing submission record its result before releasing the workspace.
      stop?.pause?.()
      while (browsers.busy.size || (stop && db.get("SELECT 1 FROM tasks WHERE state='running'")))
        await new Promise((resolve) => setTimeout(resolve, 180))
      await Promise.allSettled([...browsers.sessions.values()].map((b) => b.close()))
    },
    close() {
      stop?.()
      browsers.login?.close()
      for (const c of clients) c.end()
      server.close()
      db.db.close()
      release()
    },
  }
}
if (import.meta.main) {
  const { port } = await serve()
  console.log('小Y发布工坊 http://127.0.0.1:' + port)
}
