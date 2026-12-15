import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from '../server.mjs'
import { makeBot } from '../bot.mjs'
import { openStore } from '../store.mjs'
import Daybook from '../web/workflow.js'

const botUrl = 'https://open.feishu.cn/open-apis/bot/v2/hook/test-placeholder'
const wecomUrl = 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=test-placeholder'
const day = '2026-12-15'
const add = { action: 'add', title: '本周销售', version: 0 }
function confirmation(state) {
  return {
    action: 'notify',
    version: state.version,
    confirmed: true,
    channel: state.channel,
    message: Daybook.message(state),
  }
}

test('独立记录每天的任务，重新打开数据库后还能修改、完成、撤销和删除', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'daybook-'))
  const file = join(dir, 'personal.sqlite')
  const bot = makeBot({})
  let s = openStore(file, bot)
  t.after(() => {
    s.close()
    rmSync(dir, { recursive: true, force: true })
  })
  s.save(day, add)
  assert.throws(() => s.save(day, add), /刷新/)
  assert.equal(s.read('2026-12-16').tasks.length, 0)
  s.save(day, { action: 'edit', id: 1, title: '本月销售', version: 1 })
  s.save(day, { action: 'complete', id: 1, result: '比上月提高 3%', version: 2 })
  s.save(day, { action: 'plan', plan: '拜访门店', version: 3 })
  s.close()
  s = openStore(file, bot)
  const state = s.read(day)
  assert.equal(state.tasks[0].id, 1)
  assert.equal(state.receipts.length, 0)
  assert.match(Daybook.report(state), /本月销售 · 比上月提高 3%/)
  assert.match(Daybook.report(state), /明日计划/)
  s.save(day, { action: 'reopen', id: 1, version: 4 })
  assert.match(Daybook.report(s.read(day)), /待跟进/)
  s.save(day, { action: 'delete', id: 1, version: 5 })
  assert.equal(s.read(day).tasks.length, 0)
  assert.equal(s.read(day).plan, '拜访门店')
})

test('无效日期、空标题和超长成果不会写入，长日报依然可以导出', () => {
  assert.throws(() => Daybook.empty('2026-02-30'), /日期/)
  let state = Daybook.empty(day)
  assert.throws(() => Daybook.update(state, { ...add, title: '  ' }), /完整|检查/)
  assert.throws(() => Daybook.message(state), /先添加/)
  for (let i = 0; i < 2; i++) {
    state = Daybook.update(state, { ...add, version: state.version })
    const completion = { action: 'complete', id: state.tasks[i].id, version: state.version }
    assert.throws(() => Daybook.update(state, { ...completion, result: '事'.repeat(501) }), /500/)
    state = Daybook.update(state, { ...completion, result: '事'.repeat(450) })
  }
  assert.throws(() => Daybook.message(state), /2000/)
  assert.ok(Daybook.report(state).length > 900)
})

test('默认模拟，无需加入码，预览不发送，真实服务只接收同源写入', async (t) => {
  const store = openStore(
    ':memory:',
    makeBot({}, () => assert.fail('不得外发'))
  )
  const server = createApp(store)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => {
    server.close()
    store.close()
  })
  const origin = 'http://127.0.0.1:' + server.address().port
  const url = origin + '/api/day?day=' + day
  const post = (data, from = origin) =>
    fetch(url, {
      method: 'POST',
      headers: { Origin: from, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
  assert.equal((await fetch(origin)).status, 200)
  assert.equal((await fetch(url)).status, 200)
  for (const path of [
    '/server.mjs',
    '/.env',
    '/.workshop/personal.sqlite',
    '/.workshop/class.sqlite',
    '/api/board',
  ]) {
    assert.equal((await fetch(origin + path)).status, 404)
  }
  assert.equal((await post(add, 'https://example.org')).status, 403)
  const initial = await (await post(add)).json()
  assert.equal(initial.channel, '本地模拟')
  const payload = confirmation(initial)
  assert.equal((await post({ ...payload, confirmed: false })).status, 409)
  assert.equal(store.read(day).receipts.length, 0)
  const res = await (await post(payload)).json()
  assert.equal(res.delivery, 'preview')
  assert.equal(res.receipts.length, 1)
})

test('消息必须与确认内容和渠道一致，阻止重复发送', async (t) => {
  let calls = 0
  const bot = makeBot({ ROBOT_WEBHOOK: botUrl }, async () => {
    calls++
    return Response.json({ code: 0 })
  })
  const s = openStore(':memory:', bot)
  t.after(() => s.close())
  s.save(day, add)
  const input = confirmation(s.read(day))
  for (const bad of [
    { message: '其他内容' },
    { channel: '本地模拟' },
    { version: 0 },
    { confirmed: false },
  ]) {
    await assert.rejects(s.notify(day, { ...input, ...bad }), /确认/)
  }
  assert.equal(calls, 0)
  const result = await Promise.allSettled([s.notify(day, input), s.notify(day, input)])
  assert.equal(result.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(s.read(day).receipts[0].delivery, 'sent')
  assert.equal(calls, 1)
  assert.doesNotMatch(JSON.stringify(s.read(day)), /test-placeholder/)
})

test('平台拒绝、超时都不丢任务，也不自动重发', async (t) => {
  let count = 0
  const bot = makeBot({ ROBOT_WEBHOOK: wecomUrl }, async () => {
    if (++count === 1) return Response.json({ errcode: 45009, errmsg: wecomUrl })
    throw Error(wecomUrl)
  })
  const s = openStore(':memory:', bot)
  t.after(() => s.close())
  s.save(day, add)
  const input = confirmation(s.read(day))
  assert.equal(await s.notify(day, input), 'failed')
  assert.equal(await s.notify(day, input), 'unknown')
  await assert.rejects(s.notify(day, input), /核对/)
  assert.equal(count, 2)
  assert.equal(s.read(day).tasks[0].title, add.title)
  assert.doesNotMatch(JSON.stringify(s.read(day)), /test-placeholder/)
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
    assert.equal(await bot.send('我的日报'), 'sent')
    if (secret) {
      assert.equal(request.msg_type, 'text')
      assert.equal(request.content.text, '我的日报')
      assert.match(request.timestamp, /^\d{10}$/)
      const sig = createHmac('sha256', request.timestamp + '\n' + secret)
        .update('')
        .digest('base64')
      assert.equal(request.sign, sig)
    } else assert.deepEqual(request, { msgtype: 'text', text: { content: '我的日报' } })
  }
  for (const url of ['http://localhost/', botUrl + '?bad', wecomUrl + '&more']) {
    assert.throws(() => makeBot({ ROBOT_WEBHOOK: url }), /官方地址/)
  }
})
