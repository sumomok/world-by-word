import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, writeFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inflateSync, crc32 } from 'node:zlib'
import { buildSkill } from '../skills/build-model-town.mjs'
import { towns } from '../skill-engine/towns.js'
import { readPlan, looks, townPrompt } from '../skill-engine/town-plan.js'
import { placedModels, modelFor } from '../sandbox/town-kit.js'

async function isolated(t) {
  const dir = await mkdtemp(join(tmpdir(), 'model-town-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const root = await buildSkill(join(dir, '独立建模包'))
  const run = (...args) =>
    spawnSync(process.execPath, [join(root, 'scripts/model.mjs'), ...args], {
      cwd: dir,
      encoding: 'utf8',
      env: { NODE_PATH: '' },
    })
  const cli = (...args) => {
    const result = run(...args)
    assert.equal(result.status, 0, result.stderr)
    return JSON.parse(result.stdout)
  }
  return { dir, root, run, cli }
}
async function loader(path) {
  const bytes = await readFile(path)
  assert.equal(bytes.toString('utf8', 0, 4), 'glTF')
  assert.equal(bytes.readUInt32LE(4), 2)
  assert.equal(bytes.readUInt32LE(8), bytes.length)
  const end = 20 + bytes.readUInt32LE(12)
  const doc = JSON.parse(bytes.toString('utf8', 20, end))
  const bin = bytes.subarray(end + 8)
  assert.equal(doc.buffers.length, 1)
  assert.equal(doc.buffers[0].uri, undefined)
  assert.equal(doc.buffers[0].byteLength, bin.length)
  return { doc, bin }
}

function uncompressedTexture(file) {
  assert.deepEqual([...file.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
  const data = []
  let width, height
  for (let offset = 8; offset < file.length; ) {
    const len = file.readUInt32BE(offset)
    const type = file.toString('ascii', offset + 4, offset + 8)
    const content = file.subarray(offset + 8, offset + 8 + len)
    const check = offset + 8 + len
    assert.equal(crc32(file.subarray(offset + 4, check)), file.readUInt32BE(check))
    if (type === 'IHDR') {
      width = content.readUInt32BE(0)
      height = content.readUInt32BE(4)
      assert.deepEqual([...content.subarray(8)], [8, 6, 0, 0, 0])
    } else if (type === 'IDAT') data.push(content)
    else if (type === 'IEND') break
    offset = check + 4
  }
  const rows = inflateSync(Buffer.concat(data))
  const stride = width * 4 + 1
  assert.equal(rows.length, height * stride)
  const image = Buffer.alloc(width * height * 4)
  for (let row = 0; row < height; row++) {
    assert.equal(rows[row * stride], 0)
    image.set(rows.subarray(row * stride + 1, (row + 1) * stride), row * (stride - 1))
  }
  return { width, height, image }
}

test('独立包在仓库外运行，提示词复用现场规则且不包含服务端模块', async (t) => {
  const { dir, root, cli } = await isolated(t)
  assert.equal((await readdir(join(root, 'prompts'))).length, 12)
  assert.equal((await readdir(join(root, 'assets'))).length, 13)
  assert.ok(
    (await readFile(join(root, 'scripts/lib/LICENSE-Three.txt'), 'utf8')).includes('MIT License'),
  )
  assert.equal(
    (await readdir(join(root, 'scripts/lib'))).some((f) => /town-source|server|provider|^ai/.test(f)),
    false,
  )
  for (const town of towns)
    for (const style of Object.keys(looks)) {
      const prompt = await readFile(join(root, 'prompts', town.id + '-' + style + '.txt'), 'utf8')
      assert.equal(
        prompt,
        townPrompt(
          { version: 1, theme: town.id, style, buildings: town.starter },
          '在这里填写玩家的建造需求',
        ),
      )
    }
  const example = readPlan(cli('exhibit', 'river', 'tech'))
  assert.equal(example.buildings.length, 24)
  const parts = cli('parts')
  assert.equal(parts.length, 27)
  assert.ok(parts.every((part) => part.mount?.length > 8))
  assert.equal(cli('fit', join(root, 'assets/street-snow.json'), 'tech').buildings[0].connected, 48)
  const source = join(dir, '原始布局.json')
  await writeFile(source, JSON.stringify(example))
  const motion = join(root, 'assets/motion-river.json')
  const fit = cli('fit', motion, 'real')
  assert.equal(fit.style, 'real')
  assert.equal(fit.buildings[0].connected, 48)
  assert.deepEqual(fit.buildings[0].groups, [])
  assert.ok(cli('sweep', motion, 'real').crossings.every((pair) => pair.type === 'water'))
  const out = '组合布局.glb'
  const details = cli('glb', motion, out, 'storybook', '--base', source)
  const { doc } = await loader(join(dir, out))
  assert.equal(doc.animations, undefined)
  const placed = doc.nodes.filter((n) => n.extras?.id)
  const nNew = readPlan(await readFile(motion, 'utf8')).buildings.filter(
    (p) => !example.buildings.some((b) => b.x === p.x && b.z === p.z),
  ).length
  assert.equal(placed.length, 24 + nNew)
  assert.equal(details.buildings, placed.length)
  assert.equal(placed.find((n) => n.extras.x === 4 && n.extras.z === 2).extras.id, 'river-mill')
})

test('按格导出的水车保持轨道、材质和 PNG 每个通道的原始字节', async (t) => {
  const { root, dir, cli } = await isolated(t)
  const file = join(root, 'assets/motion-river.json')
  const result = cli('glb', file, '水车.glb', 'real', '--plot', 'e3', '--animated')
  const { doc, bin } = await loader(join(dir, result.path))
  assert.equal(result.axes, 1)
  assert.equal(result.buildings, 1)
  assert.equal(doc.animations[0].name, 'Mechanisms')
  assert.equal(doc.animations[0].channels[0].target.path, 'rotation')
  assert.equal(doc.images.length, result.textures)
  assert.ok(result.textures > 0)
  const layout = readPlan(await readFile(file, 'utf8'))
  const { building } = placedModels(towns[0], { ...layout, style: 'real' }).find(
    (p) => p.x === 4 && p.z === 2,
  )
  const model = modelFor('river', building)
  const images = new Set()
  model.traverse((o) => {
    if (!o.isMesh) return
    for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) {
      const texture = o.material[key]
      if (texture) images.add(texture.image)
    }
    o.geometry.dispose()
    o.material.dispose()
  })
  assert.equal(images.size, doc.images.length)
  for (const image of doc.images) {
    assert.equal(image.uri, undefined)
    assert.equal(image.mimeType, 'image/png')
    const { byteOffset = 0, byteLength } = doc.bufferViews[image.bufferView]
    const restored = uncompressedTexture(bin.subarray(byteOffset, byteOffset + byteLength))
    const source = [...images].find(
      (x) => x.width === restored.width && x.height === restored.height && restored.image.equals(x.data),
    )
    assert.ok(source, '未匹配到原贴图')
    images.delete(source)
  }
  assert.equal(images.size, 0)
})

test('导出只写新文件，拒绝未知地块、跨场景合并、空格与未知选项', async (t) => {
  const { dir, root, run } = await isolated(t)
  const file = join(root, 'assets/motion-river.json')
  const out = join(dir, 'existing.glb')
  await writeFile(out, 'keep')
  for (const [name, flags, expected] of [
    ['existing.glb', [], /已存在/],
    ['test.glb', ['--plot', 'A9'], /坐标/],
    ['test.glb', ['--plot', 'A1'], /没有建筑/],
    ['test.glb', ['--base', join(root, 'assets/motion-sky.json')], /场景/],
    ['test.glb', ['--invalid'], /invalid/],
    ['test.json', [], /glb/],
  ]) {
    const result = run('glb', file, name, ...flags)
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, expected)
  }
  assert.equal(await readFile(out, 'utf8'), 'keep')
  assert.deepEqual((await readdir(dir)).sort(), ['existing.glb', '独立建模包'])
})

test('独立建模包能展开其他模型的参数简写并直接导出 GLB', async (t) => {
  const { dir, cli } = await isolated(t)
  const sketch = {
    version: 1,
    theme: 'snow',
    buildings: [
      {
        id: 'snow-house',
        x: 3,
        z: 4,
        design: { width: 185, depth: 137, roof: 'tiledGable', wall: '#AC784C' },
      },
    ],
  }
  const file = join(dir, '小屋.json')
  await writeFile(file, JSON.stringify(sketch))
  const full = cli('expand', file)
  assert.deepEqual(full, readPlan(sketch))
  assert.deepEqual(cli('fit', file, 'real').buildings[0].groups, [])
  const detail = cli('glb', file, '研习屋.glb', 'real')
  const { doc } = await loader(join(dir, detail.path))
  assert.ok(detail.textures > 0)
  assert.equal(doc.nodes.filter((n) => n.extras?.id === 'snow-house').length, 1)
})

test('无外部依赖的独立包也能按地块试落成组构件，重新校验并拒绝错误选址', async (t) => {
  const { dir, cli, run } = await isolated(t)
  const file = join(dir, '落位测试.json')
  const box = (x, y) => ['box', '#669944', x, y, 0, 10, 10, 10, 'wood']
  const plan = {
    version: 1,
    theme: 'river',
    buildings: [
      { id: 'river-shop', x: 0, z: 0 },
      { id: 'river-house', x: 4, z: 2, replace: true, parts: [box(0, 0), box(0, 47), box(0, 57)] },
    ],
  }
  await writeFile(file, JSON.stringify(plan))
  const fit = cli('fit', file, 'real')
  assert.equal(fit.buildings[0].groups[0].drop.cm, 37)
  const moved = cli('drop', file, 'E3', '3', 'real')
  assert.deepEqual(moved.buildings[1].parts, [box(0, 0), box(0, 10), box(0, 20)])
  assert.deepEqual(moved.buildings[0], plan.buildings[0])
  assert.equal(moved.style, 'real')
  assert.equal(await readFile(file, 'utf8'), JSON.stringify(plan))
  for (const args of [
    ['A1', '1'],
    ['A0', '2'],
    ['E3', '1'],
    ['E3', '2x'],
    ['E3', '3', 'fish'],
    ['E3', '3', 'real', 'extra'],
  ]) {
    const fail = run('drop', file, ...args)
    assert.notEqual(fail.status, 0)
    assert.equal(fail.stdout, '')
  }
})

test('独立建模包按合并后的完整街区导出联动，区分街景轨道和建筑转轴', async (t) => {
  const { dir, cli, run } = await isolated(t)
  const patch = { version: 1, theme: 'river', buildings: [{ id: 'river-bath', x: 3, z: 3 }] }
  const source = join(dir, '增建.json'),
    base = join(dir, '原图.json')
  await writeFile(source, JSON.stringify(patch))
  await writeFile(base, JSON.stringify({ ...patch, buildings: [{ id: 'river-farm', x: 3, z: 4 }] }))
  for (const animated of [true, false]) {
    const name = animated ? '动.glb' : '静.glb'
    const result = cli(
      'glb',
      source,
      name,
      'storybook',
      '--streets',
      '--base',
      base,
      ...(animated ? ['--animated'] : []),
    )
    const { doc } = await loader(join(dir, name))
    const roads = doc.nodes.filter((n) => n.name === 'Street')
    assert.equal(roads.length, 1)
    assert.equal(roads[0].extras.sites, 1)
    assert.equal(result.streetSites, 1)
    assert.equal(result.streetTracks, animated ? 3 : 0)
    assert.equal(result.axes + result.streetTracks, doc.animations?.[0].channels.length ?? 0)
    if (!animated) assert.equal(doc.animations, undefined)
    else {
      const tracks = doc.animations[0].channels.filter((c) =>
        doc.nodes[c.target.node].name.startsWith('StreetJoint_'),
      )
      assert.equal(tracks.length, 3)
      assert.deepEqual(new Set(tracks.map((c) => c.target.path)), new Set(['translation', 'rotation']))
      assert.equal(doc.animations[0].name, 'Mechanisms')
    }
  }
  const single = run('glb', source, '单件.glb', '--streets', '--plot', 'D4')
  assert.notEqual(single.status, 0)
  assert.match(single.stderr, /--streets.*--plot/)
  const empty = run('glb', source, '无街景.glb', '--streets')
  assert.notEqual(empty.status, 0)
  assert.match(empty.stderr, /没有联动街景/)
  assert.ok(!(await readdir(dir)).some((f) => ['单件.glb', '无街景.glb'].includes(f)))
})
