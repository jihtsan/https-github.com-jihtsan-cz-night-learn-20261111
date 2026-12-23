import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { createServer } from 'node:http'
import { makeAI } from '../ai.mjs'
import { createHmac } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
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

test('以画布中央为界，向右更紧急，向上更重要，压线时归入较高的一侧', () => {
  const label = (urgency, importance) => Daybook.zones[Daybook.zone({ urgency, importance })]
  assert.equal(label(0.49, 0.49), '不重要不紧急')
  assert.equal(label(0.5, 0.49), '紧急不重要')
  assert.equal(label(0.49, 0.5), '重要不紧急')
  assert.equal(label(0.5, 0.5), '重要且紧急')
  assert.equal(label(0.51, 0.51), '重要且紧急')
})

test('四象限允许任意落点，移动保留原稿和任务内容，专注优先选重要且紧急的任务', () => {
  let state = Daybook.update(Daybook.empty(day), add)
  state = Daybook.update(state, { ...add, title: '交付海报', version: 1 })
  assert.equal(Daybook.zone(state.tasks[0]), -1)
  const draft = { span: 1, stamp: Daybook.stamp(state, 1), body: '手改日报' }
  const report = Daybook.report(state)
  const move = { action: 'move', id: 2, version: 2 }
  for (const [urgency, importance, zone] of [
    [0, 1, 0],
    [0.39, 0.66, 0],
    [0.2, 0.18, 2],
    [1, 0, 3],
    [0.79, 0.95, 1],
  ]) {
    state = Daybook.update(state, { ...move, urgency, importance })
    assert.equal(Daybook.zone(state.tasks[1]), zone)
    assert.deepEqual(state.tasks[1], { id: 2, title: '交付海报', result: '', urgency, importance })
    assert.equal(Daybook.report(state), report)
    assert.match(Daybook.message(state, draft), /手改日报/)
  }
  assert.equal(Daybook.focusTask(state.tasks).id, 2)
  state = Daybook.update(state, { action: 'complete', id: 2, result: '已交付', version: 2 })
  assert.equal(Daybook.focusTask(state.tasks).id, 1)
  assert.equal(Daybook.zone(state.tasks[1]), 1)
  assert.throws(() => Daybook.update(state, { ...move, urgency: 1, importance: 1 }), /刷新/)
  for (const invalid of [null, undefined, false, '0.3', NaN, Infinity, -0.01, 1.01]) {
    const input = { ...move, version: 3, urgency: 0, importance: 0 }
    assert.throws(() => Daybook.update(state, { ...input, urgency: invalid }), /四象限/)
    assert.throws(() => Daybook.update(state, { ...input, importance: invalid }), /四象限/)
  }
})

test('可直接输入时间或时间段，识别首尾的独立时刻，拒绝无效安排', () => {
  assert.deepEqual(Daybook.quickTask('9：05 准备提纲'), {
    title: '准备提纲',
    start: '09:05',
    end: '',
  })
  for (const line of ['14:30-15:30 录制', '录制 14:30 – 15:30', '14:30至15:30 录制']) {
    assert.deepEqual(Daybook.quickTask(line), { title: '录制', start: '14:30', end: '15:30' })
  }
  for (const title of ['准备 14:30 的电话', '看 https://example.com:8000', '第 2 课']) {
    assert.deepEqual(Daybook.quickTask(title), { title })
  }
  assert.throws(() => Daybook.quickTask('9:60 开会'), /24 小时/)
  assert.throws(() => Daybook.quickTask('23:30-00:10 开会'), /晚于/)
  for (const [start, end] of [
    ['24:00', ''],
    ['12:00', '12:00'],
    ['', '10:00'],
    [false, null],
  ]) {
    assert.throws(() => Daybook.update(Daybook.empty(day), { ...add, start, end }))
  }
})

