// Distances in metres. A row always leaves a passable route at the current speed.
export const hints = {
  express: '换道避开迎面快车',
  wall: '换道躲开蛙车',
  low: '跳过蹦床蛙',
  high: '翻滚躲过大嘴蛙',
}
export const districts = ['布丁总站', '倒悬蓝莓港', '抹茶荷花池', '草莓云矿']
const upgrades = ['magnet', 'board', 'jet', 'double', 'boots']
const labels = { magnet: '吸星磁铁', board: '荷叶护板', jet: '奶瓶飞行', double: '双倍星星', boots: '蹦蹦靴' }
export const isPrize = (o) =>
  o.type === 'star' || o.type === 'ring' || o.type === 'milk' || upgrades.includes(o.type)
export const offset = (o, dist) => (o.d - dist) * (o.type === 'express' ? 1.48 : 1)
export function trackHeight(deck, d) {
  const t = d - deck.d
  return 1.78 * clamp(Math.min((t + 8) / 8, (10 - t) / 3), 0, 1)
}
export const popSeconds = 0.26
export const rollDuration = 0.72
export function spinProgress(s) {
  if (s.y <= 0) return 0
  const u = clamp((s.jumpSpeed - s.vy) / (2 * s.jumpSpeed), 0, 1)
  return u * u * (3 - 2 * u)
}
export function swipeAction(dx, dy, width, ended = false) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return ''
  const x = Math.abs(dx),
    y = Math.abs(dy)
  const threshold = clamp(width * 0.034, 11, 17)
  if (Math.max(x, y) < threshold) return ''
  if (!ended && Math.max(x, y) < threshold * 1.75 && Math.abs(x - y) < 3) return ''
  return x > y ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up'
}
export function guide(s) {
  if (s.revived && s.grace > 0) return '复活保护 · ' + Math.ceil(s.grace) + ' 秒'
  if (s.rush > 0) return '巨蛙倒着跑 ' + (Math.ceil(s.rush * 10) / 10).toFixed(1) + 's'
  if (s.ringTime > 0 && s.jet > 0) return '穿圈 ×' + s.rings + '  ·  +' + s.lastBonus + ' 星'
  if (s.jet > 0) return '换道穿圈 · ' + Math.ceil(s.jet) + 's'
  if (s.dist < 14) return s.magnet ? '磁铁自动吸星' : '追着星星跑'
  if (s.dist < 20.35) return '前方有矮障碍，准备跳跃'
  if (s.dist < 26.55) return s.y > 0 ? '空中转体！' : s.trial ? '点「跳跃」' : '现在上滑跳跃'
  if (s.dist < 35) return '追着星星跑'
  if (s.dist < 39.3) return '前方有横杆，准备翻滚'
  if (s.dist < 45.55) return s.slide > 0 ? '翻滚中' : s.trial ? '点「翻滚」' : '现在下滑翻滚'
  if (s.dist < 62) return s.trial ? '点「向左」上车顶' : '左滑换道上车顶'
  if (s.dist < 83) return '左道喝牛奶，变成巨蛙'
  const place = districts[s.sector % districts.length]
  if (s.sector && s.dist % 220 < 23) return '抵达 · ' + place
  if (s.grace > 0.65 && !s.jet) return '安全着陆 · 短暂无敌'
  const list = upgrades
    .filter((k) => s[k] > 0)
    .sort((a, b) => s[b] - s[a])
    .slice(0, 2)
    .map((k) => labels[k] + ' ' + Math.ceil(s[k]) + 's')
  if (list.length) return list.join(' · ')
  if (s.elevation > 0.2) return '车顶星星线'
  return place
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
export const laughing = (s) => s?.phase === 'over' && s.laugh < 3.04
export function runner({ seed = 55, trial = false, emit = () => {} } = {}) {
  let rng = seed >>> 0
  const random = () => (rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296
  const s = {
    phase: 'ready',
    laugh: 0,
    revived: false,
    dist: 0,
    stars: 0,
    score: 0,
    speed: 9,
    lane: 0,
    x: 0,
    y: 0,
    vy: 0,
    slide: 0,
    rush: 0,
    decks: [],
    ringTime: 0,
    rings: 0,
    lastBonus: 0,
    elevation: 0,
    lift: 0,
    magnet: 0,
    board: 0,
    boardPop: 0,
    jet: 0,
    double: 0,
    boots: 0,
    grace: 0,
    jumpSpeed: 9.25,
    hit: '',
    t: 0,
    shake: 0,
    turn: 0,
    sector: 0,
    items: [],
    particles: [],
    trial, // Only chooses tap vs swipe hints. Both modes share the endless course.
  }
  let next = 26,
    line = 0,
    route = 0,
    jumpBuffer = 0
  const add = (type, lane, d, y = 0) => s.items.push({ type, lane, d, y, alive: true })
  function row() {
    let safe = route
    let pattern
    if (line === 0) {
      pattern = ['', 'low', '']
    } else if (line === 1) {
      pattern = ['', 'high', '']
    } else if (line === 2) {
      pattern = ['', 'wall', 'low']
      safe = -1
    } else if (line === 3) {
      pattern = ['', 'low', 'wall']
      safe = -1
    } else {
      safe = clamp(route + Math.floor(random() * 3) - 1, -1, 1)
      const roll = random()
      if (roll < 0.14) pattern = ['low', 'low', 'low']
      else if (roll < 0.26) pattern = ['high', 'high', 'high']
      else
        pattern = [-1, 0, 1].map((l) =>
          l === safe ? '' : random() < 0.54 ? 'wall' : random() > 0.55 ? 'high' : 'low',
        )
    }
    // The express meets the runner on the same beat as the neighbouring obstacles.
    const district = Math.floor(next / 220) % districts.length
    if (line >= 4)
      pattern = pattern.map((type, i) =>
        type === 'wall' && (line + i) % (district === 1 ? 2 : 3) === 0 ? 'express' : type,
      )
    // More trains in the harbour, more ramps in the mines.
    const deck = line % (district === 3 ? 3 : 5) === 2 && !pattern[safe + 1] ? { d: next, lane: safe } : null
    if (deck) {
      s.decks.push(deck)
      for (const step of [-7.2, 7.2]) add('star', safe, next + step, 0.68 + trackHeight(deck, next + step))
    }
    for (let j = 0; j < 3; j++) if (pattern[j]) add(pattern[j], j - 1, next)
    const jump = pattern[safe + 1] === 'low'
    for (let j = -2; j <= 2; j++) {
      const d = next + j * 2.4
      const floor = deck ? trackHeight(deck, d) : 0
      if (line % 12 === 3 && j === 0) add('milk', safe, d, floor + 0.8)
      else add('star', safe, d, jump ? 0.65 + 1.47 * (1 - (j * j) / 4) : floor + 0.68)
    }
    if (line >= 5 && line % 2 === 1 && line % 12 !== 3) {
      const type = upgrades[((line + 7) % 12) / 2]
      // The same input that clears the row also collects the reward after it.
      const d = next + 6.2
      add(type, safe, d, 0.78 + (deck ? trackHeight(deck, d) : 0) + (jump ? 0.42 : 0))
      if (type === 'jet') {
        // Switch lanes in the air. Rings only appear on the flight path.
        const other = safe === 1 ? 0 : safe + 1
        for (let j = 0; j < 3; j++) {
          const lane = j === 1 ? other : safe
          add('ring', lane, d + 11 + j * 13, 4.04)
          for (let t = 1; t <= 3; t++) add('star', lane, d + 11 + j * 13 + 2.25 * t, 3.94)
        }
      }
      if (type === 'magnet' || type === 'double') {
        for (let j = 1; j <= 3; j++)
          for (const lane of [-1, 0, 1]) if (lane !== safe) add('star', lane, d + j * 1.9, 0.68)
      }
    }
    route = safe
    line++
    next += line < 4 ? 19 : Math.max(16, s.speed * 1.16) + random() * 3
  }
  function fill() {
    while (next < s.dist + 85) row()
  }
  for (let i = 0; i < 5; i++) add(i === 2 ? 'magnet' : 'star', 0, 6 + 2.6 * i, 0.7)
  for (const lane of [-1, 1]) for (let i = 0; i < 3; i++) add('star', lane, 13.6 + 2.55 * i, 0.72)
  fill()
  function input(action) {
    if (action === 'revive' && s.phase === 'over' && !s.revived) {
      s.phase = 'running'
      s.revived = true
      emit('revive')
      s.laugh = 0
      s.hit = ''
      s.grace = 2.4
      s.y = s.vy = s.slide = s.shake = jumpBuffer = 0
      s.particles.length = 0
      return
    }
    if (action === 'pause' && s.phase === 'running') {
      s.phase = 'paused'
      return
    }
    if (action === 'start' && (s.phase === 'ready' || s.phase === 'paused')) {
      s.phase = 'running'
      return
    }
    if (s.phase !== 'running') return
    if (action === 'left' || action === 'right') {
      const l = clamp(s.lane + (action === 'left' ? -1 : 1), -1, 1)
      if (l !== s.lane) emit(action)
      s.lane = l
    }
    if (s.jet > 0) return
    if (action === 'down') {
      if (s.y > 0) s.vy = -19
      if (s.slide > rollDuration - 0.32) return
      s.slide = rollDuration
      jumpBuffer = 0
      emit('slide')
    }
    if (action === 'up') {
      if (s.y > 0.02) {
        if (s.vy < 0) jumpBuffer = 0.13
        return
      }
      s.jumpSpeed = s.boots > 0 ? 12.45 : 9.25
      s.vy = s.jumpSpeed
      s.y = 0.025
      s.slide = 0
      emit('jump')
    }
  }
  function burst(x, y, color, count) {
    for (let j = 0; j < count && s.particles.length < 70; j++) {
      const a = randomFX() * Math.PI * 2,
        v = 1 + randomFX() * 3
      s.particles.push({
        x,
        y,
        z: 0.12,
        vx: Math.cos(a) * v,
        vy: randomFX() * 4 + 1,
        vz: Math.sin(a) * v,
        color,
        life: 0.22 + randomFX() * 0.25,
      })
    }
  }
  // Particle randomness never alters the route.
  const randomFX = () => Math.random()
  function tick(dt) {
    s.t += dt
    s.speed = Math.min(18, 9 + s.dist * 0.012)
    s.dist += dt * s.speed * (s.rush > 0.45 ? 1.26 : 1)
    s.x += clamp(s.lane - s.x, -dt * 7.8, dt * 7.8)
    if (s.y === 0) s.slide = Math.max(0, s.slide - dt)
    s.rush = Math.max(0, s.rush - dt)
    s.grace = Math.max(0, s.grace - dt)
    s.boardPop = Math.max(0, s.boardPop - dt)
    s.ringTime = Math.max(0, s.ringTime - dt)
    for (const key of upgrades) s[key] = Math.max(0, s[key] - dt)
    while (s.decks.length && s.decks[0].d + 16 < s.dist) s.decks.shift()
    let floor = 0
    for (const deck of s.decks)
      if (Math.abs(s.x - deck.lane) < 0.51) floor = Math.max(floor, trackHeight(deck, s.dist))
    if (s.jet > 0.65) floor = 0
    else if (s.jet) floor *= 1 - s.jet / 0.65
    s.elevation += clamp(floor - s.elevation, -dt * 8.5, dt * 9)
    const flying = s.lift > 0
    s.lift += clamp(3.2 * Math.min(1, s.jet / 0.65) - s.lift, -dt * 6, dt * 7)
    if (flying && s.lift === 0) {
      s.grace = 1
      emit('land')
    }
    s.shake = Math.max(0, s.shake - dt)
    s.turn += clamp((s.rush > 0.32 ? 1 : 0) - s.turn, -dt * 3.65, dt * 3.65)
    jumpBuffer -= dt
    if (s.y > 0) {
      s.vy -= 23 * dt
      s.y = Math.max(0, s.y + s.vy * dt)
      if (s.y === 0) {
        s.vy = 0
        burst(s.x * 1.7, s.elevation + s.lift + 0.03, 0xffffff, 5)
        if (jumpBuffer > 0) input('up')
        else if (!s.slide) emit('land')
      }
    }
    if (Math.floor(s.dist / 220) !== s.sector) {
      s.sector++
      emit('district')
    }
    for (const p of s.particles) {
      p.life -= dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vy -= 12 * dt
      p.z += p.vz * dt
    }
    while (s.particles.length && s.particles[0].life <= 0) s.particles.shift()
    for (let i = s.items.length - 1; i >= 0; i--) {
      let o = s.items[i],
        dz = o.d - s.dist,
        dx = Math.abs(s.x - o.lane)
      if (!o.alive || dz < -5) {
        s.items.splice(i, 1)
        continue
      }
      if (isPrize(o)) {
        if (o.y > 3.7 && !s.jet) continue
        const magnet = s.magnet > 0 && o.type === 'star' && o.y < 3.7
        if (Math.abs(dz) > (magnet ? 1.35 : 0.72)) continue
        const reach = Math.abs(s.y + s.elevation + s.lift + 0.74 - o.y)
        if (!magnet && !s.rush && (dx > 0.51 || reach > (s.boots && s.y > 0 ? 2.2 : 1.04))) continue
        o.alive = false
        if (o.type === 'ring') {
          s.rings++
          s.lastBonus = s.rings * 3
          s.ringTime = 0.69
          s.stars += s.lastBonus
          emit(o.type)
          burst(s.x * 1.7, o.y, 0xffd969, 23)
        } else if (o.type === 'milk') {
          s.rush = 4.5
          emit('milk')
          burst(s.x * 1.7, 1, 0xffffff, 19)
        } else if (o.type !== 'star') {
          if (o.type === 'board') s.boardPop = 0
          if (o.type === 'jet') {
            s.rings = 0
            s.y = s.vy = s.slide = jumpBuffer = 0
          }
          s[o.type] = { jet: 5, magnet: s.dist < 20 ? 3 : 6, board: 6, double: 7, boots: 6 }[o.type]
          burst(s.x * 1.7, o.y, 0x60f9d7, 13)
          emit(o.type)
        } else {
          s.stars += s.double > 0 ? 2 : 1
          emit('star')
          burst(s.x * 1.7, o.y, 0xffde43, 5)
        }
      } else if (Math.abs(dz) < 0.54 && dx < 0.51) {
        if (s.jet > 0 || s.grace > 0) continue
        const safe =
          (o.type === 'low' && s.y + s.elevation > 0.66) ||
          (o.type === 'high' && s.slide > 0 && s.y < 0.13) ||
          (s.boots > 0 && s.y > 2.52 && o.type !== 'high')
        if (!s.rush && safe) continue
        if (s.rush > 0 || s.board > 0) {
          if (!s.rush) {
            s.board = 0
            s.boardPop = popSeconds
            s.grace = 0.6
          }
          o.alive = false
          burst(o.lane * 1.7, 0.95, 0xff8660, 17)
          s.shake = 0.16
          emit('smash')
          continue
        }
        s.phase = 'over'
        o.alive = false
        s.hit = o.type
        emit('hit')
        break
      }
    }
    fill()
    s.score = Math.floor(s.dist) + s.stars * 10
  }
  function frame(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return
    let remaining = Math.min(0.16, dt)
    if (laughing(s)) {
      s.laugh = Math.min(3.04, s.laugh + remaining)
      s.t += remaining
      s.y = Math.max(0, s.y - remaining * 4)
      s.slide = 0
      s.elevation = Math.max(0, s.elevation - remaining * 5)
      return
    }
    while (remaining > 0 && s.phase === 'running') {
      const d = Math.min(1 / 90, remaining)
      tick(d)
      remaining -= d
    }
  }
  return { s, input, frame }
}
