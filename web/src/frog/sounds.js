// Feed and landing BGM belong to Douyin. This mixer only owns short effects.
// The web adapter supplies the same interface as the native InnerAudioContext.
// Use rendered notes instead of changing sample rate or starting timers in a frame.
const starNotes = ['star', 'star2', 'star3', 'star4']
const coin = ['coin', .46]
const cues = {
  left: ['move', .83], right: ['move', .83], jump: ['move', .64], slide: ['move', .76],
  land: ['ground', .58], smash: ['ground', .76],
  star: coin, star2: coin, star3: coin, star4: coin,
  magnet: ['bonus', .75], jet: ['bonus', .62],
  boots: ['bonus', .69], board: ['bonus', .82], double: ['bonus', .70],
  ring: ['bonus', .80], revive: ['bonus', .75], win: ['bonus', .78],
  milk: ['voice', .88], hit: ['voice', .88],
}
function safe(fn) {
  try { fn() } catch { /* The host can revoke audio independently of the game. */ }
}
export function effects(create, urls = {}, duck = () => {}) {
  const pool = new Map(), playing = new Map()
  let closed = false, nextCoin = 0, nextImpact = 0
  let lastCoin = -Infinity, note = 0
  function finish(slot, clip) {
    if (playing.get(slot) !== clip) return
    playing.delete(slot)
    if (slot === 'voice') safe(() => duck(false))
  }
  function stop(slot) {
    const clip = playing.get(slot)
    if (!clip) return
    finish(slot, clip)
    safe(() => clip.stop())
  }
  function silence() {
    for (const slot of playing.keys()) stop(slot)
    nextCoin = nextImpact = 0
    lastCoin = -Infinity
    note = 0
  }
  function release(name, clip) {
    if (pool.get(name) !== clip) return
    pool.delete(name)
    finish(cues[name][0], clip)
    safe(() => clip.destroy?.())
  }
  function get(name) {
    if (!create || !urls[name] || closed) return
    let clip = pool.get(name)
    if (clip) {
      pool.delete(name)
      pool.set(name, clip)
      return clip
    }
    // Bound the number of native decoders, even over long endless runs.
    if (pool.size >= 10) {
      for (const [id, old] of pool) {
        if (playing.get(cues[id][0]) !== old) {
          release(id, old)
          break
        }
      }
    }
    const [slot, volume] = cues[name]
    try {
      clip = create()
      pool.set(name, clip)
      clip.autoplay = false
      clip.obeyMuteSwitch = false
      clip.volume = volume
      clip.onPlay?.(() => {
        if (closed || playing.get(slot) !== clip) safe(() => clip.stop())
      })
      clip.onEnded?.(() => finish(slot, clip))
      clip.onError?.((err) => {
        if (closed || pool.get(name) !== clip) return
        console.warn('音效暂不可用，下次触发重试', name, urls[name].slice(0,120), err?.errMsg)
        release(name, clip)
      })
      clip.src = urls[name]
      return pool.get(name)
    } catch {
      if (clip) release(name, clip)
    }
  }
  function play(name) {
    // The old finish chime now marks a new district without ending the run.
    if (name === 'district') name = 'win'
    if (closed || !cues[name]) return
    const now = Date.now(), slot = cues[name][0]
    if (name === 'hit') silence()
    if (name === 'star') {
      if (now < nextCoin) return
      // A row climbs E-G-A-C, then alternates A-C until a gap.
      if (now - lastCoin > 540) note = 0
      name = starNotes[note]
      note = note === 3 ? 2 : note + 1
      lastCoin = now
      nextCoin = now + 88
    } else if (slot === 'bonus' || slot === 'voice') {
      stop('coin')
      nextCoin = now + (slot === 'voice' ? 200 : 145)
    } else if (name === 'smash') {
      if (now < nextImpact) return
      nextImpact = now + 125
    }
    let clip = get(name)
    if (!clip && slot === 'coin' && name !== 'star') {
      name = 'star'
      clip = get(name)
    }
    if (!clip) return
    stop(slot)
    playing.set(slot, clip)
    if (slot === 'voice') safe(() => duck(true))
    try {
      clip.play()?.catch?.(() => finish(slot, clip))
    } catch {
      release(name, clip)
    }
  }
  for (const id of ['left', 'right', 'jump', 'slide', ...starNotes, 'magnet', 'hit']) get(id)
  return {
    play, silence,
    dispose() {
      closed = true
      silence()
      for (const [id, clip] of pool) release(id, clip)
    },
  }
}