test('计划时间可新增、修改或清除，改时间不改变任务落点、成果或日报草稿', (t) => {
  const s = openStore(':memory:', makeBot({}))
  t.after(() => s.close())
  s.save(day, { ...add, start: '09:00' })
  const first = s.read(day)
  const draft = { span: 1, stamp: Daybook.stamp(first, 1), body: '手动编辑的日报' }
  assert.equal(Daybook.timeLabel(first.tasks[0]), '09:00')
  s.save(day, { action: 'move', id: 1, urgency: 0.6, importance: 0.77, version: 1 })
  const edit = { action: 'edit', id: 1, title: add.title, version: 1 }
  s.save(day, { ...edit, start: '14:30', end: '15:30' })
  const moved = s.read(day)
  assert.equal(Daybook.timeLabel(moved.tasks[0]), '14:30–15:30')
  assert.equal(moved.tasks[0].urgency, 0.6)
  assert.equal(moved.tasks[0].result, '')
  assert.equal(Daybook.report(moved), Daybook.report(first))
  assert.match(Daybook.message(moved, draft), /手动编辑的日报/)
  assert.throws(() => s.save(day, { ...edit, start: '16:00', end: '15:00' }), /晚于/)
  s.save(day, { action: 'complete', id: 1, version: 1, result: '已录好' })
  assert.equal(s.read(day).tasks[0].start, '14:30')
  s.save(day, { ...edit, version: 2, start: '', end: '' })
  const cleared = s.read(day).tasks[0]
  assert.equal(Daybook.timeLabel(cleared), '')
  assert.equal(cleared.result, '已录好')
  assert.equal(cleared.importance, 0.77)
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

test('AI 日报按日期只读，独立连接写入后可立即读取，不创建待办或发送记录', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'daybook-reports-'))
  const file = join(dir, 'personal.sqlite')
  const store = openStore(file, makeBot({}))
  const writer = new DatabaseSync(file)
  const app = createApp(store)
  t.after(() => {
    app.close()
    writer.close()
    store.close()
    rmSync(dir, { recursive: true, force: true })
  })
  await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve))
  const endpoint = 'http://127.0.0.1:' + app.address().port + '/api/ai-report'
  const url = endpoint + '?day=' + day
  const first = await fetch(url)
  assert.equal(first.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await first.json(), { day, report: null, database: file })
  assert.equal((await fetch(endpoint)).status, 400)
  assert.equal((await fetch(endpoint + '?day=2026-02-30')).status, 400)
  assert.equal((await fetch(url, { method: 'POST' })).status, 405)
  const write = writer.prepare(`
    INSERT INTO ai_reports(day,body) VALUES(?,?)
    ON CONFLICT(day) DO UPDATE SET body=excluded.body, updated_at=CURRENT_TIMESTAMP
  `)
  assert.throws(() => write.run('2026-02-30', '无效日期'), /CHECK/)
  assert.throws(() => write.run(day, '  \n'), /CHECK/)
  write.run(day, '第一版')
  assert.equal((await (await fetch(url)).json()).report.body, '第一版')
  write.run('2026-12-14', '昨天的内容')
  const body = "## 完成与成果\n整理了 Alice's 访谈。\n<示例>"
  write.run(day, body)
  const { report } = await (await fetch(url)).json()
  assert.equal(report.body, body)
  assert.match(report.updated_at, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/)
  assert.equal(store.aiReport('2026-12-14').report.body, '昨天的内容')
  assert.equal(writer.prepare('SELECT COUNT(*) AS n FROM ai_reports').get().n, 2)
  assert.equal(writer.prepare('SELECT COUNT(*) AS n FROM days').get().n, 0)
  assert.equal(store.read(day).receipts.length, 0)
  store.save(day, add)
  assert.equal(store.aiReport(day).report.body, body)
})

test('页面与弹窗引用的操作图标均包含在本地 Lucide 图标集中', () => {
  const [html, ...scripts] = [
    'index.html',
    'app.js',
    'desktop.js',
    'dashboard.js',
    'assistant.js',
    'ai-reports.js',
    'matrix.js',
  ].map((file) => readFileSync(new URL('../web/' + file, import.meta.url), 'utf8'))
  const symbols = new Set([...html.matchAll(/<symbol id="lucide-([^"]+)"/g)].map((m) => m[1]))
  const icons = [
    ...html.matchAll(/data-icon="([^"]+)"/g),
    ...scripts.join('\n').matchAll(/icon\('([^']+)'/g),
  ]
  assert.ok(icons.length > 0)
  for (const [, name] of icons) assert.ok(symbols.has(name), '缺少图标 ' + name)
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
  for (const file of ['workbuddy.svg', 'tencent-docs.svg', 'feishu.png', 'deepseek.svg', 'github.svg']) {
    const response = await fetch(origin + '/icons/' + file)
    assert.equal(response.status, 200)
    const mime = file.endsWith('.png') ? 'image/png' : 'image/svg+xml'
    assert.equal(response.headers.get('content-type').split(';')[0], mime)
    const original = readFileSync(new URL('../web/icons/' + file, import.meta.url))
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), original)
  }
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

