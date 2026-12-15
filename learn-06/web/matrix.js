'use strict'
const Matrix = (() => {
  const surface = document.getElementById('tasks')
  const frame = document.getElementById('matrix')
  const hint = document.getElementById('matrix-hint')
  const actions = ['安排时间', '现在就做', '先放一放', '集中处理']
  const arrows = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }
  let drag,
    suppressClick = false
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v))
  const unit = (v) => clamp(v, 0, 1)
  function description(task) {
    const zone = Daybook.zone(task)
    return zone < 0 ? '尚未分区 · 拖动光点设置优先级' : Daybook.zones[zone] + ' · ' + actions[zone]
  }
  function highlight(position) {
    const zone = position ? Daybook.zone(position) : -1
    for (const region of frame.querySelectorAll('.zone')) {
      region.classList.toggle('active', Number(region.dataset.zone) === zone)
    }
    hint.textContent = position
      ? description(position)
      : surface.childElementCount
        ? '向上拖更重要，向右拖更紧急 · 点按记录成果'
        : '越往上越重要，越往右越紧急'
    hint.dataset.zone = zone
  }
  // 坐标保存在 0 到 1 之间。同一处的点仅在显示时错开，绝不覆盖原始落点。
  function slot(task, placed, w, h) {
    const zone = Daybook.zone(task)
    const x = (task.urgency ?? 0.5) * w
    const y = (1 - (task.importance ?? 0.5)) * h
    const free = (a, b) =>
      placed.every(
        (p) =>
          Math.abs(p.x - a) >= (zone < 0 ? Math.min(w / 3, 124) : 36) ||
          Math.abs(p.y - b) >= (zone < 0 ? 60 : 36)
      )
    if (free(x, y)) return { x, y }
    if (zone < 0) {
      for (const a of [w / 6, (w * 5) / 6]) if (free(a, y)) return { x: a, y }
    }
    let fallback
    for (let i = 1; i <= 180; i++) {
      const r = 16 * Math.sqrt(i)
      const a = x + r * Math.cos(i * 2.4)
      const b = y + r * Math.sin(i * 2.4)
      if (a < 0 || a > w || b < 0 || b > h) continue
      if (zone >= 0 && Daybook.zone({ urgency: a / w, importance: 1 - b / h }) !== zone) continue
      if (free(a, b)) return { x: a, y: b }
      if (!fallback && placed.every((p) => Math.hypot(p.x - a, p.y - b) >= 30)) fallback = { x: a, y: b }
    }
    return fallback || { x, y }
  }
  // 先让标题避开所有光点，再避开其他标题。密集处仍可聚焦或点按查看全文。
  function place(point, x, y, w, h, obstacles = []) {
    point.style.left = x + 'px'
    point.style.top = y + 'px'
    const label = point.querySelector('.point-label')
    const width = Math.min(label.scrollWidth, 144, w * 0.42)
    const cx = clamp(x, width / 2 - 12, w - width / 2 + 12)
    const offset = width / 2 + 21
    const options = [
      [cx, y + 29],
      [cx, y - 29],
      [x + offset, y],
      [x - offset, y],
    ]
    const choice = options.find(
      ([a, b]) =>
        a - width / 2 >= -13 &&
        a + width / 2 <= w + 13 &&
        b >= -2 &&
        b <= h + 2 &&
        obstacles.every(
          (box) => Math.abs(a - box.x) >= width / 2 + box.hw || Math.abs(b - box.y) >= 10 + box.hh
        )
    )
    const [a, b] = choice || options[y > h / 2 ? 1 : 0]
    point.classList.toggle('crowded', !choice)
    label.style.maxWidth = width + 'px'
    label.style.left = 21 + a - x + 'px'
    label.style.top = 11 + b - y + 'px'
    if (choice) obstacles.push({ x: a, y: b, hw: width / 2 + 5, hh: 14 })
  }
  function layout() {
    const w = surface.clientWidth,
      h = surface.clientHeight
    if (!w || !h || !surface.childElementCount || drag) return
    const placed = []
    // 已定位的优先占位。新添加的任务从中心开始，老任务向两侧让开。
    const points = Array.from(surface.children).reverse()
    points.sort((a, b) => Number(a.dataset.zone < 0) - Number(b.dataset.zone < 0))
    for (const point of points) {
      const task = state.tasks.find((t) => t.id === Number(point.dataset.id))
      const pos = slot(task, placed, w, h)
      placed.push({ ...pos, point })
    }
    const obstacles = placed.map(({ x, y }) => ({ x, y, hw: 18, hh: 17 }))
    for (const { point, x, y } of placed) place(point, x, y, w, h, obstacles)
  }
  function render(added) {
    drag = null
    const active = document.activeElement?.dataset.id
    surface.innerHTML = state.tasks
      .map(
        (t) =>
          `<button class="point${t.result ? ' finished' : ''}" data-id="${t.id}" data-zone="${Daybook.zone(t)}"
        data-do="complete:${t.id}" aria-label="${esc(t.title)}，${description(t)}，${t.result ? '查看成果' : '记录成果'}"
        aria-description="方向键移动，按回车查看任务" aria-describedby="matrix-hint">
        <span class="orb-core">${t.result ? icon('check', 14) : ''}</span>
        <span class="point-label">${esc(t.title)}</span>
      </button>`
      )
      .join('')
    $('matrix-start').hidden = Boolean(state.tasks.length)
    highlight(null)
    layout()
    if (active) surface.querySelector(`[data-id="${active}"]`)?.focus({ preventScroll: true })
    if (added && !Landscape.paused()) {
      surface.lastElementChild
        .querySelector('.orb-core')
        .animate(
          [
            { transform: 'scale(0)' },
            { transform: 'scale(1.65)', offset: 0.55 },
            { transform: 'scale(1)' },
          ],
          { duration: 520, easing: 'ease-out' }
        )
    }
  }
  function track(event) {
    if (!drag || drag.pointer !== event.pointerId) return
    const dx = event.clientX - drag.startX,
      dy = event.clientY - drag.startY
    if (!drag.position && Math.hypot(dx, dy) < 5) return
    const w = surface.clientWidth,
      h = surface.clientHeight
    if (!w || !h) return
    const urgency = unit((drag.x + dx) / w)
    const importance = unit(1 - (drag.y + dy) / h)
    const zone = Daybook.zone({ urgency, importance })
    if (!drag.position || Daybook.zone(drag.position) !== zone) highlight({ urgency, importance })
    drag.position = { urgency, importance }
    drag.point.classList.add('dragging')
    drag.point.dataset.zone = zone
    place(drag.point, urgency * w, (1 - importance) * h, w, h)
  }
  function end(cancel) {
    if (!drag) return
    const { point, pointer, position } = drag
    drag = null
    if (point.hasPointerCapture(pointer)) point.releasePointerCapture(pointer)
    if (cancel || position) suppressClick = true
    if (!position) return
    point.classList.remove('dragging')
    highlight(null)
    if (cancel || busy) render()
    else save({ action: 'move', id: Number(point.dataset.id), ...position })
  }
  surface.addEventListener('pointerdown', (e) => {
    const point = e.target.closest('.point')
    if (!point || !e.isPrimary || e.button !== 0 || busy || drag) return
    suppressClick = false
    point.setPointerCapture(e.pointerId)
    drag = {
      point,
      pointer: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      x: parseFloat(point.style.left),
      y: parseFloat(point.style.top),
    }
  })
  surface.addEventListener('pointermove', track)
  surface.addEventListener('pointerup', (e) => {
    if (drag?.pointer !== e.pointerId) return
    track(e)
    end(false)
  })
  for (const type of ['pointercancel', 'lostpointercapture']) {
    surface.addEventListener(type, (e) => {
      if (drag?.pointer === e.pointerId) end(true)
    })
  }
  window.addEventListener('blur', () => end(true))
  document.addEventListener('keydown', (e) => {
    if (drag && e.key === 'Escape') end(true)
  })
  surface.addEventListener('click', (e) => {
    if (suppressClick && e.detail) e.stopPropagation()
    suppressClick = false
  })
  surface.addEventListener('keydown', (e) => {
    const point = e.target.closest('.point')
    if (!point || !Object.hasOwn(arrows, e.key)) return
    e.preventDefault()
    if (drag || busy) return
    const id = Number(point.dataset.id)
    const task = state.tasks.find((t) => t.id === id)
    const x = task.urgency ?? parseFloat(point.style.left) / surface.clientWidth
    const y = task.importance ?? 1 - parseFloat(point.style.top) / surface.clientHeight
    const [dx, dy] = arrows[e.key]
    const step = e.shiftKey ? 0.01 : 0.05
    save({ action: 'move', id, urgency: unit(x + step * dx), importance: unit(y + step * dy) })
  })
  new ResizeObserver(layout).observe(surface)
  return { render, description }
})()
