import test from 'node:test'
import assert from 'node:assert/strict'
import { firstTrial } from '../skill-engine/workbench.js'
import { learn, readLesson, reviewLesson } from '../skill-engine/lessons.js'

const site = { station: 5, wood: 8, stone: 16 }
const start = firstTrial(site)
const end = { ...start, boards: 0, deck: 8, raised: true, pier: true }
const lesson = learn(site, start, end, ' 高架渡口 ')
test('同水位对照才能形成技能，不把改水位、无改善或透支当作成功', () => {
  assert.throws(() => learn(site, null, end, 'test'), /对照/)
  assert.throws(() => learn(site, start, { ...end, outer: 0 }, 'test'), /水位/)
  assert.throws(() => learn(site, start, { ...start, raised: true }, 'test'), /还没有/)
  assert.throws(() => learn(site, start, { ...end, beam: true }, 'test'), /木板/)
  for (const name of ['', ' ', 'a'.repeat(25), 42])
    assert.throws(() => learn(site, start, end, name), /名称/)
})
test('保存数据不含自由指令、派生结论或任意属性，读取时重验原实验', () => {
  const untrusted = {
    ...lesson,
    site: { ...site, world: {} },
    from: { ...start, exec: 'x' },
    to: { ...end, load: 9000 },
    success: true,
    targets: ['cart'],
  }
  assert.deepEqual(readLesson(JSON.parse(JSON.stringify(untrusted))), lesson)
  assert.equal(lesson.name, '高架渡口')
  assert.throws(() => readLesson({ ...lesson, version: 0 }), /版本/)
  assert.throws(() => readLesson({ ...lesson, to: start, success: true }), /还没有/)
  assert.throws(() => readLesson({ ...lesson, site: { ...site, wood: 0 } }), /木板/)
})
test('现场重演保持水位和未涉及部件，列出代价和不同河段的反例', () => {
  const current = { ...start, inner: 1 }
  const out = reviewLesson(lesson, site, current)
  assert.deepEqual(out.targets, ['行人过河', '小船通行'])
  assert.deepEqual(out.losses, ['阻止倒灌'])
  assert.deepEqual(out.parts, { ...end, inner: 1 })
  assert.equal(out.examples.length, 11)
  assert.match(out.examples[0].reason, /航道太窄/)
  assert.equal(out.examples[2].reason, undefined)
  assert.match(out.examples[10].reason, /木板/)
  assert.equal(current.deck, 4)
  assert.equal(reviewLesson(lesson, { ...site, station: 2 }, start).parts.deck, 7)
  assert.match(reviewLesson(lesson, site, end).reason, /无需/)
  assert.match(reviewLesson(lesson, { ...site, stone: 6 }, start).reason, /石料不足/)
})
test('排水技能遇外河高水位必须拒绝，挡水技能遇更高水位不能误判', () => {
  const full = { ...start, inner: 4, outer: 2 }
  const drain = learn(site, full, { ...full, boards: 1 }, '抽板放水')
  assert.equal(reviewLesson(drain, site, full).after.flow, '向外排水')
  assert.match(reviewLesson(drain, site, start).reason, /水位/)
  const open = { ...start, boards: 1 }
  const stop = learn(site, open, start, '关闸')
  assert.equal(reviewLesson(stop, site, open).after.flow, '静水')
  assert.match(reviewLesson(stop, site, { ...open, outer: 5 }).reason, /水位/)
})
test('加梁只更改连接方式，目标未达成时不会替玩家补齐缺失部件', () => {
  const room = { ...site, wood: 10 }
  const a = learn(room, end, { ...end, beam: true }, '加固')
  const out = reviewLesson(a, room, { ...end, raised: false })
  assert.equal(out.parts.raised, false)
  assert.equal(out.after.cart, true)
  assert.match(reviewLesson(a, room, { ...end, pier: false }).reason, /承重/)
  assert.match(reviewLesson(a, room, start).reason, /合龙|木板/)
})

test('逐项撤回区分材料不足、关键改动和可以省略的改动', () => {
  const result = reviewLesson(lesson, site, start)
  const [boards, deck, pier, raised] = result.evidence
  assert.match(boards.reason, /木板/)
  assert.equal(boards.lost, undefined)
  assert.deepEqual(deck.lost, ['行人过河', '小船通行'])
  assert.deepEqual(pier.lost, [])
  assert.deepEqual(raised.lost, ['小船通行'])
  assert.equal(lesson.to.pier, true)
})
