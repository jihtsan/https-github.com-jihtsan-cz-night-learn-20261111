'use strict'
const Matrix = (() => {
  const surface = document.getElementById('tasks')
  const frame = document.getElementById('matrix')
  const hint = document.getElementById('matrix-hint')
  const regions = frame.querySelectorAll('.zone')
  const guides = Array.from(frame.querySelectorAll('.axes span'))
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
  // 光源只在选中象限内移动。悬停不写入任务，也不改变日报。
  let lit
  function illuminate(zone, x, y) {
    const region = regions[zone]
    if (lit !== region) {
      lit?.classList.remove('active')
      lit = region
      lit?.classList.add('active')
    }
    if (!region || Landscape.paused()) return
    const box = region.getBoundingClientRect()
    region.style.setProperty('--spot-x', clamp(x - box.left, 0, box.width) + 'px')
    region.style.setProperty('--spot-y', clamp(y - box.top, 0, box.height) + 'px')
  }
  function lightTask(point) {
    const box = point.getBoundingClientRect()
    illuminate(Number(point.dataset.zone), box.left + box.width / 2, box.top + box.height / 2)
  }
  function clearLight() {
    illuminate(-1)
    hint.textContent = ''
    hint.dataset.zone = -1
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
      function consider(p) {
        if (zone >= 0 && Daybook.zone({ urgency: p.x / w, importance: 1 - p.y / h }) !== zone) return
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
      // 窄屏先尝试紧邻已有标签的空位，避免轻微碰撞让标签跳到远处。
      for (const q of placed) {
        const dx = (width + q.width) / 2 + 6
        const dy = (height + q.height) / 2 + 6
        consider(fit(q.x - dx, y))
        consider(fit(q.x + dx, y))
        consider(fit(x, q.y - dy))
        consider(fit(x, q.y + dy))
      }
      for (let i = 1; i <= 200 && nearest === Infinity; i++) {
        const r = 19 * Math.sqrt(i)
        consider(fit(x + r * Math.cos(i * 2.4), y + r * Math.sin(i * 2.4)))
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
    // 零点是固定参照物。未分区任务先放在它下方，已定位任务保留原坐标。
    const area = surface.getBoundingClientRect()
    const placed = guides.map((el) => {
      const { left, top, width, height } = el.getBoundingClientRect()
      return { x: left - area.left + width / 2, y: top - area.top + height / 2, width, height }
    })
    const points = Array.from(surface.children).reverse()
    points.sort((a, b) => Number(a.dataset.zone < 0) - Number(b.dataset.zone < 0))
    for (const point of points) {
      const task = state.tasks.find((t) => t.id === Number(point.dataset.id))
      const y = task.importance == null ? h / 2 + point.offsetHeight / 2 + 18 : (1 - task.importance) * h
      position(point, (task.urgency ?? 0.5) * w, y, w, h, placed)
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
    clearLight()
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
    if (!drag.position || Daybook.zone(drag.position) !== zone) {
      hint.textContent = description({ urgency, importance })
      hint.dataset.zone = zone
    }
    drag.position = { urgency, importance }
    drag.point.classList.add('dragging')
    drag.point.dataset.zone = zone
    position(drag.point, urgency * w, (1 - importance) * h, w, h)
    lightTask(drag.point)
  }
  function end(cancel) {
    if (!drag) return
    const { point, captor, pointer, position } = drag
    drag = null
    if (captor.hasPointerCapture(pointer)) captor.releasePointerCapture(pointer)
    if (cancel || position) suppressClick = true
    clearLight()
    if (!position) return
    point.classList.remove('dragging')
    if (cancel || busy) render()
    else save({ action: 'move', id: Number(point.dataset.id), ...position })
  }
  function previewZone(e) {
    if (drag || !e.isPrimary) return
    const point = e.target.closest('.point')
    if (point) return lightTask(point)
    const box = frame.getBoundingClientRect()
    const zone = Daybook.zone({
      urgency: unit((e.clientX - box.left) / box.width),
      importance: unit(1 - (e.clientY - box.top) / box.height),
    })
    illuminate(zone, e.clientX, e.clientY)
  }
  frame.addEventListener('pointermove', previewZone)
  frame.addEventListener('pointerdown', previewZone)
  frame.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'touch') clearLight()
  })
  frame.addEventListener('pointerleave', () => {
    if (!drag) clearLight()
  })
  surface.addEventListener('focusin', (e) => {
    if (!drag && e.target.matches('.point:focus-visible')) lightTask(e.target)
  })
  surface.addEventListener('focusout', () => {
    if (!drag) clearLight()
  })
  surface.addEventListener('pointerdown', (e) => {
    const point = e.target.closest('.point')
    if (!point || !e.isPrimary || e.button !== 0 || busy || drag) return
    suppressClick = false
    lightTask(point)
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
  window.addEventListener('blur', () => {
    end(true)
    clearLight()
  })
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
