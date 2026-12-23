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
function icon(name, size = 17) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><use href="#lucide-${name}"/></svg>`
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
    <button class="icon" data-do="close" aria-label="关闭">${icon('x', 21)}</button></div>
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
    AIReports.sync()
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
    if (input.action === 'move') Matrix.render()
    else render(input.action === 'add' ? state.tasks.at(-1).id : undefined)
    if (newlyDone)
      Desktop.celebrate(
        input.id,
        state.tasks.every((task) => task.result)
      )
    if (input.action === 'notify') toast(statusNames[state.delivery])
    else if (temporary) toast('未能写入浏览器存储，关闭前请下载日报')
  } catch (err) {
    if (input.action === 'move') Matrix.render()
    error(err.message)
  } finally {
    busy = false
    if (confirm) confirm.disabled = false
  }
}
function examples() {
  return `<div class="suggestions">${Daybook.examples.map(([name, title], i) => `<button class="example" data-do="example:${i}"><b class="e${i}">${name}</b><span>${title}</span>${icon('plus')}</button>`).join('')}</div>`
}
function render(added) {
  const { day, tasks, channel } = state
  const date = new Date(day + 'T12:00:00')
  const done = tasks.filter((t) => t.result).length
  $('day-title').innerHTML =
    `${date.getMonth() + 1} 月 ${date.getDate()} 日<span>星期${'日一二三四五六'[date.getDay()]}</span>`
  document.querySelector('[data-do=today]').hidden = day === key()
  $('mode').textContent = local ? (temporary ? '仅本次打开有效' : '保存在浏览器') : '保存在本机 SQLite'
  Desktop.progress(done, tasks.length)
  Matrix.render(added)
  $('plan-text').textContent = state.plan
  document.querySelector('[data-do=plan]').textContent = state.plan ? '编辑' : '添加计划'
  Dashboard.sync()
  $('notice').textContent =
    channel === '本地模拟' ? '本地模拟 · 未外发' : channel + '机器人 · 确认后才会发到群里'
}
let picked = Daybook.schedule()
function pickTime(time) {
  picked = time
  $('add').elements.title.placeholder = time.start ? '任务名称' : '添加待办，如 14:30 剪片'
  $('picked-time').textContent = Daybook.timeLabel(time) || '时间'
  $('pick-time').classList.toggle('scheduled', Boolean(time.start))
  $('pick-time').setAttribute('aria-label', '设置计划时间 ' + Daybook.timeLabel(time))
}
$('add').addEventListener('reset', () => pickTime(Daybook.schedule()))

function timeFields(time, label = '计划时间') {
  return `<div class="times">
    <div class="between"><span>${label}</span>
      <button type="button" class="link" data-do="clear-time">清除时间</button></div>
    <div class="time-inputs">
      <label><span>开始</span><input type="time" name="start" aria-label="开始时间" value="${esc(time.start || '')}"></label>
      <span>–</span>
      <label><span>结束</span><input type="time" name="end" aria-label="结束时间" value="${esc(time.end || '')}"></label>
    </div>
    <small class="muted">可只填开始时间，也可以留空。</small>
  </div>`
}
function timeDialog() {
  const parsed = Daybook.quickTask($('add').elements.title.value)
  dialog(
    '安排时间',
    `<form id="schedule">
    ${timeFields(parsed.start ? parsed : picked, state.day.replaceAll('-', '.'))}
    <button class="btn primary">确定</button>
    </form>`
  )
}
function taskForm(t, focusTime) {
  const example = Daybook.examples.find((e) => e[1] === t.title)
  dialog(
    t.result ? '已完成的任务' : '编辑任务',
    `<form id="entry" data-id="${t.id}">
      <div class="task-context" data-zone="${Daybook.zone(t)}">${state.day.replaceAll('-', '.')}<span>${Matrix.description(t)}</span></div>
      <label>任务名称<input name="title" required maxlength="80" value="${esc(t.title)}"></label>
      ${timeFields(t)}
      <label>完成成果<textarea name="result" rows="2" maxlength="500" ${t.result ? 'required' : ''}
        placeholder="${esc(example?.[2] || '完成后再填写，例如，录好 15 秒片头。')}">${esc(t.result)}</textarea></label>
      <div class="between task-actions">
        <button class="danger" type="button" data-do="delete:${t.id}">删除</button>
        ${t.result ? `<button type="button" class="link" data-do="reopen:${t.id}">改回待跟进</button>` : ''}
        <button class="btn primary">保存修改</button>
      </div>
    </form>`
  )
  const form = $('entry')
  if (focusTime) form.elements.start.focus()
  if (!t.result) {
    form.elements.result.addEventListener('input', () => {
      form.querySelector('.primary').textContent = form.elements.result.value.trim()
        ? '完成并记录'
        : '保存修改'
    })
  }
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
    `<p>${local ? '当前是浏览器记录，尚未连接数据库。' : '来自本机 SQLite 的 tasks 表。'}成果为空表示还没完成。拖动任务会更新重要程度和紧急程度。</p>
    <table><thead><tr><th>id</th><th>title · 任务</th><th>所在象限</th><th>result · 成果</th></tr></thead>
    <tbody>${state.tasks.map((t) => `<tr><td>${t.id}</td><td>${esc(t.title)}<small class="table-time">${esc(Daybook.timeLabel(t))}</small></td><td>${Daybook.zones[Daybook.zone(t)] || '未分区'}</td><td>${esc(t.result) || '空'}</td></tr>`).join('') || '<tr><td colspan="4">这一天没有任务</td></tr>'}</tbody></table>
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
      '<textarea aria-label="要复制的内容" id="manual" rows="10" readonly>' + esc(body) + '</textarea>'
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
      if (
        ($('add').elements.title.value.trim() || picked.start) &&
        !confirm('输入的任务还没添加，放弃并切换日期？')
      )
        return
      const d = new Date(state.day + 'T12:00:00')
      d.setDate(d.getDate() + (action === 'next' ? 1 : -1))
      load(action === 'today' ? key() : key(d))
      break
    }
    case 'matrix-help':
      dialog(
        '待办四象限',
        `<p>从中心的 0 看，沿 X 轴向右更紧急，沿 Y 轴向上更重要。拖动时，标签中心所在的象限会亮起。</p>
        <p>白色圆点表示还没分区。点任务就能修改名称、安排时间和记录成果。</p>
        <p>也可以直接输入「14:30 剪片」或「14:30-15:30 剪片」。时间属于当前选中的日期。</p>
        <p class="muted">用 Tab 选中任务，再用方向键移动。按住 Shift 可微调，拖动时按 Esc 取消。</p>`
      )
      break
    case 'schedule':
      try {
        timeDialog()
      } catch (err) {
        error(err.message)
      }
      break
    case 'clear-time': {
      const fields = button.form.elements
      fields.start.value = fields.end.value = ''
      $('error').textContent = ''
      break
    }
    case 'start-task':
      $('add').elements.title.focus()
      break
    case 'examples':
      dialog('选择一个示例', examples())
      break
    case 'example':
      save({ action: 'add', title: Daybook.examples[id][1] })
      break
    case 'complete':
      taskForm(task, Boolean(event.target.closest('time')))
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
    case 'deepseek':
      Assistant.settings()
      break
    case 'clear-deepseek':
      if (confirm('清除保存在此工作台的 DeepSeek 密钥？')) Assistant.configure(null)
      break
    case 'weather':
      Assistant.weather()
      break
    case 'outfit':
      Assistant.outfit()
      break
    case 'rows':
      rows()
      break
    case 'view':
      AIReports.sync(param)
      break
    case 'ai-source':
      AIReports.source()
      break
    case 'copy-db':
      panel.close()
      AIReports.copyPath()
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
  if (form.id === 'key-form') return Assistant.configure(form.elements.secret.value.trim())
  if (form.id === 'city-form') return Assistant.query(form.elements.city.value.trim())
  const fields = Object.fromEntries(new FormData(form))
  if (form.id === 'site' || form.id === 'revision') {
    try {
      Dashboard.submit(form, fields)
    } catch (err) {
      error(err.message)
    }
    return
  }
  try {
    if (form.id === 'schedule') {
      const time = Daybook.schedule(fields.start, fields.end)
      const title = $('add').elements.title
      title.value = Daybook.quickTask(title.value).title
      pickTime(time)
      panel.close()
      title.focus()
    } else if (form.id === 'add') {
      const task = Daybook.quickTask(fields.title)
      Daybook.check(task.title, '请写下任务名称')
      save({ action: 'add', ...picked, ...task })
    } else if (form.id === 'entry') {
      const action = fields.result.trim() ? 'complete' : 'edit'
      save({ action, ...fields, id: Number(form.dataset.id) })
    } else save({ action: form.id, ...fields })
  } catch (err) {
    error(err.message)
  }
})
panel.addEventListener('close', () => {
  if (!panel.open) Assistant.closed()
})
panel.addEventListener('cancel', (event) => {
  if (busy) event.preventDefault()
})
Desktop.start()
load(key())
