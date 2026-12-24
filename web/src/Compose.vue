<script setup lang="ts">
import { computed, ref, nextTick, watch } from 'vue'
import {
  SquarePlay,
  Images,
  Glasses,
  FileText,
  Folder,
  MonitorPlay,
  Scan,
  CloudUpload,
  FolderOpen,
  X,
  Plus,
  UsersRound,
  Send,
  Save,
  ExternalLink,
  ChevronRight,
  ChevronDown,
  AtSign,
  Eye,
  Settings,
  PencilLine,
  ArrowLeft,
  ArrowRight,
  Clock3,
  ImagePlus,
  Copy,
  RotateCcw,
  Check,
} from 'lucide-vue-next'
import {
  home,
  primary,
  byPt,
  avatarUrl,
  icon,
  form,
  emptyForm,
  uploading,
  addFiles,
  fromPicker,
  newAccount,
  notify,
  api,
  act,
  isBusy,
  tasks,
  refresh,
  review,
  visit,
  switchKind,
  copyText,
  type Kind,
} from './model'
import { types, downloads, visibility, pendingItems } from '../shared/publish.js'
import {
  channels,
  directIssue,
  supports,
  creatorUrl,
  manualLines,
  requiresManual,
  taskOptions,
  typeLabel,
} from '../shared/channels.js'
import { editingCopy as copy, type StudioPlatform, type Work } from './model'
import ChannelOptions from './ChannelOptions.vue'
import CoverSlot from './CoverSlot.vue'
import PublishArt from './PublishArt.vue'

const tabIcons = { video: SquarePlay, photo: Images, panorama: Glasses, article: FileText }
const drag = ref(false),
  active = ref(0),
  showMore = ref(
    form.platform === '抖音'
      ? !!(pendingItems(form.dy).length || form.dy.product || form.dy.collection)
      : !!manualLines(form.platform, form.kind, form.channels[form.platform]).length
  ),
  showTools = ref(false),
  preview = ref(false)
const player = ref<HTMLVideoElement>(),
  friends = ref<HTMLInputElement>(),
  body = ref<HTMLTextAreaElement>()
const clip = computed(() => ['video', 'panorama'].includes(form.kind))
const photo = computed(() => form.kind === 'photo'),
  article = computed(() => form.kind === 'article')
