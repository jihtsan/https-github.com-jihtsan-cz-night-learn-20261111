import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { basename, dirname, join } from 'node:path'
import { openStore } from './store.mjs'
import { makeAI, deepSeekSettings } from './ai.mjs'
import { makeWeather } from './weather.mjs'
import Daybook from './web/workflow.js'
import { makeBot } from './bot.mjs'

const files = new Map(
  Object.entries({
    'index.html': 'text/html',
    'app.css': 'text/css',
    'art.svg': 'image/svg+xml',
    'icons/workbuddy.svg': 'image/svg+xml',
    'icons/tencent-docs.svg': 'image/svg+xml',
    'icons/feishu.png': 'image/png',
    'icons/deepseek.svg': 'image/svg+xml',
    'icons/github.svg': 'image/svg+xml',
    'icons/LUCIDE-LICENSE.txt': 'text/plain',
    'workflow.js': 'text/javascript',
    'assistant.js': 'text/javascript',
    'dashboard.js': 'text/javascript',
    'ai-reports.js': 'text/javascript',
    'matrix.js': 'text/javascript',
    'landscape.js': 'text/javascript',
    'desktop.js': 'text/javascript',
    'app.js': 'text/javascript',
  }).map(([file, type]) => [
    '/' + file,
    { type, content: readFileSync(new URL('./web/' + file, import.meta.url)) },
  ])
)

export function createApp(store, fallback = null, { keyFile, request } = {}) {
  const deepSeek = deepSeekSettings(keyFile, request)
  const weather = makeWeather(request)
  const activeAI = () => deepSeek.model ?? fallback
  const settings = () => ({ ai: activeAI()?.target ?? null, deepSeek: Boolean(deepSeek.model) })
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
    )
    function json(status, data) {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(data))
    }
    // 个人免登录模式只接受本机同源页面发起的写入。
    const host = req.headers.host
    const port = req.socket.localPort
    if (!['127.0.0.1:' + port, 'localhost:' + port].includes(host))
      return json(403, { error: '仅限本机' })
    const [path, query] = req.url.split('?')
    if (req.method === 'GET') {
      const file = files.get(path === '/' ? '/index.html' : path)
      if (file) {
        res.writeHead(200, { 'Content-Type': file.type + '; charset=utf-8' })
        return res.end(file.content)
      }
    }
    const day = new URLSearchParams(query).get('day')
    if (path === '/api/ai-report') {
      if (req.method !== 'GET') return json(405, { error: '日报只支持读取' })
      try {
        return json(200, store.aiReport(day))
      } catch (error) {
        if (error.code) return json(503, { error: '暂时无法读取日报' })
        return json(400, { error: '日期无效' })
      }
    }
    if (path !== '/api/day') return json(404, { error: '没有此页面' })
    try {
      let delivery
      if (req.method === 'POST') {
        if (
          req.headers.origin !== 'http://' + host ||
          req.headers['content-type'] !== 'application/json'
        )
          return json(403, { error: '请在本机工作台操作' })
        let raw = ''
        req.setEncoding('utf8')
        for await (const chunk of req) {
          raw += chunk
          if (raw.length > 12000) return json(413, { error: '提交内容过长' })
        }
        const input = JSON.parse(raw)
        if (!input || typeof input.action !== 'string') return json(400, { error: '缺少操作' })
        if (input.action === 'setDeepSeek' || input.action === 'clearDeepSeek') {
          if (input.action === 'setDeepSeek') {
            Daybook.check(typeof input.key === 'string', '请填写 API Key')
            deepSeek.update(input.key.trim())
          } else deepSeek.update(null)
          return json(200, settings())
        }
        if (['weather', 'outfit', 'summarize'].includes(input.action)) {
          const ctrl = new AbortController()
          res.once('close', () => ctrl.abort())
          if (input.action === 'weather') {
            return json(200, await weather.forecast(input.city, ctrl.signal))
          }
          const ai = activeAI()
          const changed = 'AI 配置已变化，请刷新后再试'
          Daybook.check(ai && input.target === ai.target, changed)
          let body
          if (input.action === 'outfit') {
            body = await ai.outfit(weather.source(input.forecast), ctrl.signal)
            weather.current(input.forecast)
          } else {
            const state = store.read(day)
            Daybook.validateSource(state, input)
            body = await ai.summarize(Daybook.report(state, input.span), ctrl.signal)
            Daybook.validateSource(store.read(day), input)
          }
          Daybook.check(ai === activeAI(), changed)
          return json(200, { body })
        }
        if (input.action === 'notify') delivery = await store.notify(day, input)
        else store.save(day, input)
      } else if (req.method !== 'GET') return json(405, { error: '不支持的请求' })
      json(200, { ...store.read(day), delivery, ...settings() })
    } catch (error) {
      if (error instanceof SyntaxError) return json(400, { error: '无效的 JSON' })
      if (error.code) return json(500, { error: '保存失败，请检查本地数据库' })
      json(409, { error: error.message })
    }
  })
}

// 只有原课程布局才查找迁移前的数据库，避免独立副本误用上层目录的资料。
export function databasePath(root) {
  const current = join(root, '.workshop', 'personal.sqlite')
  const parent = dirname(root)
  if (basename(root) !== 'AI Report' || basename(parent) !== 'learn-06' || existsSync(current)) {
    return current
  }
  const legacy = join(parent, '.workshop', 'personal.sqlite')
  return existsSync(legacy) ? legacy : current
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = databasePath(dirname(fileURLToPath(import.meta.url)))
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const bot = makeBot(process.env)
  const store = openStore(file, bot)
  const keyFile = fileURLToPath(new URL('./.workshop/deepseek.key', import.meta.url))
  const app = createApp(store, makeAI(process.env), { keyFile })
  app.listen(Number(process.env.PORT || 8786), '127.0.0.1', () => {
    const address = 'http://127.0.0.1:' + app.address().port
    console.log('我的一天　' + address + '　·　' + bot.name + '　·　仅限本机')
    if (process.argv.includes('--open')) {
      const [command, ...args] =
        process.platform === 'win32'
          ? ['rundll32.exe', 'url.dll,FileProtocolHandler', address]
          : [process.platform === 'darwin' ? 'open' : 'xdg-open', address]
      spawn(command, args, { stdio: 'ignore' }).on('error', () =>
        console.log('请用浏览器打开 ' + address)
      )
    }
  })
}
