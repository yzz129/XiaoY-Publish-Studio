<script setup lang="ts">
import { emptyDy, types, describeDy } from '../shared/publish.js'
import { taskOptions, requiresManual, typeLabel } from '../shared/channels.js'
import { copyText, restoreEditor, worksTarget, desktop } from './model'
import PlatformWorks from './PlatformWorks.vue'
import { onMounted, onUnmounted, defineAsyncComponent, watch } from 'vue'
import {
  House,
  SquarePlay,
  UsersRound,
  ChartNoAxesCombined,
  WandSparkles,
  Gamepad2,
  Plus,
  CloudCheck,
  CloudOff,
  X,
  Clock3,
  FileVideo,
  ChevronRight,
} from 'lucide-vue-next'
import {
  nav,
  routes,
  go,
  page,
  home,
  refresh,
  online,
  newAccount,
  editor,
  details,
  pending,
  toast,
  notify,
  icon,
  format,
  api,
  isBusy,
  act,
  cancelTask,
  restoreVideo,
  resolveTask,
  reuse,
  submit,
  publishDrafts,
  review,
  labels,
  fromPicker,
  uploading,
  pct,
  byPt,
  form,
} from './model'
import Home from './Home.vue'
const pages = [
  Home,
  defineAsyncComponent(() => import('./Tasks.vue')),
  defineAsyncComponent(() => import('./Accounts.vue')),
  defineAsyncComponent(() => import('./Stats.vue')),
  defineAsyncComponent(() => import('./Compose.vue')),
  defineAsyncComponent(() => import('./Frog.vue')),
]
const icons = [House, SquarePlay, UsersRound, ChartNoAxesCombined, WandSparkles, Gamepad2]
let events: EventSource, wait: number
watch([editor, details, pending], ([a, d, list]) => {
  if (a || d || list.length) toast.value = ''
})
function openWorks() {
  const task = details.value
  if (!task) return
  worksTarget.value = { id: task.account, kind: task.kind, query: task.title }
  details.value = undefined
}
function hide() {
  if (isBusy.value) return
  editor.value = undefined
  details.value = undefined
  pending.value = []
}
function hash() {
  page.value = Math.max(0, routes.indexOf(location.hash.slice(1)))
  hide()
}
function suggest(pt: string) {
  if (!editor.value || editor.value.id) return
  const taken = byPt(pt)
  let n = 1
  while (taken.some((a) => a.name === pt + '-' + n)) n++
  const prev = editor.value.pt
  if (
    !editor.value.name ||
    (editor.value.name.startsWith(prev + '-') && /^\d+$/.test(editor.value.name.slice(prev.length + 1)))
  )
    editor.value.name = pt + '-' + n
  editor.value.pt = pt
}
watch(editor, (a) => {
  if (a?.pt && !a.id && !a.name) suggest(a.pt)
})
try {
  const saved = JSON.parse(localStorage.getItem('xy-editor') || 'null')
  if (Array.isArray(saved?.files) && Array.isArray(saved?.accounts))
    Object.assign(form, restoreEditor(saved, saved.kind || 'video'))
} catch {}
let autosave: number
function persist() {
  try {
    localStorage.setItem('xy-editor', JSON.stringify(form))
  } catch {
    notify('浏览器暂存失败，请保存为草稿')
  }
}
watch(form, () => {
  clearTimeout(autosave)
  autosave = window.setTimeout(persist, 220)
})
window.addEventListener('pagehide', persist)
if (desktop)
  window.addEventListener('beforeunload', (event) => {
    persist()
    if (isBusy.value || uploading.value || home.login?.running || home.counts.running || home.counts.queued) {
      event.preventDefault()
      event.returnValue = true
    }
  })
