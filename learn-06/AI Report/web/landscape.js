'use strict'
// 天空和山林只在切场景或改变尺寸时绘制。运动层单独画光幕、流星和水面倒影。
const Landscape = (() => {
  const themes = [
    {
      name: '极光湖',
      sky: ['#040d24', '#10285b', '#357abe', '#92dfee'],
      light: ['#29edcf', '#2699ed', '#935af5'],
      hills: ['#475d99', '#223d70', '#102853', '#091932', '#050f21'],
      accent: '#78f1d3',
    },
    {
      name: '暮色湾',
      sky: ['#130e32', '#603878', '#f47383', '#ffcf86'],
      light: ['#ffa64d', '#ff5169', '#ba4bea'],
      hills: ['#bd6077', '#773959', '#442548', '#241933', '#130f26'],
      accent: '#ffca99',
    },
    {
      name: '月影谷',
      sky: ['#0a0929', '#252263', '#7150cc', '#eeafec'],
      light: ['#997aff', '#454bea', '#eb70bc'],
      hills: ['#864fa9', '#593690', '#352664', '#1b1744', '#0e0d2c'],
      accent: '#d4baff',
    },
  ]
  const canvas = document.getElementById('lake')
  const ctx = canvas.getContext('2d', { alpha: false })
  const media = matchMedia('(prefers-reduced-motion: reduce)')
  const { sin, cos, PI, pow, abs, exp } = Math
  let width,
    height,
    line,
    sky,
    reflection,
    woods,
    glow = [],
    theme,
    index = 0,
    frame,
    last = -100,
    still = false
  let target = 0,
    drift = 0,
    seed
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  function layer(w, h) {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    return c.getContext('2d')
  }
  function gradient(c, h, colors) {
    const g = c.createLinearGradient(0, 0, 0, h)
    colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v))
    return g
  }
  function halo(c, x, y, r, color) {
    const g = c.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, color)
    g.addColorStop(1, color.slice(0, 7) + '00')
    c.fillStyle = g
    c.fillRect(x - r, y - r, r * 2, r * 2)
  }
  function dot(c, x, y, r, color) {
    c.fillStyle = color
    c.beginPath()
    c.arc(x, y, r, 0, 2 * PI)
    c.fill()
  }
  function paintSky() {
    const c = layer(width, line)
    c.fillStyle = gradient(c, line, theme.sky)
    c.fillRect(0, 0, width, line)
    halo(c, width * 0.45, line * 0.35, line * 0.94, '#080d2e89')
    for (let i = 0; i < (width * line) / 365; i++) {
      const x = random() * width,
        y = random() * line * 0.91,
        k = random()
      if (k > 0.97) halo(c, x, y, 5, '#bfeaff40')
      dot(
        c,
        x,
        y,
        0.26 + 1.05 * pow(k, 7),
        'rgba(235,247,255,' + (0.16 + random() * 0.8) * (1 - y / line) + ')'
      )
    }
    const x = width * (width / line < 2 ? 0.84 : 0.78),
      y = line * (index === 1 ? 0.55 : 0.385)
    const r = Math.min(line * 0.127, width * 0.06) * (index === 1 ? 1.28 : 1)
    const color = index === 1 ? '#fff4ae' : '#dbfaff'
    halo(c, x, y, r * 3.9, color + '50')
    halo(c, x, y, r * 1.6, color + '66')
    c.save()
    c.translate(x, y)
    if (index === 1) dot(c, 0, 0, r, '#fff1c9')
    else {
      c.rotate(-0.34)
      c.strokeStyle = '#d9edff68'
      c.lineWidth = 0.8
      c.beginPath()
      c.ellipse(0, 0, 2.05 * r, r * 0.41, 0, 0, PI * 2)
      c.stroke()
      const moon = c.createRadialGradient(-r * 0.6, -r * 0.6, 0, 0, 0, r * 1.4)
      moon.addColorStop(0, '#ffffff')
      moon.addColorStop(0.35, index === 2 ? '#fcdbff' : '#bcf4ff')
      moon.addColorStop(0.68, index === 2 ? '#7d4cbd' : '#4075be')
      moon.addColorStop(1, '#191947')
      dot(c, 0, 0, r, moon)
      c.strokeStyle = '#ffffffae'
      c.lineWidth = 1.4
      c.beginPath()
      c.ellipse(0, 0, 2.05 * r, r * 0.41, 0, 0, PI)
      c.stroke()
      dot(c, -1.8 * r, 0.19 * r, 2.5, '#fff')
    }
    c.restore()
    sky = c.canvas
    reflection = layer(width, line)
    glow = theme.light.map((color) => {
      const strip = layer(1, 256)
      const g = strip.createLinearGradient(0, 0, 0, 256)
      for (const [n, a] of [
        [0, '00'],
        [0.34, '10'],
        [0.6, '5c'],
        [0.77, 'ca'],
        [0.805, 'fa'],
        [0.87, '40'],
        [1, '00'],
      ])
        g.addColorStop(n, color + a)
      strip.fillStyle = g
      strip.fillRect(0, 0, 1, 256)
      return strip.canvas
    })
  }
  // 叠加不同尺度的随机山脊。前景加入针叶树和沿岸灯火。
  function paintRidges() {
    const c = layer(width, line)
    theme.hills.forEach((shade, k) => {
      const ridge = new Float32Array(width)
      for (let level = 0; level < 9; level++) {
        const span = width / (6 * 2 ** level)
        const amplitude = line * 0.183 * pow(0.58, level)
        let a = random(),
          b = random(),
          next = span
        for (let x = 0; x < width; x++) {
          while (x >= next) {
            a = b
            b = random()
            next += span
          }
          ridge[x] += (b + ((a - b) * (next - x)) / span - 0.5) * amplitude
        }
      }
      const land = layer(width, line)
      for (let x = 0; x < width; x++) {
        const u = x / width
        const edge = pow(abs(u * 2 - 1), 1.32)
        const y = line * (0.837 + 0.042 * k - (0.32 - k * 0.022) * edge) + ridge[x] * (0.4 + edge * 0.61)
        const relief = ridge[Math.max(x - 8, 0)] - ridge[x]
        land.fillStyle = shade
        land.fillRect(x, y, 1, line)
        if (k < 3) {
          land.fillStyle = 'rgba(205,228,255,' + Math.min(0.4, Math.max(0, relief / 40)) + ')'
          land.fillRect(x, y, 1, Math.max(0, relief) * 1.6 + random() * 2)
        }
        if (k >= 3 && random() < 0.42) {
          const size = (0.1 + random()) * (2 + edge * line * 0.12) * (k === 4 ? 1 : 0.48)
          land.fillStyle = shade
          land.beginPath()
          land.moveTo(x, y - size)
          for (let j = 1; j <= 6; j++) {
            land.lineTo(x + size * j * 0.023, y - size + (size * j) / 6)
            land.lineTo(x + size * j * 0.009, y - size + (size * j) / 6)
          }
          land.lineTo(x - size * 0.142, y + 1)
          for (let j = 6; j > 0; j--) {
            land.lineTo(x - size * j * 0.024, y - size + (size * j) / 6)
            land.lineTo(x - size * j * 0.009, y - size + (size * (j - 1)) / 6)
          }
          land.fill()
        }
      }
      c.drawImage(land.canvas, 0, 0)
    })
    for (let i = 0; i < 15; i++) {
      const center = random() * width,
        base = line - (2 + random() * 10)
      for (let j = 0; j < 13; j++) {
        const x = center + random() * 54,
          y = base + random() * 5
        halo(c, x, y, 4, '#ffb6714d')
        c.fillStyle = random() > 0.4 ? '#ffce8c' : '#ffe5d4'
        c.fillRect(x, y, random() * 2 + 0.5, 0.6 + random())
      }
    }
    woods = c.canvas
  }
  function curtains(t) {
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    const stride = Math.max(1, Math.ceil(width / 850))
    for (let j = 0; j < 3; j++) {
      const tint = glow[j]
      for (let x = 0; x < width; x += stride) {
        const u = x / width,
          p = u + drift * 0.045 + sin(t * 0.49 + j) * 0.018
        const side = j === 2 ? 1 - p : p
        const v = side * 10 + t * 0.22 + j * 2
        const wave =
          0.41 + 0.195 * sin(v) + 0.082 * sin(v * 2.1 - t * 0.53) + 0.023 * sin(v * 5 + t * 0.6)
        const top = index === 1 ? 0.94 + 0.035 * sin(v * 1.8) : wave
        const h = line * (0.75 + 0.22 * sin(u * 13 + t * 0.4))
        const intensity =
          (0.76 + 0.16 * cos(v * 3 + t) + 0.08 * sin(v * 34) + 0.12 * random()) *
          (j === 1 ? 0.43 : 1) *
          exp(-pow((side - 0.16) * 3.25, 2))
        ctx.globalAlpha = Math.min(0.94, Math.max(0.01, intensity))
        ctx.drawImage(tint, x, top * line - 0.8 * h, stride, h)
      }
    }
    ctx.restore()
  }
  function streak(t) {
    const cycle = t % 9
    if (cycle > 1.65) return
    ctx.save()
    ctx.globalAlpha = sin((cycle / 1.65) * PI)
    const x = width * (0.46 + 0.26 * sin(2 * Math.floor(t / 9))) - line * cycle * 0.62,
      y = line * (0.02 + 0.25 * cycle)
    const beam = ctx.createLinearGradient(x, y, x + line * 0.44, y - line * 0.18)
    beam.addColorStop(0, '#fff')
    beam.addColorStop(1, '#ffffff00')
    ctx.strokeStyle = beam
    ctx.lineWidth = 1.45
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + line * 0.44, y - line * 0.18)
    ctx.stroke()
    halo(ctx, x, y, 6, '#feffffb2')
    ctx.restore()
  }
  function draw(time) {
    const t = time / 1000
    drift += (target - drift) * 0.06
    seed = 74
    ctx.drawImage(sky, 0, 0)
    curtains(t)
    if (!paused()) streak(t + 0.63)
    ctx.drawImage(woods, 0, 0)
    // 近岸波纹的位移随视距变化，逐行采样同一时刻的天光。
    reflection.drawImage(canvas, 0, 0, width, line, 0, 0, width, line)
    const deep = height - line
    ctx.fillStyle = '#070e1f'
    ctx.fillRect(0, line, width, deep)
    for (let i = 0; i < deep; ) {
      const v = i / deep
      const step = 1 + Math.floor(6 * v)
      const ripple = sin(i * 0.53 + t * 1.3) + sin(i * 0.29 - t) + random() * 3 - 1.5
      const y = Math.max(
        0,
        Math.min(line - 1, Math.floor(line - (i * line) / deep + ripple * (1 + v * 14)))
      )
      const dx = (1 + v * 11) * ripple
      ctx.globalAlpha = (0.64 + random() * 0.25) * (1 - v)
      ctx.drawImage(reflection.canvas, 0, y, width, 1, dx - 38, line + i, width + 76, step)
      i += step
    }
    ctx.globalAlpha = 1
    ctx.fillStyle = gradient(ctx, height, ['#03091d38', '#04082000', '#03071919', '#060b1acc'])
    ctx.fillRect(0, 0, width, height)
  }
  const paused = () => still || media.matches
  function loop(now) {
    if (now - last >= 49) {
      draw(now)
      last = now
    }
    frame = requestAnimationFrame(loop)
  }
  function transition() {
    if (paused()) return
    const cover = canvas.cloneNode()
    cover.removeAttribute('id')
    cover.className = 'previous-sky'
    cover.getContext('2d').drawImage(canvas, 0, 0)
    canvas.after(cover)
    cover
      .animate([{ opacity: 1 }, { opacity: 0 }], { duration: 580, easing: 'ease-in-out' })
      .finished.then(() => cover.remove())
  }
  function resize() {
    cancelAnimationFrame(frame)
    const scale = Math.min(1.65, devicePixelRatio, 2100 / innerWidth)
    width = canvas.width = Math.round(innerWidth * scale)
    height = canvas.height = Math.round(Math.max(innerHeight, 660) * scale)
    line = Math.floor(
      document.body.classList.contains('focused')
        ? height * 0.66
        : (document.querySelector('.hero').offsetHeight +
            document.querySelector('.bar').offsetHeight +
            24) *
            scale
    )
    seed = 863 + index
    paintSky()
    paintRidges()
    draw(0)
    if (!paused() && !document.hidden) frame = requestAnimationFrame(loop)
  }
  function select(number, frozen) {
    if (theme && index !== number) transition()
    index = number
    theme = themes[index]
    still = frozen
    document.documentElement.classList.toggle('still', paused())
    document.documentElement.style.setProperty('--accent', theme.accent)
    document.getElementById('scene-name').textContent = theme.name
    resize()
  }
  let resizeTimer
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer)
    resizeTimer = setTimeout(resize, 90)
  })
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(frame)
    if (!document.hidden && !paused()) frame = requestAnimationFrame(loop)
  })
  media.addEventListener('change', () => select(index, still))
  window.addEventListener('pointermove', (e) => {
    target = e.clientX / innerWidth - 0.5
  })
  return { select, resize, paused, themes, transition }
})()
