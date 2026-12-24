import { build } from 'esbuild'
import * as THREE from 'three'
import assert from 'node:assert/strict'
import { runner, rollDuration, spinProgress, swipeAction } from '../src/frog/run.js'
const built = await build({
  entryPoints: ['src/frog/card.js'],
  write: false,
  format: 'esm',
  bundle: true,
  plugins: [
    {
      name: 'stub-tt',
      setup(b) {
        b.onResolve({ filter: /^@open-dy\/threejs$/ }, () => ({ path: './tt', namespace: 'stub' }))
        b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
          contents: 'export const createScopedThreejs=()=>{}',
        }))
      },
    },
  ],
})
const { createGame } = await import(
  'data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].contents).toString('base64')
)
for (const trial of [false, true]) {
  for (const failure of [false, true]) {
    let hud,
      rendered = 0,
      errors = 0,
      rounds = 0
    const previous = console.warn
    if (failure)
      console.warn = (...args) => {
        if (args[1]?.message !== 'intentional interruption') previous(...args)
      }
    const game = createGame({
      THREE,
      trial,
      viewport: { width: 375, height: 720 },
      renderer: {
        render() {
          if (failure && hud?.phase === 'over') {
            errors++
            throw Error('intentional interruption')
          }
          rendered++
        },
      },
      onState: (next) => (hud = next),
      onRoundEnd: () => rounds++,
    })
    game.load()
    for (let attempt = 0; attempt < 4; attempt++) {
      game.input('start')
      for (let i = 0; i < 99 && hud.phase === 'running'; i++) game.frame(0.08)
      assert.equal(hud.phase, 'over')
      assert.equal(hud.metres, 25)
      assert.ok(hud.canRevive)
      assert.equal(rounds, attempt * 2 + 1)
      game.input('revive')
      assert.equal(hud.phase, 'running')
      for (let i = 0; i < 99 && hud.phase === 'running'; i++) game.frame(0.08)
      assert.equal(hud.phase, 'over')
      assert.ok(hud.metres > 50)
      assert.equal(hud.canRevive, false)
      game.input('revive')
      assert.equal(hud.phase, 'over')
      for (let j = 0; j < 43; j++) game.frame(0.1)
      assert.equal(rounds, attempt * 2 + 2)
    }
    game.dispose()
    console.warn = previous
    assert.equal(errors, failure ? 8 : 0)
    console.log({ trial, failure, rounds, rendered })
  }
}
for (const width of [320, 375, 425]) {
  assert.equal(swipeAction(6, 5, width, true), '')
  for (const [x, y, name] of [
    [-16, 2, 'left'],
    [19, 3, 'right'],
    [1, -16, 'up'],
    [-1, 18, 'down'],
  ])
    assert.equal(swipeAction(x, y, width), name)
}
const game = runner()
game.input('start')
game.input('up')
let max = 0
for (let i = 0; i < 50; i++) {
  game.frame(1 / 60)
  max = Math.max(max, spinProgress(game.s))
}
assert.ok(max > 0.99)
assert.equal(game.s.y, 0)
game.input('down')
assert.equal(game.s.slide, rollDuration)
for (let i = 0; i < 46; i++) game.frame(1 / 60)
assert.equal(game.s.slide, 0)
console.log('short swipes, jump spin, roll and frame interruption recovery passed')
