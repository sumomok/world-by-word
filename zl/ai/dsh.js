// Run a one-shot DeepSeek Harness profile with no tool providers. Player text
// travels only over stdin. No shell, inherited project plugins, or browser keys.
import { spawn } from 'node:child_process'
import { mkdtemp, writeFile, rm, access } from 'node:fs/promises'
import { constants } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, delimiter, isAbsolute } from 'node:path'

export class HarnessError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}
const home = homedir()
const path = [
  process.env.PATH,
  join(home, '.local/bin'),
  join(home, '.local/node/bin'),
  '/opt/homebrew/bin',
  '/usr/local/bin',
]
  .filter(Boolean)
  .join(delimiter)
const provider =
  process.env.WBW_DSH_PROVIDER === 'deepseek-account' ? 'deepseek-account' : 'deepseek-official'
const model = process.env.WBW_DSH_MODEL === 'deepseek-v4-pro' ? 'deepseek-v4-pro' : 'deepseek-flash'
async function locate() {
  for (const folder of path.split(delimiter)) {
    if (!isAbsolute(folder)) continue
    const file = join(folder, 'dsh')
    try {
      await access(file, constants.X_OK)
      return file
    } catch {}
  }
  throw new HarnessError('missing', '未找到 dsh。请安装 DeepSeek Harness，或切到本地规则。')
}
export async function status() {
  try {
    await locate()
    return { available: true, model, provider }
  } catch {
    return { available: false, model, provider }
  }
}
function failure(stderr) {
  if (
    /API_KEY|MISSING_CREDENTIAL|sign.in.required|authorization required|credential not|401|UNAUTHENTICATED|invalid.authentication/i.test(
      stderr,
    )
  )
    return new HarnessError(
      'auth',
      'dsh 未能认证。请检查 DeepSeek 登录、所选凭据类型或 DEEPSEEK_API_KEY。',
    )
  if (/402|insufficient.balance|quota/i.test(stderr))
    return new HarnessError('quota', 'DeepSeek 余额或额度不足。可继续用本地规则。')
  if (/429|rate.limit/i.test(stderr))
    return new HarnessError('rate', 'DeepSeek 暂时限流，请稍后重试。')
  if (
    /dsh: SERVER:|ENOTFOUND|ETIMEDOUT|ECONN|fetch failed|network|timeout|connection/i.test(stderr)
  )
    return new HarnessError('network', 'dsh 连接模型失败，请检查网络或代理后重试。')
  return new HarnessError('harness', 'dsh 未完成请求，请检查版本、凭据和网络。')
}
function run(bin, args, input, { cwd, env, signal }, limit = 65536) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const child = spawn(bin, args, { cwd, env, shell: false, stdio: ['pipe', 'pipe', 'pipe'] })
    let out = '',
      err = '',
      overflow = false,
      kill
    function abort() {
      if (child.exitCode !== null) return
      child.kill('SIGTERM')
      kill = setTimeout(() => child.kill('SIGKILL'), 1000)
      kill.unref()
    }
    signal.addEventListener('abort', abort, { once: true })
    child.stdout.setEncoding('utf8').on('data', (s) => {
      if (overflow) return
      if (out.length + s.length > limit) {
        overflow = true
        abort()
        return
      }
      out += s
    })
    // Never log or forward model diagnostics to the browser.
    child.stderr.setEncoding('utf8').on('data', (s) => {
      err = (err + s).slice(-4096)
    })
    child.stdin.on('error', () => {})
    child.on('error', () =>
      reject(new HarnessError('spawn', '无法启动 dsh，请确认已安装并可执行。')),
    )
    child.on('close', (code) => {
      signal.removeEventListener('abort', abort)
      clearTimeout(kill)
      if (signal.aborted) reject(signal.reason)
      else if (overflow) reject(new HarnessError('overflow', '模型输出过长，请简化目标。'))
      else if (code !== 0) reject(failure(err))
      else resolve(out.trim())
    })
    child.stdin.end(input)
  })
}

