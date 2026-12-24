import * as T from 'three'
import milk from './giggle.mp3?inline'
import hit from './laugh.mp3?inline'
import { runner, laughing } from './run.js'
import { createWorld } from './world.js'
import { fallback } from './simple.js'

import { effects } from './sounds.js'
import march from './march.mp3?inline'
const sources = { milk, hit }
for (const [path, url] of Object.entries(import.meta.glob('./cue-*.mp3', {
  eager: true, query: '?inline', import: 'default',
}))) sources[path.slice(6, -4)] = url

// Standalone HTML and the local studio are independent of Douyin's BGM manager.
function soundBank() {
  const blobs = {}
  function src(data) {
    if (!data.startsWith('data:')) return data
    if (!blobs[data]) {
      const bytes = Uint8Array.from(atob(data.slice(data.indexOf(',') + 1)), c => c.charCodeAt(0))
      blobs[data] = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }))
    }
    return blobs[data]
  }
  const theme = new Audio(src(march))
  theme.loop = true
  theme.volume = .68
  const pause = (a) => { a.pause(); a.currentTime = 0 }
  function create() {
    const a = new Audio()
    return {
      set src(url) { a.src = src(url) },
      set volume(value) { a.volume = value },
      onPlay(cb) { a.onplaying = cb },
      onError(cb) { a.onerror = cb },
      onEnded(cb) { a.onended = cb },
      play: () => a.play(),
      stop: () => pause(a),
      destroy() {
        a.onerror = a.onended = a.onplaying = null
        a.pause()
        a.removeAttribute('src')
        a.load()
      },
    }
  }
  const fx = effects(create, sources, quiet => { theme.volume = quiet ? .26 : .68 })
  return {
    stop() {
      theme.pause()
      fx.silence()
    },
    music(restart) {
      if (restart) theme.currentTime = 0
      theme.play()?.catch(() => {})
    },
    play(name) {
      if (name === 'hit') theme.pause()
      fx.play(name)
    },
    dispose() {
      theme.pause()
      theme.removeAttribute('src')
      theme.load()
      fx.dispose()
      for (const url of Object.values(blobs)) URL.revokeObjectURL(url)
    },
  }
}
export function mount(canvas, trial, view, muted, onFinish) {
  let replay
  let renderer,
    world,
    game,
    frameId = 0,
    at = 0,
    total = 0,
    quality = 1.65,
    slow = 0,
    paused = false
  const sound = soundBank()
  try {
    const gl =
      canvas.getContext('webgl2', { alpha: true, antialias: true }) ||
      canvas.getContext('webgl', { alpha: true, antialias: true })
    if (!gl) throw Error('WebGL unavailable')
    renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true })
    world = createWorld(T, renderer)
  } catch (e) {
    if (renderer) throw e
    world = fallback(canvas)
  }
  function emit(name) {
    if (!muted()) {
      try {
        sound.play(name)
      } catch {
        /* Device audio can be suspended independently of rendering. */
      }
    }
  }
  function draw() {
    view(game.s, !!renderer)
    try {
      world.render(game.s)
    } catch (error) {
      if (game.s.phase !== 'over') throw error
      game.s.laugh = 3.04
      console.warn('结算动画不可用', error)
    }
  }
  function size() {
    let w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    if (renderer) {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality, 1100 / h))
      renderer.setSize(w, h, false)
    }
    world.resize(w, h)
    draw()
  }
  function reset() {
    cancelAnimationFrame(frameId)
    at = 0
    const seed = Math.floor(Math.random() * 4294967296)
    replay = onFinish ? {trial,seed,events:[]} : null
    game = runner({ trial, emit, seed })
    size()
  }
  function tick(now) {
    if (game.s.phase !== 'running' && !laughing(game.s)) return
    const dt = at ? (now - at) / 1000 : 0.016
    at = now
    if (dt > 0.036) slow++
    if (++total >= 85) {
      if (slow > 43 && quality > 1) {
        quality = 1
        size()
      }
      total = slow = 0
    }
    const capture = replay && game.s.phase === 'running'
    if (capture && dt > 0) replay.events.push(Math.min(dt,.16))
    game.frame(dt)
    draw()
    if (capture && game.s.phase === 'over') onFinish({...replay,events:replay.events.slice()})
    if (game.s.phase === 'running' || laughing(game.s)) frameId = requestAnimationFrame(tick)
  }
  function input(a) {
    if (a === 'mute' || a === 'reset' || a === 'pause') sound.stop()
    if (a === 'mute') return
    if (a === 'reset') {
      reset()
      return
    }
    if (a === 'resumeAudio') {
      if (!muted() && game.s.phase === 'running') sound.music(false)
      return
    }
    if (a === 'start' || a === 'revive') {
      if (game.s.phase === 'running') return
      if (a === 'revive' && (game.s.phase !== 'over' || game.s.revived)) return
      cancelAnimationFrame(frameId)
      sound.stop()
      const fresh = a === 'start' && game.s.phase !== 'paused'
      if (fresh) reset()
      if (a === 'revive') replay?.events.push(a)
      if (!muted()) sound.music(fresh)
      at = 0
      game.input(a)
      draw()
      frameId = requestAnimationFrame(tick)
    } else {
      if (replay && game.s.phase === 'running' && ['left','right','down','up'].includes(a)) replay.events.push(a)
      game.input(a)
      if (a === 'pause') {
        cancelAnimationFrame(frameId)
        draw()
      }
    }
  }
  const hide = () => {
    sound.stop()
    if (game.s.phase === 'running') input('pause')
  }
  const lose = (e) => {
    e.preventDefault()
    hide()
    paused = true
  }
  const restore = () => {
    if (paused) {
      paused = false
      size()
    }
  }
  const observer = new ResizeObserver(size)
  reset()
  observer.observe(canvas)
  window.addEventListener('blur', hide)
  document.addEventListener('visibilitychange', hide)
  canvas.addEventListener('webglcontextlost', lose)
  canvas.addEventListener('webglcontextrestored', restore)
  return {
    input,
    dispose() {
      cancelAnimationFrame(frameId)
      observer.disconnect()
      window.removeEventListener('blur', hide)
      document.removeEventListener('visibilitychange', hide)
      canvas.removeEventListener('webglcontextlost', lose)
      canvas.removeEventListener('webglcontextrestored', restore)
      world.dispose()
      renderer?.dispose()
      renderer?.forceContextLoss()
      sound.dispose()
    },
  }
}
