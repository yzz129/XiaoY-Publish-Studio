<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { ChartNoAxesCombined, Download, RefreshCw, PenLine, Save, ChevronRight } from 'lucide-vue-next'
import { rev, api, home, notify, act, isBusy, icon, go, format } from './model'
import { fields, empty, summarize, trend, type Metric, type Row } from './stats'
const rows = ref<Row[]>([]),
  account = ref(''),
  metric = ref<Metric>('fans'),
  period = ref(30),
  editing = ref(false),
  status = ref('')
const values = ref(empty())
const loaded = ref(false),
  failed = ref(false),
  syncing = ref(false),
  stopping = ref(false)
const issues = ref<Record<string, string>>({})
let request = 0
async function load() {
  const n = ++request
  try {
    const data = await api<Row[]>('stats')
    if (n !== request) return
    rows.value = data
    loaded.value = true
    failed.value = false
  } catch {
    if (n === request) failed.value = true
  }
}
watch(rev, load, { immediate: true })
onBeforeUnmount(() => {
  stopping.value = true
})
watch(account, () => {
  editing.value = false
  status.value = ''
})
const list = computed(() => rows.value.filter((r) => !account.value || r.account === account.value))
const accounts = computed(() => home.accounts.filter((a) => !account.value || a.id === account.value))
const ready = computed(() =>
  home.accounts.filter((a) => a.ready && home.platforms.some((p) => p.pt === a.pt && p.code))
)
const summary = computed(() => summarize(list.value))
const details = computed(() => accounts.value.map((a) => ({ a, row: summary.value.latest.get(a.id) })))
const chart = computed(() => trend(list.value, metric.value, period.value))
const fmt = (v?: number | null) => (v == null ? '—' : v.toLocaleString('zh-CN'))
async function sync() {
  if (syncing.value || !home.statsSync) return
  const queue = ready.value
  syncing.value = true
  stopping.value = false
  issues.value = {}
  let saved = 0,
    kept = 0
  try {
    for (const [i, a] of queue.entries()) {
      if (stopping.value) break
      status.value = '正在同步 ' + (i + 1) + ' / ' + queue.length + ' · ' + a.pt + ' · ' + a.name
      try {
        const result = await api('collect', { id: a.id, save: true })
        if (result.saved) saved++
        else if (result.saved === false) kept++
        else issues.value[a.id] = '未读取到累计数据，可手动补录'
      } catch (e) {
        issues.value[a.id] = e instanceof Error ? e.message : '读取失败，请重试'
      }
    }
    await load()
    const errors = Object.keys(issues.value).length
    status.value =
      (stopping.value ? '已停止，' : '') +
      '已更新 ' +
      saved +
      ' 个账号' +
      (kept ? '，保留 ' + kept + ' 个账号的手动记录' : '') +
      (errors ? '，' + errors + ' 个未更新，原因见下方明细' : '') +
      '。'
  } finally {
    syncing.value = false
  }
}
function edit(read: boolean) {
  values.value = empty()
  editing.value = true
  status.value = ''
  if (read)
    act(async () => {
      status.value = '正在读取创作者首页可见的累计数据…'
      try {
        const r = await api('collect', { id: account.value })
        Object.assign(values.value, r.metrics)
        status.value = Object.keys(r.metrics).length
          ? '请核对读取结果，并补齐缺失项。'
          : '暂未识别到累计数据，请检查登录或手动填写。'
      } catch (e) {
        status.value = '读取未完成，可手动填写。'
        throw e
      }
    })
}
function save() {
  act(async () => {
    await api('stats', { id: account.value, ...values.value })
    delete issues.value[account.value]
    editing.value = false
    status.value = ''
    await load()
    notify('已保存今日数据')
  })
}
function csv() {
  const quote = (s: any) =>
    '"' +
    String(s ?? '')
      .replace(/^[=+\-@]/, "'$&")
      .replaceAll('"', '""') +
    '"'
  const lines = [
    ['日期', '平台', '账号', ...Object.values(fields)],
    ...list.value.map((r) => [r.day, r.pt, r.name, r.fans, r.likes, r.comments, r.favorites]),
  ]
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob(['\uFEFF' + lines.map((line) => line.map(quote).join(',')).join('\r\n')], { type: 'text/csv' })
  )
  a.download = '小Y工坊-账号统计.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
