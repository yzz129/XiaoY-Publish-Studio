import { build } from '../web/node_modules/esbuild/lib/main.js'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'
import {
  cpSync,
  copyFileSync,
  existsSync,
  readdirSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs'
const src = dirname(fileURLToPath(import.meta.url))
const web = join(src, '../web')
const out = resolve(process.env.XIAOY_STAGE || join(src, 'out'), 'desktop-runtime')
const cp = (from, to) => {
  mkdirSync(dirname(to), { recursive: true })
  copyFileSync(from, to)
}
if (Number(process.versions.node.split('.')[0]) < 24) throw Error('Build with Node.js 24 or later')
cp(join(src, 'worker.mjs'), join(out, 'worker.mjs'))
const site = join(web, 'dist')
if (!existsSync(join(site, 'index.html'))) throw Error('Build the shared web UI first')
cpSync(site, join(out, 'dist'), { recursive: true })
for (const name of ['publish.cjs', 'rules.mjs', 'sites.json'])
  cp(join(web, 'engine', name), join(out, 'engine', name))
for (const name of ['publish.js', 'channels.js']) cp(join(web, 'shared', name), join(out, 'shared', name))
for (const name of [
  'index',
  'store',
  'workspace',
  'browser',
  'profile',
  'xhs',
  'works',
  'works-page',
  'stats',
  'douyin',
  'channels',
  'login',
  'options',
  'direct',
  'direct-fields',
]) {
  const to = join(out, 'server', name + '.mjs')
  cp(join(web, 'server', name + '.mjs'), to)
  if (name === 'browser') {
    const source = readFileSync(to, 'utf8')
    if (!source.includes("import('puppeteer-core')")) throw Error('Browser interface changed')
    writeFileSync(to, source.replace("import('puppeteer-core')", "import('../puppeteer.cjs')"))
  }
}
writeFileSync(join(out, 'package.json'), JSON.stringify({ private: true, type: 'module' }))
cp(process.execPath, join(out, 'node.exe'))
cp(join(dirname(process.execPath), 'LICENSE'), join(out, 'notices/node.txt'))
cp(join(web, 'vendor/matrixmedia/LICENSE'), join(out, 'notices/matrixmedia.txt'))
cp(join(src, 'LICENSE-Chromium.txt'), join(out, 'notices/Chromium.txt'))
for (const name of ['ungoogled-chromium', 'ungoogled-chromium-windows'])
  cp(join(src, 'LICENSE-' + name + '.txt'), join(out, 'notices/' + name + '.txt'))
cp(join(src, 'NOTICE.txt'), join(out, 'notices/NOTICE.txt'))
const bundle = await build({
  stdin: { contents: "module.exports = require('puppeteer-core').default", resolveDir: web },
  absWorkingDir: web,
  platform: 'node',
  format: 'cjs',
  bundle: true,
  target: 'node24',
  metafile: true,
  legalComments: 'eof',
  outfile: join(out, 'puppeteer.cjs'),
})
const deps = new Set([
  'vue',
  '@vue/shared',
  '@vue/runtime-dom',
  '@vue/runtime-core',
  '@vue/reactivity',
  'lucide-vue-next',
  'three',
])
for (const path of Object.keys(bundle.metafile.inputs)) {
  const pieces = path.split('node_modules/').pop().split('/')
  if (!path.includes('node_modules/')) continue
  const mod = pieces.slice(0, pieces[0].startsWith('@') ? 2 : 1).join('/')
  deps.add(mod)
}
for (const mod of deps) {
  const base = join(web, 'node_modules', mod)
  if (!existsSync(join(base, 'package.json'))) continue
  const manifest = JSON.parse(readFileSync(join(base, 'package.json'), 'utf8'))
  const license = readdirSync(base).find((n) => /^(license|licence|copying)(\..*)?$/i.test(n))
  let terms = license ? readFileSync(join(base, license), 'utf8') : ''
  if (!terms && manifest.license === 'Apache-2.0')
    terms = readFileSync(join(web, 'node_modules/playwright-core/LICENSE'), 'utf8')
  if (!terms && mod === 'degenerator') {
    const readme = readFileSync(join(base, 'README.md'), 'utf8')
    terms = readme.slice(readme.indexOf('(The MIT License)')).replaceAll('&lt;', '<').replaceAll('&gt;', '>')
  }
  if (terms.trim().length < 100) throw Error('Missing license text for ' + mod)
  writeFileSync(
    join(out, 'notices', mod.replaceAll('/', '-') + '.txt'),
    [mod, manifest.version, manifest.license, terms].join('\n')
  )
}
const cache = join(process.env.LOCALAPPDATA, 'ms-playwright')
const runtime =
  process.env.XIAOY_BROWSER_SOURCE ||
  join(
    cache,
    readdirSync(cache)
      .filter((n) => /^chromium-\d+$/.test(n))
      .sort((a, b) => Number(b.slice(9)) - Number(a.slice(9)))[0] || 'missing',
    'chrome-win64'
  )
if (
  !existsSync(join(runtime, 'chrome.exe')) ||
  !existsSync(join(runtime, 'chrome.dll')) ||
  !existsSync(join(runtime, 'locales/zh-CN.pak'))
)
  throw Error('Missing compatible Chromium runtime')
if (readdirSync(runtime).some((n) => /^(default|user data|local state|profile \d+)$/i.test(n)))
  throw Error('Browser source must not contain a user profile')
if (!process.argv.includes('--reuse-browser') || !existsSync(join(out, 'browser/chrome.exe')))
  cpSync(runtime, join(out, 'browser'), { recursive: true })
console.log('Desktop worker and private browser ready:', out)
