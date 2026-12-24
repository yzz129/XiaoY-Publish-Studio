// The same end score is used on the track, after a rescue and in the standings.
export function seasonKeys(time) {
  const d = new Date(time + 8 * 3600000)
  const day = d.toISOString().slice(0, 10)
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return {
    total: 'total:all',
    daily: 'daily:' + day,
    weekly: 'weekly:' + d.toISOString().slice(0, 10),
    monthly: 'monthly:' + day.slice(0, 7),
  }
}

export const periods = { total: '总榜', daily: '日榜', weekly: '周榜', monthly: '月榜' }

export function placeLabel(n) {
  if (n == null) return '暂无成绩'
  return n > 500 ? '500+' : '第 ' + n + ' 名'
}

// No player identifiers or account names are sent to the ranking view.
export function publicRow(row, place, mine) {
  return { name: row.name, score: row.score, metres: row.metres, stars: row.stars, place, mine }
}
