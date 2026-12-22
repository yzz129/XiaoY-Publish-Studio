<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { ChartNoAxesCombined, Download, RefreshCw, PenLine, Save, ChevronRight } from 'lucide-vue-next'
import { rev, api, home, notify, act, isBusy, icon, go, format } from './model'
const fields = { fans: '粉丝', likes: '获赞', comments: '评论', favorites: '收藏' }
type Metric = keyof typeof fields
type Value = Record<Metric, number | null>
type Row = Value & { day: string; at: number; name: string; pt: string; account: string; source: string }
const rows = ref<Row[]>([]),
  account = ref(''),
  metric = ref<Metric>('fans'),
  period = ref(30),
  editing = ref(false),
  status = ref('')
const empty = (): Value => ({ fans: null, likes: null, comments: null, favorites: null })
const values = ref<Value>(empty())
watch(
  rev,
  async () => {
    try {
      rows.value = await api('stats')
    } catch {
      notify('读取数据失败')
    }
  },
  { immediate: true }
)
watch(account, () => {
  editing.value = false
  status.value = ''
})
const list = computed(() => rows.value.filter((r) => !account.value || r.account === account.value))
const latest = computed(() => {
  const seen = new Set<string>()
  return list.value.filter((row) => {
    if (seen.has(row.account)) return false
    seen.add(row.account)
    return true
  })
})
const totals = computed(() => {
  const out = empty()
  for (const key of Object.keys(fields) as Metric[]) {
    const counts = latest.value.map((r) => r[key]).filter((v) => v !== null)
    if (counts.length) out[key] = counts.reduce((s, v) => s + v, 0)
  }
  return out
})
const chart = computed(() => {
  const map = new Map<string, number>()
  const min = Date.now() - period.value * 86400000
  for (const row of list.value) {
    const n = row[metric.value]
    if (n !== null && row.at >= min) map.set(row.day, (map.get(row.day) || 0) + n)
  }
  const items = [...map.entries()].reverse(),
    max = Math.max(1, ...map.values())
  return items.map(([day, value]) => ({ day, value, height: Math.max(value ? 2 : 0, (100 * value) / max) }))
})
const fmt = (v: number | null) => (v == null ? '—' : v.toLocaleString('zh-CN'))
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
    editing.value = false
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
      <button class="link" :disabled="!list.length" @click="csv"><Download />导出 CSV</button>
    </div>
    <div class="filters">
      <select v-model="account" :disabled="isBusy">
        <option value="">所有账号</option>
        <option v-for="a in home.accounts" :value="a.id">{{ a.pt }} · {{ a.name }}</option>
      </select>
      <button class="plain" v-if="account" @click="edit(false)" :disabled="isBusy">
        <PenLine />录入数据
      </button>
      <button class="primary" v-if="account" @click="edit(true)" :disabled="isBusy">
        <RefreshCw />读取平台数据
      </button>
      <span v-else class="hint">选择账号可读取创作者首页或手动录入数据。</span>
    </div>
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
      <button v-for="(name, key) in fields" :class="{ picked: key === metric }" @click="metric = key">
        {{ name }}总数<strong>{{ fmt(totals[key]) }}</strong>
      </button>
    </div>
    <div class="heading">
      <h3>{{ fields[metric] }}趋势</h3>
      <select v-model="period">
        <option v-for="n in [7, 30, 90]" :value="n">近 {{ n }} 天</option>
      </select>
    </div>
    <div class="empty tall" v-if="!chart.length">
      <img src="/art/agent-thinking.png" alt="" /><b>这段时间还没有{{ fields[metric] }}数据</b
      ><button v-if="!home.accounts.length" class="link" @click="go(2)">添加账号<ChevronRight /></button>
    </div>
    <template v-else
      ><div class="chart">
        <div v-for="r in chart" :title="r.day + ' · ' + fmt(r.value)" :style="{ height: r.height + '%' }">
          <small v-if="chart.length < 10">{{ fmt(r.value) }}</small>
        </div>
      </div>
      <div class="scale">
        <span>{{ chart[0].day }}</span
        ><span>{{ chart.at(-1)?.day }}</span>
      </div>
      <p class="hint">卡片按各账号最近一条记录汇总，柱形图只统计当天已录入的账号。横线表示缺失。</p></template
    >
    <div v-for="r in latest" class="row summary">
      <img :src="icon(r.pt)" alt="" />
      <div class="grow">
        {{ r.name }}<small>{{ format(r.at) }}</small>
      </div>
      <span v-for="(name, key) in fields">{{ name }} {{ fmt(r[key]) }}</span>
    </div>
  </section>
</template>