export function patchFor(tree, useEnv) {
  // Inspect the shipped headless manifest, before mounting anything.
  const rows = tree.split(/^(- id: )/m)
  const ids = rows.filter((_, i) => i > 0 && i % 2 === 0).map((row) => row.split('\n')[0].trim())
  const allow = new Set([
    'timer',
    'llm',
    'session',
    'agent',
    'agent-default-model',
    'session-projection',
    'tools',
    'system-prompt',
    'agent-loop',
    'headless-startup',
    'headless-runner',
  ])
  if (!useEnv) allow.add('credentials')
  if (provider === 'deepseek-account') {
    allow.add('authorization')
    allow.add('deepseek-account')
    allow.add('llm-deepseek-account')
  } else allow.add('llm-deepseek')
  if (
    !ids.every((id) => /^[a-z0-9-]+$/.test(id)) ||
    new Set(ids).size !== ids.length ||
    [...allow].some((id) => !ids.includes(id)) ||
    ids.length !== (tree.match(/^- /gm) || []).length ||
    /^\s+- id:/m.test(tree)
  )
    throw new HarnessError('version', '本机 dsh 的配置结构不兼容，本次请求已停止。')
  const settings = {
    'agent-default-model': { provider, model, reasoningEffort: 'off' },
    'system-prompt': {
      includeHarnessIdentity: false,
      includeRuntimeContext: false,
      personaPrefix: '你是万言界沙盘的规划器。只输出符合当前协议的 JSON 对象，不执行命令。',
    },
    'llm-deepseek': {
      maxTokens: 1800,
      streamIdleTimeoutMs: 18000,
      reasoningEffort: 'off',
      models: [{ id: model }],
    },
    'llm-deepseek-account': { maxTokens: 1800, reasoningEffort: 'off' },
    tools: { mode: 'native' },
    credentials: {
      path: join(process.env.DSH_HOME || join(home, '.dsh'), '.credentials.yaml'),
      watch: false,
    },
  }
  return JSON.stringify(
    ids.map((id) =>
      allow.has(id) ? { id, disabled: false, config: settings[id] } : { id, disabled: true },
    ),
  )
}

export async function infer(prompt, { signal, timeoutMs = 22000, metered = false } = {}) {
  const bin = await locate()
  const cwd = await mkdtemp(join(tmpdir(), 'wbw-'))
  const timeout = AbortSignal.timeout(timeoutMs)
  try {
    const env = {
      PATH: path,
      HOME: home,
      LANG: 'en_US.UTF-8',
      DSH_HOME: join(cwd, 'home'),
      DSH_TELEMETRY_DISABLED: '1',
      DSH_PERMISSION_MODE: 'read-only',
    }
    for (const k of [
      'HTTPS_PROXY',
      'HTTP_PROXY',
      'NO_PROXY',
      'ALL_PROXY',
      'NODE_EXTRA_CA_CERTS',
      'DEEPSEEK_API_KEY',
    ])
      if (process.env[k]) env[k] = process.env[k]
    const opts = { cwd, env, signal: signal ? AbortSignal.any([signal, timeout]) : timeout }
    const args = ['--profile', 'headless']
    const tree = await run(bin, [...args, '--dump-default-config'], '', opts, 160000)
    const file = join(cwd, 'plan.patch.yml')
    await writeFile(
      file,
      patchFor(tree, provider === 'deepseek-official' && !!env.DEEPSEEK_API_KEY),
      {
        mode: 0o600,
      },
    )
    if (!metered) return await run(bin, [...args, '--patch', file, '-'], prompt, opts)
    // DSH reports actual provider usage at step_end. Never turn an absent
    // measurement into a zero or return the stream, session or other metadata.
    const raw = await run(bin, [...args, '--patch', file, '--json', '-'], prompt, opts)
    const events = raw
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
    const text = events.findLast((e) => e.type === 'final')?.text
    const ended = events.filter((e) => e.type === 'status' && e.phase === 'step_end')
    if (typeof text !== 'string') throw new HarnessError('format', 'dsh 没有返回最终文本')
    const tokens = (key) =>
      ended.length && ended.every((e) => Number.isSafeInteger(e.usage?.[key]))
        ? ended.reduce((sum, e) => sum + e.usage[key], 0)
        : null
    return {
      text,
      model,
      provider,
      input: tokens('inputTokens'),
      output: tokens('outputTokens'),
      total: tokens('totalTokens'),
      cacheRead: tokens('cacheReadTokens'),
      cacheWrite: tokens('cacheWriteTokens'),
    }
  } catch (e) {
    if (timeout.aborted)
      throw new HarnessError('timeout', 'dsh 请求超时。未执行新操作，可以重试或切到本地规则。')
    throw e
  } finally {
    await rm(cwd, { recursive: true, force: true, maxRetries: 2 })
  }
}
