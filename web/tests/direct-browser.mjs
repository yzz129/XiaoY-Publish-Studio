import puppeteer from 'puppeteer-core'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import { channels, creatorUrl } from '../shared/channels.js'
import { publishDirect, submitEditor } from '../server/direct.mjs'
import { ensureEditor } from '../server/direct-fields.mjs'
import sites from '../engine/sites.json' with { type: 'json' }
const engine = readFileSync('engine/publish.cjs', 'utf8')
assert.equal(engine.match(/await data\.submitDirect\(\)/g)?.length, 3)
const browser = await puppeteer.launch({
  executablePath: process.env.XY_CHROME || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
  pipe: true,
})
const img = { path: resolve('public/art/agent-focused.png') }
const img2 = { path: resolve('public/art/agent-thinking.png') }
const names = ['抖音', '小红书', '哔哩哔哩', '快手']
const scope =
  '<fieldset><legend>谁可以看</legend><label><input type="radio" name="scope">公开</label><label><input type="radio" name="scope" checked>仅自己可见</label></fieldset>'
const preview =
  '<input class="files" type="file" multiple accept="image/png" onchange="picked(this)"><div class="image-list"></div>'
const previewScript =
  '<script>function picked(e){for (const f of e.files){const i=document.createElement("img"); i.width=60;i.height=60;i.src=URL.createObjectURL(f);i.dataset.filename=f.name;(e.closest(".cover")||document.querySelector(".article-content")||document.querySelector(".image-list")).append(i)}} </script>'
