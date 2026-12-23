'use strict'
const Assistant = (() => {
  let forecast,
    request,
    lastCity = '',
    advice = '',
    fromWeather = false

  function offline(title) {
    dialog(
      title,
      '<p>此功能需要本机服务。请在 AI Report 目录运行启动脚本，再在数据库版打开。</p>' +
        '<a class="btn primary" href="http://127.0.0.1:8786/" target="_blank" rel="noopener">打开本机工作台</a>'
    )
  }

  function settings() {
    if (local) return offline('DeepSeek 设置')
    fromWeather = Boolean($('city-form') && panel.open)
    const status = state.deepSeek
      ? '密钥已保存。'
      : state.ai
        ? '当前使用 ' + esc(state.ai) + '，保存后优先使用 DeepSeek。'
        : '尚未配置密钥。'
    dialog(
      'DeepSeek 设置',
      `<p>${status}个人日报整理与穿衣推荐共用此密钥。</p>
      <form id="key-form" autocomplete="off">
        <label>DeepSeek API Key<input id="secret" type="password" autocomplete="off" required
          maxlength="512" spellcheck="false" autofocus placeholder="${state.deepSeek ? '输入新密钥以更换' : '粘贴 API Key'}"></label>
        <p class="muted">保存在本机 .workshop/deepseek.key 明文文件中。请勿分享此目录。调用 deepseek-flash 可能产生费用。
          <a href="https://platform.deepseek.com/api_keys" target="_blank" rel="noopener noreferrer">获取 API Key ↗</a></p>
        <button class="btn primary">${state.deepSeek ? '更换密钥' : '保存密钥'}</button>
      </form>
      ${state.deepSeek ? '<button class="danger" data-do="clear-deepseek">清除密钥并恢复启动配置</button>' : ''}`
    )
  }

  async function configure(key) {
    busy = true
    $('secret').value = ''
    try {
      const result = await api(
        state.day,
        key === null ? { action: 'clearDeepSeek' } : { action: 'setDeepSeek', key }
      )
      Dashboard.stopAI()
      Object.assign(state, result)
      Dashboard.sync()
      if (fromWeather) weather()
      else panel.close()
      toast(key === null ? '已清除工作台密钥' : '密钥已保存，调用时验证')
    } catch (err) {
      error(err.message)
    } finally {
      busy = false
    }
  }

  function weather() {
    if (local) return offline('三天天气与穿衣推荐')
    try {
      lastCity ||= localStorage.getItem('daybook-city') || ''
    } catch {}
    dialog(
      '三天天气',
      `<form id="city-form">
        <label>预报城市<input name="city" required maxlength="60" autofocus
          placeholder="输入城市，如常州" value="${esc(lastCity)}"></label>
        <button class="btn primary">查询天气</button>
      </form>
      <div id="forecast" role="status"></div>
      <p class="muted">查询时将城市交给 <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo ↗</a>，按当地日期显示。地名来自 GeoNames。</p>`
    )
    $('city-form').elements.city.addEventListener('input', (event) => {
      // 编辑城市时先隐藏旧预报，避免把上一个城市的天气交给模型。
      $('forecast').hidden = Boolean(forecast && event.target.value.trim() !== lastCity)
      $('error').textContent = ''
    })
    if (
      forecast &&
      forecast.expires > Date.now() &&
      forecast.days[0].date ===
        new Intl.DateTimeFormat('sv-SE', { timeZone: forecast.timezone }).format(new Date())
    ) {
      showForecast()
    } else if (lastCity) query(lastCity)
    else $('forecast').textContent = '无需密钥即可查询天气。配置 DeepSeek 后，还能按天推荐穿搭。'
  }

  function showForecast() {
    const cards = forecast.days
      .map(
        ({ date, condition, low, high, rain, wind }, i) =>
          `<div class="weather-day">
        <div>${['今天', '明天', '后天'][i]} <small>${date.slice(5).replace('-', '/')}</small></div>
        <strong>${esc(condition)}</strong><b>${low}～${high}°C</b>
        <small title="最高降水概率">降水 ${rain}%</small><small title="最大风速">风速 ${wind} km/h</small>
      </div>`
      )
      .join('')
    $('forecast').innerHTML = `<b>${esc(forecast.location)}</b>
      <div class="weather-days">${cards}</div>
      ${
        state.ai
          ? `<button class="smart" data-do="outfit">${icon('sparkles')}AI 穿衣推荐</button>
          <p class="muted">点击后仅将三天预报发给 ${esc(state.ai)}，可能计费。</p>`
          : '<button class="smart" data-do="deepseek">配置 DeepSeek 获取穿衣推荐</button>'
      }
      <div id="advice" class="box" ${advice ? '' : 'hidden'}>${esc(advice)}</div>`
  }

  async function run(input, done) {
    const form = $('city-form')
    const ctrl = new AbortController()
    request = ctrl
    const button =
      input.action === 'weather' ? form.querySelector('button') : panel.querySelector('[data-do=outfit]')
    const label = button.innerHTML
    button.textContent = input.action === 'weather' ? '查询中…' : '正在推荐…'
    $('error').textContent = ''
    const controls = form.parentElement.querySelectorAll('button, input')
    controls.forEach((el) => (el.disabled = true))
    try {
      const data = await api(state.day, input, ctrl.signal)
      if (!ctrl.signal.aborted && panel.open && form.isConnected) done(data)
    } catch (err) {
      if (!ctrl.signal.aborted) error(err.message)
    } finally {
      controls.forEach((el) => (el.disabled = false))
      button.innerHTML = label
      if (request === ctrl) request = null
    }
  }

  function query(city) {
    if (request) return
    forecast = null
    advice = ''
    $('forecast').hidden = false
    $('forecast').textContent = ''
    run({ action: 'weather', city }, (data) => {
      forecast = data
      lastCity = city
      try {
        localStorage.setItem('daybook-city', city)
      } catch {}
      showForecast()
    })
  }

  function outfit() {
    if (request || !forecast) return
    run({ action: 'outfit', forecast: forecast.id, target: state.ai }, ({ body }) => {
      advice = body
      $('advice').textContent = body
      $('advice').hidden = false
      $('advice').scrollIntoView({ block: 'nearest' })
    })
  }

  function closed() {
    request?.abort()
    request = null
    if ($('secret')) $('secret').value = ''
  }
  return { settings, configure, weather, query, outfit, closed }
})()