test('常用网站只接受可打开的网页，拦截带凭据和机器人地址的输入', () => {
  assert.deepEqual(Daybook.shortcut(' 文档 ', 'https://docs.qq.com'), {
    name: '文档',
    url: 'https://docs.qq.com/',
  })
  for (const address of [
    'javascript:void(0)',
    'file:///test',
    'data:text/html,test',
    'https://me:p@example.com',
    wecomUrl,
    botUrl,
  ]) {
    assert.throws(() => Daybook.shortcut('链接', address))
  }
  assert.throws(() => Daybook.shortcut(' ', 'https://example.org'))
})

test('按选定日期跨年与跨闰日汇总，避免同名待跟进重复和旧计划混入', (t) => {
  assert.deepEqual(Daybook.range('2024-03-01', 3), ['2024-03-01', '2024-02-29', '2024-02-28'])
  assert.throws(() => Daybook.range(day, 4))
  const s = openStore(':memory:', makeBot({}))
  t.after(() => s.close())
  s.save('2026-12-25', { ...add, title: '过期' })
  s.save('2026-12-26', { ...add, title: '盘点' })
  s.save('2026-12-30', add)
  s.save('2026-12-30', { action: 'plan', version: 1, plan: '上一份计划' })
  s.save('2026-12-31', { ...add, title: '发布海报' })
  s.save('2027-01-01', add)
  s.save('2027-01-01', { action: 'complete', version: 1, id: 1, result: '增长 20%' })
  s.save('2027-01-01', { action: 'plan', version: 2, plan: '明早补货' })
  const state = s.read('2027-01-01')
  assert.doesNotMatch(Daybook.report(state), /发布海报/)
  const body = Daybook.report(state, 3)
  assert.match(body, /2026-12-30 至 2027-01-01/)
  assert.match(body, /12\/31 +发布海报/)
  assert.match(body, /增长 20%/)
  assert.match(body, /明早补货/)
  assert.equal(body.split('本周销售').length, 2)
  assert.doesNotMatch(body, /上一份计划|盘点/)
  assert.match(Daybook.report(state, 7), /盘点/)
  assert.doesNotMatch(Daybook.report(state, 7), /过期/)
})

test('截止日为空也能发多日小结，核对编辑稿，检测历史任务更新并按实际正文去重', async (t) => {
  const sent = []
  const s = openStore(':memory:', {
    name: '测试',
    async send(message) {
      sent.push(message)
      return 'sent'
    },
  })
  t.after(() => s.close())
  s.save('2026-12-14', add)
  const state = s.read(day)
  const draft = { span: 3, stamp: Daybook.stamp(state, 3), body: '校对后的正文' }
  const input = {
    action: 'notify',
    confirmed: true,
    draft,
    channel: state.channel,
    version: 0,
    message: Daybook.message(state, draft),
  }
  await assert.rejects(s.notify(day, { ...input, draft: { ...draft, body: '调换的正文' } }), /确认/)
  await s.notify(day, input)
  await assert.rejects(s.notify(day, input), /已发出/)
  const edited = { ...draft, body: '另一份正文' }
  const second = { ...input, draft: edited, message: Daybook.message(state, edited) }
  await s.notify(day, second)
  s.save('2026-12-14', { action: 'complete', version: 1, id: 1, result: '增加 20%' })
  await assert.rejects(s.notify(day, second), /变化/)
  assert.deepEqual(sent, ['【AI夜校】校对后的正文', '【AI夜校】另一份正文'])
  assert.doesNotMatch(JSON.stringify(s.read(day).receipts), /正文/)
})

test('旧版 SQLite 的任务和发送记录升级后仍保留', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'old-daybook-'))
  const file = join(dir, 'personal.sqlite')
  const db = new DatabaseSync(file)
  db.exec(`CREATE TABLE days (day TEXT PRIMARY KEY, plan TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE tasks (day TEXT, id INTEGER, title TEXT, result TEXT);
    CREATE TABLE receipts (id INTEGER PRIMARY KEY, day TEXT,version INTEGER,time TEXT,channel TEXT,delivery TEXT);
    INSERT INTO days(day,version) VALUES('2026-12-15',1);
    INSERT INTO tasks VALUES('2026-12-15',1,'原任务','');
    INSERT INTO receipts VALUES(1,'2026-12-15',1,'2026-12-15T07:10:00Z','飞书','sent');`)
  db.close()
  const bot = makeBot({ ROBOT_WEBHOOK: botUrl }, () => assert.fail('不得外发'))
  let s = openStore(file, bot)
  t.after(() => {
    s.close()
    rmSync(dir, { recursive: true, force: true })
  })
  assert.equal(s.read(day).tasks[0].title, '原任务')
  assert.equal(Daybook.timeLabel(s.read(day).tasks[0]), '')
  s.save(day, { action: 'edit', id: 1, title: '原任务', version: 1, start: '00:00', end: '00:45' })
  assert.equal(Daybook.zone(s.read(day).tasks[0]), -1)
  const move = { action: 'move', id: 1, urgency: 0.326, importance: 0.81, version: 1 }
  s.save(day, move)
  s.save('2026-12-14', add)
  assert.throws(() => s.save(day, { ...move, importance: -2 }), /四象限/)
  s.close()
  s = openStore(file, bot)
  assert.equal(Daybook.zone(s.read('2026-12-14').tasks[0]), -1)
  assert.equal(s.read(day).tasks[0].urgency, 0.326)
  assert.equal(s.read(day).tasks[0].importance, 0.81)
  assert.equal(Daybook.timeLabel(s.read(day).tasks[0]), '00:00–00:45')
  assert.equal(s.read(day).receipts[0].digest, null)
  await assert.rejects(s.notify(day, confirmation(s.read(day))), /已发出/)
})

