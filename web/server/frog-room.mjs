// Isolated, loopback-only build of the game for testing a real shared score board.
// Never mount the creator studio, publish APIs or local media paths here.
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { readFileSync, mkdirSync } from 'node:fs'
import { periods } from '../src/frog/rank-rules.js'
import { standings, verifyRun } from './frog-standings.mjs'

export function room(path, html) {
  const board = standings(path)
  const app = createServer(async (req, res) => {
    const host = '127.0.0.1:' + app.address().port
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Frog-Room', '1')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    const fail = (code) => {
      res.statusCode = code
      res.end('{}')
    }
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== 'http://' + host))
      return fail(403)
    if (!req.url?.startsWith('/') || req.url.startsWith('//')) return fail(400)
    let url
    try {
      url = new URL(req.url, 'http://' + host)
    } catch {
      return fail(400)
    }
    if (url.host !== host) return fail(400)
    const player = req.headers.cookie?.match(/(?:^|; *)frogGuest=([a-f0-9]{48})(?:;|$)/)?.[1]
    if (req.method === 'GET' && ['/', '/frog.html'].includes(url.pathname)) {
      if (!player)
        res.setHeader(
          'Set-Cookie',
          'frogGuest=' +
            randomBytes(24).toString('hex') +
            '; Max-Age=31536000; SameSite=Strict; HttpOnly; Path=/',
        )
      res.setHeader('Content-Type', 'text/html; charset=utf-8')
      return res.end(html)
    }
    if (url.pathname === '/favicon.ico') {
      res.writeHead(204)
      return res.end()
    }
    if (url.pathname !== '/standings' || !player) return fail(404)
    const period = url.searchParams.get('period') || 'total'
    if (!Object.hasOwn(periods, period)) return fail(400)
    try {
      if (req.method === 'POST') {
        if (req.headers['content-type'] !== 'application/json' || req.headers.origin !== 'http://' + host)
          return fail(403)
        const chunks = []
        let n = 0
        for await (const chunk of req) {
          n += chunk.length
          if (n > 4 * 1024 * 1024) return fail(413)
          chunks.push(chunk)
        }
        const score = verifyRun(JSON.parse(Buffer.concat(chunks).toString('utf8')))
        const alias = ['布丁蛙', '荷叶蛙', '云朵蛙', '牛奶蛙'][parseInt(player.slice(-2), 16) % 4]
        const number = String(parseInt(player.slice(-10, -2), 16) % 1000000).padStart(6, '0')
        board.record(player, alias + number, score)
      } else if (req.method !== 'GET') return fail(405)
      res.end(JSON.stringify(board.read(player, period)))
    } catch {
      fail(422)
    }
  })
  app.on('close', () => board.close())
  return app
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const base = new URL('../../奶蛙快跑/排行榜试玩/', import.meta.url)
  mkdirSync(base, { recursive: true })
  const server = room(
    fileURLToPath(new URL('小镇成绩.sqlite', base)),
    readFileSync(new URL('game.html', base)),
  )
  server.listen(7826, '127.0.0.1', () => console.log('http://127.0.0.1:7826/frog.html'))
}
