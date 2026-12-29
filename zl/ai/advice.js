import { infer } from './dsh.js'
import { RequestError } from './agent.js'
import { readAdvice } from '../skill-engine/advice.js'

export async function askAdvice(prompt, size, { signal, ask = infer } = {}) {
  signal?.throwIfAborted()
  const raw = await ask(prompt, { signal })
  signal?.throwIfAborted()
  try {
    if (typeof raw !== 'string' || raw.length > 2048) throw new Error()
    const text = raw
      .trim()
      .replace(/^\x60{3}(?:json)?\s*/i, '')
      .replace(/\s*\x60{3}$/, '')
    return readAdvice(JSON.parse(text), size)
  } catch {
    throw new RequestError(422, 'DSH 没有给出有效的候选编号。可手动选择本地方案。')
  }
}
