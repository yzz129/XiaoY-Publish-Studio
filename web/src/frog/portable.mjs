// Package a self-contained browser edition, independent of the studio's accounts or API.
import { build } from 'vite'
import vue from '@vitejs/plugin-vue'
import { mkdir, writeFile, copyFile } from 'node:fs/promises'
import { resolve } from 'node:path'
const dir = resolve('../奶蛙快跑')
const ranked = process.argv.includes('--ranked')
const config = {
  configFile: false,
  envFile: false,
  define: { 'import.meta.env.VITE_TOWN_RANKS': JSON.stringify(ranked), 'import.meta.env.VITE_FROG_DRAFT': 'undefined' },
  plugins: [vue()],
  publicDir: false,
  base: './',
  build: {
    write: false,
    target: 'es2020',
    assetsInlineLimit: 5000000,
    cssCodeSplit: false,
    rollupOptions: {
      input: 'src/frog-entry.ts',
      output: { inlineDynamicImports: true, format: 'iife', name: 'FrogRunner' },
    },
  },
}
const { output } = await build(config)
const css = output.find((e) => e.fileName.endsWith('.css')).source
const js = output.find((e) => e.type === 'chunk').code
if (output.length !== 2) throw Error('Unexpected external asset in portable game')
await mkdir(ranked ? resolve(dir,'排行榜试玩') : dir, { recursive: true })
await writeFile(
  resolve(dir, ranked ? '排行榜试玩/game.html' : '奶蛙快跑.html'),
  `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>奶蛙快跑 · 奶蛙小镇</title><style>body{margin:0}${css}</style></head><body><div id="app"></div><script>${js.replaceAll('</script', '<\\/script')}</script></body></html>`,
)
if (ranked) process.exit(0)
const root = resolve(dir, '兴趣卡', 'game')
await mkdir(root, { recursive: true })
for (const name of [
  'card.js',
  'sounds.js',
  'shield.js',
  'run.js',
  'world.js',
  'shapes.js',
  'portrait.js',
  'town.webp',
  'city.webp',
  'icon.webp',
  'page.jsx',
  'page.css',
  'gestures.css',
  'swipe-hand.png',
  'swipe-side.png',
  'swipe-up.png',
]) {
  await copyFile('src/frog/' + name, resolve(root, name))
}
await writeFile(
  resolve(root, 'index.js'),
  "export {createGame,attachCard} from './card.js'\nexport {FrogStage} from './page.jsx'\n",
)
