// Standalone integration environment for the browser edition. No access to studio accounts.
import { DatabaseSync } from 'node:sqlite'
import { runner } from '../src/frog/run.js'
import { seasonKeys, publicRow } from '../src/frog/rank-rules.js'

export function verifyRun({ seed, trial, events }) {
  if (
    !Number.isSafeInteger(seed) ||
    seed < 0 ||
    seed > 0xffffffff ||
    !Array.isArray(events) ||
    events.length < 1 ||
    events.length > 180000
  )
    throw Error('Invalid replay')
  const run = runner({ seed, trial: trial === true })
  run.input('start')
  for (const event of events) {
    if (event === 'revive') {
      if (run.s.phase !== 'over' || run.s.revived) throw Error('Invalid rescue')
      run.input('revive')
    } else if (run.s.phase !== 'running') throw Error('Round has ended')
    else if (typeof event === 'number' && Number.isFinite(event) && event > 0 && event <= 0.16)
      run.frame(event)
    else if (['left', 'right', 'up', 'down'].includes(event)) run.input(event)
    else throw Error('Invalid event')
  }
  if (run.s.phase !== 'over') throw Error('Incomplete run')
  return { score: run.s.score, metres: Math.floor(run.s.dist), stars: run.s.stars }
}

export function standings(path) {
  const db = new DatabaseSync(path)
  db.exec(`CREATE TABLE IF NOT EXISTS scores(
    player TEXT NOT NULL, period TEXT NOT NULL, name TEXT NOT NULL,
    score INTEGER NOT NULL, metres INTEGER NOT NULL, stars INTEGER NOT NULL, achieved INTEGER NOT NULL,
    PRIMARY KEY(period, player));
    CREATE INDEX IF NOT EXISTS podium ON scores(period,score DESC,achieved ASC,player ASC);`)
  const write =
    db.prepare(`INSERT INTO scores(player,period,name,score,metres,stars,achieved) VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(period,player) DO UPDATE SET score=excluded.score,metres=excluded.metres,
      stars=excluded.stars,achieved=excluded.achieved WHERE excluded.score>scores.score`)
  const sorted = db.prepare(
    'SELECT * FROM scores WHERE period=? ORDER BY score DESC,achieved,player LIMIT 501',
  )
  const own = db.prepare('SELECT * FROM scores WHERE period=? AND player=?')
  return {
    record(player, name, { score, metres, stars }, now = Date.now()) {
      if (
        ![score, metres, stars].every((n) => Number.isSafeInteger(n) && n >= 0) ||
        score !== metres + stars * 10 ||
        !score
      )
        throw Error('Invalid score')
      db.exec('BEGIN IMMEDIATE')
      try {
        for (const key of Object.values(seasonKeys(now)))
          write.run(player, key, name, score, metres, stars, now)
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    },
    read(player, period = 'total', now = Date.now()) {
      const keys = seasonKeys(now)
      if (!Object.hasOwn(keys, period)) throw Error('Invalid period')
      const kind = keys[period],
        rows = sorted.all(kind)
      const mine = own.get(kind, player)
      const i = rows.findIndex((r) => r.player === player)
      return {
        period,
        played: !!(mine || own.get(keys.total, player)),
        top: rows.slice(0, 100).map((r, n) => publicRow(r, n + 1, r.player === player)),
        self: mine ? publicRow(mine, i < 0 ? 501 : i + 1, true) : null,
      }
    },
    close: () => db.close(),
  }
}
