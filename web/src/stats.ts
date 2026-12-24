export const fields = { fans: '粉丝', likes: '获赞', comments: '评论', favorites: '收藏' }
export type Metric = keyof typeof fields
export type Value = Record<Metric, number | null>
export type Row = Value & { day: string; at: number; name: string; pt: string; account: string }
export const empty = (): Value => ({ fans: null, likes: null, comments: null, favorites: null })
const keys = Object.keys(fields) as Metric[]

// Snapshots arrive newest first. A partial update must not erase unrelated totals.
export function summarize(rows: Row[]) {
  const latest = new Map<string, Row & { dates: Partial<Record<Metric, string>> }>()
  const totals = empty()
  const coverage = { fans: 0, likes: 0, comments: 0, favorites: 0 }
  for (const row of rows) {
    if (!latest.has(row.account)) latest.set(row.account, { ...row, ...empty(), dates: {} })
    const item = latest.get(row.account)!
    for (const key of keys) {
      const value = row[key]
      if (value == null || item[key] != null) continue
      item[key] = value
      item.dates[key] = row.day
      totals[key] = (totals[key] ?? 0) + value
      coverage[key]++
    }
  }
  return { latest, totals, coverage }
}

export function trend(rows: Row[], metric: Metric, period: number, now = Date.now()) {
  // Match the server's calendar days (UTC+8), including today.
  const day = (ago: number) => new Date(now + 8 * 3600000 - ago * 86400000).toISOString().slice(0, 10)
  const min = day(period - 1),
    max = day(0)
  const days = new Map<string, { day: string; value: number; accounts: number }>()
  for (const row of rows) {
    const value = row[metric]
    if (value == null || row.day < min || row.day > max) continue
    const item = days.get(row.day) ?? { day: row.day, value: 0, accounts: 0 }
    item.value += value
    item.accounts++
    days.set(row.day, item)
  }
  const items = [...days.values()].reverse()
  const peak = Math.max(1, ...items.map((d) => d.value))
  return items.map((d) => ({ ...d, height: Math.max(d.value ? 2 : 0, (100 * d.value) / peak) }))
}
