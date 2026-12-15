// 单机网页和 SQLite 服务端使用同样的任务规则与日报格式。
const Daybook = (() => {
  const examples = [
    ['销售', '整理客户跟进记录', '例如，回访 3 位客户，约好周五演示产品。'],
    ['运营', '核对门店本周销售额', '例如，本周 1.2 万元，比上周多 2,000 元。'],
    ['教学', '准备一份课堂练习', '例如，写好 3 道练习题，补齐了参考答案。'],
    ['学习', '做一个个人导航页', '例如，已加入 6 个网址，能按名称搜索。'],
  ]
  function check(ok, message) {
    if (!ok) throw new Error(message)
  }
  function validDay(day) {
    check(
      typeof day === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(day) &&
        Number.isFinite(Date.parse(day)) &&
        new Date(day).toISOString().slice(0, 10) === day,
      '日期无效'
    )
    return day
  }
  function empty(day) {
    return { day: validDay(day), tasks: [], plan: '', version: 0, receipts: [] }
  }
  function text(value, limit, optional = false) {
    check(
      typeof value === 'string' && (optional || value.trim()) && value.length <= limit,
      '请检查内容，最多填写 ' + limit + ' 字'
    )
    return value.trim()
  }
  function update(state, input) {
    check(input.version === state.version, '记录已变化，请刷新后再试')
    const { action, id } = input
    const next = { ...state, version: state.version + 1, tasks: state.tasks.slice() }
    if (action === 'plan') {
      next.plan = text(input.plan, 400, true)
    } else if (action === 'add') {
      next.tasks.push({ id: next.version, title: text(input.title, 80), result: '' })
    } else {
      const index = state.tasks.findIndex((t) => t.id === id)
      check(index !== -1, '找不到这件事')
      const task = state.tasks[index]
      if (action === 'delete') next.tasks.splice(index, 1)
      else if (action === 'edit') next.tasks[index] = { ...task, title: text(input.title, 80) }
      else if (action === 'complete') next.tasks[index] = { ...task, result: text(input.result, 500) }
      else if (action === 'reopen') next.tasks[index] = { ...task, result: '' }
      else throw new Error('未知操作')
    }
    return next
  }
  function sections(state) {
    const done = state.tasks.filter((t) => t.result)
    const todo = state.tasks.filter((t) => !t.result)
    return [
      ['完成与成果', done.map((t) => t.title + ' · ' + t.result)],
      ['待跟进', todo.map((t) => t.title)],
      ['明日计划', state.plan ? [state.plan] : []],
    ]
  }
  const hasContent = (state) => Boolean(state.tasks.length || state.plan)
  function report(state) {
    const lines = ['我的日报　' + state.day]
    for (const [title, entries] of sections(state)) {
      if (entries.length) lines.push(title + '\n' + entries.map((value) => '• ' + value).join('\n'))
    }
    return lines.join('\n\n')
  }
  function message(state) {
    check(hasContent(state), '请先添加任务或计划')
    const body = '【AI夜校】' + report(state)
    check(
      new TextEncoder().encode(body).length <= 2000,
      '内容超过课堂消息上限（2000 字节），可改为下载日报'
    )
    return body
  }
  return { examples, validDay, empty, update, sections, hasContent, report, message, check }
})()
if (typeof module !== 'undefined') module.exports = Daybook
