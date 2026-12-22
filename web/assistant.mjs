import { openAsBlob } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { basename, extname, resolve, dirname } from 'node:path'
export async function run(args, port = 7818) {
  const [cmd = 'status', arg, flag, confirm] = args
  const base = 'http://127.0.0.1:' + Number(port) + '/api/'
  const call = async (route, data) => {
    const binary = data instanceof Blob
    const res = await fetch(base + route, {
      method: data === undefined ? 'GET' : 'POST',
      redirect: 'error',
      headers: {
        'X-Xiaoy': 'studio',
        'Content-Type': binary ? 'application/octet-stream' : 'application/json',
      },
      body: binary ? data : JSON.stringify(data),
    })
    const body = await res.json()
    if (!res.ok) throw Error(body.error || '服务错误')
    return body
  }
  if (cmd === 'status') return call('home')
  if (cmd === 'stats') return call('stats')
  if (cmd === 'list') return call('tasks?' + new URLSearchParams({ state: arg || '', page: flag || '1' }))
  if (cmd === 'show' && arg) return call('task?id=' + encodeURIComponent(arg))
  if (cmd === 'cancel' && arg) return call('cancel', { id: arg })
  if (cmd === 'prepare' && arg) {
    const plan = JSON.parse((await readFile(arg, 'utf8')).replace(/^\uFEFF/, ''))
    const kind = plan.kind || 'video'
    const source = plan.files || (plan.file ? [plan.file] : [])
    const clips = ['video', 'panorama'].includes(kind)
    const accounts = plan.accounts
    const home = await call('home')
    if (
      !Array.isArray(accounts) ||
      !accounts.length ||
      accounts.some((id) => !home.accounts.some((a) => a.id === id))
    )
      throw Error('请先用 status 确认目标账号编号')
    if (
      !Array.isArray(source) ||
      (kind !== 'article' && !source.length) ||
      (clips ? source.length * accounts.length > 100 : source.length > 30)
    )
      throw Error('任务数应为 1 到 100')
    const scheduled = plan.publishAt ? Date.parse(plan.publishAt) : (plan.scheduled ?? 0)
    if (!Number.isSafeInteger(scheduled) || (scheduled && scheduled <= Date.now()))
      throw Error('请指定未来的发布时间')
    const upload = async (file) => {
      if (typeof file !== 'string' || !file) throw Error('请填写本地素材路径')
      const body = await openAsBlob(resolve(dirname(arg), file))
      return (await call('media?ext=' + encodeURIComponent(extname(file).toLowerCase()), body)).id
    }
    const files = []
    for (const f of source) {
      const path = typeof f === 'string' ? f : f.path
      const id = await upload(path)
      files.push({ id, name: basename(path), title: f.title || plan.title || basename(path, extname(path)) })
    }
    const cover = plan.cover ? await upload(plan.cover) : ''
    const copies = {}
    for (const [pt, entry] of Object.entries(plan.copies || {})) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw Error('请核对平台文案')
      const copy = { ...entry }
      if (copy.cover) copy.cover = await upload(copy.cover)
      if (Array.isArray(copy.tags)) copy.tags = copy.tags.join(' ')
      if (Array.isArray(copy.titles)) {
        if (copy.titles.length !== files.length) throw Error(pt + '标题数与素材数量不一致')
        copy.titles = Object.fromEntries(files.map((f, i) => [f.id, copy.titles[i]]))
      }
      copies[pt] = copy
    }
    const dy = { ...plan.dy }
    if (plan.horizontalCover) dy.horizontal = await upload(plan.horizontalCover)
    if (plan.douyinAt) {
      dy.nativeAt = Date.parse(plan.douyinAt)
      if (!Number.isSafeInteger(dy.nativeAt) || dy.nativeAt <= Date.now()) throw Error('抖音定时时间无效')
    }
    const result = await call('draft', {
      channels: plan.channels,
      copies,
      kind,
      title: plan.title,
      summary: plan.summary,
      dy,
      accounts,
      files,
      cover,
      scheduled,
      category: plan.category,
      ai: plan.ai === true,
      tags: Array.isArray(plan.tags) ? plan.tags.join(' ') : plan.tags,
      description: plan.description,
    })
    return { state: 'draft', ...result }
  }
  if ((cmd === 'check' || cmd === 'submit') && arg) {
    const ids = arg.split(',')
    if (cmd === 'check') return call('check', { ids })
    if (flag !== '--confirm' || confirm !== arg) throw Error('请先核对任务并明确确认对应编号')
    await call('check', { ids })
    return call('approve', { ids, confirm })
  }
  throw Error(
    '可用命令 status | list [状态] [页码] | stats | show 编号 | prepare 计划.json | check 编号 | submit 编号 --confirm 编号 | cancel 编号'
  )
}
if (import.meta.main) {
  try {
    console.log(JSON.stringify(await run(process.argv.slice(2)), null, 2))
  } catch (e) {
    console.error(e.message === 'fetch failed' ? '请先启动小Y发布工坊网页版' : e.message)
    process.exitCode = 1
  }
}
