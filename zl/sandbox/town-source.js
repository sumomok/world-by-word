// The single-file edition provides a local implementation of this interface.
export const offline = false

export async function provider() {
  const response = await fetch('/api/town-provider')
  if (!response.ok) return null
  return response.json()
}

export async function example(asset) {
  const response = await fetch('/' + asset + '.json')
  if (!response.ok) throw Error('读取失败。')
  return response.json()
}

export async function generate(request, signal) {
  const response = await fetch('/api/town', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', 'X-WBW': 'valley' },
    body: JSON.stringify(request),
  })
  const result = await response.json()
  if (!response.ok) throw Error(result.error || '生成失败。')
  return result
}
