import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runner } from '../src/frog/run.js'
import { effects } from '../src/frog/sounds.js'

const keys = ['left','right','jump','land','slide','star','milk','magnet','boots','board','double','jet','ring','smash','hit','revive','win']
const files = Object.fromEntries([...keys, 'star2', 'star3', 'star4'].map(k=>[k,k]))
test('only accepted commands emit; all pickups, rescue and results have cues', () => {
  const actual = []
  const g = runner({trial:true, emit: name=>actual.push(name)})
  g.input('left')
  g.input('start')
  g.s.items = []
  for(const key of ['left','left','right','up','up']) g.input(key)
  for(let i=0; i<50;i++) g.frame(1/60)
  g.input('down')
  g.input('down')
  assert.deepEqual(actual,['left','right','jump','land','slide'])
  for(const type of ['star','milk','magnet','boots','board','double','jet','ring']){
    const r=runner({trial:true,emit:name=>actual.push(name)})
    r.input('start')
    r.s.items=[{type,alive:true,lane:0,d:0.09,y:.7}]
    r.frame(.01)
    assert.equal(actual.at(-1),type)
  }
  const wall=()=>{g.s.items=[{type:'wall',alive:true,lane:0,d:g.s.dist,y:0}];g.frame(.01)}
  g.s.board=1
  wall()
  g.s.grace=0
  wall()
  g.input('revive')
  g.input('revive')
  g.s.dist=120
  g.frame(.01)
  assert.deepEqual(actual,keys.slice(0,-1))
  g.s.dist=220
  g.frame(.01)
  assert.equal(actual.at(-1),'district')
  assert.equal(g.s.phase,'running')
})
test('bounded decoder pool, one sound per channel, no sounds after hide or exit',()=>{
  let live=0,peak=0
  const events=[], heard=new Set(), instances=[]
  const mixer=effects(()=>{
    peak=Math.max(peak,++live)
    const instance={
      onPlay(f){this.started=f}, onEnded(f){this.ended=f}, onError(f){this.failed=f},
      play(){this.started();events.push(this.src);heard.add(this.src)},
      stop(){heard.delete(this.src)}, destroy(){heard.delete(this.src);live--},
    }
    instances.push(instance)
    return instance
  },files)
  for(let i=0;i<100;i++)mixer.play('star')
  assert.equal(events.length,1)
  mixer.play('magnet')
  mixer.play('jump')
  assert.deepEqual([...heard],['magnet','jump'])
  mixer.play('hit')
  assert.deepEqual([...heard],['hit'])
  mixer.silence()
  for(const clip of instances)clip.started()
  assert.equal(heard.size,0)
  for(let i=0;i<70;i++)for(const k of keys)mixer.play(k)
  assert.ok(peak<=10)
  mixer.dispose()
  mixer.play('jump')
  assert.equal(live,0)
  assert.equal(heard.size,0)
})
test('all samples packaged and graceful fallback when host audio is unavailable',()=>{
  for(const k of Object.keys(files)) {
    const file=({hit:'laugh',milk:'giggle'})[k] || 'cue-'+k
    assert.ok(readFileSync('src/frog/'+file+'.mp3').length>500)
  }
  const failed = effects(()=>{throw Error('no audio')},files)
  for(const k of keys) failed.play(k)
  failed.dispose()
})

test('star runs climb, cap, reset, and merge simultaneous magnet pickups', (t) => {
  let now = 100
  t.mock.method(Date,'now',()=>now)
  const heard = []
  const m=effects(()=>({
    play(){heard.push(this.src)},
    stop(){},
  }),files)
  const pick=(dt)=>{now+=dt; m.play('star')}
  for(const dt of [0,0,45,55,160,175,188,152])pick(dt)
  assert.deepEqual(heard,['star','star2','star3','star4','star3','star4'])
  pick(550)
  assert.equal(heard.at(-1),'star')
  pick(200)
  m.silence()
  pick(1)
  assert.deepEqual(heard.slice(-2),['star2','star'])
  m.play('magnet')
  pick(5)
  assert.equal(heard.at(-1),'magnet')
  pick(180)
  assert.equal(heard.at(-1),'star2')
  m.dispose()
  pick(800)
  assert.equal(heard.at(-1),'star2')
})
test('older cards without pitch variants still chime', (t) => {
  let now = 1
  t.mock.method(Date,'now',()=>now)
  const heard=[]
  const m = effects(()=>({play(){heard.push(this.src)},stop(){}}),{star:'single.mp3'})
  for(let n=0;n<4;n++){now+=180;m.play('star')}
  assert.deepEqual(heard,Array(4).fill('single.mp3'))
  m.dispose()
})