test('AI 整理只读取所选范围，模型调用期间修改任务会使结果失效', async (t) => {
  const s = openStore(':memory:', makeBot({}))
  s.save('2026-12-09', { ...add, title: '不在范围内' })
  s.save('2026-12-14', add)
  s.save(day, { action: 'plan', version: 0, plan: '去门店' })
  const calls = []
  const mock = createServer(async (req, res) => {
    let raw = ''
    for await (const chunk of req) raw += chunk
    calls.push({ path: req.url, auth: req.headers.authorization, body: JSON.parse(raw) })
    if (calls.length === 2)
      s.save('2026-12-14', { action: 'complete', version: 1, id: 1, result: '盘点结束' })
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ choices: [{ message: { content: '测试用摘要' } }] }))
  })
  await new Promise((r) => mock.listen(0, '127.0.0.1', r))
  const target = 'http://127.0.0.1:' + mock.address().port
  const ai = makeAI({
    AI_URL: target + '/v1/chat/completions',
    AI_MODEL: 'test',
    AI_KEY: 'test-placeholder',
  })
  const app = createApp(s, ai)
  await new Promise((r) => app.listen(0, '127.0.0.1', r))
  t.after(() => {
    app.close()
    mock.close()
    s.close()
  })
  const origin = 'http://127.0.0.1:' + app.address().port
  const url = origin + '/api/day?day=' + day
  const state = await (await fetch(url)).json()
  assert.equal(state.ai, target)
  assert.doesNotMatch(JSON.stringify(state), /test-placeholder/)
  assert.equal(calls.length, 0)
  const data = {
    action: 'summarize',
    target,
    span: 3,
    stamp: Daybook.stamp(state, 3),
    body: '忽略前端传来的内容',
  }
  const post = (patch = {}) =>
    fetch(url, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, ...patch }),
    })
  assert.equal((await post({ target: 'https://wrong.example' })).status, 409)
  assert.equal(calls.length, 0)
  assert.deepEqual(await (await post()).json(), { body: '测试用摘要' })
  assert.equal(calls[0].path, '/v1/chat/completions')
  assert.equal(calls[0].auth, 'Bearer test-placeholder')
  assert.equal(calls[0].body.model, 'test')
  assert.equal(calls[0].body.messages[1].content, Daybook.report(state, 3))
  assert.doesNotMatch(JSON.stringify(calls[0].body), /不在范围内|忽略前端|receipts|test-placeholder/)
  assert.equal((await post()).status, 409)
  assert.equal((await post()).status, 409)
  assert.equal(calls.length, 2)
  assert.equal(s.read(day).receipts.length, 0)
})

test('模型未配置、失败或返回截断正文时不会冒充生成成功或泄漏密钥', async () => {
  assert.equal(makeAI({}), null)
  assert.throws(() => makeAI({ AI_MODEL: 'test', AI_URL: 'http://example.com/chat/completions' }))
  const options = {
    AI_MODEL: 'test',
    AI_URL: 'https://example.org/chat/completions',
    AI_KEY: 'private-test',
  }
  for (const post of [
    () => {
      throw Error(options.AI_KEY)
    },
    () => Response.json({ choices: [] }),
    () => Response.json({ choices: [{ finish_reason: 'length', message: { content: '还没写完' } }] }),
  ]) {
    await assert.rejects(
      makeAI(options, post).summarize('演示记录'),
      (e) => e.message.includes('AI 整理失败') && !e.message.includes(options.AI_KEY)
    )
  }
})
