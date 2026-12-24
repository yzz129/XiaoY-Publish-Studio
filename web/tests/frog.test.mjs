import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { runner, laughing, guide } from '../src/frog/run.js'
import { createWorld } from '../src/frog/world.js'

function to(game, target) {
  let n = 0
  while (game.s.dist < target && game.s.phase === 'running' && n++ < 3000) game.frame(1 / 60)
}
test('card passes 120 m with scoring, controls and pickups still active', () => {
  const events = []
  const r = runner({ trial: true, emit: (a) => events.push(a) })
  r.input('start')
  to(r, 22)
  r.input('up')
  to(r, 42)
  r.input('down')
  to(r, 54)
  r.input('left')
  to(r, 85)
  assert.ok(r.s.rush > 3)
  r.input('right')
  to(r, 119)
  const score = r.s.score
  to(r, 125)
  assert.equal(r.s.phase, 'running')
  assert.ok(r.s.dist >= 125 && r.s.score > score)
  assert.doesNotMatch(guide(r.s),/120/)
  r.input('pause')
  r.input('start')
  r.input('left')
  assert.equal(r.s.lane, -1)
  assert.ok(events.includes('smash'))
  assert.equal(events.filter((x) => x === 'win').length, 0)
  assert.equal(r.s.score, Math.floor(r.s.dist) + r.s.stars * 10)
})
test('collision, pause, fail and no movement after failure', () => {
  for (const [action, hit] of [
    ['nothing', 'low'],
    ['up', 'high'],
  ]) {
    const r = runner()
    r.input('start')
    to(r, 22)
    r.input('pause')
    const d = r.s.dist
    r.frame(0.5)
    assert.equal(r.s.dist, d)
    r.input('start')
    r.input(action)
    to(r, 55)
    assert.equal(r.s.phase, 'over')
    assert.equal(r.s.hit, hit)
    const score = r.s.score
    r.input('left')
    r.frame(0.12)
    assert.equal(r.s.score, score)
  }
})
test('procedural rows reachable at max pace, drawing budget and transforms finite', () => {
  let draws = 0
  const world = createWorld(THREE, {
    render(scene) {
      for (const m of scene.children.filter((m) => m.isInstancedMesh)) {
        assert.ok(m.count <= m.instanceMatrix.count)
        assert.ok(m.instanceMatrix.array.subarray(0, m.count * 16).every(Number.isFinite))
      }
      draws++
    },
  })
  world.resize(343, 436)
  for (let seed = 1; seed <= (Number(process.env.FROG_SEEDS) || 5); seed++) {
    const r = runner({ seed, trial: seed % 2 === 0 })
    r.input('start')
    let next = 26
    for (let n = 0; n < 75; n++) {
      const row = r.s.items.filter((o) => o.d === next && o.alive)
      const guide = row.find((o) => ['star', 'milk'].includes(o.type))
      assert.ok(guide)
      const object = row.find((o) => o.lane === guide.lane && !['star', 'milk'].includes(o.type))
      to(r, next - r.s.speed * 0.68)
      if (r.s.lane !== guide.lane) r.input(guide.lane < r.s.lane ? 'left' : 'right')
      to(r, next - r.s.speed * 0.3)
      if (object) r.input(object.type === 'low' ? 'up' : 'down')
      to(r, next + 0.8)
      assert.equal(r.s.phase, 'running')
      if (n % 4 === 0) world.render(r.s)
      next = Math.min(
        ...r.s.items
          .filter((o) => o.d > next && ['low', 'high', 'wall', 'express'].includes(o.type))
          .map((o) => o.d),
      )
    }
    assert.ok(r.s.dist > 1200 && r.s.sector >= 5)
  }
  world.dispose()
  assert.ok(draws > 75)
})

test('voice cues play once, and the belly laugh freezes distance and points', () => {
  const events = []
  const g = runner({ trial: true, emit: (name) => events.push(name) })
  g.input('start')
  to(g, 9)
  g.input('pause')
  g.input('start')
  to(g, 30)
  assert.deepEqual(
    events.filter((k) => ['go', 'andy', 'hit'].includes(k)),
    ['hit'],
  )
  const { score, dist } = g.s
  assert.ok(laughing(g.s))
  for (let i = 0; i < 135; i++) g.frame(1 / 60)
  assert.ok(laughing(g.s))
  for (let i = 0; i < 65; i++) g.frame(1 / 60)
  assert.equal(laughing(g.s), false)
  assert.equal(g.s.dist, dist)
  assert.equal(g.s.score, score)
  assert.equal(events.filter((e) => e === 'hit').length, 1)
})

