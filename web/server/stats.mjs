// Only use exact, cumulative figures from the signed-in creator's own overview.
// Combined likes + saves and rolling time windows cannot be added to these totals.
function count(value) {
  if (typeof value === 'string' && /^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(value.trim()))
    value = Number(value.replaceAll(',', ''))
  return Number.isSafeInteger(value) && value >= 0 ? value : undefined
}

export function profileMetrics(pt, body) {
  // 小红书 returns result=0 on success. 快手 uses result=1.
  if (
    !body ||
    (body.code != null && ![0, 200].includes(Number(body.code))) ||
    body.success === false ||
    (pt === '快手' && body.result != null && Number(body.result) !== 1) ||
    (body.status_code != null && Number(body.status_code) !== 0)
  )
    return {}
  const data = body.data ?? body
  const metrics = {}
  if (pt === '抖音') {
    const user = data.user_profile ?? data.user
    metrics.fans = count(user?.follower_count)
    metrics.likes = count(user?.total_favorited)
  } else if (pt === '小红书') {
    metrics.fans = count(data.fans_count)
  } else if (pt === '快手') {
    metrics.fans = count(data.coreUserInfo?.fansNum)
  }
  return Object.fromEntries(Object.entries(metrics).filter(([, n]) => n !== undefined))
}

// The small change next to a Bilibili total can appear first in innerText.
export function biliOverview() {
  return Array.from(document.querySelectorAll('.do-video__grid .do-metric'), (el) => {
    const label = el.querySelector('.do-metric__label')?.innerText?.trim()
    const total = el.querySelector('.do-metric__value')
    return [label, total?.title || total?.innerText]
  })
}

export function biliMetrics(pairs) {
  const out = {}
  for (const [key, label] of Object.entries({
    fans: '粉丝数',
    likes: '点赞',
    comments: '评论',
    favorites: '收藏',
  })) {
    const values = new Set(pairs.filter(([name]) => name === label).map(([, v]) => count(v)))
    if (values.size === 1 && !values.has(undefined)) out[key] = [...values][0]
  }
  return out
}
