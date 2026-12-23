import { randomUUID } from 'node:crypto'
import Daybook from './web/workflow.js'

const conditions = new Map(
  [
    [[0], '晴'],
    [[1], '晴间多云'],
    [[2], '多云'],
    [[3], '阴'],
    [[45, 48], '雾'],
    [[51, 53, 55], '毛毛雨'],
    [[56, 57, 66, 67], '冻雨'],
    [[61], '小雨'],
    [[63], '中雨'],
    [[65], '大雨'],
    [[71], '小雪'],
    [[73], '中雪'],
    [[75], '大雪'],
    [[77], '米雪'],
    [[80, 81, 82], '阵雨'],
    [[85, 86], '阵雪'],
    [[95, 97], '雷雨'],
    [[96, 99], '雷雨伴冰雹'],
  ].flatMap(([codes, label]) => codes.map((code) => [code, label]))
)

function today(timeZone) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone }).format(new Date())
}

function parseDays({ daily, timezone }) {
  if (!timezone || !Array.isArray(daily?.time) || daily.time.length !== 3) throw Error()
  const first = Date.parse(today(timezone))
  return [0, 1, 2].map((index) => {
    const date = new Date(first + index * 86400000).toISOString().slice(0, 10)
    const condition = conditions.get(daily.weather_code[index])
    const low = daily.temperature_2m_min[index]
    const high = daily.temperature_2m_max[index]
    const rain = daily.precipitation_probability_max[index]
    const wind = daily.wind_speed_10m_max[index]
    if (
      date !== daily.time[index] ||
      !condition ||
      ![low, high, rain, wind].every(Number.isFinite) ||
      low > high ||
      rain < 0 ||
      rain > 100 ||
      wind < 0
    )
      throw Error()
    return { date, condition, low, high, rain, wind }
  })
}

export function makeWeather(request = fetch) {
  // 模型仅使用服务端刚取得的预报。不同窗口的查询按编号隔离。
  const forecasts = new Map()
  async function forecast(city, signal) {
    Daybook.check(
      typeof city === 'string' && city.trim().length >= 2 && city.length <= 60,
      '请填写城市名，至少两个字'
    )
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(15000)])
    async function get(endpoint, params) {
      const url = endpoint + '?' + new URLSearchParams(params)
      const response = await request(url, { signal: timeout, redirect: 'error' })
      if (!response.ok) throw Error()
      return response.json()
    }
    async function find(name) {
      const data = await get('https://geocoding-api.open-meteo.com/v1/search', {
        name,
        language: 'zh',
        count: 1,
      })
      return data.results?.[0]
    }
    try {
      const name = city.trim()
      let place = await find(name)
      if (!place && /^\p{Script=Han}+$/u.test(name)) {
        place = await find(name.endsWith('市') ? name.slice(0, -1) : name + '市')
      }
      if (place) {
        const { latitude, longitude, admin1, name, country } = place
        if (!name || !Number.isFinite(latitude) || !Number.isFinite(longitude)) throw Error()
        const data = await get('https://api.open-meteo.com/v1/forecast', {
          latitude,
          longitude,
          timezone: 'auto',
          forecast_days: 3,
          daily:
            'weather_code,temperature_2m_min,temperature_2m_max,precipitation_probability_max,wind_speed_10m_max',
        })
        const days = parseDays(data)
        const location = [...new Set([name, admin1, country].filter(Boolean))].join(' · ')
        const id = randomUUID()
        const expires = Date.now() + 3600000
        if (forecasts.size >= 20) forecasts.delete(forecasts.keys().next().value)
        forecasts.set(id, { days, expires, timezone: data.timezone })
        return { id, location, days, expires, timezone: data.timezone }
      }
    } catch {
      throw Error('暂时无法获取完整预报，请检查网络后重试')
    }
    throw Error('未找到城市，请试试完整市名或拼音')
  }
  function current(id) {
    const item = forecasts.get(id)
    Daybook.check(
      item && item.expires > Date.now() && item.days[0].date === today(item.timezone),
      '预报已过期，请重新查询天气'
    )
    return item.days
  }
  function source(id) {
    return current(id)
      .map(
        ({ date, condition, low, high, rain, wind }) =>
          `${date} ${condition} ${low}～${high}°C，最高降水概率 ${rain}%，最大风速 ${wind} km/h`
      )
      .join('\n')
  }
  return { forecast, source, current }
}
