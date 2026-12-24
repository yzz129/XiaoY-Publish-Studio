<script setup lang="ts">
import { computed, ref, onMounted } from 'vue'
import { X, Search, Undo2, Trash2, ScanLine } from 'lucide-vue-next'
import { api, home, refresh, worksTarget, format, icon, labels, type Kind, desktop } from './model'
import { channels } from '../shared/channels.js'
type Mode = 'delete' | 'withdraw'
type Item = {
  ticket: string
  title: string
  stamp: string
  ref: string
  status: string
  options: Partial<Record<Mode, string>>
  reason: string
}
type Result = {
  rows: Item[]
  at: number
  searched: boolean
  proof?: string
  history: { at: number; title: string; message: string }[]
}
const props = defineProps<{ target: { id: string; kind?: Kind; query?: string } }>()
const id = props.target.id
const account = computed(() => home.accounts.find((a) => a.id === id)!)
const connected = computed(() => account.value?.ready && (desktop || account.value.edge))
const browserName = desktop ? '内置浏览器' : '独立 Edge'
const modes = computed(() => channels[account.value.pt as keyof typeof channels].modes)
const query = ref(props.target.query || ''),
  kind = ref<Kind>(props.target.kind || 'video')
const result = ref<Result>(),
  busy = ref(''),
  error = ref(''),
  notice = ref('')
const confirm = ref<{ row: Item; mode: Mode }>()
const marker = ref(''),
  tested = ref(false)
