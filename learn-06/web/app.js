'use strict'
const $ = (id) => document.getElementById(id)
const panel = $('panel')
const local = location.protocol === 'file:'
const memory = new Map()
const statusNames = {
  preview: '已模拟，未外发',
  sending: '正在发送',
  sent: '平台已接收',
  failed: '发送失败',
  unknown: '送达待核对',
}
let state,
  busy = false,
  timer,
  temporary = false
const paths = {
  mountain: 'M2 19 9 6l5 9 3-5 5 9H2Z M15 5h.01 M7 10l2 1 2-1',
  down: 'm6 9 6 6 6-6',
  enter: 'M20 5v8H4m5-5-5 5 5 5',
  sunrise: 'M2 18h20M7 18a5 5 0 0 1 10 0M12 3v5M9 6l3-3 3 3M3 10l2 2M21 10l-2 2M4 21h16',
  sound: 'M3 10v4M7.5 6v12M12 2v20M16.5 8v8M21 10v4',
  focus:
    'M8 3H4q-1 0-1 1v4M16 3h4q1 0 1 1v4M21 16v4q0 1-1 1h-4M8 21H4q-1 0-1-1v-4M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  settings:
    'm9 5 1-3h4l1 3 2 1 3-.5 2 3-2 2.5v2l2 2.5-2 3-3-.5-2 1-1 3h-4l-1-3-2-1-3 .5-2-3L4 13v-2L2 8.5l2-3 3 .5 2-1ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  sliders:
    'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  reset: 'M4 10a8 8 0 1 1 0 5M4 4v6h6',
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  bot: 'M4 6h16v14H4z M12 6V2M10 2h4M1 11v4M23 11v4M9 11v2M15 11v2M10 17h4',
  spark: 'M10 4q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9Z M19 2v6 M16 5h6',
  table: 'M3 4h18v16H3z M3 10h18M3 15h18M10 4v16',
  bell: 'M4 17h16c-2-2-2-5-2-7a6 6 0 0 0-12 0c0 2 0 5-2 7Z M10 20q2 3 4 0 M12 2v2',
  left: 'm15 6-6 6 6 6',
  right: 'm9 6 6 6-6 6',
  close: 'M6 6l12 12M6 18 18 6',
  plus: 'M12 5v14M5 12h14',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
  copy: 'M9 9h12v12H9z M15 5V3H3v12h2',
  send: 'M21 3 3 10l8 3 3 8Z M11 13 21 3',
  paper: 'M5 3h9l5 5v13H5Z M14 3v6h5M9 12h6M9 16h6',
  checklist: 'M3 6l2 2 4-4 M12 6h9M3 13l2 2 4-4M12 13h9M3 20h6M12 20h9',
  check: 'm5 12 5 5L20 6',
  edit: 'm4 16-1 5 5-1 13-13-4-4z M14 6l4 4',
}
function icon(name, size = 17) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`
}
document
  .querySelectorAll('[data-icon]')
  .forEach((i) => (i.innerHTML = icon(i.dataset.icon, i.parentElement.tagName === 'H2' ? 21 : 17)))
const esc = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  )
function key(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}
function toast(message) {
  clearTimeout(timer)
  $('toast').textContent = message
  $('toast').hidden = false
  timer = setTimeout(() => ($('toast').hidden = true), 3200)
}
function dialog(title, html) {
  panel.innerHTML = `<div class="between"><h2 id="panel-title">${esc(title)}</h2>
    <button class="icon" data-do="close" aria-label="关闭">${icon('close', 21)}</button></div>
    <div class="stack">${html}</div><p id="error" class="error" role="alert"></p>`
  if (!panel.open) panel.showModal()
  panel.scrollTop = 0
}
function error(message) {
  if (panel.open) $('error').textContent = message
  else toast(message)
}
async function api(day, input, signal) {
  const res = await fetch(
    '/api/day?day=' + encodeURIComponent(day),
    input
      ? {
          method: 'POST',
          signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        }
      : {}
  )
  const value = await res.json()
  if (!res.ok) throw new Error(value.error)
  return value
}
function offlineRead(day) {
  if (!temporary) {
    try {
      const saved = localStorage.getItem('daybook-v1-' + day)
      if (saved) return JSON.parse(saved)
    } catch {
      temporary = true
    }
  }
  return memory.get(day) || { ...Daybook.empty(day), channel: '本地模拟' }
}
function withRecent(entry) {
  return { ...entry, recent: Daybook.range(entry.day, 7).slice(1).map(offlineRead) }
}
function offlineWrite(input) {
  const now = offlineRead(state.day)
  Daybook.check(now.version === state.version, '其他窗口已更新，请先刷新')
  let next
  if (input.action === 'notify') {
    Daybook.check(
      Daybook.message(withRecent(now), input.draft) === input.message,
      '内容已变化，请重新预览'
    )
    const receipt = {
      time: new Date().toISOString(),
      channel: now.channel,
      version: now.version,
      delivery: 'preview',
    }
    next = { ...now, receipts: [receipt, ...now.receipts], delivery: 'preview' }
  } else next = Daybook.update(now, input)
  memory.set(next.day, next)
  try {
    localStorage.setItem('daybook-v1-' + next.day, JSON.stringify(next))
  } catch {
    temporary = true
  }
  return withRecent(next)
}
async function load(day) {
  if (busy) return
  busy = true
  try {
    state = local ? withRecent(offlineRead(day)) : await api(day)
    $('add').reset()
    render()
  } catch {
    if (!state) $('summary').textContent = '请启动本机服务，或双击 index.html 打开浏览器版。'
    toast('读取失败，请检查本机服务后刷新')
  } finally {
    busy = false
  }
}
async function save(input) {
  if (busy || !state) return
  busy = true
  input.version = state.version
  const confirm = panel.querySelector('[data-do=confirm]')
  if (confirm) confirm.disabled = true
  try {
    const newlyDone =
      input.action === 'complete' && state.tasks.some((t) => t.id === input.id && !t.result)
    state = local ? offlineWrite(input) : await api(state.day, input)
    if (input.action === 'add' && !panel.open) $('add').reset()
    panel.close()
    render()
    if (newlyDone)
      Desktop.celebrate(
        input.id,
        state.tasks.every((task) => task.result)
      )
    if (input.action === 'notify') toast(statusNames[state.delivery])
    else if (temporary) toast('未能写入浏览器存储，关闭前请下载日报')
  } catch (err) {
    error(err.message)
  } finally {
    busy = false
    if (confirm) confirm.disabled = false
  }
}
function examples() {
  return `<div class="suggestions">${Daybook.examples.map(([name, title], i) => `<button class="example" data-do="example:${i}"><b class="e${i}">${name}</b><span>${title}</span>${icon('plus')}</button>`).join('')}</div>`
}
function render() {
  const { day, tasks, channel } = state
  const date = new Date(day + 'T12:00:00')
  const done = tasks.filter((t) => t.result).length
  $('day-title').innerHTML =
    `${date.getMonth() + 1} 月 ${date.getDate()} 日<span>星期${'日一二三四五六'[date.getDay()]}</span>`
  document.querySelector('[data-do=today]').hidden = day === key()
  $('mode').textContent = local ? (temporary ? '仅本次打开有效' : '保存在浏览器') : '保存在本机 SQLite'
  Desktop.progress(done, tasks.length)
  $('examples').hidden = !tasks.length
  $('tasks').innerHTML = tasks.length
    ? tasks
        .map(
          (t) => `
    <div class="row">
      <button data-do="complete:${t.id}" class="check ${t.result ? 'done-icon' : ''}" aria-label="${t.result ? '查看成果' : '记录成果'} · ${esc(t.title)}">${t.result ? icon('check', 15) : ''}</button>
      <div class="body"><button data-do="complete:${t.id}">${esc(t.title)}</button>${t.result ? '<p>' + esc(t.result) + '</p>' : ''}</div>
      ${t.result ? '' : '<button class="link" data-do="complete:' + t.id + '">完成</button>'}
      <button class="icon" data-do="edit:${t.id}" aria-label="编辑任务 · ${esc(t.title)}">${icon('edit')}</button>
    </div>`
        )
        .join('')
    : '<p class="muted">从一件小事开始</p>' + examples()
  $('plan-text').textContent = state.plan || '给明天留一件最重要的事。'
  document.querySelector('[data-do=plan]').textContent = state.plan ? '编辑' : '写计划'
  Dashboard.sync()
  $('notice').textContent =
    channel === '本地模拟' ? '本地模拟 · 未外发' : channel + '机器人 · 确认后才会发到群里'
}
function taskForm(t, finish) {
  const example = Daybook.examples.find((e) => e[1] === t.title)
  dialog(
    finish ? '记录成果' : '编辑任务',
    `<form id="entry" data-id="${t.id}" data-finish="${finish}">
    ${
      finish
        ? `<b>${esc(t.title)}</b><label>具体做完了什么？<textarea name="result" rows="4" autofocus required maxlength="500"
       placeholder="${esc(example?.[2] || '写下产出、数字或结论，方便写日报。')}">${esc(t.result)}</textarea></label>`
        : `<label>任务名称<input name="title" autofocus required maxlength="80" value="${esc(t.title)}"></label>`
    }
    <div class="between"><div>${
      !finish
        ? `<button class="danger" type="button" data-do="delete:${t.id}">删除任务</button>`
        : t.result
          ? `<button type="button" class="link" data-do="reopen:${t.id}">改回待跟进</button>`
          : ''
    }</div>
    <button class="btn primary">${finish && !t.result ? '完成并记录' : '保存修改'}</button></div></form>`
  )
}
let confirmation
async function preview() {
  const channel = state.channel
  const draft = Dashboard.draft
  const message = Daybook.message(state, draft)
  let digest
  if (channel !== '本地模拟') {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(message))
    digest = Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
  }
  const prior = state.receipts.find(
    (r) => r.channel === channel && (r.digest ? r.digest === digest : r.version === state.version)
  )
  confirmation = { action: 'notify', confirmed: true, draft, channel, message, retry: prior?.id }
  const simulated = channel === '本地模拟'
  const sent = prior && ['sent', 'sending'].includes(prior.delivery)
  const label = simulated ? '模拟发送' : sent ? '此版本已发送或正在发送' : '确认发送到' + channel + '群'
  dialog(
    '通知预览 · ' + channel,
    `<p>${simulated ? '只在本机生成一条模拟记录，不向外发送。' : '请核对以下全部内容。确认后将发到已配置的群，群成员均可看到。'}</p>
    <div class="box">${esc(message)}</div>
    ${prior?.delivery === 'unknown' ? '<p class="error">上一次送达结果未知。请先检查群记录，避免重复发送。</p>' : ''}
    <button class="btn primary" data-do="confirm" ${sent ? 'disabled' : ''}>${label}</button>`
  )
}
function records() {
  dialog(
    '通知记录 · ' + state.day,
    state.receipts
      .map(
        (r) =>
          `<div class="box"><div class="between"><b>${esc(r.channel)}</b>${statusNames[r.delivery]}</div><div class="small">${new Date(r.time).toLocaleTimeString('zh-CN')} · 当天数据版本 ${r.version}</div></div>`
      )
      .join('') || '<p class="muted">这天还没有发送记录。保存任务不会自动发送通知。</p>'
  )
}
function rows() {
  dialog(
    '任务表 · ' + state.day,
    `<p>${local ? '当前是浏览器记录，尚未连接数据库。' : '来自本机 SQLite 的 tasks 表。'}结果为空表示还没完成。</p>
    <table><thead><tr><th>id</th><th>title · 任务</th><th>result · 成果</th></tr></thead>
    <tbody>${state.tasks.map((t) => `<tr><td>${t.id}</td><td>${esc(t.title)}</td><td>${esc(t.result) || '空'}</td></tr>`).join('') || '<tr><td colspan="3">这一天没有任务</td></tr>'}</tbody></table>
    <p class="muted">按 day 字段查询当天记录。新增会写入一行，填写成果会更新原来那行，删除会移除该行。</p>`
  )
}
function download() {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([Dashboard.draft.body], { type: 'text/plain;charset=utf-8' }))
  link.download =
    state.day +
    (Dashboard.draft.span === 1 ? '-我的日报' : '-近' + Dashboard.draft.span + '天小结') +
    '.txt'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
async function copy(body = Dashboard.draft.body, success = '已复制日报') {
  try {
    await navigator.clipboard.writeText(body)
    toast(success)
  } catch {
    dialog(
      '手动复制',
      '<textarea aria-label="日报正文" id="manual" rows="10" readonly>' + esc(body) + '</textarea>'
    )
    $('manual').select()
  }
}
document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-do]')
  if (!button || busy || !state) return
  const [action, param] = button.dataset.do.split(':')
  const id = Number(param)
  const task = state.tasks.find((t) => t.id === id)
  switch (action) {
    case 'prev':
    case 'next':
    case 'today': {
      if ($('add').elements.title.value.trim() && !confirm('输入的任务还没添加，放弃并切换日期？'))
        return
      const d = new Date(state.day + 'T12:00:00')
      d.setDate(d.getDate() + (action === 'next' ? 1 : -1))
      load(action === 'today' ? key() : key(d))
      break
    }
    case 'examples':
      dialog('选择一个示例', examples())
      break
    case 'example':
      save({ action: 'add', title: Daybook.examples[id][1] })
      break
    case 'complete':
    case 'edit':
      taskForm(task, action === 'complete')
      break
    case 'delete':
    case 'reopen':
      if (confirm(action === 'delete' ? '删除这项任务和已记录的成果？' : '清除成果并改回待跟进？'))
        save({ action, id })
      break
    case 'close':
      panel.close()
      break
    case 'plan':
      dialog(
        '明日计划',
        `<form id="plan"><label>明天先做什么？<textarea name="plan" rows="4" maxlength="400" autofocus placeholder="例如，上午整理好销售简报。">${esc(state.plan)}</textarea></label><button class="btn primary">保存计划</button></form>`
      )
      break
    case 'rows':
      rows()
      break
    case 'receipts':
      records()
      break
    case 'download':
      download()
      break
    case 'copy':
      copy()
      break
    case 'preview':
      try {
        busy = true
        await preview()
      } catch (err) {
        error(err.message)
      } finally {
        busy = false
      }
      break
    case 'confirm':
      save(confirmation)
      break
    default:
      if (!Desktop.action(action, id)) Dashboard.action(action, id)
  }
})
document.addEventListener('submit', (event) => {
  event.preventDefault()
  if (!state || busy) return
  const form = event.target
  const fields = Object.fromEntries(new FormData(form))
  if (form.id === 'site' || form.id === 'revision') {
    try {
      Dashboard.submit(form, fields)
    } catch (err) {
      error(err.message)
    }
    return
  }
  const action = form.id === 'entry' ? (form.dataset.finish === 'true' ? 'complete' : 'edit') : form.id
  save({ action, ...fields, id: Number(form.dataset.id) })
})
panel.addEventListener('cancel', (event) => {
  if (busy) event.preventDefault()
})
Desktop.start()
load(key())