function fixture(t) {
  const dyn = t.kind === 'photo' && t.pt === '哔哩哔哩',
    article = t.kind === 'article'
  const ks = t.pt === '快手',
    video = t.kind === 'video'
  const label = {
    抖音: { photo: '发布图文', article: '发布文章', panorama: '发布全景视频' },
    快手: { photo: '发布图文' },
    小红书: { photo: '上传图文', article: '写长文' },
  }[t.pt]?.[t.kind]
  const mode = label ? '<div class="active" role="tab" aria-selected="true">' + label + '</div>' : ''
  const body = article
    ? '<div contenteditable="true" class="article-content" data-placeholder="正文"></div><input placeholder="摘要">'
    : ks
      ? '<div contenteditable="true" id="work-description-edit"></div>'
      : '<textarea placeholder="正文"></textarea>'
  const files =
    t.kind === 'panorama'
      ? '<input type="file" accept="video/mp4" onchange="document.querySelector(\'output\').innerText=this.files[0].name+\' 上传完成\'"><output></output>'
      : video
        ? ''
        : preview
  const cover = article
    ? '<div class="cover"><input type="file" accept="image/*" onchange="picked(this)"></div>'
    : ''
  const study =
    t.pt === '哔哩哔哩' && article
      ? '<select aria-label="分区"><option>请选择</option><option>动物圈</option></select><fieldset><legend>稿件类型</legend><label><input type="radio" name="cp">自制</label><label><input type="radio" name="cp">转载</label></fieldset><input placeholder="转载来源">'
      : ''
  const more = t.pt === '小红书' && article ? '<button>一键排版</button><button>下一步</button>' : ''
  return (
    mode +
    (dyn ? '<div class="bili-dyn-publisher">' : '<main>') +
    (dyn || ks ? '' : '<input placeholder="请输入标题">') +
    files +
    body +
    cover +
    study +
    scope +
    '<select aria-label="声明"><option>无</option><option>' +
    channels[t.pt].statements.ai_generated +
    '</option></select>' +
    (t.kind === 'panorama'
      ? '<div class="selectText-demo" onclick="document.querySelector(\'.semi-modal\').hidden=false">请选择自主声明</div><div hidden class="semi-modal">自主声明<label class="semi-radio"><input type="radio"><span class="semi-radio-addon">内容由AI生成</span></label><button class="semi-button-primary" onclick="this.parentElement.hidden=true;document.querySelector(\'.selectText-demo\').innerText=\'内容由AI生成\';document.querySelector(\'[aria-label=声明]\').selectedIndex=1">确认</button></div>'
      : '') +
    more +
    '<button class="submit" onclick="done()">' +
    (dyn ? '发布动态' : t.pt === '哔哩哔哩' ? '立即投稿' : '发布') +
    '</button>' +
    (dyn
      ? '</div><section class="comment-reply"><button>发布</button><textarea placeholder="正文"></textarea></section>'
      : '</main>') +
    '<div role="alert"></div><script>function done(){window.recordPost({body:document.querySelector("textarea,[contenteditable]").value||document.querySelector("[contenteditable]")?.innerText,visible:document.querySelector("[name=scope]").checked,source:document.querySelector("[placeholder=转载来源]")?.value,statement:document.querySelector("[aria-label=声明]").selectedIndex});document.querySelector("[role=alert]").innerText="投稿成功"}</script>' +
    previewScript
  )
}
const posted = []
async function offline(t, html) {
  const p = await browser.newPage()
  await p.setRequestInterception(true)
  await p.setOfflineMode(true)
  await p.exposeFunction('recordPost', (data) => posted.push(data))
  p.on('request', (r) => {
    if (r.url().startsWith('blob:')) return r.continue()
    if (r.resourceType() !== 'document' || ![sites[t.pt].index, creatorUrl(t.pt, t.kind)].includes(r.url()))
      return r.abort()
    return r.respond({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      body:
        r.url() === sites[t.pt].index
          ? '<header class="creator-info user-info userInfo"><span class="nickname">测试猫</span>作品管理 发布笔记</header>'
          : html,
    })
  })
  return p
}
try {
  for (const pt of names) {
    for (const kind of Object.keys(channels[pt].modes)) {
      if (kind === 'video' && pt === '小红书') continue // dedicated XHS suite exercises this path
      const article = kind === 'article'
      const channel = { statement: 'ai_generated', visibility: ['快手', '小红书'].includes(pt) ? '公开' : '' }
      if (pt === '哔哩哔哩' && kind !== 'photo')
        Object.assign(channel, { category: '动物圈', copyright: '转载', source: '原始出处' })
      const t = {
        id: 'test',
        direct: true,
        pt,
        kind,
        description: '双猫日记',
        title: '纸箱',
        tags: '萌宠',
        summary: article ? '摘要内容' : '',
        ...(pt === '抖音' ? { dy: channel } : { channel }),
      }
      const assets = {
        images: ['photo', 'article'].includes(kind) ? [img, img2] : [],
        cover: article ? img : null,
        video: ['video', 'panorama'].includes(kind) ? { path: resolve('package.json') } : null,
      }
      const account = { id: 'test', pt }
      const driver = {
        sessions: new Map([['test', { connected: true }]]),
        db: { changed() {}, setState() {}, matchesProfile: (_, info) => info.nickname === '测试猫' },
        open: async (_, headless) => {
          assert.equal(headless, true)
          return { newPage: () => offline(t, fixture(t)) }
        },
        checkUpload: async () => true,
      }
      const n = posted.length
      const result = await publishDirect(driver, account, t, assets, async (page, submit) => submit())
      assert.equal(result.state, 'submitted', pt + ' ' + kind + ' ' + result.message)
      assert.equal(posted.length, n + 1)
      const item = posted.at(-1)
      if (channel.visibility) assert.equal(item.visible, true)
      if (kind !== 'video') {
        assert.match(item.body, /双猫日记\s+#萌宠/)
        assert.equal(item.statement, 1)
        if (article && pt === '哔哩哔哩') assert.equal(item.source, channel.source)
      }
      console.log('PASS', pt, kind, '直发及单次回执')
    }
  }
  const t = { pt: '抖音', kind: 'photo' }
  const p = await offline(
    t,
    '<button onclick="show()">发布</button><script>let count=0;function show(){count++; document.querySelector("section").innerHTML=\'<div role="dialog">确认发布该作品吗？<button onclick="finish()">确认发布</button></div>\'}function finish(){document.querySelector("section").innerHTML=\'<div role="status">发布成功</div>\'}</script><section></section>'
  )
  const post = async (identity = async () => true) =>
    submitEditor(
      p,
      t,
      () => ensureEditor(p, t),
      identity,
      () => {},
      async () => {}
    )
  await p.goto(creatorUrl(t.pt, t.kind))
  assert.equal((await post(async () => false)).state, 'blocked')
  assert.equal((await post()).state, 'submitted')
  assert.equal(await p.evaluate(() => count), 1)
  await p.reload()
  await p.evaluate(() => {
    document.querySelector('button').onclick = () => count++
  })
  assert.equal((await post()).state, 'review')
  assert.equal(await p.evaluate(() => count), 1)
  await p.evaluate(() => (document.querySelector('section').innerHTML = '<div role="dialog">安全验证</div>'))
  assert.equal((await post()).state, 'blocked')
  await p.evaluate(() => (document.querySelector('section').innerHTML = '<div role="alert">发布成功</div>'))
  assert.equal((await post()).state, 'blocked')
  await p.evaluate(() => (document.querySelector('section').innerHTML = '<button>发布</button>'))
  assert.equal((await post()).state, 'blocked')
  assert.equal(await p.evaluate(() => count), 1)
  console.log('PASS 重复按钮、账号变化、验证码、普通确认框、旧回执与无回执保护')
} finally {
  await browser.close()
}
