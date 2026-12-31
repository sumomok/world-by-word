import { test } from 'node:test'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { createServer } from '../server.js'
import { DEFAULT, simulate } from '../arena/sim.js'
import { parseLesson } from '../arena/language.js'
import {
  createClub,
  restoreClub,
  record,
  blindPairs,
  fork,
  differences,
  checkpoints,
} from '../arena/club.js'

const scenario = { attack: 0, seed: 2 }
const after = { ...DEFAULT, reserve: 20 }

test('教练档案 · 调整、首发回滚和切换选手都保留独立版本和比赛', () => {
  const club = createClub(),
    [a, b] = club.players
  const initial = structuredClone(b)
  const delta = parseLesson('预备队晚一点上', a.versions[0].config)
  const draft = { ...DEFAULT, [delta.key]: delta.value }
  const v = fork(a, 0, draft, '预备队晚一点上', scenario)
  draft.reserve = 50
  assert.equal(v.config.reserve, 20)
  assert.equal(a.active, 0)
  a.active = v.id
  const m = simulate(v.config, scenario)
  record(a, v.id, scenario, m)
  assert.ok(checkpoints(m).some((c) => c.t === 10 && c.label === '首次增援 · 失守'))
  a.active = 0
  const side = fork(a, 0, { ...DEFAULT, reclaim: false }, '关闭反夺', scenario)
  assert.equal(side.parent, 0)
  assert.deepEqual(differences(v.config, side.config), ['reserve', 'reclaim'])
  assert.deepEqual(a.versions[0].config, DEFAULT)
  assert.deepEqual(initial, b)
  club.selected = 1
  const read = restoreClub(JSON.stringify(club))
  assert.deepEqual(read, club)
  const log = read.players[0].history[0]
  assert.deepEqual(simulate(read.players[0].versions[log.id].config, log.scenario), m)
})

test('教练档案 · 空修改、多项联动、越界与错误规则版本不能落档', () => {
  const c = createClub(),
    p = c.players[0]
  for (const config of [
    DEFAULT,
    { ...after, brace: 20 },
    { ...after, reserve: 101 },
    { ...after, extra: 1 },
  ]) {
    assert.throws(() => fork(p, 0, config, '非法修改', scenario))
  }
  assert.equal(p.versions.length, 1)
  assert.throws(() => restoreClub(JSON.stringify({ ...c, rules: 'unknown' })))
  p.active = 2
  assert.throws(() => restoreClub(JSON.stringify(c)))
})

test('教练盲测 · 不复用当前局或重复局面，统一判断前状态，真实分歧才出题', () => {
  const {
    players: [a, b],
  } = createClub()
  const v = fork(a, 0, after, '晚一点增援', scenario)
  for (const x of [0.2, 0.8]) {
    const pairs = blindPairs(a.versions[0], v, b.versions[0], scenario, () => x)
    assert.equal(pairs.length, 2)
    assert.notDeepEqual(pairs[0].scene, pairs[1].scene)
    for (const pair of pairs) {
      const { scene, t, frames, side } = pair
      assert.equal(side, x < 0.5 ? 0 : 1)
      assert.notDeepEqual(scene, scenario)
      assert.deepEqual(frames[side], simulate(after, scene).frames)
      for (let k = 0; k < t; k++) {
        assert.deepEqual(frames[0][k].order, frames[1][k].order)
        assert.deepEqual(frames[0][k].walls, frames[1][k].walls)
      }
      assert.notDeepEqual(frames[0][t].order, frames[1][t].order)
    }
  }
  assert.deepEqual(blindPairs(v, v, b.versions[0], scenario), [])
})

test('训练场 · 静态入口、已批准模块和立绘可访问，不开放目录', async (t) => {
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  for (const [path, mime] of [
    ['', 'text/html'],
    ['/', 'text/html'],
    ['/style.css', 'text/css'],
    ['/commanders.png', 'image/png'],
    ...['app', 'sim', 'field', 'club', 'language'].map((s) => ['/' + s + '.js', 'text/javascript']),
  ]) {
    const r = await fetch(base + '/arena' + path)
    assert.equal(r.status, 200)
    assert.ok(r.headers.get('content-type').startsWith(mime))
    await r.arrayBuffer()
  }
  assert.equal((await fetch(base + '/arena/README.md')).status, 404)
})