</script>
<template>
  <section class="panel board stats">
    <div class="heading">
      <h2><ChartNoAxesCombined />数据统计</h2>
      <button class="link" :disabled="!list.length || syncing || failed" @click="csv">
        <Download />导出 CSV
      </button>
    </div>
    <div class="filters">
      <select v-model="account" aria-label="统计账号" :disabled="isBusy || syncing">
        <option value="">所有账号</option>
        <option v-for="a in home.accounts" :key="a.id" :value="a.id">{{ a.pt }} · {{ a.name }}</option>
      </select>
      <button class="plain" v-if="account" @click="edit(false)" :disabled="isBusy">
        <PenLine />录入数据
      </button>
      <button class="primary" v-if="account" @click="edit(true)" :disabled="isBusy">
        <RefreshCw />读取平台数据
      </button>
      <template v-else-if="ready.length && home.statsSync">
        <button v-if="syncing" class="plain" :disabled="stopping" @click="stopping = true">
          {{ stopping ? '正在停止…' : '停止同步' }}
        </button>
        <button v-else class="primary" :disabled="isBusy || home.login?.running" @click="sync">
          <RefreshCw />同步全部账号
        </button>
        <span class="hint" role="status">{{
          status || '同步 ' + ready.length + ' 个已验证账号，保留今天手动填写的数字。'
        }}</span>
      </template>
      <span v-else-if="ready.length" class="hint"
        >选择账号可补录数据。下次重启工坊服务后可同步全部账号。</span
      >
      <span v-else-if="accounts.length" class="hint">选择账号可手动录入，验证登录后可同步平台数据。</span>
    </div>
    <p v-if="failed" class="hint" role="alert">
      统计数据读取失败，当前显示可能不完整。<button class="link" @click="load">重新读取</button>
    </p>
    <section v-if="editing" class="review">
      <p class="hint">{{ status }} 当日重复保存只更新已填写的指标。</p>
      <div class="filters">
        <label v-for="(name, key) in fields"
          >{{ name }}<input type="number" min="0" v-model.number="values[key]"
        /></label>
        <button class="primary" :disabled="isBusy" @click="save"><Save />保存今日数据</button
        ><button class="link" @click="editing = false">取消</button>
      </div>
    </section>
    <div class="numbers">
      <button
        v-for="(name, key) in fields"
        :key="key"
        :aria-pressed="key === metric"
        :class="{ picked: key === metric }"
        @click="metric = key"
      >
        {{ name }}总数<strong>{{ fmt(summary.totals[key]) }}</strong>
        <small v-if="!account && loaded && accounts.length"
          >{{ summary.coverage[key] }} / {{ accounts.length }} 个账号有数据</small
        >
      </button>
    </div>
    <div class="heading">
      <h3>{{ fields[metric] }}趋势</h3>
      <select v-model="period" aria-label="趋势时段">
        <option v-for="n in [7, 30, 90]" :value="n">近 {{ n }} 天</option>
      </select>
    </div>
    <p class="hint" v-if="!loaded && !failed">正在读取统计数据…</p>
    <div class="empty" v-else-if="!failed && !chart.length">
      <img src="/art/agent-thinking.png" alt="" />
      <b v-if="!accounts.length">还没有添加账号</b>
      <b v-else-if="!list.length">还没有保存过统计数据</b>
      <b v-else>近 {{ period }} 天没有{{ fields[metric] }}记录</b>
      <button v-if="!home.accounts.length" class="link" @click="go(2)">添加账号<ChevronRight /></button>
      <span v-else-if="account">点击「录入数据」可补充平台未提供的数字。</span>
      <span v-else-if="!ready.length">请先验证登录，或选择账号手动录入。</span>
      <span v-else-if="home.statsSync && !syncing">点击「同步全部账号」，也可选择单个账号补录。</span>
    </div>
    <div v-else-if="chart.length === 1" class="first-day">
      <span>{{ chart[0].day }}</span>
      <strong>{{ fields[metric] }} {{ fmt(chart[0].value) }}</strong>
      <span>{{ chart[0].accounts }} 个账号有记录，记录满两天后显示趋势图。</span>
    </div>
    <template v-else-if="chart.length">
      <div class="chart">
        <div
          v-for="r in chart"
          :key="r.day"
          :title="r.day + ' · ' + fmt(r.value) + ' · ' + r.accounts + ' 个账号'"
          :style="{ height: r.height + '%' }"
        >
          <small v-if="chart.length < 10">{{ fmt(r.value) }}</small>
        </div>
      </div>
      <div class="scale">
        <span>{{ chart[0].day }}</span
        ><span>{{ chart.at(-1)?.day }}</span>
      </div>
    </template>
    <template v-if="loaded && accounts.length">
      <div class="heading"><h3>账号明细</h3></div>
      <p class="hint">
        总数取各账号每项指标的最新值，趋势只计当天有记录的账号。横线表示缺失，0 表示实际为零。
      </p>
      <div v-for="{ a, row } in details" :key="a.id" class="row summary">
        <img :src="icon(a.pt)" :alt="a.pt" />
        <div class="grow">
          {{ a.name }}<small>{{ a.pt }} · {{ row ? format(row.at) : '暂无记录' }}</small>
          <small v-if="issues[a.id]">{{ issues[a.id] }}</small>
        </div>
        <span v-for="(name, key) in fields" :key="key">
          {{ name }} {{ fmt(row?.[key]) }}
          <small v-if="row?.dates[key] && row.dates[key] !== row.day">
            {{ row.dates[key] }}
          </small>
        </span>
      </div>
    </template>
  </section>
</template>
<style scoped>
.filters .hint {
  margin: 0;
  overflow-wrap: anywhere;
}
.numbers strong {
  overflow-wrap: anywhere;
}
.empty {
  margin: 20px 0;
}
.empty img {
  height: 110px;
}
.first-day {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 20px;
  padding: 16px 20px;
  background: var(--soft);
  color: var(--sub);
  border-radius: 12px;
  margin: 16px 0 4px;
  font-size: 14px;
}
.first-day strong {
  color: var(--acc);
  font-size: 21px;
}
.summary > span {
  width: 15%;
  text-align: right;
  overflow-wrap: anywhere;
}
.summary small {
  display: block;
  white-space: normal;
}
.chart {
  gap: min(5px, 0.5vw);
}
@media (max-width: 760px) {
  .summary {
    flex-wrap: wrap;
    gap: 8px 12px;
  }
  .summary .grow {
    min-width: 65%;
  }
  .summary > span {
    text-align: left;
    width: calc(50% - 6px);
  }
  .chart small {
    font-size: 11px;
  }
}
</style>
