<script setup>
import { ref, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import {
  Volume2,
  VolumeX,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Play,
  Pause,
  Star,
  RotateCcw,
  Home,
  Trophy,
  Maximize,
  Minimize,
  Gamepad2,
  ExternalLink,
} from 'lucide-vue-next'
import { guide, hints, swipeAction } from './frog/run.js'
import city from './frog/city.webp'
import cover from './frog/town.webp'
import icon from './frog/icon.webp'
import padLeft from './frog/pad-left.png'
import padRight from './frog/pad-right.png'
import padUp from './frog/pad-up.png'
import padDown from './frog/pad-down.png'
import entry from './frog/enter-card.png'
import hand from './frog/swipe-hand.png'
import side from './frog/swipe-side.png'
import up from './frog/swipe-up.png'
import './frog/gestures.css'
import FrogRank from './frog/FrogRank.vue'
const ranked = import.meta.env.VITE_TOWN_RANKS === true
const ranks = ref(null)
const pads = { left: padLeft, right: padRight, up: padUp, down: padDown }
const draft = import.meta.env.VITE_FROG_DRAFT
const canvas = ref(),
  phase = ref('ready'),
  trial = ref(false),
  full = ref(location.pathname.endsWith('frog.html') || location.protocol === 'file:'),
  is3d = ref(true)
const points = ref(0),
  distance = ref(0),
  stars = ref(0),
  rush = ref(0),
  msg = ref(''),
  hit = ref(''),
  error = ref(''),
  canRevive = ref(false),
  ready = ref(false)
const introDone = ref(false)
watch(phase, (state, previous, onCleanup) => {
  if (trial.value || introDone.value || state === 'ready') return
  if (state !== 'running' || previous !== 'ready') {
    introDone.value = true
    return
  }
  const timer = setTimeout(() => (introDone.value = true), 2000)
  onCleanup(() => clearTimeout(timer))
})
const controls = [
  ['left', ArrowLeft, '左移'],
  ['up', ArrowUp, '跳跃'],
  ['down', ArrowDown, '翻滚'],
  ['right', ArrowRight, '右移'],
]
const key = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  a: 'left',
  s: 'down',
  d: 'right',
  w: 'up',
  ' ': 'up',
}
function read(k) {
  try {
    return Number(localStorage.getItem('frog:' + k)) || 0
  } catch {
    return 0
  }
}
function save(k, v) {
  try {
    localStorage.setItem('frog:' + k, v)
  } catch {}
}
const muted = ref(!!read('mute')),
  best = ref(read('best')),
  record = ref(false)
let app,
  drag,
  dead = false,
  rev = 0
