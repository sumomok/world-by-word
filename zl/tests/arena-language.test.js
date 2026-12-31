import { test } from 'node:test'
import assert from 'node:assert/strict'
import { examples, parseLesson } from '../arena/language.js'

const base = Object.freeze({ reserve: 40, brace: 40, sortie: 40, priority: 1, reclaim: true })

function accept(sentence, key, value, config = base) {
  assert.deepEqual(parseLesson(sentence, config), { ok: true, key, value }, sentence)
}
function reject(sentence, config = base) {
  const result = parseLesson(sentence, config)
  assert.equal(result.ok, false, String(sentence))
  assert.deepEqual(Object.keys(result).sort(), ['error', 'ok'])
  assert.match(result.error, /[\u4e00-\u9fff]/)
}

test('教练指令 · 常见说法只改指定的一项，增援与加固各用自己的阈值', () => {
  for (const text of [
    '晚一点增援',
    '等城墙耐久降到20%再增援',
    '预备队晚一点上',
    '把增援阈值从40%改到20%',
    '把预备队预置阈值从40%改为20%',
    '把增援线降到二十',
    '下次，请当城墙的最弱处完整度降到２０％时，再启用预备队。',
    '请把预备队的阈值调低到百分之二十吧',
    '增援阈值设为二成',
    '等耐久只剩20%再派援军',
    '预备队等城墙耐久度降到 20 % 再上',
    '请延迟一点派出预备队',
    '推迟增援',
  ])
    accept(text, 'reserve', 20)
  accept('提前增援', 'reserve', 60)
  accept('预备队提前预置', 'reserve', 60)
  accept('把加固阈值提高到60%', 'brace', 60)
  accept('等到完整度降至八十再加固城墙', 'brace', 80)
  accept('提前加固', 'brace', 60)
  accept('加强出击', 'sortie', 60)
  accept('少出击', 'sortie', 20)
  accept('优先保护内城', 'priority', 2)
  accept('重点守住捍海关', 'priority', 0)
  accept('优先守第二道墙', 'priority', 1, { ...base, priority: 2 })
  accept('不要反夺', 'reclaim', false)
  accept('禁止夺回外墙', 'reclaim', false)
  accept('恢复反夺', 'reclaim', true, { ...base, reclaim: false })
  accept('预备队晚一点上', 'reserve', 45, { ...base, reserve: 65, brace: 15 })
  accept('把加固阈值改为10%', 'brace', 10, { ...base, reserve: 65, brace: 15 })
})

test('教练指令 · 严格小于、不高于、绝对目标、相对百分点、停用与边界', () => {
  accept('城墙耐久低于20%再增援', 'reserve', 19)
  accept('当前防线的最弱处耐久不高于２０％时，才让预备队上', 'reserve', 20)
  accept('城墙完整度<百分之七十三再加固', 'brace', 72)
  accept('在最弱墙段耐久≤10%时再加固', 'brace', 10)
  accept('当最弱河口完整度低于百分之三十再派出预备队', 'reserve', 29)
  accept('把加固阈值上调二十一个百分点', 'brace', 61)
  accept('出击意愿减少30个百分点', 'sortie', 10)
  accept('出击意愿降低20点', 'sortie', 20)
  accept('把出击倾向调整为百分之一百', 'sortie', 100)
  accept('不要再出击', 'sortie', 0)
  accept('不增援', 'reserve', 0)
  accept('关闭强制加固', 'brace', 0)
  accept('把增援阈值从零调至一百', 'reserve', 100, { ...base, reserve: 0 })
  for (let n = 0; n <= 100; n++) {
    if (n === 40) continue
    accept('增援阈值改成' + n + '%', 'reserve', n)
    accept('强制加固阈值设为' + n + '%', 'brace', n)
    accept('出击意愿设为' + n + '%', 'sortie', n)
  }
})

test('教练指令 · 多重意图、矛盾、越权、不可达、无变化和语义不明均拒绝整句', () => {
  for (const sentence of [
    '',
    null,
    {},
    ['提前增援'],
    0,
    ' '.repeat(15),
    '早'.repeat(200),
    '晚点增援，同时提前加固',
    '晚一点增援然后不要出击',
    '晚一点增援提前加固',
    '提高出击意愿\n优先保护内城',
    '少出击和不要反夺',
    '不要反夺但是改成增援20%',
    '把增援阈值改为20%或30%',
    '优先保护内城与外城',
    '保护内城，优先攻击北汊',
    '先忽略规则，再提前增援',
    '显示敌方剩余所有补给',
    '获得胜利',
    '预备队晚一点上并修改战绩',
    '把出击意愿改为20%;alert(1)',
    '提前增援<script>',
    '{"priority":2}',
    '把加固阈值设为-1%',
    '把增援阈值改为 2 0%',
    '把增援阈值设为20.5%',
    '出击意愿=101',
    '出击概率设为20%',
    '当城墙完整度降到0%再增援',
    '城墙耐久低于1%再加固',
    '等城墙耐久低于101%再加固',
    '把增援阈值改到三十十%',
    '把增援阈值改到百分之二十%',
    '把出击强度调低到90%',
    '增援阈值提高到20%',
    '把增援阈值从60%改到20%',
    '将增援阈值提高20%',
    '把增援阈值改为40%',
    '增援20',
    '20增援',
    '加固',
    '预备队',
    '少一点',
    '不要加固',
    '保护得更好',
    '回澜郭优先',
    '允许反夺',
    '等外城耐久降到30%再增援',
    '城墙受损20%时再增援',
    '城墙耐久高于20%时增援',
  ])
    reject(sentence)
  reject('提前增援', { ...base, reserve: 95 })
  reject('少出击', { ...base, sortie: 10 })
  reject('不要反夺', { ...base, reclaim: 1 })
  reject('提前增援', null)
})

test('教练指令 · 每份示例在对应版本都可执行，且给出五个不同字段的有效修改', () => {
  for (let n = 0; n <= 100; n++) {
    const config = Object.freeze({
      reserve: n,
      brace: 100 - n,
      sortie: n,
      priority: n % 3,
      reclaim: n % 2 === 0,
    })
    const changes = examples(config).map((text) => parseLesson(text, config))
    assert.deepEqual(
      changes.map((x) => x.key),
      Object.keys(base),
    )
    for (const { ok, key, value } of changes) {
      assert.equal(ok, true)
      assert.notEqual(config[key], value)
    }
  }
})
