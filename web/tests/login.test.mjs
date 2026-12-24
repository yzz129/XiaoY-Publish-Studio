import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdirSync, mkdtempSync } from 'node:fs'
import { resolve } from 'node:path'
import { isSelfRoute, readSelf, cleanName } from '../server/profile.mjs'
import { serve } from '../server/index.mjs'

test('本人资料仅接受指定平台的个人接口，不采集其他账号页面和登录页', () => {
  for (const [pt, href] of [
    ['小红书', 'https://creator.xiaohongshu.com/api/galaxy/creator/home/personal_info'],
    ['哔哩哔哩', 'https://api.bilibili.com/x/web-interface/nav'],
    ['快手', 'https://cp.kuaishou.com/rest/cp/creator/user/info'],
    ['抖音', 'https://creator.douyin.com/aweme/v1/creator/user/info/'],
  ]) {
    assert.equal(isSelfRoute(pt, href), true)
    assert.equal(isSelfRoute(pt, href + '?user_id=64'), false)
    assert.equal(!!isSelfRoute(pt, href.replace('.com/', '.com.invalid/')), false)
    assert.equal(!!isSelfRoute(pt, new URL('/login', href).href), false)
  }
  assert.deepEqual(
    readSelf('哔哩哔哩', {
      code: 0,
      data: { mid: 900021, isLogin: true, face: '//example.test/a.png', uname: '云朵', ignored: 'unused' },
    }),
    { nickname: '云朵', url: 'https://example.test/a.png', reference: '900021' }
  )
  assert.equal(readSelf('哔哩哔哩', { data: { isLogin: false, mid: 900021, uname: '匿名' } }), null)
  assert.equal(
    readSelf('抖音', {
      user: { nickname: '玩玩', uid: '102', avatar_thumb: { url_list: ['https://example.test/a.webp'] } },
    }).url,
    'https://example.test/a.webp'
  )
  assert.equal(cleanName('扫码登录'), '')
  assert.equal(cleanName('18800000000'), '')
})
test('昵称与备注分开保存，同名不会覆盖，账号重复绑定及切换时拦截并保留原资料', async (t) => {
  mkdirSync('../checks', { recursive: true })
  const dir = mkdtempSync(resolve('../checks/profile-'))
  const srv = await serve({ dir, port: 0 })
  t.after(() => srv.close())
  const db = srv.db
  const [a, b, c] = ['抖音-1', '抖音-2', '抖音-3'].map((name) => db.saveAccount({ pt: '抖音', name }))
  const png = readFileSync('./public/art/ks.png')
  assert.equal(db.syncProfile(a.id, { nickname: '云朵', avatar: png, reference: '10101' }), '')
  assert.equal(db.syncProfile(b.id, { nickname: '云朵', avatar: png, reference: '10202' }), '')
  assert.equal(db.account(b.id).name, '云朵 · 2')
  assert.match(db.syncProfile(c.id, { nickname: '云朵', reference: '10101' }), /已经绑定/)
  assert.equal(db.account(c.id).ready, 0)
  assert.equal(db.syncProfile(c.id, { nickname: '已识别用户', reference: '12556', avatar: png }, false), '')
  assert.equal(db.account(c.id).ready, 0)
  assert.equal(db.account(c.id).name, '已识别用户')
  assert.equal(db.account(a.id).name, '云朵')
  db.saveAccount({ id: a.id, name: '保留的备注' })
  db.syncProfile(a.id, { nickname: '平台新昵称', reference: '10101' })
  const base = 'http://127.0.0.1:' + srv.port + '/api/'
  const dto = await (await fetch(base + 'home')).json()
  const info = dto.accounts[0]
  assert.equal(info.nickname, '平台新昵称')
  assert.equal(info.name, '保留的备注')
  assert.ok(info.avatarAt)
  assert.equal(info.reference, undefined)
  assert.equal(info.avatar, undefined)
  const img = await fetch(base + 'avatar?id=' + a.id)
  assert.equal(img.headers.get('cache-control'), 'no-store')
  assert.equal(img.headers.get('content-type'), 'image/png')
  assert.deepEqual(Buffer.from(await img.arrayBuffer()), png)
  assert.equal(
    (await fetch(base + 'avatar?id=' + b.id, { headers: { origin: 'https://example.test' } })).status,
    403
  )
  assert.equal((await fetch(base + 'avatar?id=missing')).status, 404)
  assert.match(db.syncProfile(a.id, { nickname: '其他账号', reference: '20202' }), /之前绑定/)
  assert.equal(db.account(a.id).ready, 0)
  assert.equal(db.home().accounts[0].nickname, '平台新昵称')
})