function close() {
  if (!busy.value) worksTarget.value = undefined
}
async function run(status: string, fn: () => Promise<void>) {
  if (busy.value) return
  busy.value = status
  error.value = notice.value = ''
  try {
    await fn()
  } catch (e) {
    error.value = e instanceof Error ? e.message : '操作中断，请重新查询，避免重复提交'
  } finally {
    busy.value = ''
  }
}
function reset() {
  result.value = undefined
  marker.value = ''
  confirm.value = undefined
}
async function load() {
  reset()
  result.value = await api('platform-works', { id, kind: kind.value, query: query.value })
}
function search() {
  return run('正在用' + browserName + '核对账号并查询作品…', load)
}
onMounted(() => {
  if (connected.value) search()
})
function connect() {
  run('正在打开' + browserName + '…', async () => {
    await api('login', { action: desktop ? 'start' : 'connect-edge', ids: [id] })
    await refresh()
    worksTarget.value = undefined
  })
}
function remove() {
  if (!confirm.value) return
  const { row, mode } = confirm.value
  reset()
  run('正在核对作品并等待平台回执…', async () => {
    const ack = await api('platform-remove', {
      id,
      ticket: row.ticket,
      action: mode,
      confirm: mode === 'delete' ? 'delete-permanently' : 'withdraw',
    })
    notice.value = row.title + ' · ' + ack.message
    await refresh()
    if (ack.state !== 'review') await load()
  })
}
function prepare() {
  marker.value = crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()
}
async function card(code: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 900
  canvas.height = 1200
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#e6f7ef'
  ctx.fillRect(0, 0, 900, 1200)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#166451'
  ctx.font = 'bold 60px "Microsoft YaHei",sans-serif'
  ctx.fillText('仅自己可见', 450, 714)
  ctx.font = '38px "Microsoft YaHei",sans-serif'
  ctx.fillText('发布工坊 · 功能自检', 450, 805)
  ctx.font = '36px monospace'
  ctx.fillText(code, 450, 900)
  ctx.fillStyle = '#21886f'
  for (const [x, y, r] of [
    [312, 392, 42],
    [397, 333, 43],
    [503, 333, 43],
    [588, 392, 42],
    [450, 490, 103],
    [380, 514, 58],
    [520, 514, 58],
  ]) {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, 2 * Math.PI)
    ctx.fill()
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw Error('未能制作测试卡片')
  const res = await fetch('/api/media?ext=.png', {
    method: 'POST',
    headers: { 'X-Xiaoy': 'studio' },
    body: blob,
  })
  if (!res.ok) throw Error('自检卡片保存失败，未提交')
  return (await res.json()).id
}
function test() {
  const code = marker.value
  if (!code || tested.value) return
  run('正在生成专用卡片，核对仅自己可见…', async () => {
    const image = await card(code)
    tested.value = true
    reset()
    kind.value = 'photo'
    query.value = '工坊自检 ' + code
    const { ids } = await api('private-test', { id, image, marker: code, confirm: 'private-photo' })
    for (let i = 0; i < 120; i++) {
      const job = await api('task?id=' + ids[0])
      busy.value = job.title + ' · ' + job.message
      if (!['queued', 'running'].includes(job.state)) {
        notice.value = job.title + ' · ' + labels[job.state] + ' · ' + job.message
        if (['submitted', 'review'].includes(job.state)) await load()
        return
      }
      await new Promise((r) => setTimeout(r, 1100))
    }
    notice.value = '请在发布管理查询此编号，不要重复提交。'
  })
}
</script>
<template>
  <div v-if="account" class="shade works-shade" @click.self="close" @keydown.esc="close">
    <section role="dialog" aria-modal="true" aria-label="平台作品" class="dialog panel works-panel">
      <button aria-label="关闭" class="close" @click="close" :disabled="!!busy"><X /></button>
      <h2><img :src="icon(account.pt)" width="26" alt="" />{{ account.pt }} · {{ account.name }}</h2>
      <template v-if="!connected">
        <p class="hint">查询与撤回需要先在{{ browserName }}中验证此账号。</p>
        <button
          v-if="desktop || !account.edge"
          class="primary"
          :disabled="!!busy || home.login?.running"
          @click="connect"
        >
          <ScanLine />{{ desktop ? '扫码登录' : '连接 Edge' }}
        </button>
        <p v-else>请先在账号管理验证登录。</p>
      </template>
      <template v-else-if="confirm">
        <h3>{{ confirm.mode === 'delete' ? '从平台删除' : '从平台撤回' }}</h3>
        <p>{{ confirm.row.title }}</p>
        <p>{{ confirm.row.stamp }} {{ confirm.row.status }} {{ confirm.row.ref }}</p>
        <p class="hint" v-if="confirm.mode === 'withdraw'">
          将在平台执行「{{ confirm.row.options.withdraw }}」。工坊会保留记录和原素材。
        </p>
        <p class="danger hint" v-else>平台删除可能永久移除作品、评论和互动数据，无法通过工坊恢复。</p>
        <div class="actions">
          <button class="plain" @click="confirm = undefined">取消</button>
          <button class="plain" :class="{ danger: confirm.mode === 'delete' }" @click="remove">
            {{ confirm.mode === 'delete' ? '确认从平台删除' : '确认撤回' }}
          </button>
        </div>
      </template>
      <template v-else-if="marker">
        <h3>工坊自检 {{ marker }}</h3>
        <p>将向此账号提交一张新生成的自检卡片，仅自己可见。无法确认私密设置时会在发布前停止。</p>
        <p class="hint">提交后会查询编号。撤回和删除分别操作，平台可能只提供删除。</p>
        <div class="actions">
          <button class="plain" :disabled="!!busy" @click="marker = ''">取消</button>
          <button class="primary" :disabled="!!busy" @click="test">仅自己可见发布</button>
        </div>
      </template>
      <template v-else>
        <form class="lookup" @submit.prevent="search">
          <select aria-label="作品类型" v-model="kind" @change="reset" :disabled="!!busy">
            <option v-for="(name, key) in modes" :key="key" :value="key">{{ name }}</option>
          </select>
          <input
            aria-label="作品标题"
            placeholder="标题或自检编号"
            maxlength="100"
            v-model.trim="query"
            @input="reset"
            :disabled="!!busy"
          />
          <button class="primary" :disabled="!!busy"><Search />查询</button>
        </form>
        <div v-if="result" class="caption">
          {{ format(result.at) }} · {{ result.searched ? '平台搜索结果' : '平台当前列表' }} ·
          {{ result.rows.length }} 条
        </div>
      </template>
      <p v-if="busy || notice" class="hint" role="status">{{ busy || notice }}</p>
      <p v-if="error" class="danger" role="alert">{{ error }}</p>
      <template v-if="connected && !confirm && !marker">
        <div v-if="result" class="results">
          <p v-if="result.proof">{{ result.proof }}</p>
          <p v-else-if="!result.rows.length">本页没有匹配作品。审核、列表加载或更新延迟都可能影响结果。</p>
          <article v-for="row of result.rows" :key="row.ticket" class="work">
            <div>
              <h3>{{ row.title }}</h3>
              <small>{{ row.stamp }} {{ row.status }} {{ row.ref }}</small>
            </div>
            <button v-if="row.options.withdraw" class="link" @click="confirm = { row, mode: 'withdraw' }">
              <Undo2 />{{ row.options.withdraw }}
            </button>
            <button v-if="row.options.delete" class="link danger" @click="confirm = { row, mode: 'delete' }">
              <Trash2 />平台删除
            </button>
            <small v-if="row.reason || (!row.options.withdraw && !row.options.delete)">{{
              row.reason || '未识别可用操作'
            }}</small>
          </article>
          <details v-if="result.history.length">
            <summary>最近的撤回与删除记录</summary>
            <p v-for="entry in result.history">
              {{ format(entry.at) }} · {{ entry.title }} · {{ entry.message }}
            </p>
          </details>
        </div>
        <div class="bottom">
          <span>只处理能唯一核对的作品</span>
          <button v-if="!tested" class="link" :disabled="!!busy" @click="prepare">私密图文自检</button>
        </div>
      </template>
    </section>
  </div>
</template>
<style scoped>
.works-shade {
  z-index: 9;
}
.works-panel {
  width: min(740px, 100%);
  border: 1px solid #c4d7e2;
}
.lookup {
  display: grid;
  grid-template-columns: 1fr 2fr auto;
  gap: 10px;
}
.lookup > * {
  min-width: 0;
}
.caption,
.bottom,
small {
  font-size: 14px;
  color: var(--sub);
}
.caption,
.bottom {
  margin-top: 16px;
}
.results {
  margin-top: 12px;
  display: grid;
  gap: 10px;
  max-height: 48vh;
  overflow: auto;
  padding: 1px;
}
.work {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  padding: 14px;
  background: #f7fbfa;
  border: 1px solid #dce9e6;
  border-radius: 14px;
}
.work > div {
  flex: 1;
  min-width: 154px;
  overflow-wrap: anywhere;
}
.work h3 {
  font-size: 16px;
  margin: 0;
}
.danger {
  color: #a92e46;
}
.bottom {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
@media (max-width: 530px) {
  .lookup {
    grid-template-columns: 1fr auto;
  }
  .lookup select {
    grid-column: 1/-1;
  }
  .work > div {
    flex-basis: 100%;
  }
}
</style>
