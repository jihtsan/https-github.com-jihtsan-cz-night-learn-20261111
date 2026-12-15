const editor = askCard.createEditor()
const byId = id => document.getElementById(id)
const clear = byId('clear')
const result = byId('result')
const missing = byId('missing')
const clarify = byId('clarify')
const copy = byId('copy')
const statusLine = byId('status')
let feedbackTimer

const tabs = askCard.scenes.map((scene, index) => {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = scene.name
  button.onclick = () => render(editor.select(index))
  byId('tabs').append(button)
  return button
})

const inputs = askCard.fields.map((field, index) => {
  const label = byId('field').content.firstElementChild.cloneNode(true)
  label.querySelector('.number').textContent = '0' + (index + 1)
  label.querySelector('strong').textContent = field.label
  const input = label.querySelector('textarea')
  input.placeholder = field.hint
  input.maxLength = field.limit
  input.required = index === 0
  input.oninput = () => {
    resize(input)
    preview(editor.edit(index, input.value))
  }
  byId('fields').append(label)
  return input
})
inputs[0].after(missing)
inputs[0].setAttribute('aria-describedby', 'missing')

function resize(input) {
  input.style.height = 'auto'
  input.style.height = input.scrollHeight + 2 + 'px'
}

function render(state) {
  tabs.forEach((button, index) => button.setAttribute('aria-pressed', index === state.active))
  inputs.forEach((input, index) => {
    input.value = state.values[index]
    resize(input)
  })
  missing.hidden = true
  preview(state)
}

function resetFeedback() {
  statusLine.textContent = ''
  copy.querySelector('span').textContent = '复制提问'
}

function preview(state) {
  clearTimeout(feedbackTimer)
  resetFeedback()
  clear.hidden = !state.canClear && !state.canUndo
  clear.textContent = state.canUndo ? '撤销清空' : '清空'
  if (state.prompt) missing.hidden = true
  inputs[0].setAttribute('aria-invalid', !missing.hidden)
  result.textContent = state.prompt
  result.hidden = !state.prompt
  byId('hint').hidden = !!state.prompt
  byId('count').textContent = state.count + ' 字'
  clarify.setAttribute('aria-checked', state.clarify)
}

clear.onclick = () => render(editor.clearOrUndo())
clarify.onclick = () => preview(editor.toggle())
copy.onclick = async () => {
  const { prompt } = editor.read()
  if (!prompt) {
    missing.hidden = false
    inputs[0].setAttribute('aria-invalid', 'true')
    inputs[0].focus()
    return
  }

  try {
    await navigator.clipboard.writeText(prompt)
  } catch {
    // 离线文件或浏览器未授权时，保留选区供手动复制。
    if (prompt !== editor.read().prompt) return
    result.focus()
    window.getSelection().selectAllChildren(result)
    let copied = false
    try { copied = document.execCommand('copy') } catch { /* 保留文本选区 */ }
    if (!copied) {
      statusLine.textContent = '已选中文字，请手动复制'
      return
    }
    window.getSelection().removeAllRanges()
  }
  if (prompt !== editor.read().prompt) return
  copy.querySelector('span').textContent = '已复制，可以粘贴给 AI'
  clearTimeout(feedbackTimer)
  feedbackTimer = setTimeout(resetFeedback, 2400)
}

window.addEventListener('resize', () => inputs.forEach(resize))
render(editor.read())
