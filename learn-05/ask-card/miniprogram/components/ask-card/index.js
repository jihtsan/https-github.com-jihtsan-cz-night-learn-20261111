const { fields, scenes, createEditor } = require('./model')

Component({
  data: {
    fields,
    tabs: scenes.map(scene => scene.name),
    missing: false,
    manual: false
  },
  lifetimes: {
    attached() {
      this.editor = createEditor()
      this.setData(this.editor.read())
    }
  },
  methods: {
    showDraft(state) {
      this.setData({ ...state, missing: false, manual: false })
    },
    onScene(event) {
      this.showDraft(this.editor.select(event.currentTarget.dataset.index))
    },
    onEdit(event) {
      const index = event.currentTarget.dataset.index
      const state = this.editor.edit(index, event.detail.value)
      this.setData({
        [`values[${index}]`]: event.detail.value,
        prompt: state.prompt, count: state.count,
        canClear: state.canClear, canUndo: state.canUndo,
        missing: this.data.missing && !state.prompt, manual: false
      })
    },
    onClear() {
      this.showDraft(this.editor.clearOrUndo())
    },
    onToggle() {
      this.showDraft(this.editor.toggle())
    },
    onCopy() {
      const prompt = this.editor.read().prompt
      if (!prompt) {
        this.setData({ missing: true })
        wx.showToast({ title: '请先填写第一栏', icon: 'none' })
        return
      }
      wx.setClipboardData({
        data: prompt,
        success: () => this.triggerEvent('copied', { prompt }),
        fail: () => {
          this.setData({ manual: true })
          wx.showToast({ title: '请长按预览文字复制', icon: 'none' })
        }
      })
    }
  }
})
