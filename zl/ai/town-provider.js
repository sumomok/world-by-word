import { RequestError } from './agent.js'

// Only local launch configuration can choose a destination. Do not forward
// cookies, redirects, credentials or provider diagnostics to the web UI.
export function townProvider(env = process.env) {
  const { WBW_MODEL_URL: url, WBW_MODEL_NAME: model } = env
  if (!url || !model?.trim() || model.length > 120) return null
  try {
    const u = new URL(url)
    if (u.username || u.password || u.search || u.hash) return null
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)
    if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) return null
    return { model, host: u.host }
  } catch {
    return null
  }
}
export async function askCompatible(prompt, { signal, env = process.env, send = fetch } = {}) {
  const provider = townProvider(env)
  if (!provider) throw new RequestError(400, '请在启动服务时配置建模接口。')
  const headers = { 'content-type': 'application/json' }
  if (env.WBW_MODEL_KEY) headers.authorization = 'Bearer ' + env.WBW_MODEL_KEY
  const timeout = AbortSignal.timeout(60000)
  try {
    const response = await send(env.WBW_MODEL_URL, {
      method: 'POST',
      headers,
      redirect: 'error',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      body: JSON.stringify({
        model: provider.model,
        messages: [{ role: 'user', content: prompt }],
        stream: false,
      }),
    })
    if (!response.ok) throw Error()
    const decoder = new TextDecoder()
    let data = ''
    for await (const chunk of response.body) {
      data += decoder.decode(chunk, { stream: true })
      if (data.length > 262144) throw Error()
    }
    const text = JSON.parse(data + decoder.decode()).choices?.[0]?.message?.content
    if (typeof text !== 'string') throw Error()
    return text
  } catch {
    signal?.throwIfAborted()
    throw new RequestError(
      502,
      timeout.aborted ? '模型请求超时，未改动地图。' : '模型未返回有效回复，请检查接口配置。',
    )
  }
}
