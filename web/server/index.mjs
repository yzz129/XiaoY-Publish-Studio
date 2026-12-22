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
async function upload(req, db, ext) {
  const kind = /^\.(mp4|webm|mov|mkv|avi|m4v)$/.test(ext)
    ? 'video'
    : /^\.(png|webp|jpg|jpeg)$/.test(ext)
      ? 'image'
      : ''
  check(kind, '不支持该格式')
  const limit = kind === 'video' ? 20 * 1024 ** 3 : 25 * 1024 ** 2
  check(
    Number(req.headers['content-length']) > 0 && Number(req.headers['content-length']) <= limit,
    '文件为空或超过大小上限'
  )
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
export async function serve({ port = 7818, dir = resolve(root, '../web-data'), driver } = {}) {
  const db = new Studio(dir),
    browsers = driver || new Browsers(db),
    clients = new Set()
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
      if (get && route === '/api/health') return respond(res, { service: 'xiaoy-web', version: 1 })
      if (get && route === '/api/home') return respond(res, db.home())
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
            'SELECT s.*,a.pt,a.name FROM snapshots s JOIN accounts a ON a.id=s.account ORDER BY day DESC,at DESC LIMIT 4000'
          )
        )
      if (!get && route === '/api/media') return respond(res, await upload(req, db, q.ext || ''))
      if (get) return respond(res, {}, 404)
      const v = await body(req)
      check(v && typeof v === 'object', '请检查输入')
      switch (route) {
        case '/api/account':
          return respond(res, db.saveAccount(v))
        case '/api/remove':
          check(!browsers.sessions.has(v.id) && !browsers.busy.has(v.id), '请先关闭账号浏览器')
          return respond(res, db.removeAccount(v.id))
        case '/api/open':
          return respond(res, await browsers.visit(db.account(v.id), v.area))
        case '/api/verify':
          return respond(res, await browsers.verify(db.account(v.id)))
        case '/api/collect':
          return respond(res, await browsers.collect(db.account(v.id)))
        case '/api/stats':
          return respond(res, db.snapshot(v.id, v))
        case '/api/draft':
          return respond(res, db.create(v))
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
    server.once('error', fail)
    server.listen(port, '127.0.0.1', ok)
  })
  const stop = scheduler(db, browsers)
  db.on('update', () => {
    for (const c of clients) c.write('data: update\n\n')
  })
  return {
    port: server.address().port,
    db,
    close() {
      stop()
      for (const c of clients) c.end()
      server.close()
      db.db.close()
    },
  }
}
if (import.meta.main) {
  const { port } = await serve()
  console.log('小Y发布工坊 http://127.0.0.1:' + port)
}
