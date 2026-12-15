import Daybook from './web/workflow.js'

// 仅允许服务启动时指定目标。浏览器只提交日期范围与版本，不传凭据或任意提示词。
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
  const target = url.origin
  return {
    target,
    async summarize(source, signal) {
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
              { role: 'system', content: Daybook.instruction },
              { role: 'user', content: source },
            ],
          }),
        })
        if (!response.ok) throw Error()
        const choice = (await response.json()).choices?.[0]
        const body = choice?.message?.content
        if (
          choice?.finish_reason === 'length' ||
          typeof body !== 'string' ||
          !body.trim() ||
          body.length > 12000
        )
          throw Error()
        return body.trim()
      } catch {
        throw Error('AI 整理失败，原稿已保留。请检查模型、网络和服务配置。')
      }
    },
  }
}
