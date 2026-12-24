import { ref, computed, reactive } from 'vue'
import { emptyDy as baseDy, types } from '../shared/publish.js'
import { channels, blankSettings, emptySettings as baseSettings, supports } from '../shared/channels.js'
export const desktop = typeof location !== 'undefined' && location.pathname === '/desktop'
function emptyDy() {
  const dy = baseDy()
  if (desktop) dy.visibility = '仅自己可见'
  return dy
}
function emptySettings() {
  const settings = baseSettings()
  if (desktop) for (const entry of Object.values(settings)) entry.visibility = '仅自己可见'
  return settings
}
export type StudioPlatform = keyof typeof channels
export type CopyFields = {
  title: string
  description: string
  tags: string
  summary: string
  cover: string
  titles: Record<string, string>
}
export type Kind = keyof typeof types
export type Account = {
  edge?: number
  id: string
  pt: string
  name: string
  ready: number
  checked: number
  nickname?: string
  synced?: number
  avatarAt?: number
}
export type LoginState = {
  id: string
  index: number
  total: number
  phase: string
  message: string
  running: boolean
}
export const avatarUrl = (a: Account) =>
  a.avatarAt ? '/api/avatar?id=' + encodeURIComponent(a.id) + '&v=' + a.avatarAt : ''
export type Platform = { pt: string; icon: string; goal: number; code: string; site: string }
export type Job = {
  width?: number
  height?: number
  kind: Kind
  nativeAt?: number
  id: string
  title: string
  account: string
  name: string
  pt: string
  state: string
  updated: number
  scheduled: number
  message: string
  link?: string
}
export type Detail = Job & {
  info?: Partial<Work>
  channel?: ReturnType<typeof blankSettings>
  dy?: ReturnType<typeof emptyDy>
  images: Work[]
  summary: string
  category: string
  description: string
  tags: string
  ai: number
  filename: string
  video: string
  cover?: string
  log: { state: string; at: number; message: string }[]
}
export type Work = {
  id: string
  name: string
  title: string
  size?: number
  width?: number
  height?: number
  duration?: number
  unreadable?: boolean
}
export const labels: Record<string, string> = {
  draft: '草稿',
  scheduled: '抖音已排期',
  queued: '已排队',
  running: '执行中',
  verified: '已核验',
  submitted: '平台已收稿',
  withdrawn: '平台已撤回',
  deleted: '平台已删除',
  confirmed: '人工已核对',
  review: '需核对',
  blocked: '未执行',
  cancelled: '已取消',
}
export const nav = ['工作台', '发布管理', '账号管理', '数据统计', '发布助手', '互动作品']
export const routes = ['home', 'tasks', 'accounts', 'stats', 'compose', 'frog']
export const page = ref(Math.max(0, routes.indexOf(location.hash.slice(1))))
export const worksTarget = ref<{ id: string; kind?: Kind; query?: string }>()
export const home = reactive<{
  platforms: Platform[]
  accounts: Account[]
  statsSync?: boolean
  login?: LoginState | null
  recent: Job[]
  counts: Record<string, number>
  otherQueue?: number
}>({ platforms: [], accounts: [], recent: [], counts: {} })
export const primary = computed(() => home.platforms.filter((p) => p.goal))
export const icon = (pt: string) => home.platforms.find((p) => p.pt === pt)?.icon
export const byPt = (pt: string) => home.accounts.filter((a) => a.pt === pt)
export const format = (ms: number) =>
  ms
    ? new Date(ms).toLocaleString('zh-CN', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : '—'
export const toast = ref(''),
  online = ref(false),
  rev = ref(0),
  editor = ref<Account>(),
  details = ref<Detail>(),
  pending = ref<Detail[]>([]),
  isBusy = ref(false)
export const filter = reactive({ q: '', account: '', state: '', kind: '', page: 1 })
export const emptyForm = (kind: Kind = 'video') => ({
  kind,
  title: '',
  summary: '',
  dy: emptyDy(),
  platform: '抖音' as StudioPlatform,
  channels: emptySettings(),
  copies: {} as Partial<Record<StudioPlatform, CopyFields>>,
  timing: 'now' as 'now' | 'local' | 'native',
  category: '',
  replaces: '',
  files: [] as Work[],
  accounts: [] as string[],
  description: '',
  tags: '',
  cover: '',
  ai: false,
  time: '',
})
export const form = reactive(emptyForm()),
  uploading = ref(''),
  pct = ref(0)
export const editingCopy = computed(() => form.copies[form.platform] || form)
export function restoreEditor(saved: any, kind: Kind, platform?: StudioPlatform) {
  const settings = emptySettings()
  for (const pt of Object.keys(settings) as (keyof typeof settings)[]) {
    const entry = saved?.channels?.[pt]
    Object.assign(
      settings[pt],
      entry || { statement: saved.ai || saved.dy?.statement === 'ai_generated' ? 'ai_generated' : 'none' }
    )
  }
  if (!saved?.channels?.哔哩哔哩) settings.哔哩哔哩.category = saved.category || ''
  const name = platform || saved.platform
  return {
    ...emptyForm(kind),
    ...saved,
    kind,
    channels: settings,
    platform: supports(name, kind) ? name : '抖音',
    dy: { ...emptyDy(), statement: saved.ai ? 'ai_generated' : 'none', ...saved.dy },
    timing: saved.timing || (saved.time ? 'local' : 'now'),
  }
}
export function go(n: number) {
  page.value = n
  location.hash = routes[n]
  window.scrollTo({ top: 0 })
}
export function tasks(state = '') {
  Object.assign(filter, { state, page: 1, q: '', account: '', kind: '' })
  go(1)
}
export function switchKind(kind: Kind, restore = true, platform?: StudioPlatform) {
  if (uploading.value || isBusy.value || form.kind === kind) return
  let cache: any
  try {
    localStorage.setItem('xy-work-' + form.kind, JSON.stringify(form))
    if (restore) cache = JSON.parse(localStorage.getItem('xy-work-' + kind) || 'null')
  } catch {
    notify('浏览器暂存失败，切换前请保存草稿')
    return
  }
  const saved = cache?.kind === kind && Array.isArray(cache.files) ? cache : {}
  if (!saved.accounts)
    saved.accounts = form.accounts.filter((id) =>
      home.accounts.some((a) => a.id === id && supports(a.pt, kind))
    )
  Object.assign(form, restoreEditor(saved, kind, platform))
}
export async function copyText(s: string) {
  try {
    await navigator.clipboard.writeText(s)
    notify('已复制')
  } catch {
    notify('复制失败，请手动选择文本')
  }
}
let toastTimer: number
export function notify(s: string) {
  toast.value = s
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => (toast.value = ''), 4600)
}
export async function api<T = any>(route: string, body?: unknown): Promise<T> {
  const r = await fetch(
    '/api/' + route,
    body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Xiaoy': 'studio' },
          body: JSON.stringify(body),
        }
  )
  const data = await r.json()
  if (!r.ok) throw Error(data.error || '请求失败')
  return data
}
export async function act(fn: () => Promise<void>) {
  if (isBusy.value) return
  isBusy.value = true
  try {
    await fn()
  } catch (e) {
    notify(e instanceof Error ? e.message : '操作未完成')
  } finally {
    isBusy.value = false
  }
}
let seq = 0
export async function refresh() {
  const n = ++seq
  try {
    const data = await api('home')
    if (n !== seq) return
    Object.assign(home, data)
    if (form.accounts.some((id) => !home.accounts.some((a) => a.id === id)))
      form.accounts = form.accounts.filter((id) => home.accounts.some((a) => a.id === id))
    online.value = true
    rev.value++
    if (details.value) {
      const old = details.value.id
      const newData = await api<Detail>('task?id=' + old)
      if (details.value?.id === old) details.value = newData
    }
  } catch {
    online.value = false
  }
}
export function newAccount(pt = '') {
  editor.value = { pt, id: '', name: '', checked: 0, ready: 0 }
}
export function inspect(id: string) {
  return act(async () => {
    details.value = await api('task?id=' + id)
  })
}
export function review(ids: string[]) {
  return act(async () => {
    const checks = await api<Detail[]>('check', { ids })
    pending.value = checks
    details.value = undefined
  })
}
export function publishDrafts(jobs: Job[]) {
  return act(async () => {
    const rows = jobs.map(({ id, account, updated }) => ({ id, account, updated }))
    const result = await api('publish-drafts', { action: 'publish', rows })
    details.value = undefined
    tasks()
    notify(result.ids.length + ' 条直发任务已入队')
    await refresh()
  })
}
export function cancelTask(id: string) {
  return act(async () => {
    await api('cancel', { id })
    details.value = undefined
    notify('已取消，未上传')
    await refresh()
  })
}
export function visit(a: { id: string }, area = '') {
  return act(async () => {
    await api('open', { id: a.id, area })
    notify('已打开独立的创作者页面')
  })
}
export function submit() {
  return act(async () => {
    const ids = pending.value.map((t) => t.id)
    await api('approve', { ids, confirm: ids.join(',') })
    pending.value = []
    tasks()
    notify('已加入执行队列，可在发布管理查看回执')
    await refresh()
  })
}
export function restoreVideo(t: Detail) {
  if (
    !window.confirm(
      '已在小红书检查已发布、审核中和草稿，确认「' +
        t.filename +
        '」未发布？恢复后保留素材和文案，清除排期与自动发布选择，不会立即投稿。'
    )
  )
    return
  return act(async () => {
    await api('restore-video', { id: t.id, confirm: t.id, updated: t.updated })
    await refresh()
    notify('已恢复为草稿，点「编辑草稿」可修改发布方式')
  })
}
export function resolveTask(id: string, state: 'confirmed' | 'cancelled') {
  if (
    !window.confirm(
      state === 'confirmed'
        ? '确认已在平台查到这条投稿？这会记录为人工已核对。'
        : '确认已查过平台的投稿、待审核和草稿，且未发布？此操作只结束本地任务。'
    )
  )
    return
  return act(async () => {
    await api('resolve', { id, state })
    details.value = undefined
    notify('已记录核对结果')
    await refresh()
  })
}
export function reuse(d: Detail) {
  if (uploading.value) return notify('请先等待导入完成')
  if (form.kind !== d.kind) switchKind(d.kind)
  if (
    (form.files.length ||
      form.title ||
      form.summary ||
      form.description ||
      form.tags ||
      form.accounts.length ||
      form.cover ||
      form.time) &&
    !window.confirm('用本任务替换发布助手中未保存的编辑内容？')
  )
    return
  const at = d.dy?.nativeAt || d.scheduled
  const time =
    at > Date.now() || (at && desktop && d.state === 'draft')
      ? new Date(at - new Date(at).getTimezoneOffset() * 60000).toISOString().slice(0, 16)
      : ''
  const settings = emptySettings()
  if (d.pt !== '抖音' && Object.hasOwn(settings, d.pt))
    Object.assign(
      settings[d.pt as keyof typeof settings],
      { category: d.category, statement: d.ai ? 'ai_generated' : 'none' },
      d.channel || {}
    )
  Object.assign(form, emptyForm(d.kind), {
    platform: d.pt as StudioPlatform,
    channels: settings,
    time,
    timing: time ? (d.dy?.nativeAt ? 'native' : 'local') : 'now',
    title: d.title,
    summary: d.summary || '',
    dy: {
      ...emptyDy(),
      ...(d.dy || {}),
      nativeAt: 0,
      statement: d.dy?.statement || (d.ai && d.pt === '抖音' ? 'ai_generated' : 'none'),
    },
    category: d.category,
    replaces: d.state === 'draft' ? d.id : '',
    files: d.video ? [{ ...d.info, id: d.video, title: d.title, name: d.filename }] : d.images || [],
    cover: d.cover || '',
    description: d.description,
    tags: d.tags,
    ai: !!d.ai,
    accounts: [d.account],
  })
  details.value = undefined
  go(4)
}
export function upload(file: File) {
  return new Promise<string>((ok, fail) => {
    const x = new XMLHttpRequest()
    x.open('POST', '/api/media?ext=.' + encodeURIComponent(file.name.split('.').pop()!.toLowerCase()))
    x.setRequestHeader('X-Xiaoy', 'studio')
    x.responseType = 'json'
    x.upload.onprogress = (e) => {
      pct.value = Math.round((e.loaded / file.size) * 100)
    }
    x.onerror = () => fail(Error('本地导入失败，请检查服务'))
    x.onload = () => (x.status === 200 ? ok(x.response.id) : fail(Error(x.response?.error || '本地导入失败')))
    x.send(file)
  })
}
async function videoInfo(file: File): Promise<Partial<Work>> {
  const video = document.createElement('video')
  const url = URL.createObjectURL(file)
  try {
    return await new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ unreadable: true }), 5500)
      video.preload = 'metadata'
      video.onloadedmetadata = () => {
        clearTimeout(timer)
        resolve({
          width: video.videoWidth,
          height: video.videoHeight,
          duration: Number.isFinite(video.duration) ? video.duration : 0,
        })
      }
      video.onerror = () => {
        clearTimeout(timer)
        resolve({ unreadable: true })
      }
      video.src = url
    })
  } finally {
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(url)
  }
}
export async function addFiles(input: FileList | File[], cover: boolean | 'horizontal' = false) {
  if (uploading.value || isBusy.value) return
  if (page.value !== 4 && form.kind !== 'video') switchKind('video')
  const images = form.kind === 'photo' || form.kind === 'article'
  const files = [...input].filter((f) =>
    cover || images ? /\.(jpg|jpeg|webp|png)$/i.test(f.name) : /\.(mp4|mov|webm|mkv|avi|m4v)$/i.test(f.name)
  )
  if (!files.length) return notify(cover || images ? '请选择 JPG、PNG 或 WebP 图片' : '未找到可导入的视频')
  if (!cover && files.length + form.files.length > (images ? 30 : 100))
    return notify(images ? '最多 30 张图片' : '每次最多导入 100 个作品')
  if (page.value !== 4) go(4)
  try {
    let added = 0
    for (const [i, f] of files.entries()) {
      pct.value = 0
      uploading.value = i + 1 + ' / ' + files.length + ' · ' + f.name
      if ((images || cover) && f.size > 20 * 1024 ** 2) throw Error('图片大小请控制在 20 MB 以内')
      const info = cover || images ? {} : await videoInfo(f)
      if (
        !images &&
        !cover &&
        (form.kind === 'panorama' ||
          form.accounts.some((id) => home.accounts.some((a) => a.id === id && a.pt === '抖音'))) &&
        (f.size > 16 * 1024 ** 3 || (info.duration || 0) > 3600)
      )
        throw Error(f.name + ' 超过抖音视频大小或时长限制')
      const id = await upload(f)
      if (cover) {
        if (cover === 'horizontal') form.dy.horizontal = id
        else editingCopy.value.cover = id
        return
      }
      if (!form.files.some((w) => w.id === id)) {
        for (const variant of Object.values(form.copies))
          if (variant && !variant.titles[id])
            variant.titles[id] =
              (!form.files.length && !images && variant.title) || f.name.replace(/\.[^.]+$/, '')
        form.files.push({
          id,
          name: f.name,
          ...info,
          size: f.size,
          title: (!form.files.length && !images && form.title) || f.name.replace(/\.[^.]+$/, ''),
        })
        added++
      }
    }
    notify(
      '已导入 ' + added + (images ? ' 张图片' : ' 个视频') + (added < files.length ? '，重复素材已跳过' : '')
    )
  } catch (e) {
    notify((e as Error).message)
  } finally {
    uploading.value = ''
  }
}
export function fromPicker(event: Event, cover: boolean | 'horizontal' = false) {
  const el = event.target as HTMLInputElement
  if (el.files?.length) addFiles([...el.files], cover)
  el.value = ''
}
