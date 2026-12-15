'use strict'
// 只读独立的日报。轮询不重载工作台，不改动待办、输入框或个人草稿。
const AIReports = (() => {
  const seconds = 30
  let view, day, database, interval, request, lastBody

  function empty(title, text) {
    $('ai-empty-title').textContent = title
    $('ai-empty-text').textContent = text
    $('ai-empty').hidden = false
    $('ai-content').hidden = true
    $('ai-content').replaceChildren()
    $('ai-updated').textContent = ''
    lastBody = undefined
  }

  function display(report) {
    if (!report) {
      empty('这一天还没有日报', '定时任务写入后，内容会自动显示在这里。')
      return
    }
    const raw = report.updated_at
    const stamp = new Date(/^\d{4}-\d\d-\d\d /.test(raw) ? raw.replace(' ', 'T') + 'Z' : raw)
    const clock = stamp.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    $('ai-updated').textContent = Number.isNaN(+stamp)
      ? ''
      : (key(stamp) === day ? '' : key(stamp) + ' ') + clock + ' 更新'
    // 正文以纯文本显示。支持以 ## 开头的小标题，绝不执行外部内容。
    if (lastBody === report.body) return
    const blocks = document.createDocumentFragment()
    for (const [index, text] of report.body.split(/^##[ \t]+(.+)$/gm).entries()) {
      if (!text.trim()) continue
      const el = document.createElement(index % 2 ? 'h3' : 'p')
      el.textContent = text.trim()
      blocks.append(el)
    }
    $('ai-content').replaceChildren(blocks)
    $('ai-empty').hidden = true
    $('ai-content').hidden = false
    lastBody = report.body
  }

  function status(failed) {
    $('ai-status').classList.toggle('offline', failed)
    const line = failed ? '连接中断' : '每 ' + seconds + ' 秒刷新'
    if ($('ai-status').textContent !== line) $('ai-status').textContent = line
    $('ai-note').textContent = failed
      ? lastBody
        ? '保留上次内容，稍后重试'
        : '稍后自动重试'
      : '本机 SQLite · 只读'
  }

  async function refresh() {
    const controller = new AbortController()
    request = controller
    const timeout = setTimeout(() => controller.abort(), 10000)
    try {
      const res = await fetch('/api/ai-report?day=' + day, {
        signal: controller.signal,
        cache: 'no-store',
      })
      if (!res.ok) throw new Error('读取失败')
      const data = await res.json()
      if (request !== controller || data.day !== day) return
      database = data.database
      display(data.report)
      status(false)
    } catch {
      if (request !== controller) return
      if (!lastBody) empty('暂时读不到日报', '请检查本机工作台服务是否正在运行。')
      status(true)
    } finally {
      clearTimeout(timeout)
      if (request === controller) request = null
    }
  }

  function watch() {
    clearInterval(interval)
    request?.abort()
    request = null
    if (view !== 'ai' || local || document.hidden) return
    refresh()
    interval = setInterval(refresh, seconds * 1000)
  }
  document.addEventListener('visibilitychange', watch)

  function sync(next = view ?? (local ? 'personal' : 'ai')) {
    const ai = next === 'ai'
    if (ai && view === 'personal') Dashboard.stopAI()
    view = next
    $('personal-view').hidden = $('ranges').hidden = ai
    $('ai-view').hidden = !ai
    $('ai-status').hidden = !ai || local
    $('ai-foot').hidden = !ai || local
    document
      .querySelectorAll('.report-tabs button')
      .forEach((btn) => btn.setAttribute('aria-pressed', btn.dataset.do === 'view:' + view))
    if (day !== state.day) {
      day = state.day
      $('ai-day').dateTime = day
      $('ai-day').textContent = day.replaceAll('-', '.')
      if (local) {
        empty('请打开数据库版', '先运行 learn-06 里的启动脚本，再查看 AI 日报。')
        $('ai-local-link').hidden = false
      } else {
        empty('正在读取日报', '')
        status(false)
      }
    }
    watch()
  }

  function source() {
    dialog(
      'AI 日报数据源',
      '<p>外部定时任务写入本机 SQLite。工作台按所选日期读取，不会调用模型或发送消息。</p>' +
        '<div class="box">' +
        esc(database || 'learn-06/.workshop/personal.sqlite') +
        '</div>' +
        '<p>表名 <b>ai_reports</b>。day 填本地日期（YYYY-MM-DD），body 填纯文本，updated_at 记录 UTC 更新时间。每个日期保留一份日报。</p>' +
        (database ? '<button class="btn primary" data-do="copy-db">复制数据库路径</button>' : '')
    )
  }
  return { sync, source, copyPath: () => copy(database, '已复制数据库路径') }
})()
