import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { room } from '../server/frog-room.mjs'
import { runner } from '../src/frog/run.js'
import { placeLabel, seasonKeys } from '../src/frog/rank-rules.js'
import { standings, verifyRun } from '../server/frog-standings.mjs'

test('Recompute scores from game events across one rescue and reject invalid rounds', () => {
  const game = runner({ seed: 478 })
  const events = []
  const input = { seed: 478, trial: false, events, score: 9999999 }
  game.input('start')
  assert.throws(() => verifyRun(input))
  const round = () => {
    while (game.s.phase === 'running' && events.length < 3000) {
      events.push(1 / 60)
      game.frame(1 / 60)
    }
    const result = verifyRun(input)
    assert.equal(game.s.score, result.score)
    assert.equal(result.score, result.metres + 10 * result.stars)
    return result
  }
  const a = round()
  game.input('revive')
  events.push('revive')
  const b = round()
  assert.ok(b.score > a.score)
  events.push('revive')
  assert.throws(() => verifyRun(input))
  assert.throws(() => verifyRun({ ...input, events: [{ score: 7000 }] }))
})
test('One best per participant with stable ties and no reordering on retry', () => {
  const b = standings(':memory:')
  try {
    const at = Date.parse('2026-12-20T15:59:59Z')
    function add(p, m, t = at) {
      b.record('private_' + p, '昵称' + p, { score: m + 10, metres: m, stars: 1 }, t)
    }
    assert.equal(b.read('guest').played, false)
    add('a', 20)
    add('b', 20, at + 10)
    add('a', 20, at + 30)
    add('a', 19, at + 50)
    assert.deepEqual(
      b.read('private_b', 'total', at).top.map((r) => r.name),
      ['昵称a', '昵称b'],
    )
    add('b', 25, at + 60)
    const r = b.read('private_b', 'daily', at)
    assert.equal(r.self.score, 35)
    assert.equal(r.top.length, 2)
    assert.equal(r.self.place, 1)
    assert.ok(!JSON.stringify(r).includes('private_'))
    assert.equal(b.read('private_b', 'weekly', at + 2000).self, null)
    assert.equal(b.read('private_b', 'weekly', at + 2000).played, true)
    assert.equal(b.read('private_b', 'monthly', at + 2000).self.score, 35)
    assert.deepEqual(seasonKeys(Date.parse('2026-12-31T16:00:00Z')), {
      total: 'total:all',
      daily: 'daily:2027-01-01',
      weekly: 'weekly:2026-12-28',
      monthly: 'monthly:2027-01',
    })
    for (let i = 0; i < 508; i++) add('p' + i, 5000 - i)
    assert.equal(b.read('private_a').top.length, 100)
    assert.equal(b.read('private_p100').self.place, 101)
    assert.equal(b.read('private_p499').self.place, 500)
    assert.equal(placeLabel(b.read('private_a').self.place), '500+')
    assert.throws(() => b.read('unknown', 'toString'))
  } finally {
    b.close()
  }
})

test('Persist verified browser scores on restart, isolate identities and reject invalid writes', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'frog-test-'))
  const db = join(dir, 'room.sqlite')
  let app
  async function listen() {
    app = room(db, 'ok')
    app.listen(0, '127.0.0.1')
    await once(app, 'listening')
    return 'http://127.0.0.1:' + app.address().port
  }
  async function close() {
    if (app?.listening) {
      const closed = once(app, 'close')
      app.close()
      await closed
    }
  }
  t.after(async () => {
    await close()
    rmSync(dir, { recursive: true, force: true })
  })
  let origin = await listen()
  const id = async () => (await fetch(origin + '/frog.html')).headers.get('set-cookie').split(';')[0]
  const cookie = await id(),
    other = await id()
  const scores = async (who) => (await fetch(origin + '/standings', { headers: { cookie: who } })).json()
  const submit = (body, site = origin, path = '/standings') =>
    fetch(origin + path, {
      method: 'POST',
      headers: { cookie, origin: site, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  const run = runner({ trial: true, seed: 142 })
  const payload = { trial: true, seed: 142, events: [], score: 1000000 }
  run.input('start')
  for (let i = 0; run.s.phase === 'running' && i < 1200; i++) {
    if (i === 4) {
      run.input('right')
      payload.events.push('right')
    }
    run.frame(1 / 60)
    payload.events.push(1 / 60)
  }
  assert.equal((await submit(payload, 'http://example.invalid')).status, 403)
  assert.equal((await submit(payload, origin, '/standings?period=__proto__')).status, 400)
  assert.equal((await submit({ score: 123456 })).status, 422)
  assert.equal((await scores(cookie)).top.length, 0)
  assert.equal((await submit(payload)).status, 200)
  assert.equal((await submit(payload)).status, 200)
  await close()
  origin = await listen()
  const board = await scores(cookie)
  assert.equal(board.top.length, 1)
  assert.equal(board.self.score, run.s.score)
  const visitor = await scores(other)
  assert.equal(visitor.self, null)
  assert.equal(visitor.top[0].mine, false)
  assert.ok(!JSON.stringify(board).includes(cookie.split('=')[1]))
})
