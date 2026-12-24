import { build } from 'esbuild'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { resolve, basename } from 'node:path'
const src = resolve('vendor/matrixmedia/src'),
  out = resolve('engine')
await mkdir(out, { recursive: true })
await build({
  entryPoints: [src + '/renderer/utils/configUrl.js'],
  outfile: out + '/config.mjs',
  format: 'esm',
  platform: 'node',
  bundle: true,
})
const { default: sites } = await import('./engine/config.mjs')
await writeFile(
  out + '/sites.json',
  JSON.stringify(
    Object.fromEntries(
      Object.entries(sites).map(([pt, { index, upload, listIndex }]) => [pt, { index, upload, listIndex }])
    )
  )
)
await build({
  stdin: {
    contents:
      'export {validateDyNativeScheduleAt} from "./main/services/upLoad/dyNativeSchedule.js";export {buildVideoLinkOption} from "./shared/videoLink.js"',
    resolveDir: src,
  },
  outfile: out + '/rules.mjs',
  platform: 'node',
  format: 'esm',
  bundle: true,
  drop: ['console'],
})
const adapt = (s, from, to) => {
  if (!(typeof from === 'string' ? s.includes(from) : from.test(s)))
    throw Error('MatrixMedia 适配接口已变化 ' + String(from).slice(0, 80))
  return s.replace(from, to)
}
// Build only the four platform handlers. No Electron runtime, IPC, bundled browser or desktop server.
await build({
  stdin: {
    contents: ['dy', 'blbl', 'xhs', 'ks']
      .map((code) => 'export {default as ' + code + '} from "./main/services/upLoad/' + code + '.js"')
      .join('\n'),
    resolveDir: src,
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node24',
  outfile: out + '/publish.cjs',
  drop: ['console'],
  plugins: [
    {
      name: 'browser-port',
      setup(b) {
        b.onLoad({ filter: /[\\/](dy|blbl|xhs|ks|coverCompat|failureScreenshot)\.js$/ }, async ({ path }) => {
          let s = (await readFile(path, 'utf8')).replace(/\r/g, '')
          const file = basename(path)
          if (file === 'dy.js') {
            s = adapt(
              s,
              'await clickDyPublish(page, isDraftMode);',
              [
                'if(data.submitDirect){',
                '  await data.submitDirect();',
                '  if(!nativeSchedule)return;',
                '}',
                'await clickDyPublish(page, isDraftMode);',
              ].join('\n')
            )
            s = adapt(
              s,
              'export default async function (page, data, window, event) {',
              [
                'import {reserveNativeScheduleTask,finishNativeScheduleTask} from "../nativeScheduleGuard.js";',
                'export default async function(page,data,window,event){',
                ' const reservation=reserveNativeScheduleTask(data,data.scheduleDirectory);',
                ' if(!reservation.ok)throw Error("请先核对已有排期");',
                ' try{return await sendDy(page,data,window,event)}finally{finishNativeScheduleTask(data)}',
                '}',
                'async function sendDy(page,data,window,event){',
              ].join('\n')
            )
            s = adapt(
              s,
              /\/\/ 「保存权限」区域[\s\S]+?if \(!saved\) throw new Error\("未找到保存权限-不允许"\);/,
              'await data.applyPermissions(page);'
            )
            s = adapt(
              s,
              'await prepareDyNativeSchedule(page, data.nativeScheduleAt);',
              'if(!data.nativeScheduleAt)throw Error("缺少排期");'
            )
            s = adapt(
              s,
              'await verifyDyDescriptionBeforePublish(page, text, data);',
              [
                'await verifyDyDescriptionBeforePublish(page,text,data);',
                'await data.applyPermissions(page,true);',
                'if(data.manualFinish){event.reply("puppeteerFile-done",{manual:"dy"});return;}',
                'if(nativeSchedule) await prepareDyNativeSchedule(page,data.nativeScheduleAt);',
              ].join('\n')
            )

            s = s.replace(/^import .* from "(electron|puppeteer-in-electron)";\n/gm, '')
            s = adapt(
              s,
              /const probe = new BrowserWindow\([\s\S]*?const listPage = await pie\.getPage\(page\.browser\(\), probe\);/,
              'const listPage=await page.browser().newPage(); try {'
            )
            s = adapt(s, '() => probe.loadURL(', '() => listPage.goto(')
            s = adapt(s, 'if (!probe.isDestroyed()) probe.destroy();', 'await listPage.close();')
          }
          if (file === 'coverCompat.js')
            s = adapt(
              s,
              /function loadNativeImage\(\) \{[\s\S]*?\n\}/,
              'function loadNativeImage(){return null}'
            )
          if (file === 'failureScreenshot.js')
            s = adapt(
              s,
              /export function getFailScreenshotDir\(\) \{[\s\S]*?\n\}/,
              'export function getFailScreenshotDir(){return require("path").join(__dirname,"../../web-data/failures")}'
            )
          // Stage only. Never enter the legacy coordinate / second-click publisher.
          // Browser-side submission and receipt checks live in server/xhs.mjs.
          if (file === 'xhs.js')
            s = adapt(
              s,
              /await selectXhsCollection\(page, data\);[\s\S]*?\n  \} catch \(err\) \{\n    \/\/ 失败瞬间截图留证/,
              'await selectXhsCollection(page,data); event.reply("puppeteerFile-done",{manual:"xhs"});return;\n  } catch (err) {\n    // 失败瞬间截图留证'
            )
          if (file === 'ks.js') {
            s = adapt(
              s,
              /  try \{\n    await page.click\("\.ant-checkbox-group>label:nth-of-type\(2\)"[\s\S]+?\n  \} catch \(e\) \{[\s\S]+?\n  \}/,
              ''
            )
            s = adapt(
              s,
              'await attachKsProductLink(page, link);\n      productAttachmentPending = false;\n    }',
              'await attachKsProductLink(page, link);\n      productAttachmentPending = false;\n    }\n    if(data.manualFinish){event.reply("puppeteerFile-done",{manual:"ks"});return;}\n    if(data.submitDirect){await data.submitDirect();return;}'
            )
          }
          if (file === 'blbl.js') {
            s = adapt(
              s,
              'await selectBlblCreativeStatement(page, data);',
              'if(!await data.checkCopyright(page))data.manualFinish=true;await selectBlblCreativeStatement(page, data);'
            )
            s = adapt(
              s,
              'const urlBefore = readPageUrl(page);',
              'if(!data.manualFinish&&!await data.verifySubmission(page))data.manualFinish=true;const urlBefore = readPageUrl(page);'
            )
            s = adapt(
              s,
              /if \(!trigger\) \{\n\s*console.warn\("未找到哔哩哔哩创作声明选择器，跳过"\);\n\s*return;/,
              'if (!trigger) {throw Error("请核对创作声明");'
            )
            s = adapt(s, 'if (!picked) {', 'if (!picked) {throw Error("未选择声明");')
            s = adapt(s, 'console.warn("哔哩哔哩创作声明选择未完成:", e?.message || e);', 'throw e;')
            // Never assume a Bilibili category. Match the requested creator category exactly or stop.
            s = adapt(
              s,
              'const selector = ".video-human-type .select-container";',
              'if(data.category){const selector = ".video-human-type .select-container";'
            )
            s = adapt(
              s,
              /const input2 = await page\.\$\('\.human-type-list div\[title="影视"\]'\);\n\s*await input2\.click\(\);/,
              'const chosen=await page.evaluate(name=>{const els=Array.from(document.querySelectorAll(".human-type-list div[title]")).filter(e=>e.getClientRects().length&&e.title===name);if(els.length!==1)return false;els[0].click();return true},data.category);if(!chosen)data.manualFinish=true}'
            )
            s = adapt(s, 'console.error("文件上传失败:", err);', 'throw err;')
            s = adapt(
              s,
              'console.warn("哔哩哔哩视频上传未完成，跳过后续步骤:", e?.message || e);',
              'throw e;'
            )
            s = adapt(
              s,
              'const urlBefore = readPageUrl(page);',
              'if(data.manualFinish){event.reply("puppeteerFile-done",{manual:"blbl"});return;} if(data.submitDirect){await data.submitDirect();return;} const urlBefore = readPageUrl(page);'
            )
            s = adapt(s, 'clickCount: 2, delay: 200', 'clickCount: 1, delay: 200')
            s = s.replace(/console\.error\("❌ 输入(文件|标题|标签|类型|简介)失败", (err|e)\);/g, 'throw $2;')
          }
          return { contents: s, loader: 'js' }
        })
      },
    },
  ],
})
const bundle = await readFile(out + '/publish.cjs', 'utf8')
if (/node_modules[\/]electron|require\(["']electron["']\)|puppeteer-in-electron/.test(bundle))
  throw Error('检测到桌面端依赖')
console.log('Browser engine built')
