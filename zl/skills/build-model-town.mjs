// Build a self-contained skill from the exact same renderer as the game.
// The portable runtime is an allowlist. No player layouts, server modules,
// provider settings, cache files or authentication data are copied.
import { readFile, writeFile, mkdir, copyFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { towns } from '../skill-engine/towns.js'
import { townPrompt, looks } from '../skill-engine/town-plan.js'
const project = fileURLToPath(new URL('../', import.meta.url))
const source = join(project, 'skills/model-town')
const read = (file) => readFile(file, 'utf8')
const write = (file, data) => writeFile(file, data, 'utf8')
export async function buildSkill(target = join(project, '.runtime/model-town')) {
  for (const directory of ['assets', 'agents', 'scripts/lib', 'prompts'])
    await mkdir(join(target, directory), { recursive: true })
  await copyFile(join(source, 'SKILL.md'), join(target, 'SKILL.md'))
  await copyFile(join(source, 'agents/openai.yaml'), join(target, 'agents/openai.yaml'))
  for (const file of await readdir(join(source, 'assets')))
    if (/^(?:(?:motion|facade|street)-(?:river|snow|dune|sky)|oasis)\.json$/.test(file))
      await copyFile(join(source, 'assets', file), join(target, 'assets', file))
  for (const town of towns)
    for (const style of Object.keys(looks)) {
      const plan = { version: 1, theme: town.id, style, buildings: town.starter }
      await write(
        join(target, 'prompts', town.id + '-' + style + '.txt'),
        townPrompt(plan, '在这里填写玩家的建造需求'),
      )
    }
  const three = join(project, 'node_modules/three')
  const lib = join(target, 'scripts/lib')
  const { version } = JSON.parse(await read(join(project, 'package.json')))
  await write(
    join(target, 'package.json'),
    JSON.stringify(
      { name: 'model-town', version, type: 'module', private: true, engines: { node: '>=22' } },
      null,
      2,
    ) + '\n',
  )
  await copyFile(join(three, 'LICENSE'), join(lib, 'LICENSE-Three.txt'))
  await copyFile(join(three, 'build/three.module.min.js'), join(lib, 'three.js'))
  const included = new Set()
  async function add(name) {
    if (included.has(name)) return
    included.add(name)
    const rules = ['town-plan.js', 'town-design.js', 'towns.js'].includes(name)
    const file =
      name === 'glb.js'
        ? join(three, 'examples/jsm/exporters/GLTFExporter.js')
        : join(project, rules ? 'skill-engine' : 'sandbox', name)
    const code = (await read(file)).replaceAll("from 'three'", "from './three.js'")
    await write(join(lib, name), code)
    for (const [, dependency] of code.matchAll(/(?:from\s+|import\(\s*)['"]\.\/([a-z-]+\.js)['"]/g))
      if (dependency !== 'three.js') await add(dependency)
  }
  for (const script of ['model.mjs', 'node-glb.mjs']) {
    const code = (await read(join(source, 'scripts', script)))
      .replaceAll('../../../skill-engine/', './lib/')
      .replaceAll('../../../sandbox/', './lib/')
      .replaceAll('three/addons/exporters/GLTFExporter.js', './lib/glb.js')
    for (const [, dependency] of code.matchAll(/['"]\.\/lib\/([a-z-]+\.js)['"]/g)) await add(dependency)
    await write(join(target, 'scripts', script), code)
  }
  return target
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(await buildSkill())