const selected = computed(() => form.files[Math.min(active.value, form.files.length - 1)])
const amount = computed(() =>
  clip.value
    ? form.files.length
    : photo.value
      ? Number(!!form.files.length)
      : Number(!!(copy.value.description || copy.value.title))
)
const targets = computed(() => home.accounts.filter((a) => form.accounts.includes(a.id)))
const hasDy = computed(() => form.platform === '抖音')
const onlyDouyin = computed(() => hasDy.value && targets.value.every((a) => a.pt === '抖音'))
const dynamicPost = computed(() => photo.value && form.platform === '哔哩哔哩')
const channel = computed(() => {
  const c = channels[form.platform]
  if (dynamicPost.value) return { ...c, title: '任务名称', body: '动态正文', tag: '动态话题' }
  if (article.value && form.platform === '哔哩哔哩') return { ...c, title: '专栏标题', tag: '专栏标签' }
  if (article.value && form.platform === '小红书') return { ...c, title: '长文标题', tag: '笔记话题' }
  return c
})
const activeOptions = computed(() => (form.platform === '抖音' ? form.dy : form.channels[form.platform]))
const modeNames = computed(() => channel.value.modes as Partial<Record<Kind, string>>)
const available = computed(() => primary.value.filter((p) => supports(p.pt, form.kind)))
const all = computed(() => home.accounts.filter((a) => available.value.some((p) => p.pt === a.pt)))
const focusAccount = computed(
  () => targets.value.find((a) => a.pt === form.platform) || byPt(form.platform)[0]
)
const picked = computed(() => [...new Set(targets.value.map((a) => a.pt))])
const platformCounts = (pt: string) => targets.value.filter((a) => a.pt === pt).length
const custom = computed(() => form.copies[form.platform])
function personalize(event: Event) {
  if (custom.value) {
    if (!window.confirm('移除该平台的独立文案和封面，恢复共用内容？')) {
      ;(event.target as HTMLInputElement).checked = true
      return
    }
    delete form.copies[form.platform]
  } else
    form.copies[form.platform] = {
      title: form.title,
      titles: Object.fromEntries(form.files.map((f) => [f.id, f.title])),
      tags: form.tags,
      summary: form.summary,
      description: form.description,
      cover: form.cover,
    }
}
function createFor(pt: string) {
  focus(pt)
  newAccount(pt)
}
function focus(pt: string) {
  if (uploading.value || isBusy.value || form.platform === pt || !Object.hasOwn(channels, pt)) return
  const name = pt as StudioPlatform
  if (!supports(name, form.kind)) {
    switchKind('video', true, name)
    if (form.platform === name) notify('已暂存当前内容，切换到' + channels[name].short + '视频编辑')
  } else form.platform = name
}
function selectAccount(pt: string, e: Event) {
  if ((e.target as HTMLInputElement).checked) focus(pt)
  else
    nextTick(() => {
      if (!platformCounts(form.platform) && picked.value[0]) focus(picked.value[0])
    })
}
function manualFor(pt: string) {
  const name = pt as StudioPlatform
  return requiresManual(pt, form.kind, name === '抖音' ? form.dy : form.channels[name])
}
function issueFor(pt: string) {
  const name = pt as StudioPlatform
  return directIssue(pt, form.kind, name === '抖音' ? form.dy : form.channels[name])
}
const problems = computed(() => [
  ...targets.value.filter((a) => !a.ready).map((a) => a.pt + ' · ' + a.name + ' 请先验证登录'),
  ...picked.value.filter(issueFor).map((pt) => pt + ' · ' + issueFor(pt)),
])
const meta = computed(() => {
  if (article.value)
    return [
      ['文章正文', '支持 TXT、Markdown'],
      ['图文排版', '段落预览 · 可附图'],
      ['正文长度', '本地最多 5 万字'],
    ]
  if (photo.value)
    return [
      ['图片格式', 'JPG、PNG、WebP'],
      ['单张大小', '20 MB 以内'],
      ['图片顺序', '最多 30 张 · 可排序'],
    ]
  if (form.kind === 'panorama')
    return [
      ['全景文件', '使用已拼接的全景视频'],
      ['原始画质', '保留全景元数据'],
      ['投稿方式', '全景编辑器直发'],
    ]
  if (form.platform === '小红书')
    return [
      ['视频笔记', '支持视频或图文'],
      ['笔记标题', '最多 20 字'],
      ['封面建议', '竖版 3:4 · 支持截帧'],
    ]
  if (form.platform === '哔哩哔哩')
    return [
      ['视频投稿', '自制或转载'],
      ['稿件标签', '最多 10 个'],
      ['封面建议', '横版 16:9 · 支持截帧'],
    ]
  if (form.platform === '快手')
    return [
      ['快手作品', '支持视频或图文'],
      ['作品话题', '最多 4 个'],
      ['作品封面', '竖版 3:4 · 支持截帧'],
    ]
  return [
    ['文件要求', '1 小时以内 · 16 GB 以内'],
    ['视频画质', '支持 4K 高清'],
    ['推荐画幅', '16:9、9:16、3:4、4:3、9:19.5'],
  ]
})
const mediaLabel = computed(() => (clip.value ? types[form.kind] : article.value ? '文章' : '图片'))
const maxTitle = computed(() => (article.value ? 100 : channel.value.max))
const titleOf = (f: Work) => custom.value?.titles[f.id] ?? f.title
function setTitle(f: Work, value: string) {
  if (custom.value) custom.value.titles[f.id] = value
  else f.title = value
}
const title = computed({
  get: () => (clip.value && selected.value ? titleOf(selected.value) : copy.value.title),
  set: (v: string) => {
    if (clip.value && selected.value) setTitle(selected.value, v)
    else copy.value.title = v
  },
})
const wordCount = (text: string) => [...text].length
const tags = computed(() => [...new Set(copy.value.tags.split(/[\s#,，;；、|]+/).filter(Boolean))])
const missing = computed(() =>
  hasDy.value ? pendingItems(form.dy) : manualLines(form.platform, form.kind, activeOptions.value)
)
const manual = computed(() => manualFor(form.platform))
const forcedReview = computed(() =>
  requiresManual(form.platform, form.kind, { ...activeOptions.value, manual: false })
)
const fileURL = (id: string) => '/api/media?id=' + id
const official = computed(() => creatorUrl(form.platform, form.kind))
const refs = [
  ['location', '添加位置', '地点或门店名称'],
  ['music', '选择音乐', '配乐名称或原声'],
  ['activity', '参与活动', '活动名称'],
  ['anchor', '关联组件', '小程序、团购等'],
  ['note', '补充要求', '章节、字幕、同步等'],
] as const
const modeOptions = [
  ['now', '立即发布'],
  ['local', '本机定时'],
  ['native', '抖音定时'],
] as const
const countLabel = computed(
  () =>
    amount.value +
    ' ' +
    (article.value ? '篇' : photo.value ? '组' : '个') +
    types[form.kind] +
    ' × ' +
    form.accounts.length +
    ' 个账号'
)
const timingTip = computed(() =>
  form.timing === 'native'
    ? '点击后立即提交抖音排期，请选 2 小时后至 14 天内的整分钟。'
    : form.timing === 'local'
      ? '到点由本机执行，请保持开机、联网并运行网页服务。'
      : '一键发布会直接向所选账号投稿。保存草稿仅存本地。'
)
const previewLines = computed(() =>
  taskOptions({
    pt: form.platform,
    kind: form.kind,
    direct: !issueFor(form.platform),
    dy: { ...form.dy, nativeAt: form.timing === 'native' && form.time ? new Date(form.time).getTime() : 0 },
    channel: activeOptions.value,
  })
)
watch(
  () => form.platform,
  () => {
    showMore.value = missing.value.length > 0 || (hasDy.value && !!form.dy.product)
    showTools.value = false
  }
)
watch(
  () => form.channels.哔哩哔哩.statement,
  (v) => {
    if (v === 'repost') form.channels.哔哩哔哩.copyright = '转载'
  }
)
watch(
  () => form.kind,
  () => {
    active.value = 0
    showTools.value = false
    showMore.value = !!(missing.value.length || (hasDy.value && (form.dy.product || form.dy.collection)))
  }
)
watch(
  () => form.files.length,
  (n) => {
    if (active.value >= n) active.value = Math.max(n - 1, 0)
  }
)
function expand() {
  showMore.value = !showMore.value
  if (showMore.value)
    nextTick(() =>
      document
        .getElementById(hasDy.value ? 'dy-fields' : 'platform-fields')
        ?.scrollIntoView({ block: 'center' })
    )
}
function toggle() {
  form.accounts = all.value.length === form.accounts.length ? [] : all.value.map((a) => a.id)
  if (!platformCounts(form.platform) && picked.value[0]) focus(picked.value[0])
}
function reset() {
  if (window.confirm('清空当前类型的编辑内容？已保存的任务会保留。')) {
    Object.assign(form, emptyForm(form.kind), { platform: form.platform })
    active.value = 0
    showMore.value = false
  }
}
function change(kind: Kind) {
  switchKind(kind, true, form.platform)
  drag.value = false
}
function move(i: number, j: number) {
  if (j < 0 || j >= form.files.length) return
  const item = form.files.splice(i, 1)[0]
  form.files.splice(j, 0, item)
  active.value = j
}
function remove(i: number) {
  form.files.splice(i, 1)
  if (!form.files.length && clip.value) copy.value.title = ''
}
async function addText(file?: File) {
  if (!file) return
  if (file.size > 500000 || !/\.(md|txt)$/i.test(file.name))
    return notify('请导入不超过 500 KB 的 TXT 或 Markdown 文本')
  const text = (await file.text()).replace(/^\uFEFF/, '').trim()
  if (!article.value || wordCount(text) > 50000) return notify('文章最多 5 万字')
  if (copy.value.description && !confirm('用文件内容替换文章正文？')) return
  copy.value.description = text
  copy.value.title ||= file.name.replace(/\.[^.]+$/, '')
}
function importText(e: Event) {
  const input = e.target as HTMLInputElement
  addText(input.files?.[0])
  input.value = ''
}
function drop(e: DragEvent) {
  drag.value = false
  const files = e.dataTransfer?.files
  if (!files?.length) return
  if (article.value && /\.(txt|md)$/i.test(files[0].name)) addText(files[0])
  else addFiles(files)
}
async function mention() {
  showMore.value = true
  await nextTick()
  const input = hasDy.value ? friends.value : document.getElementById('ch-friends')
  input?.focus()
  input?.scrollIntoView({ block: 'center', behavior: 'smooth' })
}
function insert(s: string) {
  const el = body.value!
  copy.value.description =
    copy.value.description.slice(0, el.selectionStart) + s + copy.value.description.slice(el.selectionEnd)
  const end = el.selectionStart + s.length
  nextTick(() => {
    el.focus()
    el.setSelectionRange(end, end)
  })
}
function template(action: 'save' | 'load') {
  const key = 'xy-text-' + form.kind + (custom.value ? '-' + form.platform : '')
  try {
    if (action === 'save') {
      localStorage.setItem(
        key,
        JSON.stringify({ description: copy.value.description, tags: copy.value.tags })
      )
      notify('已保存此类型的文案模板')
    } else {
      const obj = JSON.parse(localStorage.getItem(key) || 'null')
      if (!obj) return notify('请先保存文案模板')
      if (!copy.value.description || confirm('用模板替换当前正文和话题？')) {
        copy.value.description = obj.description
        copy.value.tags = obj.tags
      }
    }
  } catch {
    notify('请检查浏览器存储权限')
  }
}
function describeVideo(i: number) {
  const w = form.files[i]
  if (!w) return ''
  const t = Math.floor(w.duration || 0)
  return [
    w.width ? w.width + ' × ' + w.height : '',
    t ? Math.floor(t / 60) + '分' + (t % 60) + '秒' : '',
    w.size ? (w.size / 1048576).toFixed(1) + ' MB' : '',
    w.unreadable ? '浏览器无法预览，请检查视频编码' : '',
  ]
    .filter(Boolean)
    .join(' · ')
}
async function save(verify = false, direct = false) {
  let ids: string[] = []
  await act(async () => {
    if (!form.files.length && !article.value) throw Error(clip.value ? '请先选择视频' : '请先选择图片')
    if (!form.accounts.length) throw Error('请添加或选择目标账号')
    if (!platformCounts(form.platform))
      throw Error('当前编辑的' + channel.value.short + '未选账号，请勾选该平台账号，或切换到已选平台')
    if (form.timing === 'native' && !onlyDouyin.value)
      throw Error('抖音定时仅适用于单独发布抖音视频，请重新选择发布时间')
    const at = form.timing === 'now' ? 0 : new Date(form.time).getTime()
    if (form.timing !== 'now' && (!at || at <= Date.now())) throw Error('请选择未来的日期和时间')
    const dy = { ...form.dy, nativeAt: form.timing === 'native' ? at : 0 }
    if (direct && problems.value.length) throw Error(problems.value[0])
    const r = await api(direct ? 'publish' : 'draft', {
      ...form,
      action: direct ? 'publish' : undefined,
      dy,
      scheduled: form.timing === 'local' ? at : 0,
      ai: false,
    })
    ids = r.ids
    Object.assign(form, emptyForm(form.kind), { platform: form.platform })
    try {
      localStorage.removeItem('xy-work-' + form.kind)
    } catch {}
    await refresh()
    if (direct) {
      tasks()
      notify(ids.length + ' 条直发任务已入队，可在发布管理查看各账号进度')
    } else {
      tasks('draft')
      notify('已保存 ' + ids.length + ' 份草稿，尚未提交')
    }
  })
  if (verify && ids.length) await review(ids)
}
</script>
<template>
  <div class="compose studio">
    <section class="board panel composer">
      <div class="platform-strip" aria-label="选择发布平台">
        <button
          v-for="p in primary"
          :key="p.pt"
          :aria-pressed="form.platform === p.pt"
          :disabled="!!uploading || isBusy"
          @click="focus(p.pt)"
          :class="{ active: form.platform === p.pt }"
          :aria-label="'编辑' + p.pt + '发布设置'"
        >
          <img :src="p.icon" alt="" />{{ p.pt === '哔哩哔哩' ? 'B 站' : p.pt
          }}<span v-if="platformCounts(p.pt)">{{ platformCounts(p.pt) }}</span>
        </button>
      </div>
      <div
        class="mode-row"
        :style="{ gridTemplateColumns: 'repeat(' + Object.keys(modeNames).length + ',minmax(0,1fr))' }"
        aria-label="作品类型"
      >
        <button
          v-for="(name, k) in modeNames"
          :key="k"
          :class="{ current: form.kind === k }"
          :aria-pressed="form.kind === k"
          :disabled="!!uploading || isBusy"
          @click="change(k)"
        >
          <component :is="tabIcons[k]" />{{ name }}
        </button>
      </div>
      <div class="spec-row">
        <div v-for="([key, value], i) in meta">
          <span><component :is="[Folder, MonitorPlay, Scan][i]" /></span>
          <div>
            <strong>{{ key }}</strong
            ><small>{{ value }}</small>
          </div>
        </div>
      </div>
      <p class="hint" v-if="form.replaces">编辑草稿 {{ form.replaces }}，保存后替换原任务。</p>
      <div
        class="dropzone"
        :class="{ drag, compact: form.files.length || (article && copy.description) }"
        @dragover.prevent="drag = true"
        @dragleave.self="drag = false"
        @drop.prevent="drop"
      >
        <PublishArt :kind="form.kind" />
        <h2>
          {{ drag ? '松开即可导入' : article ? '撰写文章或拖入文本文件' : '点击上传或拖入' + mediaLabel }}
        </h2>
        <div class="line">
          <label
            v-if="article"
            for="txt"
            class="primary"
            tabindex="0"
            @keydown.enter.prevent="($event.currentTarget as HTMLElement).click()"
            ><FileText />导入文章</label
          >
          <label
            v-else
            :for="clip ? 'videos' : 'pictures'"
            class="primary"
            tabindex="0"
            @keydown.enter.prevent="($event.currentTarget as HTMLElement).click()"
            ><CloudUpload />{{ form.files.length ? '继续添加' : '上传' + mediaLabel }}</label
          >
          <label
            class="plain"
            :for="article ? 'pictures' : 'folder'"
            tabindex="0"
            @keydown.enter.prevent="($event.currentTarget as HTMLElement).click()"
            ><ImagePlus v-if="article" /><FolderOpen v-else />{{ article ? '添加配图' : '导入目录' }}</label
          >
        </div>
        <input
          id="pictures"
          hidden
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp"
          @change="fromPicker($event)"
        />
        <input id="txt" hidden type="file" accept=".txt,.md" @change="importText" />
      </div>
      <template v-if="clip && selected">
        <div class="worklist">
          <div
            v-for="(f, i) of form.files"
            :key="f.id"
            class="work line"
            :class="{ current: f === selected }"
          >
            <button class="fname" @click="active = i" :title="f.name">{{ f.name }}</button>
            <input
              v-if="form.files.length > 1"
              :aria-label="'作品标题 ' + (i + 1)"
              :value="titleOf(f)"
              @input="setTitle(f, ($event.target as HTMLInputElement).value)"
              placeholder="填写标题"
              @focus="active = i"
            />
            <button class="right" @click="remove(i)" title="移除视频"><X /></button>
          </div>
        </div>
        <div class="clip-view">
          <video :key="selected.id" ref="player" controls preload="metadata" :src="fileURL(selected.id)" />
          <div>
            <strong>{{ selected.name }}</strong
            ><small>{{ describeVideo(active) }}</small>
            <small v-if="selected.duration && selected.duration > 40">长视频建议使用横屏画幅。</small>
            <small>暂停后可将当前帧居中截为封面。批量作品共用封面与正文。</small>
          </div>
        </div>
      </template>
      <div v-if="!clip && form.files.length" class="gallery">
        <div v-for="(file, i) in form.files" :key="file.id">
          <img :src="fileURL(file.id)" :alt="file.name" loading="lazy" />
          <div>
            <button :disabled="i === 0" @click="move(i, i - 1)" aria-label="左移"><ArrowLeft /></button
            ><span>{{ i + 1 }}</span
            ><button :disabled="i === form.files.length - 1" @click="move(i, i + 1)" aria-label="右移">
              <ArrowRight /></button
            ><button @click="remove(i)" aria-label="移除图片"><X /></button>
          </div>
        </div>
      </div>
      <template v-if="hasDy">
        <div class="heading">
          <h2><Settings />抖音发布选项</h2>
          <button class="link" :aria-expanded="showMore" @click="showMore = !showMore">
            {{ showMore ? '收起' : '展开更多' }}<ChevronDown />
          </button>
        </div>
        <div class="edit-grid permissions">
          <b>谁可以看</b>
          <div class="radios">
            <label class="check" v-for="v of visibility"
              ><input type="radio" name="visibility" v-model="form.dy.visibility" :value="v" />{{ v }}</label
            >
          </div>
        </div>
        <div v-if="form.kind === 'video'" class="edit-grid permissions">
          <b>允许保存</b>
          <div class="radios">
            <label class="check" v-for="v of downloads"
              ><input type="radio" name="download" v-model="form.dy.download" :value="v" />{{ v }}</label
            >
          </div>
          <label for="collection">添加合集</label
          ><input
            id="collection"
            v-model.trim="form.dy.collection"
            placeholder="填写账号中已有的完整合集名"
            maxlength="80"
          />
        </div>
        <div class="more-dy" v-if="showMore" id="dy-fields">
          <div v-if="form.kind === 'video'" class="edit-grid">
            <label for="product">挂载商品</label
            ><input
              id="product"
              type="url"
              v-model.trim="form.dy.product"
              placeholder="粘贴抖音商品链接，需有带货权限"
            />
            <label for="shortTitle">商品短标题</label
            ><input
              id="shortTitle"
              v-model.trim="form.dy.shortTitle"
              maxlength="10"
              placeholder="挂载商品时必填，最多 10 个字"
            />
          </div>
          <h3>在抖音页选择</h3>
          <p class="hint">以下额外选项仅用于核对发布。一键发布时请留空。</p>
          <div class="extra-grid">
            <label
              >@ 好友<input
                ref="friends"
                v-model="form.dy.friends"
                placeholder="输入昵称或抖音号"
                maxlength="120"
            /></label>
            <label v-for="[key, name, hint] in refs"
              >{{ name }}<input v-model="form.dy[key]" :placeholder="hint" maxlength="120"
            /></label>
            <label
              >评论权限<select v-model="form.dy.comments">
                <option value="">平台默认</option>
                <option>所有人</option>
                <option>仅好友</option>
                <option>关闭评论</option>
              </select></label
            >
            <label
              >合拍权限<select v-model="form.dy.duet">
                <option value="">平台默认</option>
                <option>允许合拍</option>
                <option>不允许合拍</option>
              </select></label
            >
            <label
              >原创声明<select v-model="form.dy.rights">
                <option value="">不指定</option>
                <option>申请原创保护</option>
                <option>声明作品原创</option>
              </select></label
            >
            <label
              >同步发布<input v-model="form.dy.sync" placeholder="填写要同步的平台" maxlength="120"
            /></label>
          </div>
        </div>
      </template>
      <ChannelOptions v-else :key="form.platform" :expanded="showMore" @toggle="showMore = !showMore" />
      <div class="heading copy-heading">
        <h2><PencilLine />作品信息</h2>
        <button class="link" @click="reset"><RotateCcw />清空编辑</button>
      </div>
      <div class="copy-toggle">
        <label class="check"
          ><input type="checkbox" :checked="!!custom" :disabled="!!uploading" @change="personalize" />{{
            channel.short
          }}单独编辑文案{{ dynamicPost ? '' : '和封面' }}</label
        ><small>{{ custom ? '仅应用于' + channel.short : '默认与其他平台共用' }}</small>
      </div>
      <div class="edit-grid">
        <label for="post-title">{{ channel.title }} <em v-if="!dynamicPost">*</em></label>
        <div class="counted">
          <input
            id="post-title"
            aria-label="标题"
            v-model="title"
            :placeholder="
              dynamicPost ? '选填，方便在本地查找这条动态' : '输入' + channel.title + '，突出内容亮点'
            "
            maxlength="180"
          /><small :class="{ warn: wordCount(title) > maxTitle }"
            >{{ wordCount(title) }} / {{ maxTitle }}</small
          >
        </div>
        <template v-if="article"
          ><label for="summary">文章摘要</label
          ><input id="summary" v-model="copy.summary" maxlength="200" placeholder="选填，最多 200 字"
        /></template>
        <label for="post-body">{{ article ? '文章正文' : channel.body }}</label>
        <div class="counted">
          <textarea
            ref="body"
            id="post-body"
            v-model="copy.description"
            :rows="article ? 13 : 3"
            :maxlength="article ? 50000 : 5000"
            :placeholder="
              article ? '输入正文或在上方导入文档，保留段落和换行' : '介绍你的作品内容、亮点或创作想法…'
            "
          ></textarea
          ><small>{{ wordCount(copy.description) }} / {{ article ? 50000 : 5000 }}</small>
        </div>
        <label for="topics">{{ channel.tag }}</label>
        <div class="topic-line">
          <input
            id="topics"
            v-model="copy.tags"
            :placeholder="'用空格分隔，最多 ' + channel.maxTags + ' 个'"
          />
          <button class="plain" @click="mention"><AtSign />好友</button>
          <button @click="showTools = !showTools" :aria-expanded="showTools">
            <span>Aa</span> 文本工具 <ChevronDown />
          </button>
        </div>
        <div class="inline-tools" v-if="tags.length">
          <button v-for="tag in tags" @click="copy.tags = tags.filter((t) => t !== tag).join(' ')" :key="tag">
            #{{ tag }} <X /></button
          ><span v-if="tags.length > channel.maxTags" class="warn"
            >最多 {{ channel.maxTags }} 个{{ channel.tag }}</span
          >
        </div>
        <div class="inline-tools" v-if="showTools">
          <button v-for="s in ['✨', '🌱', '💗', '🎵', '🎬']" @click="insert(s)">{{ s }}</button>
          <button @click="copyText(copy.description)"><Copy />复制正文</button
          ><button @click="template('save')">保存模板</button
          ><button @click="template('load')">套用模板</button>
        </div>
      </div>
      <div class="cover-row" v-if="!dynamicPost">
        <CoverSlot :player="form.kind === 'video' ? player : null" /><CoverSlot
          v-if="form.kind === 'video' && hasDy"
          wide
          :player="player"
        />
      </div>
    </section>
    <aside class="post-side">
      <section class="panel board targets">
        <div class="heading">
          <h2><UsersRound />目标账号</h2>
          <button v-if="all.length" class="link" :disabled="!!uploading || isBusy" @click="toggle">
            {{ form.accounts.length === all.length ? '取消全选' : '全选' }}
          </button>
        </div>
        <div
          class="group mini"
          :class="{ editing: form.platform === p.pt }"
          v-for="p in available"
          :key="p.pt"
        >
          <div class="line">
            <button class="platform-name" @click="focus(p.pt)" :aria-label="'切换到' + p.pt">
              <img :src="p.icon" alt="" /><b>{{ p.pt }}</b></button
            ><span>{{ byPt(p.pt).length }} / {{ p.goal }}</span>
            <button class="link right" @click="createFor(p.pt)"><Plus />添加</button>
          </div>
          <label
            class="check pick"
            v-for="a in byPt(p.pt)"
            :key="a.id"
            :class="{ picked: form.accounts.includes(a.id) }"
            ><input
              type="checkbox"
              v-model="form.accounts"
              :value="a.id"
              :disabled="!!uploading || isBusy"
              @change="selectAccount(p.pt, $event)"
            /><img v-if="a.avatarAt" :src="avatarUrl(a)" class="target-avatar" alt="" /><span
              class="target-label"
              :title="a.nickname || a.name"
              >{{ a.name }}</span
            ><small class="right">{{ a.ready ? '已验证' : '待登录' }}</small></label
          >
        </div>
        <p v-if="targets.length && !platformCounts(form.platform)" class="hint warn">
          当前编辑的{{ channel.short }}未勾选账号。切换平台不会改变发布目标。
        </p>
        <strong class="target-count">{{ countLabel }} · {{ amount * form.accounts.length }} 条任务</strong>
      </section>
      <section class="panel board publish-setup">
        <div class="heading">
          <h2><Send />发布设置</h2>
          <button class="link" @click="preview = true"><Eye />预览</button>
        </div>
        <div class="setup-row">
          <b>发布时间</b>
          <div class="radios">
            <template v-for="[key, name] of modeOptions"
              ><label class="check" v-if="key !== 'native' || (form.kind === 'video' && onlyDouyin)"
                ><input type="radio" name="timing" v-model="form.timing" :value="key" />{{ name }}</label
              ></template
            >
          </div>
          <label v-if="form.timing !== 'now'" for="time"><Clock3 />时间</label>
          <input v-if="form.timing !== 'now'" id="time" type="datetime-local" v-model="form.time" />
          <label for="statement">{{ form.platform === '小红书' ? '笔记声明' : '创作声明' }}</label>
          <select id="statement" v-model="activeOptions.statement">
            <option v-for="(text, k) in channel.statements" :key="k" :value="k">{{ text }}</option>
          </select>
        </div>
        <button class="dy-expand" :aria-expanded="showMore" @click="expand">
          <img :src="icon(form.platform)" alt="" /><b>{{ channel.short }}更多设置</b
          ><ChevronRight class="right" />
        </button>
        <label class="check final-check" v-if="form.kind === 'video' && form.platform !== '小红书'">
          <input
            type="checkbox"
            :disabled="forcedReview"
            @change="activeOptions.manual = ($event.target as HTMLInputElement).checked"
            :checked="manual"
          />在{{ channel.short }}页面手动确认最后一步
        </label>
        <div class="post-check">
          <div class="line">
            <b>发布概览</b>
            <button
              v-if="focusAccount"
              class="link right"
              @click="visit(focusAccount, 'publish:' + form.kind)"
              :title="focusAccount.name"
            >
              {{ channel.short }}创作者中心<ExternalLink />
            </button>
            <a v-else class="link right" :href="official" rel="noreferrer" target="_blank"
              >{{ channel.short }}创作者中心<ExternalLink
            /></a>
          </div>
          <div class="plan-chips" v-if="picked.length">
            <button v-for="p of picked" :key="p" @click="focus(p)" :aria-pressed="p === form.platform">
              <img :src="icon(p)" alt="" /> {{ p }} × {{ platformCounts(p) }} ·
              {{ issueFor(p) ? '待设置' : '直发' }}
            </button>
          </div>
          <small>{{ timingTip }}</small>
          <small v-if="picked.includes('小红书') && form.channels.小红书.visibility">
            小红书自动发布 · {{ form.channels.小红书.visibility }}
          </small>
          <small v-for="problem in problems" class="warn">{{ problem }}</small>
          <small v-if="form.timing === 'native' && (!onlyDouyin || manual)" class="warn"
            >请改用本机定时或立即发布。</small
          >
        </div>
        <div class="actions">
          <button class="plain" :disabled="!!uploading || isBusy" @click="save()"><Save />保存草稿</button
          ><button class="plain" :disabled="!!uploading || isBusy" @click="save(true)">核对发布</button>
          <button
            class="primary direct-publish"
            :disabled="!!uploading || isBusy || !amount || !targets.length || !!problems.length"
            @click="save(false, true)"
          >
            <Send />{{ form.timing === 'now' ? '一键发布' : '一键定时发布'
            }}<span v-if="amount && targets.length"> · {{ amount * targets.length }} 条</span>
          </button>
        </div>
      </section>
    </aside>
    <Teleport to="body">
      <div class="shade" v-if="preview" @click.self="preview = false" @keydown.esc="preview = false">
        <section class="dialog panel" role="dialog" aria-label="作品预览">
          <button class="close" aria-label="关闭预览" @click="preview = false"><X /></button>
          <h2><Eye />{{ channel.short }} · {{ typeLabel(form.platform, form.kind) }}预览</h2>
          <video
            v-if="clip && selected"
            controls
            preload="metadata"
            :src="fileURL(selected.id)"
            :poster="copy.cover ? fileURL(copy.cover) : undefined"
          />
          <div v-if="!clip" class="post-images">
            <img v-for="f of form.files" :src="fileURL(f.id)" :alt="f.name" />
          </div>
          <h3>{{ title || (dynamicPost ? '图文动态' : '未填写标题') }}</h3>
          <p v-if="copy.summary" class="hint">{{ copy.summary }}</p>
          <p class="copy">{{ copy.description }}</p>
          <p class="link">{{ tags.map((t) => '#' + t).join(' ') }}</p>
          <p class="hint">{{ countLabel }} · {{ targets.map((a) => a.name).join('、') || '尚未选择账号' }}</p>
          <p v-if="form.timing === 'local'">本机定时 {{ form.time.replace('T', ' ') }}</p>
          <p v-for="s of previewLines" class="xy-option">{{ s }}</p>
          <div class="actions"><button class="plain" @click="preview = false">继续编辑</button></div>
        </section>
      </div>
    </Teleport>
  </div>
</template>
