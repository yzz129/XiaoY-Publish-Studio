<script setup lang="ts">
import { typeLabel } from '../shared/channels.js'
import { isBusy, publishDrafts } from './model'
import { types } from '../shared/publish.js'
import { ref, watch } from 'vue'
import { ClipboardList, Plus, Search, ChevronLeft, ChevronRight } from 'lucide-vue-next'
import { api, filter, rev, home, labels, format, icon, go, inspect, notify, review, type Job } from './model'
const table = ref({ count: 0, rows: [] as Job[], page: 1 }),
  selection = ref<string[]>([])
let seq = 0
watch(
  [rev, filter],
  (_, prev, cleanup) => {
    const n = ++seq
    const timer = setTimeout(
      async () => {
        try {
          const qp = new URLSearchParams({ ...filter, page: String(filter.page) })
          const data = await api('tasks?' + qp)
          if (n === seq) {
            table.value = data
            selection.value = selection.value.filter((id) =>
              data.rows.some((j: Job) => j.id === id && j.state === 'draft')
            )
          }
        } catch {
          notify('暂时读不到任务')
        }
      },
      filter.q ? 180 : 0
    )
    cleanup(() => clearTimeout(timer))
  },
  { immediate: true }
)
function toggle() {
  const available = table.value.rows.filter((t) => t.state === 'draft').map((t) => t.id)
  selection.value = available.length === selection.value.length ? [] : available
}
</script>
<template>
  <section class="board panel">
    <div class="heading">
      <h2><ClipboardList />发布管理</h2>
      <button class="add" @click="go(4)"><Plus />新建任务</button>
    </div>
    <div class="filters">
      <label class="search"
        ><Search /><input
          placeholder="搜索标题、账号、平台或编号"
          v-model.trim="filter.q"
          @input="filter.page = 1"
      /></label>
      <select v-model="filter.account" @change="filter.page = 1">
        <option value="">全部账号</option>
        <option v-for="a in home.accounts" :value="a.id">{{ a.pt }} · {{ a.name }}</option>
      </select>
      <select v-model="filter.kind" aria-label="作品类型" @change="filter.page = 1">
        <option value="">全部类型</option>
        <option v-for="(name, k) in types" :value="k">{{ name }}</option>
      </select>
      <select v-model="filter.state" @change="filter.page = 1">
        <option value="">全部状态</option>
        <option value="waiting">排队与定时</option>
        <option value="today">今日已核验</option>
        <option value="attention">需核对及未执行</option>
        <option v-for="(txt, k) in labels" :value="k">{{ txt }}</option>
      </select>
      <button class="link" v-if="table.rows.some((t) => t.state === 'draft')" @click="toggle">
        选择本页草稿
      </button>
      <button class="plain" v-if="selection.length" @click="review(selection)">
        核对 {{ selection.length }} 条
      </button>
      <button
        class="primary"
        v-if="selection.length"
        :disabled="isBusy"
        @click="publishDrafts(table.rows.filter((t) => selection.includes(t.id)))"
      >
        一键发布 {{ selection.length }} 条
      </button>
    </div>
    <div class="empty tall" v-if="!table.count">
      <img src="/art/agent-focused.png" alt="" /><b>{{
        filter.kind || filter.q || filter.state || filter.account ? '没有匹配的任务' : '还没有发布任务'
      }}</b>
      <p>在发布助手中准备视频、文案和定时时间。</p>
    </div>
    <div class="task" v-for="t in table.rows" :key="t.id">
      <input
        v-if="t.state === 'draft'"
        type="checkbox"
        :value="t.id"
        v-model="selection"
        :aria-label="'选择' + t.title"
      /><span v-else class="pad"></span>
      <button class="row" @click="inspect(t.id)">
        <img :src="icon(t.pt)" alt="" />
        <div class="grow">
          <strong>{{ t.title }}</strong
          ><small
            >{{ typeLabel(t.pt, t.kind) || types[t.kind] }} · {{ t.pt }} · {{ t.name
            }}<template v-if="t.width && t.height"> · {{ t.width }}×{{ t.height }}</template> ·
            {{ t.id }}</small
          >
        </div>
        <span class="when"
          >{{ t.nativeAt ? '抖音定时 ' : t.scheduled ? '定时 ' : '更新 '
          }}{{ format(t.nativeAt || t.scheduled || t.updated) }}</span
        ><span :class="['tag', t.state]">{{ labels[t.state] }}</span
        ><ChevronRight />
      </button>
    </div>
    <div class="actions" v-if="table.count">
      <span>共 {{ table.count }} 条</span
      ><button @click="filter.page = table.page - 1" :disabled="table.page === 1"><ChevronLeft /></button>
      {{ table.page }} / {{ Math.ceil(table.count / 20) }}
      <button @click="filter.page = table.page + 1" :disabled="table.page * 20 >= table.count">
        <ChevronRight />
      </button>
    </div>
  </section>
</template>
