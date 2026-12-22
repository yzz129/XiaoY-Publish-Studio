// User-invoked web shortcut. The Node process owns the loopback service.
import { spawn } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'

const address = (port) => 'http://127.0.0.1:' + port + '/'
async function ready(port) {
  try {
    const r = await fetch(address(port) + 'api/health', {
      redirect: 'error',
      signal: AbortSignal.timeout(1500),
    })
    return r.ok && (await r.json()).service === 'xiaoy-web'
  } catch {
    return false
  }
}

export async function ensureStudio({ port = 7818, dir } = {}) {
  if (port && (await ready(port))) return { url: address(port) }
  let service
  try {
    const { serve } = await import('./server/index.mjs')
    service = await serve({ port, dir })
    port = service.port
  } catch (e) {
    if (e.code !== 'EADDRINUSE') throw e
    await sleep(500)
  }
  if (!(await ready(port))) {
    service?.close()
    throw Error('本机网页服务未就绪，请检查端口 ' + port)
  }
  return { service, url: address(port) }
}

async function open() {
  const { service, url } = await ensureStudio()
  if (service) {
    console.log('小Y发布工坊网页服务已启动', url)
    console.log('关闭此窗口会停止本地排期，请先检查发布队列。')
  }
  if (process.argv.includes('--check')) {
    console.log('小Y发布工坊网页服务可用', url)
    return
  }
  spawn('explorer.exe', [url], { stdio: 'ignore' }).unref()
}

if (import.meta.main) {
  open().catch(async (e) => {
    console.error(e.message)
    await sleep(12000)
    process.exitCode = 1
  })
}
