import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from '../server.mjs'
import { makeBot } from '../bot.mjs'
import { openStore } from '../store.mjs'
import { makeWeather } from '../weather.mjs'
import Daybook from '../web/workflow.js'

const day = '2026-12-15'
const target = 'https://api.deepseek.com'
const fake = 'fixture-key-only'
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'AI Report 设置 '))
  const keyFile = join(dir, '.workshop', 'deepseek.key')
  const store = openStore(':memory:', makeBot({}))
  store.save(day, { action: 'plan', version: 0, plan: '私人计划' })
  t.after(() => {
    store.close()
    rmSync(dir, { recursive: true, force: true })
  })
  async function start(request, fallback) {
    const app = createApp(store, fallback, { keyFile, request })
    await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve))
    t.after(() => app.close())
    const origin = 'http://127.0.0.1:' + app.address().port
    const url = origin + '/api/day?day=' + day
    async function post(input, status = 200, source = origin) {
      const response = await fetch(url, {
        method: 'POST',
        headers: { Origin: source, 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      })
      const text = await response.text()
      assert.doesNotMatch(text, /fixture-key/)
      assert.equal(response.status, status, text)
      return JSON.parse(text)
    }
    return { origin, post, get: async () => (await fetch(url)).json(), app }
  }
  return { start, keyFile, store }
}

test('设置只接受本机同源写入，密钥重启可用，更换和清除不改启动配置', async (t) => {
  const { start, keyFile, store } = fixture(t)
  const calls = []
  const request = (url, options) => {
    calls.push({ url, ...options })
    return Response.json({ choices: [{ message: { content: '草稿' } }] })
  }
  const fallback = { target: 'https://example.org' }
  const first = await start(request, fallback)
  const save = { action: 'setDeepSeek', key: fake, url: fallback.target }
  await first.post(save, 403, 'https://example.org')
  await first.post({ ...save, key: 'bad key value' }, 409)
  assert.equal(existsSync(keyFile), false)
  assert.deepEqual(await first.post(save), { ai: target, deepSeek: true })
  if (process.platform !== 'win32') assert.equal(statSync(keyFile).mode & 0o777, 0o600)
  assert.equal((await fetch(first.origin + '/.workshop/deepseek.key')).status, 404)
  await new Promise((resolve) => first.app.close(resolve))
  const { get, post } = await start(request, fallback)
  const state = await get()
  assert.doesNotMatch(JSON.stringify(state), /fixture-key/)
  assert.equal(state.deepSeek, true)
  const input = { action: 'summarize', target, stamp: Daybook.stamp(state, 1), span: 1 }
  assert.equal(calls.length, 0)
  assert.equal((await post(input)).body, '草稿')
  assert.equal(calls[0].url, target + '/chat/completions')
  assert.equal(calls[0].headers.Authorization, 'Bearer ' + fake)
  assert.equal(calls[0].redirect, 'error')
  assert.equal(JSON.parse(calls[0].body).model, 'deepseek-flash')
  assert.match(calls[0].body, /私人计划/)
  assert.doesNotMatch(calls[0].body, /fixture-key/)
  await post({ ...save, key: fake + '-new' })
  await post(input)
  assert.equal(calls[1].headers.Authorization, 'Bearer ' + fake + '-new')
  assert.deepEqual(await post({ action: 'clearDeepSeek' }), { ai: fallback.target, deepSeek: false })
  assert.equal(existsSync(keyFile), false)
  await post(input, 409)
  assert.equal(store.read(day).version, 1)
})

function weatherData() {
  const time = [0, 1, 2].map((i) => new Date(Date.now() + i * 86400000).toISOString().slice(0, 10))
  return {
    timezone: 'UTC',
    daily: {
      time,
      weather_code: [0, 63, 71],
      temperature_2m_min: [-2, 1, 0],
      temperature_2m_max: [7, 8, 2],
      precipitation_probability_max: [0, 90, 60],
      wind_speed_10m_max: [17, 10, 20],
    },
  }
}
const place = { name: '示例市', admin1: '测试省', latitude: 32, longitude: 120 }

test('三天预报无需密钥，点击推荐只发送对应预报，忽略自填提示词与工作数据', async (t) => {
  const { start, store } = fixture(t)
  const calls = []
  const { post } = await start((url, options) => {
    calls.push({ url, ...options })
    if (url.startsWith('https://geocoding-api.open-meteo.com/')) {
      return Response.json(
        new URL(url).searchParams.get('name') === place.name ? { results: [place] } : {}
      )
    }
    if (url.startsWith('https://api.open-meteo.com/')) return Response.json(weatherData())
    return Response.json({ choices: [{ message: { content: '建议穿外套' } }] })
  })
  const before = store.read(day)
  const f = await post({ action: 'weather', city: '示例' })
  assert.equal(calls.length, 3)
  assert.equal(new URL(calls[2].url).searchParams.get('forecast_days'), '3')
  assert.deepEqual(
    f.days.map((d) => d.condition),
    ['晴', '中雨', '小雪']
  )
  assert.equal(f.days[0].rain, 0)
  const input = { action: 'outfit', forecast: f.id, target, body: '前端伪造' }
  await post(input, 409)
  await post({ action: 'setDeepSeek', key: fake })
  await post({ ...input, forecast: '过期' }, 409)
  await post({ ...input, target: 'https://example.org' }, 409)
  assert.equal(calls.length, 3)
  assert.equal((await post(input)).body, '建议穿外套')
  assert.equal(calls.length, 4)
  assert.match(calls[3].body, /穿衣建议/)
  assert.match(calls[3].body, /中雨 1～8°C/)
  assert.doesNotMatch(calls[3].body, /私人计划|前端伪造|fixture-key|示例市|测试省/)
  assert.deepEqual(store.read(day), before)
})

test('空城市、查无结果、缺测、日期异常和网络错误均不产生虚构天气', async () => {
  const signal = new AbortController().signal
  const empty = makeWeather(() => Response.json({}))
  await assert.rejects(empty.forecast(' ', signal), /城市名/)
  await assert.rejects(empty.forecast('无此地', signal), /未找到/)
  const missing = weatherData()
  missing.daily.temperature_2m_min[1] = null
  const stale = weatherData()
  stale.daily.time[0] = '2000-01-01'
  for (const value of [missing, stale, {}, null]) {
    const weather = makeWeather((url) => {
      if (url.includes('geocoding')) return Response.json({ results: [place] })
      if (!value) throw Error('网络异常')
      return Response.json(value)
    })
    await assert.rejects(weather.forecast('示例市', signal), /无法获取完整预报/)
  }
})
