import puppeteer from 'puppeteer-core'
import { build } from 'esbuild'
import { readFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const dir = '../checks/frog'
mkdirSync(dir, { recursive: true })
const source = (
  await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: `
 import * as THREE from 'three'
 import {createWorld} from './src/frog/world.js'
 import {runner} from './src/frog/run.js'
 const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true})
 renderer.setSize(390,720)
 document.body.appendChild(renderer.domElement)
 const world=createWorld(THREE,renderer)
 world.resize(390,720)
 window.sceneAt=(m)=>{
   const g=runner({seed:7})
   const s=g.s
   g.input('start')
   let next=26
   while(s.dist<m && s.phase==='running'){
     let row=s.items.filter(o=>o.d===next)
     const guide=row.find(o=>o.type==='star'||o.type==='milk')
     if(next-s.dist < s.speed*0.68 && guide && guide.lane!==s.lane)g.input(guide.lane>s.lane?'right':'left')
     if(next-s.dist < s.speed*0.3) {
       const obstacle=row.find(o=>o.lane===guide?.lane && ['high','low'].includes(o.type))
       if(obstacle)g.input(obstacle.type==='low'?'up':'down')
       next=Math.min(...s.items.filter(o=>o.d>next&&['low','high','wall','express'].includes(o.type)).map(o=>o.d))
     }
     g.frame(1/60)
   }
   if(s.phase!=='running')throw Error('Blocked at '+s.dist)
   world.render(s)
   return [m,renderer.info.render.triangles,renderer.info.render.calls,s.stars,s.elevation,s.lift, s.rush]
 }
`,
    },
    write: false,
    bundle: true,
    format: 'iife',
    platform: 'browser',
  })
).outputFiles[0].text
const browser = await puppeteer.launch({
  headless: true,
  executablePath: process.env.XY_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage()
  await page.setViewport({ width: 390, height: 720 })
  const bg = readFileSync('src/frog/city.webp').toString('base64')
  await page.setContent(
    '<style>body{margin:0;background:center top / cover url(data:image/webp;base64,' + bg + ')}</style>',
  )
  await page.addScriptTag({ content: source })
  for (const m of [5, 51, 64, 105, 150, 205, 246, 340, 465, 618, 647, 732, 926]) {
    const data = await page.evaluate((n) => window.sceneAt(n), m)
    console.log(data.join(' '))
    assert.ok(data[2] < 22)
    await page.screenshot({ path: dir + '/town-' + m + '.png' })
  }
} finally {
  await browser.close()
}
