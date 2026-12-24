import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

// A separate write lease covers the whole scheduler lifetime, including crash
// recovery. The OS releases it on exit. No task or browser data goes in here.
export function claimWorkspace(dir) {
  mkdirSync(dir, { recursive: true })
  const lease = new DatabaseSync(join(dir, 'studio-owner.sqlite'))
  try {
    lease.exec('PRAGMA busy_timeout=0; BEGIN IMMEDIATE')
  } catch (e) {
    lease.close()
    if (e.errcode !== 5) throw e
    throw Object.assign(new Error('这份资料正在由另一个工坊使用，请先退出已打开的桌面版或网页版服务。'), {
      status: 400,
    })
  }
  return () => {
    if (lease.isOpen) lease.close()
  }
}