test('magnet, two-star reward, one-hit lily and spring boots have distinct effects', () => {
  const g = runner()
  const s = g.s
  g.input('start')
  s.items = []
  function contact(type, lane = 0, y = 0.7) {
    s.items.push({ lane, d: s.dist, alive: true, type, y })
    g.frame(1 / 90)
  }
  contact('magnet')
  contact('star', 1)
  assert.equal(s.stars, 1)
  contact('double')
  contact('star', -1)
  assert.equal(s.stars, 3)
  contact('board')
  contact('express')
  assert.equal(s.board, 0)
  assert.equal(s.phase, 'running')
  contact('boots')
  g.input('up')
  for (let i = 0; i < 39; i++) g.frame(1 / 60)
  assert.ok(s.y > 2.52)
  contact('wall')
  assert.equal(s.phase, 'running')
  to(g, 13)
  contact('wall')
  assert.equal(s.phase, 'over')
})

test('flight rewards lane changes, shields the landing and expires', () => {
  const g = runner()
  const s = g.s
  g.input('start')
  s.items = [{ d: 0.2, lane: 0, y: 0.8, alive: true, type: 'jet' }]
  for (let j = 0; j < 3; j++)
    s.items.push({ d: 10 + j * 12, lane: j % 2, y: 4.04, alive: true, type: 'ring' })
  to(g, 14)
  assert.ok(s.lift >= 3)
  g.input('right')
  to(g, 28)
  g.input('left')
  to(g, 38)
  assert.equal(s.rings, 3)
  assert.equal(s.stars, 18)
  to(g, 48)
  assert.equal(s.jet, 0)
  assert.equal(s.lift, 0)
  assert.ok(s.grace > 0)
  to(g, 59)
  assert.equal(s.grace, 0)
})

test('first roof has a climb, a level deck and a return to street level', () => {
  const g = runner()
  g.input('start')
  g.input('left')
  to(g, 60)
  assert.ok(g.s.elevation > 0.8 && g.s.elevation < 1)
  to(g, 65)
  assert.equal(g.s.elevation, 1.78)
  to(g, 76)
  assert.equal(g.s.elevation, 0)
  g.frame(NaN)
  g.frame(-1)
  assert.equal(g.s.phase, 'running')
})

test('lily shield follows the runner, expires without an impact, and pops once on impact',()=>{
 let shield
 const world = createWorld(THREE, {render(scene){shield=scene.getObjectByName('LilyBubble')}})
 const events=[]
 const g=runner({emit:k=>events.push(k)})
 const s=g.s
 g.input('start')
 function contact(type){
   s.items=[{lane:0,alive:true,type,d:s.dist,y:.7}]
   g.frame(.01)
   world.render(s)
 }
 contact('board')
 assert.ok(shield.visible && s.board>5.98 && s.board<=6)
 assert.equal(shield.material.depthWrite,false)
 const startHeight = shield.position.y
 g.input('up')
 g.input('left')
 g.frame(.16)
 world.render(s)
 assert.ok(shield.position.x<0 && shield.position.y>startHeight)
 g.input('right')
 g.input('pause')
 const left=s.board
 g.frame(.1)
 assert.equal(s.board,left)
 g.input('start')
 for(let i=0;i<57;i++){s.items=[];g.frame(.1)}
 world.render(s)
 assert.ok(shield.visible && shield.material.uniforms.fade.value<.65)
 for(let i=0;i<2;i++)g.frame(.1)
 world.render(s)
 assert.equal(shield.visible,false)
 assert.equal(s.boardPop,0)
 contact('board')
 s.grace=0
 contact('wall')
 assert.ok(shield.visible && s.boardPop>0 && s.grace>0 && !s.board)
 contact('wall')
 assert.equal(events.filter(k=>k==='smash').length,1)
 for(let i=0;i<3;i++)g.frame(.1)
 world.render(s)
 assert.ok(!shield.visible && s.phase==='running')
 let released=0
 for(const asset of [shield.geometry,shield.material])asset.addEventListener('dispose',()=>released++)
 world.dispose()
 assert.equal(released,2)
})