function update(s, gl) {
  is3d.value = gl
  points.value = s.score
  stars.value = s.stars
  distance.value = Math.floor(s.dist)
  rush.value = Math.ceil(s.rush * 10) / 10
  if (trial.value) msg.value = guide(s)
  hit.value = s.hit
  canRevive.value = s.phase === 'over' && !s.revived
  if (s.phase !== 'running') drag = null
  if (s.phase !== phase.value) {
    phase.value = s.phase
    if (s.phase === 'over') {
      record.value = s.score > best.value
      if (record.value) {
        best.value = s.score
        save(trial.value ? 'trial' : 'best', best.value)
      }
    }
  }
}
async function setup() {
  const n = ++rev
  ready.value = false
  error.value = ''
  app?.dispose()
  app = null
  phase.value = 'ready'
  best.value = read(trial.value ? 'trial' : 'best')
  await nextTick()
  try {
    const { mount } = await import('./frog/play.js')
    if (dead || n !== rev) return
    app = mount(canvas.value, trial.value, update, () => muted.value,
      ranked ? replay => ranks.value?.finish(replay) : null)
    ready.value = true
  } catch (e) {
    error.value = '场景加载失败，请刷新重试'
    console.error(e)
  }
}
const send = (a) => app?.input(a)
function audio() {
  muted.value = !muted.value
  save('mute', +muted.value)
  send(muted.value ? 'mute' : 'resumeAudio')
}
function toggle() {
  if (phase.value === 'running') send('pause')
  else send('start')
}
function press(e) {
  if (ranks.value?.opened) {
    if (e.key === 'Escape') ranks.value.close()
    return
  }
  if (e.ctrlKey || e.metaKey || e.altKey || !ready.value) return
  if (e.key === 'Escape') {
    if (phase.value === 'running') send('pause')
    else full.value = false
    return
  }
  if (e.key === 'p' || e.key === 'P') {
    if (!e.repeat) toggle()
    return
  }
  if (e.key === 'Enter' && phase.value !== 'running' && !e.target.closest('button,a')) {
    e.preventDefault()
    if (!e.repeat) send('start')
    return
  }
  const a = key[e.key] || key[e.key.toLowerCase()]
  if (!a || phase.value !== 'running') return
  e.preventDefault()
  if (!e.repeat) send(a)
}
function down(e) {
  if (phase.value !== 'running' || !e.isPrimary || e.button !== 0) return
  e.currentTarget.setPointerCapture(e.pointerId)
  drag = { x: e.clientX, y: e.clientY, id: e.pointerId }
}
function motion(e, up = false) {
  if (!drag || drag.id !== e.pointerId) return
  const x = e.clientX - drag.x,
    y = e.clientY - drag.y
  const r = e.currentTarget.getBoundingClientRect()
  const action = swipeAction(x, y, r.width, up)
  if (action) {
    send(action)
    drag = null
  } else if (up) {
    if (Math.max(Math.abs(x), Math.abs(y)) < 7) send('up')
    drag = null
  }
}
function enterFull() {
  if (phase.value === 'running') send('pause')
  full.value = true
  trial.value = false
}
function choose(v) {
  if (phase.value === 'running' || trial.value === v) return
  trial.value = v
}
watch(trial, setup)
onMounted(() => {
  setup()
  window.addEventListener('keydown', press)
})
onBeforeUnmount(() => {
  dead = true
  window.removeEventListener('keydown', press)
  app?.dispose()
})
</script>
<template>
  <section class="froghub" :class="{ expanded: full }" :style="{ '--sky': 'url(' + city + ')' }">
    <section class="playfield" :class="{ mini: trial }" aria-label="奶蛙快跑">
      <div class="playarea">
        <canvas
          ref="canvas"
          :key="String(trial)"
          @pointerdown="down"
          @pointermove="motion"
          @pointerup="motion($event, true)"
          @pointercancel="drag = null"
          @lostpointercapture="drag = null"
          aria-label="三条跑道，用左右换道，上跳下滑"
        ></canvas>
        <div v-if="phase === 'ready' && !trial" class="poster">
          <img :src="cover" alt="奶蛙快跑，奶蛙小镇" />
        </div>
        <div class="frogbar">
          <div v-if="phase !== 'ready'" class="metrics-frog">
            <span>{{ distance }} 米</span><span><Star fill="#ffde48" color="#ffde48" />{{ stars }}</span>
          </div>
          <div v-else class="metrics-frog"><Trophy color="#ffda47" />{{ best }} 分</div>
          <button v-if="phase === 'running'" @click="send('pause')" aria-label="暂停">
            <Pause fill="currentColor" />
          </button>
          <button @click="audio" :aria-label="muted ? '开启声音' : '关闭声音'">
            <VolumeX v-if="muted" /><Volume2 v-else />
          </button>
          <button @click="full = !full" :aria-label="full ? '退出大屏' : '大屏试玩'">
            <Minimize v-if="full" /><Maximize v-else />
          </button>
        </div>
        <button v-if="trial && ['ready','running'].includes(phase)" class="open-endless" @click="enterFull">
          <img :src="entry" alt="" />进入兴趣卡
        </button>
        <div v-if="!trial && !introDone" class="milk-hands" :class="{ 'milk-hands-show': phase === 'running' }" aria-hidden="true">
          <div v-for="axis in ['side','up','down']" :key="axis" class="milk-swipe">
            <img class="milk-path" :class="'milk-path-' + axis" :src="axis === 'side' ? side : up" alt="" />
            <img class="milk-hand" :class="'milk-hand-' + axis" :src="hand" alt="" />
          </div>
        </div>
        <div v-if="phase === 'ready'" class="frogstart">
          <button :class="trial ? 'tap-trial' : 'frogcta'" :disabled="!ready" @click="send('start')">
            <Play fill="currentColor" />{{
              error || (!ready ? '正在加载' : trial ? '无尽开跑' : '开始快跑')
            }}
          </button>
          <span v-if="!is3d && !error" class="compat">兼容画面</span>
        </div>
        <template v-if="phase === 'running'">
          <div v-if="trial" class="bubble" :class="{ powered: rush }">{{ msg }}</div>
          <div v-if="trial" class="frogpad">
            <button
              v-for="[a, I, n] in controls"
              :key="a"
              :aria-label="n"
              :class="'pad-' + a"
              :style="{ backgroundImage: 'url(' + pads[a] + ')' }"
              @pointerdown.prevent="send(a)"
              @click="
                (e) => {
                  if (!e.detail) send(a)
                }
              "
            >
              {{ n }}
            </button>
          </div>
        </template>
        <div
          v-if="['paused', 'over'].includes(phase)"
          class="frogshade"
          :class="{ crashed: phase === 'over' }"
        >
          <div class="frogresult">
            <img v-if="phase !== 'over'" :src="icon" alt="" />
            <b v-if="phase === 'paused'">歇一小会儿</b>
            <strong>{{ record && phase === 'over' ? '新纪录 · ' : '' }}{{ points }} 分</strong>
            <span>{{ distance }} 米 · {{ stars }} 颗星{{ hit ? ' · ' + hints[hit] : '' }}</span>
            <div>
              <button @click="send('reset')" aria-label="返回游戏首页"><Home /></button>
              <button v-if="canRevive" class="frog-revive" @click="send('revive')">
                原地复活<small>每局一次</small>
              </button>
              <button class="frogcta" @click="send('start')">
                <Play v-if="phase === 'paused'" /><RotateCcw v-else />{{
                  phase === 'paused' ? '继续跑' : '再跑一次'
                }}
              </button>
            </div>
          </div>
        </div>
        <FrogRank v-if="ranked" ref="ranks" :phase="phase" />
      </div>
    </section>
    <aside class="froginfo" v-if="!full">
      <div class="frogtop">
        <img :src="icon" alt="" />
        <div>
          <h1>奶蛙快跑</h1>
          <p>奶蛙小镇 · 3D 跑酷</p>
        </div>
      </div>
      <div class="frogmodes">
        <button :class="{ selected: !trial }" :disabled="phase === 'running'" @click="choose(false)">
          <Gamepad2 />全屏无尽</button
        ><button :class="{ selected: trial }" :disabled="phase === 'running'" @click="choose(true)">
          卡面无尽
        </button>
      </div>
      <div class="frogkeys">
        <span v-for="[a, I, n] in controls" :key="a"
          ><i><component :is="I" /></i>{{ n }}</span
        >
      </div>
      <p class="frogtip">
        {{
          trial
            ? '卡面也能一直跑。点下方按键操作，进入全屏后改用滑动。'
            : '键盘方向键或 WASD 控制，空格跳跃，P 暂停。手机上直接滑动跑道。'
        }}
      </p>
      <p class="frogtip">
        {{
          trial
            ? '跟着星星上左侧车顶，83 米处喝牛奶变巨蛙。'
            : '磁铁帮你吸星，荷叶能挡一次撞击。捡到双奶瓶就左右换道，穿过空中的奖励圈！'
        }}
      </p>
      <div class="frogfoot">
        <span>本地试玩</span
        ><a
          :href="draft || 'https://creator.douyin.com/creator-micro/ai-application/creator'"
          target="_blank"
          rel="noreferrer"
          >{{ draft ? '打开抖音草稿' : '抖音 AI 工坊' }} <ExternalLink
        /></a>
      </div>
    </aside>
  </section>
</template>
<style src="./frog/game.css"></style>
