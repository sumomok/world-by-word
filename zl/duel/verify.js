import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { mkdirSync } from 'node:fs'

const cwd = fileURLToPath(new URL('../', import.meta.url))
mkdirSync(new URL('../.runtime/', import.meta.url), { recursive: true })
function run(args) {
  const task = spawnSync(process.execPath, args, { cwd, stdio: 'inherit' })
  if (task.error) throw task.error
  if (task.status !== 0) process.exit(task.status ?? 1)
}
for (const [i, name] of [
  'state',
  'actions',
  'fog',
  'matches',
  'llm',
  'config',
  'acceptance',
].entries()) {
  if (i === 4 && process.argv.includes('--live')) run(['duel/live.js'])
  run(['--test', 'tests/duel-' + (i + 1) + '-' + name + '.test.js'])
}
console.log(
  '七步验收通过。' +
    (process.argv.includes('--live')
      ? '包括一次实时 DSH 实验。'
      : '第 5 步使用已留存的真实 DSH 战报，未再次调用在线模型。'),
)
