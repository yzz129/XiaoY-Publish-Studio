import puppeteer from 'puppeteer-core'
import { build } from 'esbuild'
import { readFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const sdk = process.argv.includes('--sdk')
const dir = '../checks/frog'
mkdirSync(dir, { recursive: true })
const source = (
  await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: `
 ${sdk ? `
 import {createScopedThreejs} from '@open-dy/threejs'
 const el = document.createElement('canvas')
 document.body.appendChild(el)
 const api={getSystemInfoSync:()=>({pixelRatio:1,windowWidth:390,windowHeight:650})}
 const node={getContext:k=>el.getContext(k,{alpha:true,antialias:true,preserveDrawingBuffer:true}),
   get width(){return el.width}, set width(v){el.width=v},get height(){return el.height}, set height(v){el.height=v},
   createImage:()=>new Image(),requestAnimationFrame:f=>requestAnimationFrame(f),cancelAnimationFrame:n=>cancelAnimationFrame(n)}
 const THREE=createScopedThreejs(node,{api,displaySize:{width:390,height:650}})
 ` : "import * as THREE from 'three'"}
 import {createWorld} from './src/frog/world.js'
 import {runner} from './src/frog/run.js'
 const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true})
 renderer.setSize(390,650)
 if (renderer.domElement instanceof Element && !renderer.domElement.isConnected) document.body.appendChild(renderer.domElement)
 const world=createWorld(THREE,renderer)
 world.resize(390,650)
 window.sceneAt=(m,pose)=>{
   const g=runner({seed:288})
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
   if (pose.natural && (s.board <= 0 || s.items.filter(o=>o.type==="high"&&o.d>586&&o.d<595).length!==3)) throw Error("Missing board or gates")
   if (pose.crash) { for(let i=0;i<21;i++)g.frame(1/60); if(!s.boardPop||s.board) throw Error("Missing shield break") }
   if (!pose.natural && !pose.crash) Object.assign(s,{board:4, boardPop:0, jet:0, lift:0, turn:0, rush:0, lane:0, x:0, y:0, slide:0},pose)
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
  const errors = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text().slice(-800))
  })
  await page.setViewport({ width: 390, height: 650 })
  const bg = readFileSync('src/frog/city.webp').toString('base64')
  await page.setContent(
    '<style>body{margin:0;background:center top / cover url(data:image/webp;base64,' + bg + ')}</style>',
  )
  await page.addScriptTag({ content: source })
  for (const [key, pose] of Object.entries({
    protected: { natural: true },
    unprotected: { board: 0 },
    leap: { y: 1.2, x: 1, lane: 1, vy: 4 },
    roll: { slide: 0.36, x: -1, lane: -1 },
    popped: { crash: true },
    expiring: { board: 0.11 },
    giant: { turn: 1, rush: 1 },
  })) {
    const data = await page.evaluate((opts) => window.sceneAt(586, opts), pose)
    console.log(key, data.join(' '))
    assert.ok(data[2] < 22)
    await page.screenshot({ path: dir + (sdk ? '/sdk-shield-' : '/shield-') + key + '.png' })
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
