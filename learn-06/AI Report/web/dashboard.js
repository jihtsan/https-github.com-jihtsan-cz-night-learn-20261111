'use strict'
// 用户自定义的网站和编辑稿只保留在当前浏览器。它们不参与模型请求。
const Dashboard = (() => {
  const defaults = [
    ['WorkBuddy', 'https://www.workbuddy.cn/'],
    ['腾讯文档', 'https://docs.qq.com/'],
    ['飞书', 'https://www.feishu.cn/'],
    ['DeepSeek', 'https://chat.deepseek.com/'],
    ['GitHub', 'https://github.com/'],
  ]
  let links,
    span = 1,
    draft,
    previous,
    autoTarget,
    scope,
    controller,
    scheduled,
    pending = false
  const cache = new Map()
  function remember(key, value) {
    cache.set(key, value)
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      toast('浏览器无法保存设置，关闭前请下载日报')
    }
  }
  function recall(key) {
    if (cache.has(key)) return cache.get(key)
    try {
      return JSON.parse(localStorage.getItem(key))
    } catch {
      return null
    }
  }
  // 只读随网页提供的官网图标，打开工作台时不向书签网站发请求。
  const siteIcons = {
    'workbuddy.cn': 'icons/workbuddy.svg',
    'docs.qq.com': 'icons/tencent-docs.svg',
    'feishu.cn': 'icons/feishu.png',
    'deepseek.com': 'icons/deepseek.svg',
    'github.com': 'icons/github.svg',
  }
  function siteIcon(name, url) {
    const host = new URL(url).hostname.replace(/^www\./, '')
    const domain = host === 'chat.deepseek.com' ? 'deepseek.com' : host
    const letter = esc(Array.from(name)[0].toUpperCase())
    if (!Object.hasOwn(siteIcons, domain)) return letter
    return `<img src="${siteIcons[domain]}" alt="${letter}" />`
  }
  function renderLinks() {
    if (!links) {
      try {
        links = recall('daybook-links')?.map((l) => Daybook.shortcut(l.name, l.url))
      } catch {}
      links ??= defaults.map(([name, url]) => Daybook.shortcut(name, url))
    }
    $('links').innerHTML =
      links
        .map(
          ({ name, url }, i) =>
            `<a href="${esc(url)}" title="${esc(url)}" rel="noopener noreferrer" target="_blank"><b class="mark m${i % 5}" aria-hidden="true">${siteIcon(name, url)}</b><span>${esc(name)}</span></a>`
        )
        .join('') +
      '<button class="new-link" data-do="shortcut" aria-label="添加网址">' +
      '<b class="mark">' +
      icon('plus') +
      '</b><span>添加</span></button>'
  }
  function manage() {
    dialog(
      '我的常用网站',
      `<p class="muted">保存在本浏览器。点击网站名称可以修改。</p>
      <div>${links
        .map(
          ({ name, url }, i) => `<div class="site between">
      <button data-do="shortcut:${i}"><span>${esc(name)}<small>${esc(new URL(url).hostname)}</small></span>${icon('pencil')}</button>
      <button class="danger" data-do="remove:${i}">移除</button></div>`
        )
        .join('')}</div>
      <button data-do="shortcut" class="btn primary">${icon('plus')}添加网址</button>`
    )
  }
  function shortcutForm(i) {
    const link = links[i]
    dialog(
      link ? '编辑网址' : '添加网址',
      `<form id="site" data-id="${link ? i : -1}">
      <label>网站名称<input name="name" maxlength="20" required autofocus placeholder="例如，门店报表" value="${esc(link?.name || '')}"></label>
      <label>网址<input name="url" type="url" maxlength="1000" required placeholder="https://…" value="${esc(link?.url || '')}"></label>
      <p class="muted">会在新标签页中打开。请勿放入密钥或机器人地址。</p>
      <button class="btn primary">保存网址</button></form>`
    )
  }
  function setDraft(body, kind) {
    draft = { span, stamp: Daybook.stamp(state, span), body, kind }
    previous = null
    remember(scope, kind === 'local' ? null : draft)
    showReport()
  }
  function sync() {
    renderLinks()
    const key = 'daybook-draft-' + state.day + '-' + span
    const stamp = Daybook.stamp(state, span)
    if (key === scope && draft?.stamp === stamp && (!autoTarget || autoTarget === state.ai)) {
      showReport()
      return
    }
    stopRequest()
    if (key !== scope || autoTarget !== state.ai) autoTarget = null
    scope = key
    const saved = recall(key)
    previous = saved && saved.stamp !== stamp ? saved : null
    if (saved && !previous) draft = saved
    else {
      draft = { span, stamp, body: Daybook.report(state, span), kind: 'local' }
      if (autoTarget && Daybook.hasContent(state, span)) {
        pending = true
        scheduled = setTimeout(generate, 1000)
      }
    }
    showReport()
  }
  function stopRequest() {
    clearTimeout(scheduled)
    controller?.abort()
    pending = false
  }
  function showReport() {
    const ready = Daybook.hasContent(state, span)
    const start = Daybook.range(state.day, span).at(-1)
    $('report-date').textContent = (span === 1 ? state.day : start + ' 至 ' + state.day).replaceAll(
      '-',
      '.'
    )
    document
      .querySelectorAll('[data-do^="span:"]')
      .forEach((b) => b.setAttribute('aria-pressed', b.dataset.do === 'span:' + span))
    const label = { local: '本机汇总', model: 'AI 草稿 · 请核对', manual: '已手动编辑' }[draft.kind]
    $('source').textContent = pending ? 'AI 正在整理…' : label + (autoTarget ? ' · 自动更新中' : '')
    const blanks = [
      '完成待办，写下成果，就会出现在这里。',
      '还没有待跟进的事。',
      '在四象限下写下明天的第一件事。',
    ]
    document.querySelector('.report').classList.toggle('empty', !ready)
    document.querySelector('.report').classList.toggle('thinking', pending)
    if (!ready) {
      $('report').innerHTML =
        '<div class="waiting"><div class="orb" aria-hidden="true"><div></div></div><h3>还没有工作记录</h3><p>写下第一件待办，日报就会开始更新。</p></div>'
    } else if (draft.kind === 'local') {
      $('report').innerHTML = Daybook.sections(state, span)
        .map(([title, items], i) => {
          let body = '<p class="muted">' + blanks[i] + '</p>'
          if (items.length) {
            body =
              i === 1 && span === 1
                ? '<p>' + items.map(esc).join('、') + '</p>'
                : '<ul>' + items.map((v) => '<li>' + esc(v) + '</li>').join('') + '</ul>'
          }
          return `<div class="chunk"><h3>${title}</h3>${body}</div>`
        })
        .join('')
    } else $('report').innerHTML = '<div class="prose">' + esc(draft.body) + '</div>'
    document
      .querySelectorAll('.actions .btn,[data-do=revise]')
      .forEach((b) => (b.disabled = !ready || pending))
    document.querySelector('[data-do=restore]').hidden = pending || draft.kind === 'local'
    document.querySelector('[data-do=old]').hidden = !previous
    const action = state.deepSeek ? 'DeepSeek 整理' : 'AI 整理'
    document.querySelector('[data-do=ai]').innerHTML =
      icon('sparkles') + (pending ? '停止整理' : autoTarget ? '停止自动整理' : action)
  }
  function stopAI() {
    if (!pending && !autoTarget) return
    stopRequest()
    autoTarget = null
    showReport()
  }
  function aiDialog() {
    if (pending || autoTarget) return stopAI()
    const source = Daybook.report(state, span)
    const instructions = state.ai
      ? `<p>将以下记录交给 <b>${esc(state.ai)}</b> 整理。请先去掉隐私信息，云端模型可能计费。结果会替换当前草稿，不会发到群里。</p>
        <div class="box">${esc(source)}</div>
        <label class="inline"><input type="checkbox" id="auto">本页保存任务或计划后自动重新整理</label>
        <p class="muted">切换日期或范围、手动编辑、刷新都会停止。自动整理会再次将所选范围的记录交给此服务。</p>
        <button data-do="generate" class="btn primary">同意并整理</button>`
      : `<p>当前为本机汇总，未连接大模型。先检查隐私，再复制以下内容到 WorkBuddy。生成后用「编辑正文」贴回。</p>
      <div class="box">${esc(Daybook.instruction + '\n\n' + source)}</div>
      <button class="btn primary" data-do="prompt">复制给 WorkBuddy</button>
      <button class="btn" data-do="deepseek">配置 DeepSeek</button>`
    dialog(
      'AI 整理日报',
      Daybook.hasContent(state, span)
        ? instructions
        : '<p>先添加一件待办或写下计划，也可以选择有记录的日期范围。</p>' +
          (state.ai ? '' : '<button class="btn" data-do="deepseek">配置 DeepSeek</button>')
    )
  }
  async function generate() {
    controller = new AbortController()
    const { signal } = controller
    const { stamp } = draft
    pending = true
    showReport()
    try {
      const result = await api(state.day, { action: 'summarize', span, stamp, target: state.ai }, signal)
      if (signal.aborted) return
      pending = false
      setDraft(result.body, 'model')
    } catch (err) {
      if (signal.aborted) return
      autoTarget = null
      pending = false
      showReport()
      error(err.message)
    }
  }
  function action(name, id) {
    switch (name) {
      case 'links':
        manage()
        break
      case 'shortcut':
        shortcutForm(id)
        break
      case 'remove':
        if (confirm('从常用网站移除「' + links[id].name + '」？')) {
          links.splice(id, 1)
          remember('daybook-links', links)
          renderLinks()
          manage()
        }
        break
      case 'span':
        span = id
        sync()
        break
      case 'ai':
        aiDialog()
        break
      case 'prompt':
        panel.close()
        copy(Daybook.instruction + '\n\n' + Daybook.report(state, span), '已复制提示词和记录')
        break
      case 'generate':
        autoTarget = $('auto').checked ? state.ai : null
        panel.close()
        generate()
        break
      case 'revise':
        dialog(
          '编辑日报正文',
          `<form id="revision"><label>复制、下载和发送都会使用这份正文。<textarea name="body" rows="11" required autofocus>${esc(draft.body)}</textarea></label><p class="muted">保存后停止 AI 自动更新。记录改变时会重新汇总，可查看上次草稿。</p><button class="btn primary">保存正文</button></form>`
        )
        break
      case 'old':
        dialog(
          '上次草稿 · 记录已变化',
          '<p>仅供参考。请核对最新记录后再编辑。</p><div class="box">' + esc(previous.body) + '</div>'
        )
        break
      case 'restore':
        if (confirm('放弃当前草稿并恢复本机汇总？')) {
          autoTarget = null
          setDraft(Daybook.report(state, span), 'local')
        }
        break
      case 'bot':
        dialog(
          '机器人 · ' + state.channel,
          `<p>${state.channel === '本地模拟' ? '当前仅做本地模拟，不会向群里发消息。' : '点「发给机器人」预览全文，确认后发到已配置的群。'}</p>
        <div class="box">1. 在企业微信或飞书的测试群添加自定义机器人，复制 Webhook。\n2. 在 AI Report 目录创建 .env 文件，写入 ROBOT_WEBHOOK=完整地址。飞书签名另填 FEISHU_SECRET。\n3. 停止旧服务，在该目录运行 node --env-file=.env server.mjs --open。</div><p class="muted">单文件版始终模拟。数据库版的任务独立保存。请勿将 Webhook 加入常用网站或截图分享。</p>`
        )
        break
    }
  }
  function submit(form, fields) {
    if (form.id === 'site') {
      const item = Daybook.shortcut(fields.name, fields.url)
      const i = Number(form.dataset.id)
      if (i === -1) links.push(item)
      else links[i] = item
      remember('daybook-links', links)
      renderLinks()
    } else {
      Daybook.check(fields.body.trim(), '请填写日报正文')
      autoTarget = null
      setDraft(fields.body.trim(), 'manual')
    }
    panel.close()
  }
  return {
    sync,
    stopAI,
    action,
    submit,
    get draft() {
      return draft
    },
  }
})()
