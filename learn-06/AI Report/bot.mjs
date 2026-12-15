import { createHmac } from 'node:crypto'

// 机器人地址包含凭据，只在后端闭包内使用。禁止任意目标和跳转。
export function makeBot(env, post = fetch) {
  const url = env.ROBOT_WEBHOOK?.trim()
  const secret = env.FEISHU_SECRET?.trim()
  if (!url && !secret) return { name: '本地模拟', send: async () => 'preview' }
  const feishu = /^https:\/\/open\.feishu\.cn\/open-apis\/bot\/v2\/hook\/[a-zA-Z0-9_-]+$/.test(url)
  const wecom = /^https:\/\/qyapi\.weixin\.qq\.com\/cgi-bin\/webhook\/send\?key=[a-zA-Z0-9_-]+$/.test(
    url
  )
  if (!feishu && !wecom) throw new Error('请检查 ROBOT_WEBHOOK 的官方地址格式')
  if (secret && !feishu) throw new Error('FEISHU_SECRET 仅用于飞书')
  return {
    name: feishu ? '飞书' : '企业微信',
    async send(message) {
      const payload = feishu
        ? { msg_type: 'text', content: { text: message } }
        : { msgtype: 'text', text: { content: message } }
      if (secret) {
        payload.timestamp = String(Math.floor(Date.now() / 1000))
        payload.sign = createHmac('sha256', payload.timestamp + '\n' + secret).digest('base64')
      }
      try {
        const response = await post(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          redirect: 'error',
          signal: AbortSignal.timeout(5000),
          body: JSON.stringify(payload),
        })
        if (!response.ok) return response.status >= 500 ? 'unknown' : 'failed'
        const json = await response.json()
        const code = feishu ? json.code : json.errcode
        if (typeof code !== 'number') return 'unknown'
        return code === 0 ? 'sent' : 'failed'
      } catch {
        // 超时可能发生在平台已收到消息之后，不能自动补发或把错误正文传回前端。
        return 'unknown'
      }
    },
  }
}
