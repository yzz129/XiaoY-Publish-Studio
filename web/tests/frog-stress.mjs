import { runner } from '../src/frog/run.js'
import { createWorld } from '../src/frog/world.js'
import * as T from 'three'
import assert from 'node:assert/strict'

// Exercise exact failure region, including a full particle queue and the giant transformation.
// The driver protects the runner up to the test section so unlucky seeds cannot stop the sweep.
let frames = 0,
  maxTriangles = 0,
  maxDraws = 0,
  maxPools = 0
const world = createWorld(T, {
  render(scene) {
    let triangles = 0,
      draws = 0
    for (const m of scene.children) {
      if (!m.isInstancedMesh || !m.count) continue
      assert.ok(m.count <= m.instanceMatrix.count)
      assert.ok(m.instanceMatrix.array.subarray(0, m.count * 16).every(Number.isFinite))
      triangles += (m.count * (m.geometry.index?.count ?? m.geometry.attributes.position.count)) / 3
      draws++
    }
    maxTriangles = Math.max(triangles, maxTriangles)
    maxDraws = Math.max(draws, maxDraws)
    maxPools = Math.max(maxPools, scene.children.length)
    frames++
  },
})
world.resize(390, 844)
const full = Array.from({ length: 70 }, (_, i) => ({
  x: i / 70,
  y: 0.4,
  z: 0.3,
  life: 0.45,
  color: 0xfffaca,
  vx: 0,
  vy: 0,
  vz: 0,
}))
for (let seed = 1; seed <= 500; seed++) {
  const r = runner({ seed })
  const s = r.s
  r.input('start')
  s.grace = 150
  while (s.dist < 605) {
    s.grace = 3
    r.frame(0.15)
    assert.equal(s.phase, 'running')
  }
  for (const d of [608, 618.18, 621, 633, 647, 653, 659, 667]) {
    while (s.dist < d) {
      s.grace = 3
      r.frame(1 / 30)
      assert.equal(s.phase, 'running')
    }
    s.rush = 2.7
    s.turn = 1
    s.particles = full.map((p) => ({ ...p }))
    s.dist = d
    s.sector = Math.floor(d / 220)
    world.render(s)
    assert.equal(s.phase, 'running')
    assert.ok(s.items.length < 130)
    assert.ok(s.decks.length <= 4)
  }
}
assert.equal(frames, 4000)
assert.ok(maxDraws < 22)
console.log('Saturated rush', { frames, maxTriangles, maxDraws, maxPools })
// Artificial overflow far above live particle limits must grow once, then reuse storage.
const s = runner().s
s.particles = Array.from({ length: 321 }, () => full[0])
world.render(s)
const peak = maxPools
for (let i = 0; i < 60; i++) world.render(s)
assert.equal(maxPools, peak)
world.dispose()
console.log('321-particle pool reused, stable after 60 repeat frames')
