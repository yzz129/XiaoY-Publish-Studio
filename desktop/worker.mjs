import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import puppeteer from './puppeteer.cjs'
import { serve } from './server/index.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const executable = join(here, 'browser', 'chrome.exe')

// Keep the editor's localStorage origin stable between runs. The session credential
// is new for every launch, supplied through the private browser pipe, never in a URL.
export async function startDesktop(dir) {
  if (!existsSync(join(here, 'dist/index.html')))
    throw Object.assign(Error('工坊界面文件不完整，请重新解压。'), { status: 400 })
  const desktop = { executable, secret: randomUUID() }
  const file = join(dir, 'desktop-ui-port')
  let port = 0
  try {
    const n = Number(readFileSync(file, 'utf8'))
    if (Number.isInteger(n) && n >= 1024 && n <= 65535 && n !== 7818) port = n
  } catch {}
  let app
  try {
    app = await serve({ port, dir, desktop })
  } catch (e) {
    if (!port || e.code !== 'EADDRINUSE') throw e
    app = await serve({ port: 0, dir, desktop })
  }
  const origin = 'http://127.0.0.1:' + app.port
  try {
    if (port !== app.port) writeFileSync(file, String(app.port))
    return { ...app, origin, executable, secret: desktop.secret }
  } catch (e) {
    app.close()
    throw e
  }
}

export async function openWindow(app, dir, headless = false) {
  const launch = app.origin + '/launch'
  const browser = await puppeteer.launch({
    executablePath: app.executable,
    pipe: true,
    ignoreDefaultArgs: true,
    headless,
    defaultViewport: null,
    timeout: 20000,
    args: [
      '--app=' + launch,
      '--user-data-dir=' + join(dir, 'desktop-ui'),
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-sync',
      '--disable-extensions',
      '--disable-session-crashed-bubble',
      '--window-size=1440,960',
      ...(headless ? ['--headless=new', '--mute-audio'] : []),
    ],
  })
  try {
    const target = await browser.waitForTarget((t) => t.type() === 'page' && t.url() === launch, {
      timeout: 12000,
    })
    const page = await target.page()
    await browser.setCookie({
      name: 'xy_session',
      value: app.secret,
      domain: '127.0.0.1',
      path: '/',
      httpOnly: true,
      sameSite: 'Strict',
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    await page.goto(app.origin + '/desktop', { waitUntil: 'domcontentloaded', timeout: 15000 })
    await page.waitForFunction(
      () =>
        document.querySelectorAll('.mast nav button').length === 6 &&
        document.querySelector('footer button')?.textContent.includes('本地服务已连接'),
      { timeout: 12000 }
    )
    return { browser, page, errors }
  } catch (e) {
    await browser.close().catch(() => {})
    throw e
  }
}

async function checkViews(win, output) {
  const { page, errors, browser } = win
  if (browser.process().spawnfile !== executable || (await browser.pages()).length !== 1)
    throw Error('Expected one private app window')
  if ((await page.title()) !== '小Y发布工坊') throw Error('Window title')
  await page.setViewport({ width: 1440, height: 900 })
  const views = ['home', 'tasks', 'accounts', 'stats', 'compose', 'frog']
  for (const [index, route] of views.entries()) {
    await page.evaluate((i) => document.querySelectorAll('.mast nav button')[i].click(), index)
    await page.waitForFunction(
      (r) => location.hash === '#' + r && document.querySelector('main')?.innerText.trim().length > 5,
      { timeout: 6000 },
      route
    )
    await page.evaluate(() => document.fonts.ready)
    await delay(200)
    await page.screenshot({ path: join(output, 'desktop-' + route + '.png') })
  }
  await page.click('.mast .add')
  await page.waitForSelector('[role=dialog] .pickgrid', { visible: true })
  await page.click('[role=dialog] .close')
  await page.waitForSelector('[role=dialog]', { hidden: true })
  if (errors.length) throw Error(errors.join('\n'))
}

async function main() {
  const test = process.argv[2] === '--self-test'
  const output = process.env.XIAOY_SMOKE
  if (test && !output) throw Error('Missing self-test output folder')
  const dir = test ? mkdtempSync(join(tmpdir(), 'XiaoY-App-')) : resolve(here, '../web-data')
  let app, win
  try {
    app = await startDesktop(dir)
    if (test) {
      mkdirSync(output, { recursive: true })
      app.browsers.open = async () => {
        throw Error('Offline validation')
      }
      for (const [pt, name] of [
        ['抖音', '云朵画室'],
        ['小红书', '云朵手帐'],
        ['哔哩哔哩', '云朵放映室'],
        ['快手', '小云朵日常'],
      ]) {
        const a = app.db.saveAccount({ pt, name })
        app.db.snapshot(a.id, { fans: 128, likes: 1346, comments: 19, favorites: 56 })
      }
    }
    win = await openWindow(app, dir, test)
    if (test) {
      await checkViews(win, output)
      writeFileSync(
        join(output, 'passed.txt'),
        'PASS Windows launcher | private Chromium app | six shared web views | account dialog | no runtime errors'
      )
    } else {
      if (win.page.isClosed() || !win.browser.connected) return
      app.activate()
      await Promise.race([once(win.page, 'close'), once(win.browser, 'disconnected')])
    }
  } finally {
    if (win?.browser.connected) await win.browser.close().catch(() => {})
    if (app) {
      try {
        if (win && !test) await app.drain()
      } finally {
        app.close()
      }
    }
    if (test && dir.startsWith(join(tmpdir(), 'XiaoY-App-')))
      rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
  }
}

if (import.meta.main)
  main().catch((error) => {
    if (process.argv[2] === '--self-test') console.error(error)
    console.error(
      'XIAOY:' +
        (error.status === 400
          ? error.message
          : '未能打开工坊窗口。请检查程序和数据目录，并确认内置浏览器可用。')
    )
    process.exitCode = 1
  })
