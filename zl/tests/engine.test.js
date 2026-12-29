import test from 'node:test'
import { gateBoards } from '../skill-engine/gate.js'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  initial,
  execute,
  sequence,
  dismantle,
  toggle,
  skills,
  parse,
  passage,
} from '../skill-engine/engine.js'

const target = (k) => (k === 'bridge' ? 'build-bridge' : 'build-water-gate')
function run(w, kind = 'bridge', options = {}, goal = target(kind)) {
  for (const id of sequence(w, kind, goal, options)) {
    const before = JSON.stringify(w)
    const out = execute(w, { id, kind, options })
    assert.equal(JSON.stringify(w), before)
    assert.ok(out.result)
    w = out.world
    check(w)
  }
  return w
}
function check(w) {
  let wood = w.forest + w.salvage,
    stone = w.stone
  for (const s of [w.gate, w.bridge]) {
    wood += s.stock + s.delivered + (s === w.gate ? gateBoards(s) : s.placed ? s.plan.wood : 0)
    stone += s.placed ? s.plan.stone : 0
  }
  assert.equal(wood, 32)
  assert.equal(stone, 16)
  assert.ok(Math.min(w.salvage, w.forest, w.stone) >= 0)
}
test('12 个技能与说明一一对应，两个工程覆盖全部技能', () => {
  assert.equal(skills.length, 12)
  const paths = new Set(['bridge', 'gate'].flatMap((k) => sequence(initial(), k, target(k))))
  assert.deepEqual(paths, new Set(skills.map((s) => s.id)))
  for (const { id } of skills)
    assert.ok(
      readFileSync(new URL('../skills/' + id + '/SKILL.md', import.meta.url), 'utf8').includes(
        'name: ' + id + '\n',
      ),
    )
})
test('缺少前置条件、错误站点和非法技能不改变状态', () => {
  const w = initial()
  for (const id of ['place-material', 'verify-construction', 'delete-world'])
    assert.throws(() => execute(w, { kind: 'gate', id }))
  assert.throws(() => sequence(w, 'gate', 'build-bridge'))
  assert.throws(() => toggle(w))
  assert.equal(w.revision, 0)
})
test('人行桥保留树林，承载与净空限制通行', () => {
  const w = run(initial(), 'bridge', { protect: true })
  assert.equal(w.forest, 24)
  assert.ok(passage(w, 'walk').ok)
  assert.ok(!passage(w, 'cart').ok && !passage(w, 'boat').ok)
})
test('车行高桥 + 水门，开启后小船才能驶过', () => {
  const w = run(run(initial(), 'gate'), 'bridge', { cart: true, boat: true })
  assert.ok(w.gate.verified && w.bridge.verified)
  assert.ok(passage(w, 'cart').ok)
  assert.equal(passage(w, 'boat').ok, false)
  assert.ok(passage(toggle(w), 'boat').ok)
  assert.deepEqual(toggle(toggle(w)).opened, false)
  check(dismantle(dismantle(w, 'bridge'), 'gate'))
})
test('旧木不足时不伐树，解除保护后可继续', () => {
  const w = run(initial(), 'gate')
  assert.throws(() => run(w, 'bridge', { protect: true }), /旧木不足/)
  assert.equal(w.forest, 24)
  assert.equal(run(w).forest, 18)
})
test('任一步暂停后续建和拆除均守恒，重复请求不重复扣料', () => {
  for (const kind of ['bridge', 'gate']) {
    const expected = run(initial(), kind)
    for (const id of sequence(initial(), kind, target(kind))) {
      if (id === 'verify-construction') continue
      const w = run(initial(), kind, {}, id)
      check(dismantle(w, kind))
      const finished = run(JSON.parse(JSON.stringify(w)), kind)
      assert.deepEqual(finished[kind], expected[kind])
      check(run(finished, kind))
    }
  }
})
test('运料后改成高桥只补差额，安放后必须拆除才能重规划', () => {
  const w = run(initial(), 'bridge', {}, 'transport-material')
  const high = run(w, 'bridge', { boat: true })
  assert.equal(high.forest, 22)
  assert.throws(() => run(high), /拆除/)
})
test('中文目标与保护条件可以组合，未知指令不执行', () => {
  const q = parse('帮我建一座能过马车、能通船的桥，不要砍树', 'gate')
  assert.equal(q.id, 'build-bridge')
  assert.deepEqual(q.options, { cart: true, boat: true, protect: true })
  assert.equal(parse('开闸', 'bridge').open, true)
  assert.equal(parse('规划水门', 'bridge').kind, 'gate')
  assert.throws(() => parse('起飞', 'bridge'))
})
test('验收拒绝缺少连接或载荷不达标的工程', () => {
  const w = run(initial())
  w.bridge.plan.load = 0
  assert.throws(() => execute(w, { id: 'verify-construction', kind: 'bridge' }), /通行/)
  w.bridge.joined = false
  assert.throws(() => execute(w, { id: 'verify-construction', kind: 'bridge' }), /完工/)
})

test('本地护林约束覆盖旧选项，禁止采伐不会被误解成采集或单独施工', () => {
  for (const t of [
    '别砍树',
    '禁止采伐',
    '只用旧料',
    '不要使用林木',
    '不要动一棵树',
    '树一棵也别动',
    '保护林木',
  ]) {
    const q = parse(t + '，修一座马车桥', 'gate', { protect: false })
    assert.equal(q.options.protect, true, t)
    assert.equal(q.id, 'build-bridge', t)
    assert.throws(() => parse(t, 'bridge'), /识别/, t)
  }
  assert.equal(parse('允许砍树，继续建桥', 'bridge', { protect: true }).options.protect, false)
})
