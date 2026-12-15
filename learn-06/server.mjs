import { createServer } from 'node:http'
import { readFileSync, mkdirSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { openStore } from './store.mjs'
import { makeBot } from './bot.mjs'

const files = new Map(
  Object.entries({
    'index.html': 'text/html',
    'app.css': 'text/css',
    'art.svg': 'image/svg+xml',
    'workflow.js': 'text/javascript',
    'app.js': 'text/javascript',
  }).map(([file, type]) => [
    '/' + file,
    { type, content: readFileSync(new URL('./web/' + file, import.meta.url)) },
  ])
)

export function createApp(store) {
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
    const url = req.url.split('?')[0]
    if (req.method === 'GET') {
      const asset = files.get(url === '/' ? '/index.html' : url)
      if (asset) {
        res.writeHead(200, { 'Content-Type': asset.type + '; charset=utf-8' })
        return res.end(asset.content)
      }
    }
    if (url !== '/api/board') return json(404, { error: '没有此页面' })
    const token = req.headers.authorization?.match(/^Bearer ([0-9a-f]{16})$/)?.[1]
    const actor = token && store.identify(token)
    if (actor === undefined) return json(401, { error: '请使用老师分配的个人加入码' })
    let operationId
    try {
      if (req.method === 'POST') {
        if (req.headers['content-type'] !== 'application/json')
          return json(415, { error: '需要 JSON 格式' })
        let body = ''
        req.setEncoding('utf8')
        for await (const chunk of req) {
          body += chunk
          if (body.length > 20000) return json(413, { error: '提交内容过长' })
        }
        const input = JSON.parse(body)
        if (!input || typeof input.action !== 'string') return json(400, { error: '缺少操作类型' })
        operationId = await store.change(actor, input)
      } else if (req.method !== 'GET') return json(405, { error: '不支持的请求' })
      json(200, { ...store.snapshot(actor), operationId })
    } catch (error) {
      if (error instanceof SyntaxError) return json(400, { error: '无效的 JSON' })
      if (error.code || !(error instanceof Error)) return json(500, { error: '保存失败，请检查数据库' })
      json(409, { error: error.message })
    }
  })
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = fileURLToPath(new URL('./.workshop/', import.meta.url))
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const port = Number(process.env.PORT || 8786)
  const lan = process.argv.includes('--lan')
  const bot = makeBot(process.env)
  const store = openStore(join(dir, 'class.sqlite'), bot)
  const app = createApp(store)
  app.listen(port, lan ? '0.0.0.0' : '127.0.0.1', () => {
    console.log('本机打开 http://127.0.0.1:' + port + '  ·  通知渠道：' + bot.name)
    if (lan) {
      console.log('仅在可信课堂局域网使用，勿开放公网或使用真实个人数据。')
      for (const item of Object.values(networkInterfaces()).flat()) {
        if (!item.internal && item.family === 'IPv4')
          console.log('同网访问 http://' + item.address + ':' + port)
      }
    }
    console.log('每人一个加入码，请私下分发，勿投屏或截图。')
    for (const member of store.credentials()) console.log(member.name, member.code)
  })
}
