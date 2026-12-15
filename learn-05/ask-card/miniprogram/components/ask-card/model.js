// 小程序和离线预览共用同一份示例和提问规则。
const fields = [
  { label: '想让 AI 做什么？', hint: '例如，帮我写一条微信群通知', limit: 160 },
  { label: '有哪些背景信息？', hint: '写给谁、已知事实或可用的材料', limit: 1200 },
  { label: '希望得到什么样的结果？', hint: '例如，100 字以内，语气轻松，分行列出重点', limit: 400 }
]

const scenes = [
  {
    name: '列待办',
    clarify: false,
    values: [
      '把下面这段微信群消息整理成待办清单。',
      '小林今晚 8 点前把课件发群里。小张明天中午前确认教室。对了，签到表也要打印 30 份。',
      '用表格列出任务、负责人和截止时间。没说清的地方标为“待确认”，再写一句能发到群里追问的话。'
    ]
  },
  {
    name: '写通知',
    values: [
      '帮我写一条 AI 夜校的课前提醒，发到学员微信群。',
      '本周三晚上 7 点在 302 教室上课。请大家带上笔记本电脑，提前装好 WorkBuddy。',
      '语气轻松，控制在 100 字以内。时间和地点单独放一行。'
    ]
  },
  {
    name: '看报表',
    values: [
      '帮我找出本周销售额下降最多的门店。',
      '上周和本周的销售额分别是：东店 8000 元和 7200 元，西店 6000 元和 5100 元，南店 5000 元和 5300 元。',
      '按减少的金额从大到小排成表格，列出两周销售额、变动金额和变化百分比。最后用一句话概括，不推测原因。'
    ]
  },
  {
    name: '学知识',
    values: [
      '教我怎么判断微信小程序需不需要服务器。',
      '我没有编程基础，想用 WorkBuddy 做一个课程表，以后可能让全班同学在线签到。',
      '对比只看课表和多人签到两种情况，分别说明数据放在哪里。最后出一道题让我试着判断，先不公布答案。'
    ]
  },
  { name: '自己写', values: ['', '', ''] }
]

function compose(values, clarify) {
  const [goal, context, output] = values.map(value => value.trim())
  if (!goal) return ''
  return [
    goal,
    context && '背景信息\n' + context,
    output && '输出要求\n' + output,
    clarify && '如果缺少关键信息，请先向我确认。'
  ].filter(Boolean).join('\n\n')
}

// 每个组件实例只在内存中保留各示例的独立草稿。
function createEditor() {
  const drafts = scenes.map(scene => scene.values.slice())
  const cleared = []
  let active = 0
  // 群消息示例已要求标记待确认项并给出追问，先让 AI 直接列出清单。
  const questions = scenes.map(scene => scene.clarify !== false)

  function read() {
    const values = drafts[active].slice()
    const clarify = questions[active]
    const prompt = compose(values, clarify)
    return {
      active, values, clarify, prompt,
      count: Array.from(prompt.replace(/\s/g, '')).length,
      canClear: values.some(Boolean),
      canUndo: !!cleared[active]
    }
  }

  return {
    read,
    select(index) {
      active = index
      return read()
    },
    edit(index, value) {
      drafts[active][index] = value
      cleared[active] = null
      return read()
    },
    toggle() {
      questions[active] = !questions[active]
      return read()
    },
    clearOrUndo() {
      const saved = cleared[active]
      cleared[active] = saved ? null : drafts[active]
      drafts[active] = saved || fields.map(() => '')
      return read()
    }
  }
}

const askCard = { fields, scenes, createEditor }
if (typeof module !== 'undefined') module.exports = askCard
