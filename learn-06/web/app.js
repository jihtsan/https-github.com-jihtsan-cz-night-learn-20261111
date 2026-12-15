'use strict'
const { project, people, states, initial, apply, handbook, facts, data } = Workshop
const $ = (id) => document.getElementById(id)
const app = $('app')
const panel = $('panel')
const offline = location.protocol === 'file:'
let board,
  view = 'board',
  filter = 'all',
  timer,
  busy = false,
  revision = 0
let code = offline ? '' : sessionStorage.getItem('workshop-code') || ''
let practice = false
const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[c]
  )
const paths = {
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  folder: 'M3 6q0-2 2-2h5l2 3h7q2 0 2 2v9q0 2-2 2H5q-2 0-2-2Z M4 10h16',
  bell: 'M4 17h16c-2-2-2-5-2-7a6 6 0 0 0-12 0c0 2 0 5-2 7Z M10 20q2 3 4 0 M12 2v2',
  down: 'm6 9 6 6 6-6',
  right: 'm9 6 6 6-6 6',
  close: 'M6 6l12 12M6 18 18 6',
  plus: 'M12 5v14M5 12h14',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
  calendar: 'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2 M3 10h18M8 3v4M16 3v4',
  pin: 'M20 10q0 5-8 12-8-7-8-12a8 8 0 1 1 16 0 M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  group: 'M3 20v-2q0-4 6-4t6 4v2M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M16 4q5 3 0 6M17 14q4 0 4 5',
  user: 'M4 21v-2q0-5 8-5t8 5v2M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  check: 'm5 12 5 5L20 6',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  refresh: 'M20 5v6h-6M20 11A8 8 0 1 0 18 18',
}
function icon(name, size = 17) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`
}
function btn(action, label, cls = '', symbol = '') {
  return `<button type="button" class="button ${cls}" data-do="${action}">${symbol ? icon(symbol) : ''}${label}</button>`
}
function avatar(id) {
  return `<span class="avatar a${id}" aria-hidden="true">${people[id].name.slice(-1)}</span>`
}
function tag(id) {
  return `<span class="tag a${id}">${people[id].role}</span>`
}
function toast(message) {
  clearTimeout(timer)
  $('toast').textContent = message
  $('toast').hidden = false
  timer = setTimeout(() => ($('toast').hidden = true), 3200)
}
function dialog(title, content) {
  panel.innerHTML = `<div class="dialog-head between"><h2 id="panel-title">${escape(title)}</h2>
    <button type="button" class="icon-btn" data-do="close" aria-label="关闭">${icon('close', 21)}</button></div>
    <div class="dialog-body stack">${content}<p class="error" id="error" role="alert"></p></div>`
  if (!panel.open) panel.showModal()
  panel.scrollTop = 0
}
function localChange(state, actor, input) {
  const { task, event } = apply(state.tasks, actor, input)
  state.tasks[task.id - 1] = task
  state.events.unshift({
    ...event,
    id: state.events.length + 1,
    delivery: event.message ? 'preview' : 'log',
    channel: '本地模拟',
  })
  return state.events[0].id
}
function seed() {
  const state = { me: 0, tasks: initial(), events: [], channel: '本地模拟' }
  if (!practice) {
    for (const [id, steps] of [
      [1, 3],
      [2, 2],
      [4, 1],
      [5, 2],
    ]) {
      const task = state.tasks[id - 1]
      const actions = ['claim', 'submit', 'approve']
      for (let i = 0; i < steps; i++) {
        localChange(state, i === 2 ? 0 : task.job, {
          action: actions[i],
          id,
          version: i,
          body: task.sample,
          checked: task.checks.map(() => true),
        })
      }
    }
  }
  return state
}
function storageKey() {
  return 'daddang-06-' + (practice ? 'practice' : 'demo')
}
function readLocal() {
  try {
    return JSON.parse(localStorage.getItem(storageKey())) || seed()
  } catch {
    return seed()
  }
}
function saveLocal() {
  try {
    localStorage.setItem(storageKey(), JSON.stringify(board))
  } catch {
    toast('浏览器未允许本地保存，当前练习只保留到关闭页面')
  }
}
async function api(input) {
  const response = await fetch('/api/board', {
    method: input ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + code, 'Content-Type': 'application/json' },
    body: input ? JSON.stringify(input) : undefined,
  })
  const value = await response.json()
  if (!response.ok) {
    if (response.status === 401) login()
    throw new Error(value.error)
  }
  return value
}
function login() {
  panel.close()
  revision++
  board = null
  code = ''
  sessionStorage.removeItem('workshop-code')
  $('nav').innerHTML = $('account').innerHTML = ''
  app.innerHTML = `<form id="join" class="panel login stack">
    <h2>加入${project}</h2><p class="muted">每人用自己的加入码。换个浏览器或设备，可同时扮演第二位成员。</p>
    <label>个人加入码<input type="password" required autocomplete="off" maxlength="32" placeholder="由课堂服务启动者分发" name="code"></label>
    <button class="button primary">进入工作台</button><p class="error" id="error" role="alert"></p></form>`
}
async function load(silent = false) {
  if (busy || (!offline && !code)) return
  const request = ++revision
  try {
    const next = offline ? readLocal() : await api()
    if (request !== revision) return
    const changed = !board || JSON.stringify(board) !== JSON.stringify(next)
    board = next
    if (!offline) sessionStorage.setItem('workshop-code', code)
    if (!silent || changed) render()
    if ($('offline-alert')) $('offline-alert').remove()
  } catch (err) {
    if (!board) {
      login()
      $('error').textContent = err.message
    } else if (!$('offline-alert')) {
      app.insertAdjacentHTML(
        'afterbegin',
        '<p id="offline-alert" class="error" role="alert">暂时无法连接后端，显示上次读取的内容。</p>'
      )
    }
  }
}
async function save(input) {
  if (busy) return
  busy = true
  revision++
  const submit = panel.querySelectorAll('button')
  submit.forEach((b) => (b.disabled = true))
  if ($('error')) $('error').textContent = ''
  try {
    let id
    if (offline) {
      id = localChange(board, board.me, input)
      saveLocal()
    } else {
      const { operationId, ...snapshot } = await api(input)
      id = operationId
      board = snapshot
    }
    panel.close()
    const latest = board.events.find((e) => e.id === id)
    const hint = {
      preview: '，通知已模拟',
      sent: '，群通知已发送',
      failed: '，通知失败，请查看群通知',
      unknown: '，送达情况待核对',
    }
    toast((input.action === 'retry' ? '已尝试重发' : '已保存') + (hint[latest?.delivery] || ''))
    render()
  } catch (err) {
    if ($('error') && panel.open) {
      $('error').textContent = err.message
      $('error').scrollIntoView({ block: 'nearest' })
    } else toast(err.message)
  } finally {
    busy = false
    submit.forEach((b) => (b.disabled = false))
  }
}
function mine(task) {
  return board.me === 0 ? task.stage === 2 : task.owner === board.me
}
function render() {
  const { tasks, me, channel } = board
  const current = people[me]
  const done = tasks.filter((t) => t.stage === 3).length
  $('nav').innerHTML = [
    ['board', 'grid', '任务看板'],
    ['jobs', 'folder', '岗位与成果'],
    ['feed', 'bell', '群通知'],
  ]
    .map(
      ([key, symbol, name]) =>
        `<button class="tab ${view === key ? 'active' : ''}" aria-pressed="${view === key}" data-do="view:${key}">${icon(symbol, 18)}${name}</button>`
    )
    .join('')
  $('account').innerHTML = `<div class="account">
    <span class="mode">${offline ? (practice ? '单机练习' : '单机示例') : '已联网 · ' + channel}</span>
    <button class="person" data-do="account">${avatar(me)}${current.name}<small>${current.role}</small>${icon('down', 14)}</button></div>`
  const output = btn('download', '导出手册', '', 'download')
  if (view === 'jobs') {
    app.innerHTML = jobs(output)
    return
  }
  if (view === 'feed') {
    app.innerHTML = feed()
    return
  }
  const tabs = [
    ['all', '全部任务', tasks],
    ['mine', me === 0 ? '待我验收' : '我负责的', tasks.filter(mine)],
    ['open', '可认领', tasks.filter((t) => t.stage === 0)],
  ]
  const visible = tabs.find((t) => t[0] === filter)[2]
  app.innerHTML = `<section class="hero">
    <div class="inline"><h1>${project}</h1>${btn('brief', '项目简报', 'quiet', 'right')}</div>
    <div class="meta"><span class="inline">${icon('calendar')}12 月 19 日　14:00 – 15:30</span>
    <span class="inline">${icon('pin')}创享空间 302 室</span><span class="inline">${icon('group')}30 人</span></div>
    <div class="progress"><span>交付进度</span><div class="track"><i style="width:${(done / tasks.length) * 100}%"></i></div><span><b>${done}</b> / ${tasks.length} 项已验收</span></div>
  </section>
  <div class="toolbar between"><div class="filters">${tabs
    .map(
      ([key, label, list]) =>
        `<button class="filter ${filter === key ? 'active' : ''}" data-do="filter:${key}" aria-pressed="${filter === key}">${label}<span>${list.length}</span></button>`
    )
    .join('')}</div>
    <div class="actions">${!offline ? btn('refresh', '刷新', '', 'refresh') : ''}${output}${me === 0 ? btn('create', '新建任务', 'primary', 'plus') : btn('account', '我的身份', 'primary', 'user')}</div></div>
  <div class="board">${states
    .map((name, i) => {
      const list = visible.filter((t) => t.stage === i)
      return `<section class="lane st${i}"><div class="lane-head"><span class="inline"><i class="dot"></i>${name}<small>${list.length}</small></span></div>
      ${list.map(card).join('') || '<div class="empty">暂无任务</div>'}</section>`
    })
    .join('')}</div>`
}
function card(t) {
  const label = ['认领任务', t.note ? '修改后提交' : '提交成果', '去验收', '查看成果'][t.stage]
  const canAct = (t.stage === 0 && board.me !== 0) || (mine(t) && t.stage < 3)
  return `<button data-do="task:${t.id}" class="task">
    <div class="between">${tag(t.job)}<span class="num">#${String(t.id).padStart(2, '0')}</span></div>
    <h3>${escape(t.title)}</h3><p>${escape(t.output)}</p>
    <div class="between footer">
      <span class="inline">${t.owner === null ? icon('user') + '待认领' : avatar(t.owner) + people[t.owner].name}</span>
      <span class="inline ${t.stage === 3 ? 'done' : t.note ? 'alert' : canAct ? 'go' : ''}">${canAct || t.stage === 3 ? label : t.note ? '待修改' : '查看详情'}${icon('right', 14)}</span>
    </div></button>`
}
function jobs(output) {
  return `<div class="between toolbar"><h2>岗位与成果</h2><div class="actions">${btn('rows', '查看任务表', '', 'grid')}${output}</div></div>
  <div class="grid">${people
    .map(
      (p, id) => `<section class="panel stack">
    <div class="inline">${avatar(id)}<h3>${p.role} · ${p.name}</h3></div><p class="muted">${p.duty}</p>
    <div>${
      id === 0
        ? '<button class="line between" data-do="download">活动执行手册' + icon('download') + '</button>'
        : board.tasks
            .filter((t) => t.job === id)
            .map(
              (t) => `<button data-do="task:${t.id}" class="line between">
      <span>${escape(t.output)}</span><small class="inline">${states[t.stage]}${icon('right')}</small></button>`
            )
            .join('')
    }</div>
    </section>`
    )
    .join('')}
    <section class="panel stack"><h3>协作规则</h3><p>成员可以跨岗位认领，每项任务只归一人。负责人按标准逐项验收，未通过的成果可以退回修改。</p>
    <p class="muted">手册只收录已通过的正文。验收未完成时，导出的草稿会列出缺项。</p>${btn('brief', '查看项目简报')}</section></div>`
}
function feed() {
  const notices = board.events.filter((e) => e.message)
  const labels = {
    preview: '本地预览',
    sending: '发送中',
    sent: '已送达平台',
    failed: '发送失败',
    unknown: '送达待核对',
  }
  return `<div class="between toolbar"><h2>群通知 · ${board.channel}</h2>${offline ? '' : btn('refresh', '刷新', '', 'refresh')}</div>
    <div class="stack"><p class="muted">提交验收、退回修改和验收通过时生成消息。${board.channel === '本地模拟' ? '当前仅预览，不会发送到群里。' : '仅推送任务摘要，不含成果正文和退回意见。'}</p>
    ${
      notices
        .map(
          (e) => `<article class="panel stack">
      <div class="between"><span class="inline"><span class="tag a0">${escape(e.channel)}</span>${labels[e.delivery]}</span><span class="muted">${new Date(e.time).toLocaleString('zh-CN')}</span></div>
      <p class="pre">${escape(e.message)}</p>
      <div class="between"><button class="text-btn" data-do="task:${e.taskId}">查看任务 →</button>
      ${board.me === 0 && board.channel === e.channel && ['failed', 'unknown'].includes(e.delivery) ? btn('retry:' + e.id, '核对后重发') : ''}</div>
    </article>`
        )
        .join('') || '<div class="empty">还没有通知。成员提交第一份成果后，这里会出现消息。</div>'
    }</div>`
}

function account() {
  const { me } = board
  const roles = people
    .map(
      (p, i) => `<button type="button" class="between line" data-do="who:${i}">
    <span class="person">${avatar(i)}${p.name} · ${p.role}</span>${i === me ? icon('check') : icon('right')}</button>`
    )
    .join('')
  dialog(
    offline ? '切换演示身份' : '我的身份',
    offline
      ? `<p>当前是${practice ? '单机练习' : '单机示例'}。切换成员后可体验认领和交稿，切回夏宁可以验收。</p>
    <div>${roles}</div><p class="muted">两个看板的记录分开保存在本浏览器。单机模式不会发出真实通知。</p>
    ${btn('practice', practice ? '打开示例看板' : '打开从零练习的看板', 'primary')}`
      : `<h3>${people[me].name} · ${people[me].role}</h3><p>${people[me].duty}</p>
    <p>当前通知渠道为${board.channel}。任务与成果在本组内共享。</p>${btn('logout', '退出并更换加入码')}`
  )
}
function brief() {
  dialog(
    '项目简报',
    `<h2>${project}</h2><p>${facts}</p>
    <div class="block">${data}</div>
    <p>每位成员认领一项工作，按标准提交可直接使用的成果。全部验收后，由项目负责人导出活动执行手册。</p>
    <p class="muted">${offline ? '单机演练可点右上角姓名切换身份。联机时用不同的加入码协作。' : '使用各自的加入码协作。任务认领和成果提交会同步到本组工作台。'}</p>
    ${btn('view:jobs', '查看岗位分工', 'primary')}`
  )
}
function create() {
  dialog(
    '新建任务',
    `<form id="new" class="stack">
    <label>任务名称<input name="title" maxlength="40" placeholder="例如，准备活动海报文案" required></label>
    <label>建议岗位<select name="job">${people
      .slice(1)
      .map((p, i) => `<option value="${i + 1}">${p.role}</option>`)
      .join('')}</select></label>
    <label>要交什么<input name="output" maxlength="100" placeholder="例如，一份海报标题和宣传短句" required></label>
    <label>怎样算合格<textarea rows="3" name="check" maxlength="160" placeholder="写明内容、数量或检查方法" required></textarea></label>
    <button class="button primary" type="submit">发布任务</button></form>`
  )
}
function inspect(id) {
  const t = board.tasks.find((row) => row.id === id)
  if (!t) return toast('找不到任务')
  const { me } = board
  const writing = t.stage === 1 && t.owner === me
  const reviewing = t.stage === 2 && me === 0
  let action = ''
  if (t.stage === 0 && me !== 0) action = btn('claim:' + id, '认领这项任务', 'primary')
  else if (writing) {
    action = `<form id="submit" class="stack">
      <label>成果正文<textarea name="body" rows="8" required maxlength="3000" placeholder="写下可直接使用的成品，最多 3000 字">${escape(t.body)}</textarea></label>
      <button class="button primary" type="submit">提交验收</button></form>`
  } else if (reviewing) {
    action = `<form id="review" class="stack">
      <h3>逐项验收</h3>${t.checks.map((c) => `<label class="check"><input type="checkbox" name="criterion">${escape(c)}</label>`).join('')}
      <label>验收意见<textarea name="note" rows="3" maxlength="300" placeholder="退回时请写明需要修改的地方"></textarea></label>
      <div class="actions"><button class="button primary" type="submit" value="approve">验收通过</button>
        <button class="button" type="submit" value="return">退回修改</button></div></form>`
  } else if (t.stage !== 3) {
    const reason =
      t.stage === 0
        ? '请小组成员认领，负责人负责验收。'
        : t.stage === 2
          ? '等待项目负责人验收。'
          : '由认领人提交成果。'
    const who = t.stage === 0 ? t.job : t.stage === 2 ? 0 : t.owner
    action =
      `<p class="muted">${reason}</p>` +
      (offline
        ? btn('switch:' + who + ':' + id, '切换为' + people[who].name + '继续演练', 'primary')
        : '')
  }
  const history = board.events
    .filter((e) => e.taskId === id)
    .map(
      (e) =>
        `<p class="between"><span>${people[e.actor].name} · ${e.label}</span><small>${new Date(e.time).toLocaleString('zh-CN')}</small></p>`
    )
    .join('')
  dialog(
    t.title,
    `
    <div class="between">${tag(t.job)}<span class="inline">${t.owner === null ? '' : avatar(t.owner) + people[t.owner].name + ' · '}${states[t.stage]}</span></div>
    <div><h3>交付物</h3>${escape(t.output)}</div>
    ${!reviewing ? `<div><h3>验收标准</h3><ul>${t.checks.map((c) => `<li>${escape(c)}</li>`).join('')}</ul></div>` : ''}
    ${t.note ? `<div class="block pre ${t.stage === 3 ? 'done' : 'alert'}">${t.stage === 3 ? '验收意见' : '退回原因'} · ${escape(t.note)}</div>` : ''}
    ${t.body && !writing ? `<div class="block pre"><h3>成果正文</h3>${escape(t.body)}</div>` : ''}
    ${t.sample && t.stage < 2 ? `<details><summary>查看参考范例</summary><div class="block pre">${escape(t.sample)}</div></details>` : ''}
    ${writing ? `<details><summary>查看活动资料</summary><p>${facts}</p><p>${data}</p></details>` : ''}
    ${action}
    ${history ? `<div class="stack muted"><hr style="width:100%;border:0;border-top:1px solid var(--line)">${history}</div>` : ''}`
  )
  panel.dataset.id = id
  panel.dataset.version = t.version
}
function rows() {
  const content = board.tasks
    .map(
      (t) => `<tr>
    <td>${t.id}</td><td>${escape(t.title)}</td><td>${t.owner ?? '空'}</td>
    <td>${t.stage}</td><td>${t.version}</td></tr>`
    )
    .join('')
  dialog(
    'tasks · 任务表',
    `<p>${offline ? '当前显示浏览器里的模拟记录。' : '当前显示本次从 SQLite 读取的记录。'}每一行是一项任务。</p>
    <table><thead><tr><th>id</th><th>title</th><th>owner</th><th>stage</th><th>version</th></tr></thead>
    <tbody>${content}</tbody></table>
    <div class="block stack">
      <p><b>owner · 认领人编号</b><br>${people
        .slice(1)
        .map((p, i) => i + 1 + ' ' + p.name)
        .join('　')}</p>
      <p><b>stage · 当前状态</b><br>${states.map((name, i) => i + ' ' + name).join('　')}</p>
      <p><b>version · 版本号</b><br>每次任务变更加 1。两人拿同一个旧版本认领时，只有首个成功写入的人能领到。</p>
    </div>${btn('view:board', '回到任务看板')}`
  )
}
function formats() {
  const ready = board.tasks.filter((t) => t.stage === 3)
  dialog(
    '导出活动执行手册',
    `<p>已验收 ${ready.length} / ${board.tasks.length} 项。${ready.length === board.tasks.length ? '所有成果已齐，可以导出正式版。' : '当前导出草稿，未验收的任务只列出缺项。'}</p>
    <div class="block stack">${board.tasks
      .map(
        (t) => `<div class="label-row"><span>${escape(t.title)}</span>
    <span class="${t.stage === 3 ? 'done' : 'muted'}">${states[t.stage]}</span></div>`
      )
      .join('')}</div>
    ${btn('html', '保存网页版 · 可打印', 'primary', 'download')}${btn('md', '保存 Markdown · 可编辑', '', 'download')}`
  )
}
function download(format) {
  const a = document.createElement('a')
  const html = format === 'html'
  const body = html ? Workshop.printable(board.tasks) : handbook(board.tasks)
  const blob = new Blob([body], {
    type: html ? 'text/html;charset=utf-8' : 'text/markdown;charset=utf-8',
  })
  a.href = URL.createObjectURL(blob)
  a.download =
    project + '-活动执行手册' + (board.tasks.every((t) => t.stage === 3) ? '' : '-草稿') + '.' + format
  a.click()
  panel.close()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
function switchTo(who) {
  if (!offline) return
  board.me = who
  filter = 'all'
  saveLocal()
  render()
}
function taskInput(action) {
  return { action, id: Number(panel.dataset.id), version: Number(panel.dataset.version) }
}
document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-do]')
  if (!button || busy) return
  const [key, value, extra] = button.dataset.do.split(':')
  switch (key) {
    case 'close':
      panel.close()
      break
    case 'view':
      view = value
      filter = 'all'
      panel.close()
      render()
      break
    case 'filter':
      filter = value
      render()
      break
    case 'account':
      account()
      break
    case 'brief':
      brief()
      break
    case 'download':
      formats()
      break
    case 'html':
    case 'md':
      download(key)
      break
    case 'rows':
      rows()
      break
    case 'create':
      create()
      break
    case 'task':
      inspect(Number(value))
      break
    case 'who':
      switchTo(Number(value))
      panel.close()
      break
    case 'switch':
      switchTo(Number(value))
      inspect(Number(extra))
      break
    case 'practice':
      practice = !practice
      panel.close()
      view = 'board'
      filter = 'all'
      load()
      break
    case 'logout':
      view = 'board'
      filter = 'all'
      login()
      break
    case 'refresh':
      load()
      break
    case 'claim':
      filter = 'all'
      save(taskInput('claim'))
      break
    case 'retry':
      if (confirm('请先核对群消息，避免重复发送。确认重发这条通知？'))
        save({ action: 'retry', id: Number(value) })
      break
  }
})
document.addEventListener('submit', (event) => {
  event.preventDefault()
  if (busy) return
  const form = event.target
  const fields = Object.fromEntries(new FormData(form))
  switch (form.id) {
    case 'join':
      code = fields.code.trim()
      load()
      break
    case 'new':
      filter = 'all'
      save({ ...fields, job: Number(fields.job), action: 'create' })
      break
    case 'submit':
      save({ ...taskInput('submit'), body: fields.body })
      break
    case 'review':
      save({
        ...taskInput(event.submitter.value),
        note: fields.note.trim(),
        checked: [...form.querySelectorAll('[name=criterion]')].map((input) => input.checked),
      })
      break
  }
})
panel.addEventListener('cancel', (event) => {
  if (busy) event.preventDefault()
})
if (offline || code) load()
else login()
if (!offline)
  setInterval(() => {
    if (!panel.open && !document.hidden) load(true)
  }, 5000)
