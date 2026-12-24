<script setup lang="ts">
import { ref, computed } from 'vue'
import {
  CloudUpload,
  Folder,
  UsersRound,
  Plus,
  CalendarCheck,
  Clock3,
  CircleAlert,
  ClipboardList,
  ChevronRight,
} from 'lucide-vue-next'
import {
  home,
  desktop,
  byPt,
  primary,
  go,
  tasks,
  newAccount,
  addFiles,
  inspect,
  format,
  labels,
  icon,
  online,
} from './model'
const drag = ref(false)
const cards = computed(() => [
  {
    name: '今日已核验',
    value: home.counts.done,
    icon: CalendarCheck,
    color: 'mint',
    open: () => tasks('today'),
  },
  {
    name: '排队与定时',
    value: home.counts.queued,
    icon: Clock3,
    color: 'gold',
    open: () => tasks('waiting'),
  },
  {
    name: '需核对',
    value: home.counts.attention || 0,
    icon: CircleAlert,
    color: 'pink',
    open: () => tasks('attention'),
  },
  { name: '已添加账号', value: home.accounts.length, icon: UsersRound, color: 'blue', open: () => go(2) },
])
function drop(e: DragEvent) {
  drag.value = false
  if (e.dataTransfer) addFiles(e.dataTransfer.files)
}
</script>
<template>
  <div class="home">
    <section
      class="banner panel"
      :class="{ drag }"
      @dragover.prevent="drag = true"
      @dragleave.self="drag = false"
      @drop.prevent="drop"
    >
      <div class="intro">
        <h1>
          <svg viewBox="0 0 45 42" class="rays"><path d="M6 28l12 3M15 9l11 13M36 4l1 11" /></svg
          >{{ drag ? '松开，添加视频' : '今天，发布点什么？'
          }}<svg class="star" viewBox="0 0 28 32">
            <path d="M14 1Q16 14 27 16Q16 18 14 31Q12 18 1 16Q12 14 14 1Z" />
          </svg>
          <svg class="under" viewBox="0 0 324 16" preserveAspectRatio="none">
            <path d="M2 10Q17 1 38 8T78 8T120 8T165 8T206 8T247 8T288 8T321 8" />
          </svg>
        </h1>
        <p>拖入视频，或选择电脑里的作品。</p>
        <div class="buttons">
          <label
            class="primary"
            for="videos"
            tabindex="0"
            @keydown.enter.prevent="($event.target as HTMLElement).click()"
            ><CloudUpload />选择视频</label
          >
          <label
            class="plain"
            for="folder"
            tabindex="0"
            @keydown.enter.prevent="($event.target as HTMLElement).click()"
            ><Folder />目录发布</label
          >
        </div>
      </div>
      <div class="art" aria-hidden="true">
        <svg
          class="xy-doodle"
          viewBox="0 0 490 252"
          fill="none"
          stroke-linejoin="round"
          stroke-linecap="round"
        >
          <path
            d="M29 139C1 130 13 108 30 121C43 99 58 116 35 141Z"
            fill="#ffd8d9"
            stroke="#ff7d84"
            stroke-width="3"
          />

          <path
            d="M325 192Q390 177 385 144C382 131 370 135 369 143C350 126 343 156 377 162Q409 168 432 130"
            stroke="#31b78c"
            stroke-width="2.8"
            stroke-dasharray="8 9"
          />

          <g stroke="#142e4a" stroke-width="3">
            <path d="M431 109l46-11-24 34-8-9-11 7 1-13-10-6Z" fill="#fff" />
            <path d="M435 118l40-19-30 24m-10 5 8-8" fill="#daf1ff" />
          </g>

          <path d="M461 139l5 9M472 133l6 5" stroke="#ffc530" stroke-width="4" /></svg
        ><img src="/art/agent-celebrate.png" alt="" fetchpriority="high" />
      </div>
    </section>
    <div v-if="home.otherQueue" class="panel queue-notice">
      有 {{ home.otherQueue }} 条任务需要{{
        desktop ? '网页版' : '桌面版'
      }}执行。请先退出当前工坊，再打开对应版本。
    </div>
    <section class="panel metrics">
      <button v-for="c in cards" @click="c.open">
        <span class="tile" :class="c.color"><component :is="c.icon" /></span
        ><span
          >{{ c.name }}<strong>{{ online ? c.value : '—' }}</strong></span
        >
      </button>
    </section>
    <div class="pair">
      <section class="panel board">
        <div class="heading">
          <h2><ClipboardList />最近任务</h2>
          <button class="link" @click="tasks()">查看全部<ChevronRight /></button>
        </div>
        <div v-if="!home.recent.length" class="empty">
          <img src="/art/agent-sleepy.png" alt="" /><b>{{
            online ? '还没有发布任务' : '正在连接本地服务'
          }}</b>
        </div>
        <button v-for="j in home.recent" class="row" @click="inspect(j.id)">
          <img :src="icon(j.pt)" alt="" />
          <div class="grow">
            <strong>{{ j.title }}</strong
            ><small>{{ j.name }} · {{ format(j.scheduled || j.updated) }}</small>
          </div>
          <span class="tag" :class="j.state">{{ labels[j.state] }}</span>
        </button>
      </section>
      <section class="panel board">
        <div class="heading">
          <h2><UsersRound />平台账号</h2>
          <button class="link" @click="go(2)">管理<ChevronRight /></button>
        </div>
        <div class="ptlist">
          <button
            class="pt"
            v-for="p in primary"
            :key="p.pt"
            @click="newAccount(p.pt)"
            :aria-label="'添加' + p.pt + '账号'"
          >
            <img :src="p.icon" alt="" /><b>{{ p.pt }}</b
            ><span>{{ byPt(p.pt).length }} / {{ p.goal }}</span
            ><i><Plus /></i>
          </button>
        </div>
      </section>
    </div>
  </div>
</template>
<style scoped>
.queue-notice {
  padding: 12px 18px;
  border: 1px solid #eadbb9;
  background: #fff8e7;
  color: #80541c;
  font-size: 15px;
}
</style>
