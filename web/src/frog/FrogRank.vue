<script setup>
import { ref, computed, onBeforeUnmount } from 'vue'
import { ChevronLeft, ChevronRight, RefreshCw, Trophy, Star, Medal, X } from 'lucide-vue-next'
import icon from './icon.webp'
import { periods, placeLabel } from './rank-rules.js'

defineProps({ phase: String })
const modal = ref(null)
const opened = ref(false)
const board = ref(null)
const period = ref('total')
const page = ref(0)
const busy = ref(false)
const problem = ref('')
const size = 5
const picks = computed(() => board.value?.top.slice(page.value * size, (page.value + 1) * size) || [])
const pages = computed(() => Math.ceil((board.value?.top.length || 0) / size))
let current = 0
const pending = []
let queue = Promise.resolve()
let disposed = false
async function request(key, run) {
  const cancel = new AbortController()
  const timer = setTimeout(() => cancel.abort(), 6000)
  try {
    const res = await fetch('/standings?period=' + key, {
      signal: cancel.signal,
      ...(run
        ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(run) }
        : {}),
    })
    if (!res.ok) throw Error(String(res.status))
    const data = await res.json()
    if (data.period !== key || !Array.isArray(data.top)) throw Error('Invalid result')
    return data
  } finally {
    clearTimeout(timer)
  }
}
function refresh(key = period.value) {
  const token = ++current
  period.value = key
  page.value = 0
  busy.value = true
  problem.value = ''
  queue = queue.then(async () => {
    if (token !== current || disposed) return
    try {
      let data
      while (pending.length && !disposed) {
        data = await request(key, pending[0])
        pending.shift()
      }
      if (token !== current || disposed) return
      data ??= await request(key)
      if (token === current) board.value = data
    } catch (e) {
      const invalid = pending.length && ['413', '422'].includes(e.message)
      if (invalid) pending.shift()
      if (token === current)
        problem.value = invalid
          ? '本局未通过核验，点此查看榜单'
          : pending.length
            ? '成绩还没送达，点这里重试'
            : '暂时连不上榜单，点这里重试'
    } finally {
      if (token === current) busy.value = false
    }
  })
}
function finish(run) {
  pending.push(run)
  refresh('total')
}
function open() {
  modal.value.showModal()
  opened.value = true
  refresh('total')
}
function close() {
  modal.value.close()
  opened.value = false
}
onBeforeUnmount(() => {
  disposed = true
  pending.length = 0
})
defineExpose({ finish, opened, close })
</script>
<template>
  <button v-if="phase !== 'running'" class="town-trigger" :class="phase" @click="open" aria-label="排行榜">
    <Trophy fill="#ffc22b" />排行榜
    <span v-if="phase === 'over'" aria-live="polite">{{
      busy ? '计分中' : problem ? '重试' : placeLabel(board?.self?.place)
    }}</span>
  </button>
  <dialog ref="modal" class="town-board" aria-label="小镇排行榜" @close="opened = false" @click.self="close">
    <div class="sheet">
      <header>
        <img :src="icon" alt="" />
        <div>
          <h2>小镇排行榜</h2>
          <small>本机试玩 · 每位玩家取最高分</small>
        </div>
        <button class="round" @click="close" aria-label="关闭排行榜" autofocus><X /></button>
      </header>
      <div class="town-tabs" role="group" aria-label="排行榜周期">
        <button
          v-for="(label, key) in periods"
          :key="key"
          :aria-pressed="period === key"
          @click="refresh(key)"
        >
          {{ label }}
        </button>
      </div>
      <div v-if="busy" class="rank-empty" role="status">正在更新成绩…</div>
      <button v-else-if="problem" class="rank-empty" @click="refresh()"><RefreshCw />{{ problem }}</button>
      <template v-else-if="board">
        <div v-if="!picks.length" class="rank-empty">
          <Trophy fill="#ffda42" /><b>第一名还空着！</b>
          <small>跑完一局，来领小镇的第一座奖杯</small>
        </div>
        <div v-else class="rows" role="list">
          <div
            class="rank-item"
            v-for="it in picks"
            :key="it.place"
            :class="{ mine: it.mine }"
            role="listitem"
          >
            <b class="place" :data-place="it.place"><Medal v-if="it.place <= 3" />{{ it.place }}</b>
            <div class="who">
              <b>{{ it.name }}<em v-if="it.mine">我</em></b>
              <small>{{ it.metres }} 米 <Star fill="#ffce37" />{{ it.stars }}</small>
            </div>
            <strong>{{ it.score }}<small> 分</small></strong>
          </div>
        </div>
        <div class="pager" v-if="pages > 1">
          <button class="round" :disabled="page === 0" @click="page--" aria-label="上一页">
            <ChevronLeft />
          </button>
          {{ page + 1 }} / {{ pages }}
          <button class="round" :disabled="page + 1 >= pages" @click="page++" aria-label="下一页">
            <ChevronRight />
          </button>
        </div>
        <div class="rank-self" aria-live="polite">
          <span>我的{{ periods[period] }}</span
          ><b class="my-place">{{ placeLabel(board.self?.place) }}</b>
          <span v-if="board.self">{{ board.self.score }} 分</span>
          <button class="round" aria-label="刷新成绩" @click="refresh()"><RefreshCw /></button>
        </div>
      </template>
      <small class="rules">每米 1 分 · 每颗星 10 分 · 同分先到者优先</small>
    </div>
  </dialog>
