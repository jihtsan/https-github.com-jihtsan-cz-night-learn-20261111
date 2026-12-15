// 浏览器单机练习和 Node 服务端共用这些规则。联网时由服务端重新校验每次操作。
const Workshop = (() => {
  const project = '周六 AI 体验课'
  const facts =
    '12 月 19 日（周六）14:00–15:30，创享空间 302 室，30 个席位。面向零基础学员，带笔记本电脑。目标是做出一个能搜索的个人导航页。'
  const data = '模拟报名数据（报名 / 已确认）　社群 18 / 15，海报 12 / 9，老学员推荐 8 / 6。'
  const people = [
    { name: '夏宁', role: '项目负责人', duty: '明确需求、验收各岗位成果，导出分工明确的活动执行手册。' },
    { name: '林晓', role: '招募运营', duty: '让学员知道为什么来、带什么、如何报名。课后收集反馈。' },
    { name: '陈墨', role: '课程设计', duty: '排出 90 分钟的教学流程，准备可当堂完成的练习。' },
    { name: '周禾', role: '现场执行', duty: '安排开场、签到和设备检查，给突发情况准备替代方案。' },
    { name: '顾言', role: '数据分析', duty: '核对报名和确认人数，判断是否还需要招募。' },
  ]
  const states = ['待认领', '进行中', '待验收', '已交付']
  const specs = [
    [
      1,
      '撰写学员招募通知',
      '一条可直接发到微信群的招募文案',
      ['说清时间、地点和席位数量', '包含报名方式、携带物品和学习成果', '全文不超过 150 字'],
      '周六一起做个人导航页！12 月 19 日 14:00–15:30，创享空间 302 室，零基础也能参加。带上笔记本电脑，当场做出能搜索的专属首页。限 30 人，回复“报名”参加，以收到确认消息为准。',
    ],
    [
      2,
      '编排 90 分钟教学流程',
      '一份标明时间和负责人分工的流程表',
      ['各环节合计 90 分钟', '至少留 40 分钟给学员动手', '有明确的展示和验收环节'],
      '14:00–14:10　现场执行带领签到，讲师展示成品。\n14:10–14:25　讲师演示如何创建分类和搜索框。\n14:25–15:10　学员独立制作，讲师巡回帮助。\n15:10–15:25　两人互测链接和搜索，展示两份作品。\n15:25–15:30　招募运营收集反馈。',
    ],
    [
      2,
      '设计导航页实操题',
      '一张含操作步骤和自测方法的任务单',
      ['任务能在 45 分钟内完成', '写出具体操作步骤', '至少给出两个能验证结果的检查点'],
      '用 45 分钟做你的上网首页。\n1. 选学习、工作、生活三个分类，每类收集两个网址。\n2. 请 AI 生成卡片式页面，加入按名称搜索。\n3. 自测：逐一打开六个链接，核对目的地。搜索一个已有名称，仅显示匹配卡片。清空搜索，再次看到六个入口。\n提交页面文件和一张搜索结果截图。',
    ],
    [
      3,
      '安排签到与设备检查',
      '一份包含应急预案的现场执行清单',
      ['列出至少三个时间节点和责任人', '覆盖签到、网络和投影', '说明断网后的备选方案'],
      '13:15　现场执行到 302 室检查投影、插座与访客网络。\n13:30　课程设计用讲师电脑试播，向组员分发离线练习包。\n13:45　招募运营按确认名单签到，现场执行引导入座。\n14:00　现场执行汇报实到人数。断网时打开练习包中的本地页面，先练搜索和分类，网络恢复后再用 AI 修改。',
    ],
    [
      4,
      '核对报名与席位',
      '一份给负责人的渠道分析与席位建议',
      ['按三个渠道列出报名和确认人数', '计算总体确认率并说明分母', '依据 30 人容量给出下一步建议'],
      '社群 18 人报名、15 人确认，海报 12 人报名、9 人确认，老学员推荐 8 人报名、6 人确认。\n合计报名 38 人，确认 30 人。确认率为 30 ÷ 38 ≈ 78.9%。\n30 个席位已满，暂停招募。向其余 8 人征询候补意愿，如有取消再按登记顺序递补。',
    ],
    [
      1,
      '制作课后反馈问卷',
      '一份可复制到群里的三题小问卷',
      ['包含一项量化评分', '核实是否完成导航页', '留一道开放题并说明填写方式'],
      '请按题号私信助教，用一分钟告诉我们这次体验如何。\n1. 今天的练习对你有多大帮助？请打 1–5 分，1 分表示没有帮助，5 分表示非常有用。\n2. 你的导航页做到哪一步了？A 能搜索，B 做出了页面但还不能搜索，C 尚未完成。\n3. 如果再给你 15 分钟，你最希望老师带你解决哪个问题？',
    ],
  ]
  const deliver = '提交验收',
    accept = '验收通过',
    revise = '退回修改'
  function initial() {
    return specs.map(([job, title, output, checks, sample], i) => ({
      id: i + 1,
      job,
      title,
      output,
      checks,
      sample,
      stage: 0,
      owner: null,
      version: 0,
      body: '',
      note: '',
    }))
  }
  function requireThat(ok, message) {
    if (!ok) throw new Error(message)
  }
  function field(value, max) {
    requireThat(
      typeof value === 'string' && value.trim() && value.length <= max,
      '请完整填写，最多 ' + max + ' 字'
    )
    return value.trim()
  }
  function apply(tasks, actor, input) {
    requireThat(Number.isInteger(actor) && people[actor], '请选择有效成员')
    const { action, id, version } = input
    const lead = actor === 0
    let task, label
    if (action === 'create') {
      requireThat(lead, '只有负责人能发布任务')
      requireThat(Number.isInteger(input.job) && input.job > 0 && people[input.job], '请选择岗位')
      task = {
        id: tasks.length + 1,
        job: input.job,
        title: field(input.title, 40),
        output: field(input.output, 100),
        checks: [field(input.check, 160)],
        sample: '',
        stage: 0,
        owner: null,
        version: 0,
        body: '',
        note: '',
      }
      label = '发布任务'
    } else {
      const original = tasks.find((t) => t.id === id)
      requireThat(original && version === original.version, '任务已变更，请刷新后再试')
      task = { ...original }
      if (action === 'claim') {
        requireThat(!lead && task.stage === 0, '当前无法认领')
        task.owner = actor
        task.stage = 1
        label = '认领任务'
      } else if (action === 'submit') {
        requireThat(task.owner === actor && task.stage === 1, '仅认领人能提交进行中的任务')
        task.body = field(input.body, 3000)
        task.stage = 2
        task.note = ''
        label = deliver
      } else {
        requireThat(lead && task.stage === 2, '仅负责人能处理待验收任务')
        if (action === 'approve') {
          requireThat(
            Array.isArray(input.checked) &&
              input.checked.length === task.checks.length &&
              input.checked.every((v) => v === true),
            '请逐项核对验收标准'
          )
          task.stage = 3
          task.note = field(input.note || '全部验收项通过', 300)
          label = accept
        } else {
          requireThat(action === 'return', '未知操作')
          task.stage = 1
          task.note = field(input.note, 300)
          label = revise
        }
      }
      task.version++
    }
    const owner = people[task.owner]?.name
    const next =
      action === 'submit'
        ? '请项目负责人验收。'
        : action === 'return'
          ? '请' + owner + '查看意见并重新提交。'
          : '成果已收入活动执行手册。'
    const message = [deliver, accept, revise].includes(label)
      ? [
          '【AI夜校】' + project + ' · ' + label,
          people[task.job].role + ' / ' + task.title.replace(/[\r\n<>@]/g, ' '),
          '经办人 ' + owner + ' · ' + next,
        ].join('\n')
      : ''
    return { task, event: { taskId: task.id, actor, label, message, time: new Date().toISOString() } }
  }
  function handbook(tasks) {
    const ready = tasks.filter((t) => t.stage === 3)
    const stage = ready.length === tasks.length ? '正式版' : '草稿'
    const md = [
      '# ' + project + ' · 活动执行手册（' + stage + '）',
      facts,
      data,
      '项目负责人：' + people[0].name + '　已验收 ' + ready.length + ' / ' + tasks.length,
    ]
    for (const t of ready) {
      md.push(
        '## ' + t.title,
        people[t.job].role + ' · ' + people[t.owner].name,
        t.body.replace(/\n/g, '  \n'),
        '验收意见：' + t.note
      )
    }
    if (ready.length !== tasks.length) {
      md.push(
        '## 待补交付物',
        tasks
          .filter((t) => t.stage !== 3)
          .map(
            (t) =>
              '- ' +
              t.title +
              '（' +
              states[t.stage] +
              '，' +
              (people[t.owner]?.name || people[t.job].role) +
              '）'
          )
          .join('\n')
      )
    }
    return md.join('\n\n') + '\n'
  }
  function printable(tasks) {
    const passed = tasks.filter((t) => t.stage === 3)
    const missing = tasks.filter((t) => t.stage !== 3)
    const safe = (text) =>
      String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    const entries = passed
      .map(
        (t) => `<section>
      <small>${String(t.id).padStart(2, '0')}　${people[t.job].role}　/　${people[t.owner].name}</small>
      <h2>${safe(t.title)}</h2><p>${safe(t.body)}</p>
      <footer>✓　${safe(t.note)}</footer></section>`
      )
      .join('')
    const todo = missing
      .map(
        (t) =>
          `<li>${safe(t.title)} · ${states[t.stage]} · ${people[t.owner]?.name || people[t.job].role}</li>`
      )
      .join('')
    return `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
    <title>${project} · 活动执行手册</title>
    <style>
    *{box-sizing:border-box}body{background:#f1f5fb;margin:0;font:16px/1.85 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;color:#192745}
    main{max-width:900px;margin:32px auto;padding:clamp(24px,6vw,76px);background:white}
    header{border-top:5px solid #3153d2;padding-top:22px}
    h1,h2{line-height:1.45;margin:8px 0 16px}
    h1{font-size:clamp(27px,4vw,36px)}h2{font-size:21px}
    section{border-top:1px solid #d9e0ec;padding:24px 0;break-inside:avoid}
    p,footer,h2,li{white-space:pre-wrap;overflow-wrap:anywhere}p{margin:0 0 14px}
    small{color:#2955da;font-weight:600}footer,aside{font-size:14px;color:#496385}
    aside{background:#f3f6ff;padding:14px 18px;margin:18px 0 26px}
    @page{margin:18mm}@media print{body{font-size:11pt;background:white}main{margin:0;padding:0}section{padding:14px 0}}
    </style><main><header><small>${project}　/　${missing.length ? '草稿' : '正式版'}</small>
    <h1>活动执行手册</h1><p>${facts}</p><footer>项目负责人　${people[0].name}　 ·　验收通过 ${passed.length} / ${tasks.length} 项</footer>
    <aside>${data}</aside></header>${entries}${missing.length ? '<section><h2>待补交付物</h2><ul>' + todo + '</ul></section>' : ''}
    </main></html>`
  }
  return { project, facts, data, people, states, initial, apply, handbook, printable }
})()
if (typeof module !== 'undefined') module.exports = Workshop
