import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Studio, day } from '../server/store.mjs'
import { profileMetrics, biliMetrics } from '../server/stats.mjs'
import { empty, summarize, trend } from '../src/stats.ts'

test('按本人累计字段识别，跳过关注数、收藏合计和近七天增量', () => {
  assert.deepEqual(
    profileMetrics('抖音', {
      user: {
        follower_count: 100,
        following_count: 21,
        total_favorited: '6,100',
        favoriting_count: 33,
      },
    }),
    { fans: 100, likes: 6100 }
  )
  assert.deepEqual(profileMetrics('抖音', { status_code: 1, user: { follower_count: 0 } }), {})
  assert.deepEqual(
    profileMetrics('小红书', {
      code: 0,
      result: 0,
      success: true,
      data: { fans_count: 0, faved_count: 220, follow_count: 12 },
    }),
    { fans: 0 }
  )
  assert.deepEqual(profileMetrics('小红书', { data: { fans_count: '1.2万' } }), {})
  assert.deepEqual(
    profileMetrics('快手', {
      result: 1,
      data: { coreUserInfo: { fansNum: 500 }, overview: { likes: 93 } },
    }),
    { fans: 500 }
  )
  assert.deepEqual(profileMetrics('快手', { result: 0, data: { coreUserInfo: { fansNum: 2 } } }), {})
  assert.deepEqual(
    biliMetrics([
      ['粉丝数', '0'],
      ['评论', '1,220'],
      ['点赞', '7'],
      ['收藏', '123'],
    ]),
    { fans: 0, comments: 1220, likes: 7, favorites: 123 }
  )
  assert.deepEqual(
    biliMetrics([
      ['点赞', '7'],
      ['点赞', '9'],
      ['收藏', '-'],
      ['评论', '1,2'],
    ]),
    {}
  )
})

test('每项取账号最近非空值，不能用旧值补造每日趋势；按北京时间取七个自然日', () => {
  const row = (account, day, values) => ({ ...empty(), account, day, ...values })
  const rows = [
    row('a', '2026-12-23', { likes: 0 }),
    row('b', '2026-12-23', { fans: 4 }),
    row('a', '2026-12-22', { fans: 5, likes: 10 }),
    row('b', '2026-12-22', { fans: 3 }),
    row('a', '2026-12-17', { fans: 0 }),
    row('b', '2026-12-16', { fans: 40 }),
  ]
  const s = summarize(rows)
  assert.deepEqual(s.totals, { fans: 9, likes: 0, comments: null, favorites: null })
  assert.deepEqual(s.coverage, { fans: 2, likes: 1, comments: 0, favorites: 0 })
  assert.equal(s.latest.get('a').dates.fans, '2026-12-22')
  const now = Date.parse('2026-12-22T16:02:00Z')
  assert.deepEqual(
    trend(rows, 'fans', 7, now).map((r) => [r.day, r.value, r.accounts]),
    [
      ['2026-12-17', 0, 1],
      ['2026-12-22', 8, 2],
      ['2026-12-23', 4, 1],
    ]
  )
  assert.equal(trend(rows, 'fans', 30, now).length, 4)
  assert.deepEqual(trend(rows, 'comments', 90, now), [])
})

test('兼容旧快照，自动同步只保护手填项，拒绝身份错配', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'xy-stats-'))
  const prior = new DatabaseSync(join(dir, 'studio.db'))
  prior.exec(
    'CREATE TABLE snapshots(account TEXT,day TEXT,at INTEGER,fans INTEGER,likes INTEGER,comments INTEGER,favorites INTEGER,source TEXT,PRIMARY KEY(account,day))'
  )
  prior
    .prepare('INSERT INTO snapshots VALUES(?,?,?,0,NULL,NULL,NULL,?)')
    .run('old', day(), Date.now(), '手动录入')
  prior.close()
  const db = new Studio(dir)
  t.after(() => db.db.close())
  db.run("INSERT INTO accounts(id,pt,name) VALUES('old','抖音','云')")
  const a = db.account('old')
  db.syncProfile(a.id, { reference: 'abc', nickname: '云' })
  assert.equal(db.matchesProfile(a, { reference: 'abc' }), true)
  assert.equal(db.matchesProfile(a, { reference: 'def', nickname: '云' }), false)
  assert.equal(db.matchesProfile(a, { gate: true, reference: 'abc' }), false)
  const sync = (metrics) => db.snapshot(a.id, metrics, '平台同步')
  assert.equal(sync({ fans: 100 }).saved, false)
  sync({ fans: 100, likes: 42 })
  db.snapshot(a.id, { comments: 3 })
  sync({ fans: 99, likes: 43, comments: 12 })
  assert.deepEqual(
    { ...db.get('SELECT fans,likes,comments,favorites FROM snapshots') },
    { fans: 0, likes: 43, comments: 3, favorites: null }
  )
  assert.equal(db.get('SELECT COUNT(*) n FROM snapshots').n, 1)
})
