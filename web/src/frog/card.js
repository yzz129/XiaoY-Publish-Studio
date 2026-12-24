import { effects } from './sounds.js'
import { createScopedThreejs } from '@open-dy/threejs'
import { runner, guide, districts, hints, laughing, swipeAction } from './run.js'
import { createWorld } from './world.js'

// Shared by OpenCard and the full-screen TT page. The host owns UI and platform services.
export function createGame({
  THREE,
  renderer,
  viewport,
  trial = false,
  onState,
  onRoundEnd,
  onProgress,
  sound,
  seed,
}) {
  const world = createWorld(THREE, renderer)
  let run,
    closed = false,
    last = ''
  // Publish the final score and controls on impact. Neither the laugh nor
  // a failed GPU frame can hold the controls hostage.
  function publish(s) {
    const phase = s.phase
    const next = [phase, s.score, s.stars, Math.ceil(s.rush * 10)].join('/')
    if (next === last) return
    last = next
    const value = {
      phase,
      canRevive: phase === 'over' && !s.revived,
      score: s.score,
      stars: s.stars,
      metres: Math.floor(s.dist),
      district: districts[s.sector % districts.length],
      rush: Math.ceil(s.rush * 10) / 10,
      hint: hints[s.hit] || '',
      guide: guide(s),
    }
    onState?.(value)
    if (phase === 'over') onRoundEnd?.(value)
  }
  let endFrameFailed = false
  function present() {
    const s = run.s
    publish(s)
    if (s.phase === 'over' && endFrameFailed) return
    try {
      world.render(s)
    } catch (error) {
      if (s.phase !== 'over') throw error
      endFrameFailed = true
      console.warn('结算动画不可用', error)
    }
  }
  function reset() {
    run = runner({ trial, seed: seed ?? Math.floor(Math.random() * 4294967296), emit: sound })
    last = ''
    present()
  }
  function load() {
    if (closed || run) return
    world.resize(viewport.width, viewport.height)
    reset()
    onProgress?.(1)
  }
  function input(action) {
    if (closed || !run) return
    if (action === 'revive' && (run.s.phase !== 'over' || run.s.revived)) return
    if (action === 'reset' || (action === 'start' && run.s.phase === 'over')) reset()
    if (action === 'start' || action === 'revive') endFrameFailed = false
    run.input(action)
    if (['pause', 'start', 'revive'].includes(action)) present()
  }
  return {
    load,
    input,
    resize(v) {
      if (!closed) {
        viewport = v
        world.resize(v.width, v.height)
        if (run) present()
      }
    },
    frame(dt) {
      if (!closed && (run?.s.phase === 'running' || laughing(run?.s))) {
        run.frame(dt)
        present()
      }
    },
    dispose() {
      if (!closed) {
        closed = true
        world.dispose()
      }
    },
  }
}
export function attachCard({ api, node, viewport, trial = false, onState, onRoundEnd, sound, seed, voices }) {
  const THREE = createScopedThreejs(node, { api, displaySize: viewport })
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true })
  const pixelRatio = Number(api.getSystemInfoSync?.()?.pixelRatio) || 2
  let quality = 1.7,
    slow = 0,
    samples = 0
  function updateScale(v) {
    const cap = Math.sqrt(850000 / Math.max(1, v.width * v.height))
    renderer.setPixelRatio(Math.min(quality, pixelRatio, cap))
  }
  updateScale(viewport)
  renderer.setSize(viewport.width, viewport.height, false)
  const key = trial ? 'frogTrialBest' : 'frogBest'
  let best = 0,
    time = null,
    active = true,
    disposed = false,
    gesture
  try {
    best = Number(api.getStorageSync?.(key)) || 0
  } catch {
    /* Optional host feature unavailable. */
  }
  const audio = effects(api.createInnerAudioContext ? () => api.createInnerAudioContext() : null, voices)
  const game = createGame({
    THREE,
    renderer,
    viewport,
    trial,
    seed,
    sound(name) {
      try {
        sound?.(name)
      } catch {
        /* optional host sound */
      }
      audio.play(name)
    },
    onState(value) {
      if (value.phase === 'over' && value.score > best) {
        best = value.score
        try {
          api.setStorageSync?.(key, best)
        } catch {
          /* Optional host feature unavailable. */
        }
      }
      onState?.({ ...value, best })
    },
    onRoundEnd,
  })
  const loop = (now) => {
    if (!active || disposed) return
    const stamp = Number.isFinite(now) ? now : Date.now()
    const dt = time == null || stamp <= time ? 1 / 60 : (stamp - time) / 1000
    time = stamp
    if (dt > 0 && dt < 0.25 && quality > 1) {
      if (dt > 0.039) slow++
      if (++samples === 72) {
        if (slow > 36) {
          quality = Math.max(1, quality - 0.35)
          updateScale(viewport)
          renderer.setSize(viewport.width, viewport.height, false)
          game.resize(viewport)
        }
        slow = samples = 0
      }
    }
    try {
      game.frame(dt)
    } catch (error) {
      audio.silence()
      console.warn('画面中断，已暂停', error)
      try {
        game.input('pause')
      } catch {
        /* the paused HUD was sent before drawing */
      }
    }
  }
  function dispose() {
    if (disposed) return
    disposed = true
    audio.dispose()
    renderer.setAnimationLoop(null)
    game.dispose()
    renderer.dispose()
    THREE.dispose()
  }
  try {
    game.load()
    renderer.setAnimationLoop(loop)
  } catch (e) {
    dispose()
    throw e
  }
  return {
    input(action) {
      if (disposed || !active) return
      const resume = action === 'start' || action === 'revive'
      if (resume || action === 'pause' || action === 'reset') {
        gesture = null
        audio.silence()
        time = null
      }
      game.input(action)
      if (resume) {
        renderer.setAnimationLoop(null)
        renderer.setAnimationLoop(loop)
      }
    },
    touch(type, x, y, id = 0) {
      if (disposed || !active || trial || type === 'cancel') {
        gesture = null
        return
      }
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        if (type === 'end') gesture = null
        return
      }
      if (type === 'start') {
        if (!gesture) gesture = { x, y, id }
        return
      }
      if (!gesture || gesture.id !== id) return
      const dx = x - gesture.x,
        dy = y - gesture.y
      const action = swipeAction(dx, dy, viewport.width, type === 'end')
      if (action) {
        game.input(action)
        gesture = null
      } else if (type === 'end') {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 7) game.input('up')
        gesture = null
      }
    },
    resize(v) {
      if (disposed || !v.width || !v.height) return
      viewport = v
      THREE.setDisplaySize?.(v)
      updateScale(v)
      renderer.setSize(v.width, v.height, false)
      game.resize(v)
    },
    hide() {
      if (!disposed) {
        audio.silence()
        game.input('pause')
        active = false
        time = gesture = null
        renderer.setAnimationLoop(null)
      }
    },
    show() {
      if (!disposed && !active) {
        active = true
        time = null
        renderer.setAnimationLoop(loop)
      }
    },
    dispose,
  }
}