</template>
<style scoped>
.town-board,
.town-trigger {
  -webkit-tap-highlight-color: transparent;
}
.town-trigger {
  position: absolute;
  left: 50%;
  translate: -50% 0;
  top: 12%;
  min-height: max(40px, 10.8cqw);
  border: 1px solid #fffde4;
  border-radius: 30cqw;
  background: linear-gradient(#fffce9, #ffe295);
  color: #713610;
  box-shadow: 0 1cqw 3cqw #06355447;
  padding: 0 4cqw;
  gap: 1.2cqw;
  font: 4.8cqw var(--title);
  white-space: nowrap;
}
.town-trigger.ready {
  top: auto;
  bottom: calc(max(4%, env(safe-area-inset-bottom)) + 18cqw);
}
.town-trigger span {
  font: 3.8cqw var(--font);
  color: #a34217;
}
.town-trigger svg {
  width: 5.5cqw;
  height: 5.5cqw;
  color: #bf670e;
}
.town-board {
  width: 94cqw;
  margin: auto;
  padding: 0;
  max-height: 94dvh;
  max-width: 96vw;
  background: transparent;
  color: #16495b;
  border: none;
  border-radius: 7cqw;
  font: 4cqw/1.25 var(--font);
  overflow: auto;
}
.town-board::backdrop {
  background: #032e46ac;
  backdrop-filter: blur(5px);
}
.sheet {
  display: grid;
  gap: 2.4cqw;
  padding: 3.8cqw 3.5cqw 2.8cqw;
  background: linear-gradient(166deg, #fff2bb, #fffef4 30%, #f3fffd 70%, #dcfbef);
  border: 1px solid white;
  border-radius: 7cqw;
}
header,
.town-tabs,
.pager,
.rank-self,
.rank-item,
.place,
.who small,
.rank-empty {
  display: flex;
  align-items: center;
}
header {
  gap: 2.6cqw;
}
header img {
  width: 14.6cqw;
  height: 14.6cqw;
  border-radius: 50%;
  border: 1px solid white;
  box-shadow: 0 0.8cqw 2cqw #854e1121;
}
h2 {
  font: 6.9cqw/1.18 var(--title);
  color: #80421f;
  margin: 0;
}
small {
  font: 3.3cqw/1.4 var(--font);
  color: #41677b;
}
.round {
  width: 10.3cqw;
  height: 10.3cqw;
  background: #ffffffd6;
  border-radius: 50%;
  border: 1px solid #c8e2df;
  color: #1a6364;
}
.round svg {
  height: 5.2cqw;
  width: 5.2cqw;
}
header .round,
.rank-self .round {
  margin-left: auto;
}
.town-tabs {
  padding: 0.9cqw;
  background: #dbf3ec;
  border-radius: 30cqw;
  color: #226965;
}
.town-tabs button {
  flex: 1;
  font-family: var(--font);
  height: 9.6cqw;
  border-radius: 30cqw;
  font-size: 4.3cqw;
}
.town-tabs button[aria-pressed='true'] {
  background: #087c75;
  color: #fff;
  box-shadow: 0 0.4cqw 1.8cqw #2c7c664d;
}
.rows {
  display: grid;
  gap: 1.5cqw;
}
.rank-item {
  min-height: 14.4cqw;
  padding: 1cqw 2.6cqw;
  border: 1px solid #d7eae8;
  background: #ffffffed;
  border-radius: 4cqw;
  gap: 2.7cqw;
}
.mine {
  background: #fff3bf;
  border-color: #f8c954;
}
.place {
  position: relative;
  width: 10cqw;
  justify-content: center;
  color: #537582;
  font-size: 4.6cqw;
  isolation: isolate;
}
.place svg {
  position: absolute;
  top: -2.6cqw;
  width: 10cqw;
  height: 10cqw;
  z-index: -1;
  stroke-width: 1.2;
}
.place[data-place='1'] svg {
  fill: #ffe58a;
  color: #df9525;
}
.place[data-place='2'] svg {
  fill: #e3f4ff;
  color: #7ca4be;
}
.place[data-place='3'] svg {
  fill: #ffd7b6;
  color: #d68459;
}
.place:has(svg) {
  font-size: 3.6cqw;
  padding-top: 2cqw;
  color: #60401c;
}
.who {
  text-align: left;
  min-width: 0;
}
.who b {
  font-size: 4.15cqw;
  white-space: nowrap;
}
.who small {
  gap: 0.9cqw;
}
.who svg {
  width: 3.5cqw;
  height: 3.5cqw;
  color: #cb830a;
}
em {
  font: 3.1cqw var(--font);
  padding: 0.3cqw 1cqw;
  background: #ffdb74;
  border-radius: 2cqw;
  color: #82430a;
  margin-left: 1.3cqw;
}
strong small {
  display: inline;
}
strong {
  white-space: nowrap;
  font: 5cqw var(--font);
  color: #087366;
  margin-left: auto;
}
.pager {
  gap: 4cqw;
  justify-content: center;
  font-size: 3.6cqw;
}
.rank-self {
  padding: 1.5cqw 2cqw 1.5cqw 3cqw;
  border-radius: 4.2cqw;
  gap: 2.4cqw;
  background: #0a5366;
  color: #fff;
  font-size: 3.7cqw;
}
.rank-self b {
  color: #ffe261;
  font-size: 4.7cqw;
}
.rank-self .round {
  background: #ffffff1a;
  color: white;
  border-color: #ffffff38;
}
.rules {
  text-align: center;
  font-size: 3.05cqw;
}
.rank-empty {
  min-height: 43cqw;
  justify-content: center;
  gap: 2cqw;
  flex-direction: column;
  font-size: 4.6cqw;
}
.rank-empty svg {
  width: 12cqw;
  height: 12cqw;
  color: #b35c07;
}
</style>
