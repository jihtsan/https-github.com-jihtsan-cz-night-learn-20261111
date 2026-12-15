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
    return zone < 0 ? '未分区' : Daybook.zones[zone] + ' · ' + actions[zone]
  }
  function highlight(position) {
    const zone = position ? Daybook.zone(position) : -1
    for (const region of frame.querySelectorAll('.zone')) {
      region.classList.toggle('active', Number(region.dataset.zone) === zone)
    }
    hint.textContent = position ? description(position) : ''
    hint.dataset.zone = zone
  }
  // 落点按比例存储。仅在边缘或相互遮挡时调整显示位置。
  function position(point, x, y, w, h, placed) {
    const width = point.offsetWidth,
      height = point.offsetHeight
    const xPad = Math.max(0, width / 2 - 5),
      yPad = Math.max(0, height / 2 - 23)
    const zone = Number(point.dataset.zone)
    const fit = (left, top) => ({
      x: clamp(left, xPad, w - xPad),
      y: clamp(top, yPad, h - yPad),
      width,
      height,
    })
    const free = (p) =>
      placed.every(
        (q) =>
          Math.abs(q.x - p.x) >= (p.width + q.width) / 2 + 6 ||
          Math.abs(q.y - p.y) >= (p.height + q.height) / 2 + 6
      )
    let target = fit(x, y)
    if (placed && !free(target)) {
      // 优先保留同一象限，再按距真实落点的距离找空位。
      let nearest = Infinity,
        bestGap = 0
      for (let i = 1; i <= 200; i++) {
        const r = 19 * Math.sqrt(i)
        const p = fit(x + r * Math.cos(i * 2.4), y + r * Math.sin(i * 2.4))
        if (zone >= 0 && Daybook.zone({ urgency: p.x / w, importance: 1 - p.y / h }) !== zone) continue
        const distance = Math.hypot(p.x - x, p.y - y)
        if (nearest === Infinity) {
          const gap = Math.min(...placed.map((q) => Math.hypot(p.x - q.x, p.y - q.y)))
          if (gap > bestGap) {
            bestGap = gap
            target = p
          }
        }
        if (distance < nearest && free(p)) {
          nearest = distance
          target = p
        }
      }
    }
    placed?.push(target)
    point.style.left = target.x + 'px'
    point.style.top = target.y + 'px'
  }
  function layout() {
    const w = surface.clientWidth,
      h = surface.clientHeight
    if (!w || !h || !surface.childElementCount || drag) return
    const placed = []
    const points = Array.from(surface.children).reverse()
    points.sort((a, b) => Number(a.dataset.zone < 0) - Number(b.dataset.zone < 0))
    for (const point of points) {
      const task = state.tasks.find((t) => t.id === Number(point.dataset.id))
      position(point, (task.urgency ?? 0.5) * w, (1 - (task.importance ?? 0.5)) * h, w, h, placed)
    }
  }
  function render(added) {
    drag = null
    const active = document.activeElement?.dataset.id
    surface.innerHTML = state.tasks
      .map(
        (t) =>
          `<button class="point${t.result ? ' finished' : ''}" data-id="${t.id}" data-zone="${Daybook.zone(t)}"
        data-do="complete:${t.id}" aria-label="${esc(t.title)} ${esc(Daybook.timeLabel(t))}，${description(t)}，${t.result ? '已完成' : '编辑任务'}"
        aria-description="方向键移动，按回车查看任务" aria-describedby="matrix-hint">
        <span class="pin">${t.result ? icon('check', 12) : ''}</span>
        <span class="point-label"><span>${esc(t.title)}</span>${t.start ? `<time>${esc(Daybook.timeLabel(t))}</time>` : ''}</span>
      </button>`
      )
      .join('')
    $('matrix-start').hidden = Boolean(state.tasks.length)
    highlight(null)
    layout()
    if (active) surface.querySelector(`[data-id="${active}"]`)?.focus({ preventScroll: true })
    if (added && !Landscape.paused()) {
      surface.lastElementChild.animate(
        [
          { opacity: 0, transform: 'translateY(5px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        { duration: 240, easing: 'ease-out' }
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
    position(drag.point, urgency * w, (1 - importance) * h, w, h)
  }
  function end(cancel) {
    if (!drag) return
    const { point, captor, pointer, position } = drag
    drag = null
    if (captor.hasPointerCapture(pointer)) captor.releasePointerCapture(pointer)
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
    const captor = e.target.closest('time') || point
    captor.setPointerCapture(e.pointerId)
    drag = {
      captor,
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