function save() {
  act(async () => {
    const old = editor.value?.id
    await api('account', editor.value)
    editor.value = undefined
    await refresh()
    if (!old && page.value !== 4) go(2)
    notify(old ? '账号名称已更新' : '账号已添加，请点击扫码登录')
  })
}
function changed() {
  clearTimeout(wait)
  wait = window.setTimeout(refresh, 80)
}
onMounted(() => {
  hash()
  events = new EventSource('/api/events')
  events.addEventListener('ready', refresh)
  events.onmessage = changed
  events.onerror = () => {
    online.value = false
  }
  window.addEventListener('hashchange', hash)
})
onUnmounted(() => {
  events.close()
  window.removeEventListener('hashchange', hash)
})
</script>
<template>
  <header class="mast">
    <div class="top wrap">
      <button class="brand" @click="go(0)"><img src="/art/brand.svg" alt="" />小Y发布工坊</button>
      <nav>
        <button v-for="(name, i) in nav" :key="name" :class="{ chosen: i === page }" @click="go(i)">
          <component :is="icons[i]" />{{ name }}
        </button>
      </nav>
      <button class="add" @click="newAccount()"><Plus />添加账号</button>
    </div>
  </header>
  <main class="wrap"><component :is="pages[page]" /></main>
  <footer>
    <div class="wrap">
      <button @click="refresh">
        <CloudCheck v-if="online" /><CloudOff v-else />{{
          online ? '本地服务已连接' : '正在连接，点击重试'
        }}</button
      ><span>小Y发布工坊 · {{ desktop ? '桌面版' : '网页版' }}</span>
    </div>
  </footer>
  <input id="videos" hidden type="file" multiple accept="video/*,.mkv,.avi" @change="fromPicker($event)" />
  <input id="folder" hidden type="file" multiple webkitdirectory @change="fromPicker($event)" />
  <div v-if="uploading" class="upload">
    本地导入 {{ uploading }} · {{ pct }}%<progress :value="pct" max="100" />
  </div>
  <Teleport to="body">
    <PlatformWorks v-if="worksTarget" :target="worksTarget" />
    <div class="shade" v-if="editor || details || pending.length" @click.self="hide" @keydown.esc="hide">
      <section role="dialog" aria-modal="true" class="dialog panel">
        <button aria-label="关闭" class="close" @click="hide"><X /></button>
        <form v-if="editor" @submit.prevent="save">
          <h2><UsersRound />{{ editor.id ? '修改名称' : '添加媒体账号' }}</h2>
          <div class="pickgrid">
            <button
              v-for="p in home.platforms"
              :key="p.pt"
              type="button"
              :disabled="!!editor.id && editor.pt !== p.pt"
              :class="{ picked: editor.pt === p.pt }"
              @click="suggest(p.pt)"
            >
              <img :src="p.icon" alt="" />{{ p.pt }}
            </button>
          </div>
          <label
            >账号名称<input v-model.trim="editor.name" placeholder="例如 抖音主号" maxlength="32" required
          /></label>
          <p class="hint">
            每个账号单独保存浏览器登录状态。{{
              home.platforms.find((p) => p.pt === editor?.pt)?.goal === 0
                ? '这个平台可打开创作者中心，暂不支持自动发布。'
                : '添加后扫码登录，工坊将自动同步昵称和头像。'
            }}
          </p>
          <div class="actions">
            <button class="plain" type="button" @click="hide">取消</button
            ><button class="primary" :disabled="!editor.pt || isBusy">保存账号</button>
          </div>
        </form>
        <template v-if="details">
          <h2><FileVideo />任务详情</h2>
          <div class="line">
            <img :src="icon(details.pt)" alt="" />{{ details.pt }} · {{ details.name }}
            <span class="tag">{{ labels[details.state] }}</span>
          </div>
          <p class="id">
            编号 {{ details.id }}
            <span v-if="details.category && !details.channel"> · B 站分区 {{ details.category }}</span>
          </p>
          <video
            v-if="details.video"
            :src="'/api/media?id=' + details.video"
            controls
            preload="metadata"
            :poster="details.cover ? '/api/media?id=' + details.cover : undefined"
          />
          <h3>{{ typeLabel(details.pt, details.kind) }} · {{ details.title }}</h3>
          <div v-if="details.images?.length" class="proof">
            <a
              v-for="(im, i) of details.images"
              :key="im.id"
              :href="'/api/media?id=' + im.id"
              :download="im.name"
              :title="'下载 ' + im.name"
              ><img :src="'/api/media?id=' + im.id" :alt="'第 ' + (i + 1) + ' 张'"
            /></a>
          </div>
          <div class="proof">
            <a v-if="details.cover" :href="'/api/media?id=' + details.cover" download="封面"
              ><img :src="'/api/media?id=' + details.cover" alt="封面" /></a
            ><a
              v-if="details.dy?.horizontal"
              :href="'/api/media?id=' + details.dy.horizontal"
              download="横版封面"
              ><img :src="'/api/media?id=' + details.dy.horizontal" alt="横版封面"
            /></a>
          </div>
          <p v-if="details.summary">{{ details.summary }}</p>
          <div class="line">
            <button class="link" @click="copyText(details.title)">复制标题</button
            ><button class="link" @click="copyText(details.description)">复制正文</button
            ><button
              v-if="details.tags"
              class="link"
              @click="
                copyText(
                  details.pt === '哔哩哔哩'
                    ? details.tags
                    : details.tags
                        .split(' ')
                        .map((t) => '#' + t)
                        .join(' ')
                )
              "
            >
              复制{{ details.pt === '哔哩哔哩' ? '标签' : '话题' }}</button
            ><a
              class="link"
              v-if="details.video"
              :href="'/api/media?id=' + details.video"
              :download="details.filename"
              >下载视频</a
            >
          </div>
          <p v-if="details.state === 'draft'" class="hint">
            一键发布会按草稿设置直接投稿。下方人工确认说明仅适用于「核对发布」。
          </p>
          <p v-for="v in taskOptions(details)" class="xy-option">{{ v }}</p>
          <p class="copy">{{ details.description }}</p>
          <p>
            {{ details.tags }} {{ details.ai && !details.channel && !details.dy ? ' · 含 AI 生成内容' : '' }}
          </p>
          <p class="hint">
            {{ details.filename }}
            <template v-if="details.info?.width && details.info.height">
              · {{ details.info.width }} × {{ details.info.height }}</template
            >
            ·
            {{
              details.dy?.nativeAt
                ? '抖音平台排期'
                : details.scheduled
                  ? new Date(details.scheduled).toLocaleString()
                  : '确认后执行'
            }}
          </p>
          <div v-for="row in details.log" class="log"><Clock3 />{{ format(row.at) }}　{{ row.message }}</div>
          <p
            v-if="details.pt === '小红书' && details.kind === 'video' && details.state === 'review'"
            class="hint"
          >
            先核对小红书的已发布、审核中和草稿。确认这版没有投稿后，可恢复为草稿重新编辑。
            <button class="link" :disabled="isBusy" @click="restoreVideo(details)">
              核对未发布后恢复草稿
            </button>
          </p>
          <div class="actions">
            <button
              v-if="['draft', 'queued'].includes(details.state)"
              class="danger"
              @click="cancelTask(details.id)"
            >
              取消任务
            </button>
            <button
              v-if="details.state === 'draft' || ['blocked', 'cancelled'].includes(details.state)"
              class="plain"
              @click="reuse(details)"
            >
              {{ details.state === 'draft' ? '编辑草稿' : '复用内容' }}
            </button>
            <button
              v-if="['review', 'blocked'].includes(details.state)"
              class="link"
              @click="resolveTask(details.id, 'cancelled')"
            >
              确认未发布
            </button>
            <button
              v-if="details.state === 'review'"
              class="primary"
              @click="resolveTask(details.id, 'confirmed')"
            >
              已查到投稿
            </button>
            <button
              v-if="details.state === 'draft'"
              class="plain"
              @click="review([details.id])"
              :disabled="isBusy"
            >
              核对发布<ChevronRight />
            </button>
            <button
              v-if="details.state === 'draft'"
              class="primary"
              :disabled="isBusy"
              @click="publishDrafts([details])"
            >
              {{ details.scheduled || details.dy?.nativeAt ? '一键定时发布' : '一键发布' }}
            </button>
            <button v-else class="plain" :disabled="isBusy" @click="openWorks">查询与撤回</button>
            <a v-if="details.link" class="link" target="_blank" rel="noreferrer" :href="details.link"
              >打开作品</a
            >
          </div>
        </template>
        <template v-if="pending.length">
          <h2>确认发布 {{ pending.length }} 条任务</h2>
          <article v-for="t in pending" class="review">
            <div class="line"><img :src="icon(t.pt)" alt="" />{{ t.pt }} · {{ t.name }}</div>
            <h3>{{ typeLabel(t.pt, t.kind) }} · {{ t.title }}</h3>
            <p v-if="t.summary">{{ t.summary }}</p>
            <div v-if="t.images?.length" class="proof">
              <img
                v-for="im in t.images"
                :key="im.id"
                :src="'/api/media?id=' + im.id"
                :alt="im.name"
                loading="lazy"
              />
            </div>
            <p v-for="v in taskOptions(t)" class="xy-option">{{ v }}</p>
            <p class="copy">{{ t.description }}</p>
            <div v-if="t.cover || t.dy?.horizontal" class="proof">
              <img v-if="t.cover" :src="'/api/media?id=' + t.cover" alt="封面" loading="lazy" /><img
                v-if="t.dy?.horizontal"
                :src="'/api/media?id=' + t.dy.horizontal"
                alt="横版封面"
                loading="lazy"
              />
            </div>
            <p v-if="!t.dy && !t.channel">{{ t.tags }} · {{ t.ai ? '含 AI 生成内容' : '未声明 AI' }}</p>
            <p v-else-if="t.tags">{{ t.pt === '哔哩哔哩' ? '标签' : '话题' }} {{ t.tags }}</p>
            <p v-if="t.category && !t.channel">分区 {{ t.category }}</p>
            <p>
              {{ t.filename
              }}<template v-if="t.info?.width && t.info.height">
                · {{ t.info.width }} × {{ t.info.height }}</template
              >
              · {{ t.cover ? '有封面' : t.kind === 'video' ? '平台选帧' : '平台确认封面' }}
            </p>
            <p>
              {{
                t.dy?.nativeAt
                  ? '立即上传并提交排期'
                  : t.scheduled
                    ? new Date(t.scheduled).toLocaleString()
                    : '立即执行'
              }}{{
                !t.channel && !t.dy && requiresManual(t.pt, t.kind, { category: t.category })
                  ? ' · 需要在网页手动完成发布'
                  : ''
              }}
            </p>
          </article>
          <p class="hint">确认后按上方设置执行。抖音定时会立即上传，本机定时需要电脑开机、服务运行。</p>
          <div class="actions">
            <button class="plain" @click="hide">返回</button
            ><button :disabled="isBusy" class="primary" @click="submit">确认并加入队列</button>
          </div>
        </template>
      </section>
    </div>
  </Teleport>
  <div class="notice" role="status" v-if="toast" @click="toast = ''">{{ toast }}</div>
</template>
