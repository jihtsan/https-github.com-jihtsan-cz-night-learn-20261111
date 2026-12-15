'use strict'
const Desktop = (() => {
  let scene = 0,
    frozen = false,
    focused = false,
    due = 0,
    remaining = 1500,
    ocean,
    volume
  const two = (n) => String(n).padStart(2, '0')
  const symbols = {
    'www.workbuddy.cn':
      '<rect width="40" height="40" rx="11" fill="#3470fe"/><path d="M7 12l6 16c1 2 4 2 5 0l4-10 4 10q3 4 5-1l4-13" stroke="white" stroke-width="4" stroke-linecap="round" fill="none"/><path fill="#bcffde" d="m27 5 2 5 5 2-5 2-2 5-2-5-5-2 5-2Z"/>',
    'docs.qq.com':
      '<rect width="40" height="40" rx="11" fill="#f4fbff"/><path d="M10 10q0-3 3-3h11l7 7v16q0 3-3 3H13q-3 0-3-3Z" fill="#1976ff"/><path d="M24 7v7h7" fill="#65dfff"/><path d="M15 20h11m-11 5h8" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>',
    'www.feishu.cn':
      '<rect width="40" height="40" rx="11" fill="white"/><path fill="#1974ff" d="M6 13q8 8 24 8-5 15-15 9Q9 27 6 13Z"/><path fill="#00c8ba" d="M11 21Q24 19 34 6q-1 16-15 20Z"/><path fill="#00a9ff" d="M10 29q3 1 13-5l-6 8H6Z"/>',
    'chat.deepseek.com':
      '<rect width="40" height="40" rx="11" fill="#f7fcff"/><path fill="#446df7" d="M6 18c1-11 12-7 16-2l6 6c1-1 1-4 0-6q-3-3-1-7 4 2 5 6l5-2q0 5-5 6c0 12-14 16-22 9-3-3-5-6-4-10Zm5-1c4 9 10 11 15 8-6 1-8-10-15-8Z"/><circle fill="white" cx="17" cy="16.5" r="1.3"/>',
    'github.com':
      '<rect width="40" height="40" rx="11" fill="#181925"/><path fill="#fff" d="M20 5a15 15 0 0 0-5 29v-3q-6 1-7-4c-2-2-1-2 1-1 2 2 3 3 6 2l1-2c-7 0-10-8-6-13l.3-5 5 2q5-1 9 0l5-2 .5 5c4 5 1 13-6 13q1 1 1 3v5A15 15 0 0 0 20 5Z"/>',
  }
  function symbol(name, url) {
    const hostname = new URL(url).hostname
    const art = Object.hasOwn(symbols, hostname) && symbols[hostname]
    return art
      ? '<svg viewBox="0 0 40 40" aria-hidden="true">' + art + '</svg>'
      : esc(Array.from(name)[0].toUpperCase())
  }
  // 只滚动真正变化的数字，屏幕阅读器始终读完整的值。
  function digits(el, value) {
    if (el.dataset.value === value) return
    const old = el.dataset.value
    el.dataset.value = value
    el.setAttribute('aria-label', value)
    el.replaceChildren(
      ...Array.from(value, (ch, i) => {
        const part = document.createElement('span')
        part.setAttribute('aria-hidden', 'true')
        part.textContent = ch
        if (old && old[i] !== ch && !Landscape.paused()) {
          part.animate(
            [
              { transform: 'translateY(-60%)', opacity: 0 },
              { transform: 'translateY(0)', opacity: 1 },
            ],
            { duration: 380, easing: 'cubic-bezier(.2,.8,.22,1)' }
          )
        }
        return part
      })
    )
  }
  function tick() {
    const date = new Date()
    if (due) {
      remaining = Math.max(0, Math.ceil((due - Date.now()) / 1000))
      if (!remaining) {
        due = 0
        document.querySelector('[data-do=run]').textContent = '再来一轮'
        $('summary').textContent = '专注完成，休息一会儿吧。'
        celebrate(null, true)
      }
    }
    digits(
      $('clock'),
      focused
        ? two(Math.floor(remaining / 60)) + ':' + two(remaining % 60)
        : two(date.getHours()) + ':' + two(date.getMinutes())
    )
  }
  function progress(done, count) {
    $('fill').style.strokeDashoffset = 100 - (count ? (done / count) * 100 : 0)
    digits($('ratio'), done + ' / ' + count)
    const hour = new Date().getHours()
    const greeting =
      hour < 6 ? '夜深了' : hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好'
    const first = state.tasks.find((t) => !t.result)
    $('summary').textContent = focused
      ? first?.title || '留给自己 25 分钟'
      : state.day !== key()
        ? count
          ? '这一天完成了 ' + done + ' 件事'
          : '这一天还没有记录'
        : !count
          ? greeting + '，今天想完成什么？'
          : first
            ? greeting + '，还有 ' + (count - done) + ' 件事待完成'
            : '今天的任务已全部完成'
  }
  function focus() {
    Landscape.transition()
    focused = !focused
    document.body.classList.toggle('focused', focused)
    document.querySelector('.timer-controls').hidden = !focused
    document.querySelector('.date-row').hidden = focused
    document.querySelector('nav [data-do=focus]').hidden = focused
    if (!focused && due) {
      due = 0
      document.querySelector('[data-do=run]').textContent = '继续专注'
    }
    tick()
    progress(state.tasks.filter((t) => t.result).length, state.tasks.length)
    scrollTo(0, 0)
    Landscape.resize()
    if (!Landscape.paused()) {
      const hero = document.querySelector('.hero')
      hero.animate(
        [
          { opacity: 0, transform: 'translateY(' + (focused ? -35 : 35) + 'px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        { duration: 490, easing: 'ease-out' }
      )
    }
    document
      .querySelector(focused ? '[data-do=run]' : 'nav [data-do=focus]')
      .focus({ preventScroll: true })
  }
  function run(reset = false) {
    if (!remaining || reset) remaining = 1500
    due = reset || due ? 0 : Date.now() + remaining * 1000
    document.querySelector('[data-do=run]').textContent = due
      ? '暂停'
      : remaining === 1500
        ? '开始专注'
        : '继续专注'
    progress(state.tasks.filter((t) => t.result).length, state.tasks.length)
    tick()
  }
  function choose() {
    dialog(
      '桌面场景',
      '<div class="scenes">' +
        Landscape.themes
          .map(
            (t, i) =>
              `<button data-do="theme:${i}" aria-pressed="${scene === i}"><span style="background:linear-gradient(160deg,${t.sky.join(',')})"></span>${t.name}</button>`
          )
          .join('') +
        '</div><button data-do="motion" class="box between">动态效果<span>' +
        (frozen ? '已关闭' : Landscape.paused() ? '系统已减弱' : '已开启') +
        '</span></button>'
    )
  }
  function select() {
    Landscape.select(scene, frozen)
    try {
      localStorage.setItem('daybook-scene', JSON.stringify({ scene, frozen }))
    } catch {}
  }
  // 用户点击后只在本地合成低音量波浪声。
  async function sound() {
    try {
      if (!ocean) {
        ocean = new AudioContext()
        const noise = ocean.createBuffer(1, ocean.sampleRate * 5, ocean.sampleRate)
        const data = noise.getChannelData(0)
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
        const waves = ocean.createBufferSource()
        waves.buffer = noise
        waves.loop = true
        const filter = ocean.createBiquadFilter()
        filter.frequency.value = 670
        const cycle = ocean.createOscillator(),
          depth = ocean.createGain()
        cycle.frequency.value = 0.105
        depth.gain.value = 410
        cycle.connect(depth).connect(filter.frequency)
        volume = ocean.createGain()
        volume.gain.value = 0
        waves.connect(filter).connect(volume).connect(ocean.destination)
        waves.start()
        cycle.start()
      }
      const btn = document.querySelector('[data-do=sound]')
      const enabled = btn.getAttribute('aria-pressed') !== 'true'
      if (enabled) await ocean.resume()
      volume.gain.setTargetAtTime(enabled ? 0.095 : 0, ocean.currentTime, 0.13)
      if (!enabled)
        setTimeout(() => {
          if (btn.getAttribute('aria-pressed') === 'false') ocean.suspend()
        }, 700)
      btn.setAttribute('aria-pressed', String(enabled))
      btn.title = enabled ? '停止海浪声' : '播放海浪声'
      btn.setAttribute('aria-label', btn.title)
      toast(enabled ? '海浪声已开启' : '海浪声已关闭')
    } catch {
      toast('当前浏览器无法播放环境声')
    }
  }
  function action(name, id) {
    switch (name) {
      case 'tools':
        dialog(
          '我的工作台',
          `<p class="muted">${esc($('mode').textContent)}</p><div class="tool-list">
          <button data-do="rows">${icon('table')}数据表</button><button data-do="bot">${icon('bot')}机器人 · ${esc(state.channel)}</button>
          <button data-do="receipts">${icon('bell')}通知记录</button><button data-do="links">${icon('grid')}管理常用网站</button><button data-do="scenes">${icon('mountain')}场景与动效</button></div>`
        )
        break
      case 'scenes':
        choose()
        break
      case 'theme':
        scene = id
        select()
        panel.close()
        break
      case 'motion':
        frozen = !frozen
        select()
        choose()
        break
      case 'focus':
        focus()
        break
      case 'run':
        run()
        break
      case 'reset':
        run(true)
        break
      case 'sound':
        sound()
        break
      default:
        return false
    }
    return true
  }
  function celebrate(id, all) {
    if (Landscape.paused()) return
    const btn = id ? document.querySelector('.check[data-do="complete:' + id + '"]') : $('clock')
    const rect = btn.getBoundingClientRect()
    for (let i = 0; i < (all ? 60 : 12); i++) {
      const dot = document.createElement('b')
      dot.className = 'particle'
      dot.style.left = (all ? innerWidth * 0.5 : rect.x + 11) + 'px'
      dot.style.top = (all ? innerHeight * 0.45 : rect.y + 11) + 'px'
      dot.style.color = ['#81ffdd', '#ffd690', '#96bcff', '#d7a2ff'][i % 4]
      document.body.append(dot)
      const angle = i * 2.4,
        r = all ? Math.random() * 300 + 100 : 30 + Math.random() * 28
      dot
        .animate(
          [
            { opacity: 1 },
            {
              opacity: 0,
              transform:
                'translate(' + Math.cos(angle) * r + 'px,' + Math.sin(angle) * r + 'px) rotate(240deg)',
            },
          ],
          { duration: all ? 1400 : 680, easing: 'ease-out' }
        )
        .finished.then(() => dot.remove())
    }
  }
  function start() {
    try {
      const saved = JSON.parse(localStorage.getItem('daybook-scene'))
      if (Number.isInteger(saved?.scene) && Landscape.themes[saved.scene]) scene = saved.scene
      frozen = saved?.frozen === true
    } catch {}
    Landscape.select(scene, frozen)
    tick()
    setInterval(tick, 500)
    const dock = document.querySelector('.shortcuts')
    dock.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || Landscape.paused()) return
      for (const item of dock.querySelectorAll('a,button')) {
        const r = item.getBoundingClientRect()
        const t = Math.max(
          0,
          1 - Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2) / 112
        )
        item.style.setProperty('--lift', t ** 1.4)
      }
    })
    dock.addEventListener('pointerleave', () =>
      dock.querySelectorAll('a,button').forEach((el) => el.style.removeProperty('--lift'))
    )
    for (const card of document.querySelectorAll('.panel')) {
      card.addEventListener('pointermove', (e) => {
        if (Landscape.paused() || e.pointerType !== 'mouse') return
        const rect = card.getBoundingClientRect()
        card.style.setProperty('--x', e.clientX - rect.x + 'px')
        card.style.setProperty('--y', e.clientY - rect.y + 'px')
      })
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && focused && !panel.open) focus()
    })
  }
  return { start, action, progress, symbol, celebrate }
})()
