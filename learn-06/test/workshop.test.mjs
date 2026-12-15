import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from '../server.mjs'
import { makeBot } from '../bot.mjs'
import { openStore } from '../store.mjs'
import workshop from '../web/workflow.js'

const claim = { action: 'claim', id: 1, version: 0 }
const submit = { action: 'submit', id: 1, version: 1, body: '仅在工作台展示的原稿' }
const demo = () => makeBot({}, () => assert.fail('模拟模式不得发出外部请求'))
const botUrl = 'https://open.feishu.cn/open-apis/bot/v2/hook/test-placeholder'
const wecomUrl = 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=test-placeholder'
function memory(t, bot = demo()) {
  const store = openStore(':memory:', bot)
  t.after(() => store.close())
  return store
}

test('两人同时认领只允许一个人成功，不能替别人交稿或自验', async (t) => {
  const s = memory(t)
  const race = await Promise.allSettled([s.change(1, claim), s.change(2, claim)])
  assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1)
  const owner = s.snapshot(0).tasks[0].owner
  await assert.rejects(s.change(3 - owner, submit), /认领人/)
  await s.change(owner, submit)
  await assert.rejects(s.change(owner, { id: 1, version: 2, action: 'approve' }), /负责人/)
  await assert.rejects(s.change(0, { id: 1, version: 2, action: 'approve', checked: [true] }), /逐项/)
  await assert.rejects(s.change(0, { id: 1, version: 2, action: 'return', note: '   ' }), /填写/)
  const state = s.snapshot(0)
  assert.equal(state.events.length, 2)
  assert.equal(state.events[0].delivery, 'preview')
  assert.doesNotMatch(state.events[0].message, /原稿/)
  assert.doesNotMatch(workshop.handbook(state.tasks), /原稿/)
})

test('退回保留正文，过期验收不能覆盖修订，重启后凭据与成果保留', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'night-class-'))
  const file = join(dir, 'class.sqlite')
  let s = openStore(file, demo())
  t.after(() => {
    s.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const code = s.credentials()[1].code
  await s.change(1, claim)
  await s.change(1, submit)
  await s.change(0, { action: 'return', id: 1, version: 2, note: '请补充地址' })
  assert.equal(s.snapshot(1).tasks[0].body, submit.body)
  await s.change(1, { ...submit, version: 3, body: '修订版 · 302 室' })
  const approve = { action: 'approve', id: 1, version: 2, checked: [true, true, true] }
  await assert.rejects(s.change(0, approve), /变更/)
  await s.change(0, { ...approve, version: 4 })
  s.close()
  s = openStore(file, demo())
  assert.equal(s.identify(code), 1)
  const state = s.snapshot(1)
  assert.equal(state.tasks[0].stage, 3)
  assert.equal(state.events.filter((e) => e.message).length, 4)
  const manual = workshop.handbook(state.tasks)
  assert.match(manual, /修订版/)
  assert.doesNotMatch(manual, /原稿/)
  assert.match(manual, /草稿/)
})

test('仅负责人可增设岗位任务，课堂所有范例可验收为正式手册', async (t) => {
  const s = memory(t)
  const input = { action: 'create', title: '制作海报', job: 2, output: '海报文案', check: '有开课时间' }
  await assert.rejects(s.change(1, input), /负责人/)
  await assert.rejects(s.change(0, { ...input, job: 9 }), /岗位/)
  await s.change(0, input)
  for (const { id, job, sample, checks } of s.snapshot(0).tasks) {
    await s.change(job, { ...claim, id })
    await s.change(job, { ...submit, id, body: sample || '海报 14:00' })
    await s.change(0, { action: 'approve', id, version: 2, checked: checks.map(() => true) })
  }
  const md = workshop.handbook(s.snapshot(0).tasks)
  assert.match(md, /正式版/)
  assert.match(md, /7 \/ 7/)
  assert.match(md, /海报 14:00/)
  assert.match(md, /78.9%/)
  assert.match(workshop.printable(s.snapshot(0).tasks), /正式版/)
})

