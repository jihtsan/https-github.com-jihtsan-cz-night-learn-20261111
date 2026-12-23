import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import Daybook from './web/workflow.js'

const outfitInstruction =
  '根据三天的预报，按顺序用中文写三行穿衣建议，每行以今天、明天、后天之一开头。' +
  '每天写具体衣物，结合温差和风雨说明何时增减衣物或带伞。每行不超过 50 字，只输出纯文本。'

// 设置中的密钥只用于官方端点，不能随已有 AI_URL 发往其他服务。
export function deepSeekSettings(file, post) {
  function connect(key) {
    Daybook.check(typeof key === 'string' && /^[\x21-\x7e]{8,512}$/.test(key), '请检查 API Key 格式')
    return makeAI(
      {
        AI_URL: 'https://api.deepseek.com/chat/completions',
        AI_MODEL: 'deepseek-flash',
        AI_KEY: key,
      },
      post
    )
  }
  let model = file && existsSync(file) ? connect(readFileSync(file, 'utf8').trim()) : null
  return {
    get model() {
      return model
    },
    update(key) {
      Daybook.check(file, '此服务不支持保存密钥')
      const next = key === null ? null : connect(key)
      const temp = file + '.' + randomUUID()
      try {
        if (next) {
          mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
          writeFileSync(temp, key, { flag: 'wx', mode: 0o600 })
          renameSync(temp, file)
        } else rmSync(file, { force: true })
        model = next
      } catch {
        try {
          rmSync(temp, { force: true })
        } catch {}
        throw Error('无法更新密钥，请检查 .workshop 目录权限')
      }
    },
  }
}

export function makeAI(env, post = fetch) {
  const model = env.AI_MODEL?.trim()
  const address = env.AI_URL?.trim()
  const key = env.AI_KEY?.trim()
  if (!address && !model && !key) return null
  let url
  try {
    url = new URL(address)
  } catch {}
  const local = url && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  Daybook.check(
    model &&
      url &&
      !url.search &&
      !url.hash &&
      !url.username &&
      !url.password &&
      (url.protocol === 'https:' || (local && url.protocol === 'http:')) &&
      url.pathname.endsWith('/chat/completions'),
    '请检查 AI_MODEL 和 AI_URL，远程地址需使用 HTTPS'
  )
  async function complete(instruction, source, signal, failure) {
    Daybook.check(source.length <= 12000, '资料过长，请缩短日期范围')
    try {
      const response = await post(url.href, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.any([AbortSignal.timeout(60000), ...(signal ? [signal] : [])]),
        headers: {
          'Content-Type': 'application/json',
          ...(key ? { Authorization: 'Bearer ' + key } : {}),
        },
        body: JSON.stringify({
          model,
          stream: false,
          messages: [
            { role: 'system', content: instruction },
            { role: 'user', content: source },
          ],
        }),
      })
      if (!response.ok) throw Error()
      const choice = (await response.json()).choices?.[0]
      const body = choice?.message?.content
      if (
        (choice?.finish_reason && choice.finish_reason !== 'stop') ||
        typeof body !== 'string' ||
        !body.trim() ||
        body.length > 12000 ||
        (key && body.includes(key))
      )
        throw Error()
      return body.trim()
    } catch {
      throw Error(failure + '请检查 API Key、网络和服务配置。')
    }
  }
  return {
    target: url.origin,
    summarize(source, signal) {
      return complete(Daybook.instruction, source, signal, 'AI 整理失败，原稿已保留。')
    },
    outfit(source, signal) {
      return complete(outfitInstruction, source, signal, '穿衣推荐失败，预报已保留。')
    },
  }
}