test('网页手册将成果按纯文本显示，草稿不导出未审核正文', () => {
  const tasks = workshop.initial()
  Object.assign(tasks[0], { owner: 1, stage: 3, body: '<script>不可执行</script>' })
  Object.assign(tasks[1], { owner: 2, stage: 2, body: '还不能展示的初稿' })
  const html = workshop.printable(tasks)
  assert.match(html, /&lt;script&gt;/)
  assert.match(html, /待补交付物/)
  assert.doesNotMatch(html, /<script>|还不能展示的初稿/)
})

test('两个渠道使用各自协议，飞书签名包含秒级时间戳', async () => {
  for (const [url, secret] of [
    [botUrl, 'classroom-test'],
    [wecomUrl, ''],
  ]) {
    let request
    const bot = makeBot({ ROBOT_WEBHOOK: url, FEISHU_SECRET: secret }, async (target, options) => {
      assert.equal(target, url)
      assert.equal(options.redirect, 'error')
      assert.equal(options.method, 'POST')
      request = JSON.parse(options.body)
      return Response.json(secret ? { code: 0 } : { errcode: 0 })
    })
    assert.equal(await bot.send('过审'), 'sent')
    if (secret) {
      assert.equal(request.msg_type, 'text')
      assert.equal(request.content.text, '过审')
      assert.match(request.timestamp, /^\d{10}$/)
      const sig = createHmac('sha256', request.timestamp + '\n' + secret)
        .update('')
        .digest('base64')
      assert.equal(request.sign, sig)
    } else assert.deepEqual(request, { msgtype: 'text', text: { content: '过审' } })
  }
  for (const url of ['http://localhost/', botUrl + '?bad', wecomUrl + '&more']) {
    assert.throws(() => makeBot({ ROBOT_WEBHOOK: url }), /官方地址/)
  }
})

test('平台拒收不会丢稿，负责人可重试，重复重试被拒绝，超时不自动重发', async (t) => {
  let attempts = 0
  const s = memory(
    t,
    makeBot({ ROBOT_WEBHOOK: wecomUrl }, async () => {
      attempts++
      if (attempts === 1) return Response.json({ errcode: 45009, errmsg: wecomUrl })
      if (attempts === 2) return Response.json({ errcode: 0 })
      throw new Error(wecomUrl)
    })
  )
  await s.change(1, claim)
  const id = await s.change(1, submit)
  const retry = { action: 'retry', id }
  assert.equal(s.snapshot(0).events[0].delivery, 'failed')
  assert.equal(s.snapshot(0).tasks[0].stage, 2)
  await assert.rejects(s.change(1, retry), /负责人/)
  const result = await Promise.allSettled([s.change(0, retry), s.change(0, retry)])
  assert.equal(result.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(s.snapshot(0).events[0].delivery, 'sent')
  await s.change(0, { action: 'return', id: 1, version: 2, note: '仅组内可见' })
  const state = s.snapshot(0)
  assert.equal(state.events[0].delivery, 'unknown')
  assert.doesNotMatch(state.events[0].message, /仅组内可见/)
  assert.equal(attempts, 3)
  assert.doesNotMatch(JSON.stringify(state), /test-placeholder/)
})

test('HTTP 接口校验加入码，忽略请求体伪造的角色，禁止读取服务端文件', async (t) => {
  const store = memory(t)
  const server = createApp(store)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const origin = 'http://127.0.0.1:' + server.address().port
  const url = origin + '/api/board'
  assert.equal((await fetch(origin)).status, 200)
  assert.equal((await fetch(url)).status, 401)
  for (const path of ['/server.mjs', '/.workshop/class.sqlite', '/.env', '/../store.mjs']) {
    assert.equal((await fetch(origin + path)).status, 404)
  }
  const credentials = store.credentials()
  const headers = { Authorization: 'Bearer ' + credentials[1].code, 'Content-Type': 'application/json' }
  const response = await fetch(url, {
    headers,
    method: 'POST',
    body: JSON.stringify({ ...claim, actor: 0, me: 0 }),
  })
  const json = await response.json()
  assert.equal(json.me, 1)
  assert.equal(json.tasks[0].owner, 1)
  for (const { code } of credentials) assert.ok(!JSON.stringify(json).includes(code))
  const create = JSON.stringify({
    actor: 0,
    action: 'create',
    title: '测试',
    output: '文案',
    check: '足够详细',
    job: 1,
  })
  assert.equal((await fetch(url, { headers, method: 'POST', body: create })).status, 409)
})
