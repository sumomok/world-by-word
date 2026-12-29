import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, relocate } from '../skill-engine/engine.js'
import { loadOptions } from '../skill-engine/load-options.js'
import { fitDrawing } from '../skill-engine/drawing-fit.js'
import { commissionPier } from '../skill-engine/blueprints.js'
import { bridgeRecipe, fitPier } from '../skill-engine/workbench.js'

const bridge = {
  version: 1,
  kind: 'bridge',
  station: 5,
  name: '旧图',
  cart: false,
  boat: true,
  components: { beam: false, pier: true, raised: true },
}
test('移墩按最近可行接缝选取，原来可用则保留，全部失败则返回原部件说明缺口', () => {
  for (const width of [6, 7, 8, 9, 10]) {
    for (const beam of [false, true])
      for (const boat of [false, true])
        for (const raised of [false, true]) {
          const parts = { pier: true, beam, raised }
          const rows = Array.from({ length: width - 1 }, (_, i) =>
            bridgeRecipe(width, { ...parts, pierAt: i + 1 }),
          )
          for (const kg of [80, 400, 401, 480, 600, 601, 800, 960, 1200, 1201, 1600]) {
            const valid = rows.filter((r) => r.load >= kg && (!boat || r.boat))
            for (const original of rows) {
              const start = original.components
              const near = valid
                .slice()
                .sort(
                  (a, b) =>
                    Math.abs(a.components.pierAt - start.pierAt) -
                    Math.abs(b.components.pierAt - start.pierAt),
                )[0]
              assert.deepEqual(fitPier(width, start, kg, boat), near?.components ?? start)
            }
          }
        }
  }
})
test('主指令比较移动支点与横梁方案，遵守用料、禁用部件及指定位置', () => {
  const world = initial()
  const result = loadOptions(world, '在 01 号建 600 kg 通船桥，不加梁')
  assert.match(result.summary, /距左岸 2 米，航道 3.5 米/)
  const { survey } = result
  assert.equal(survey.station, 0)
  assert.equal(survey.find(0).parts.pierAt, 2)
  assert.equal(survey.find(0).recipe.wood, 6)
  assert.equal(survey.find(5).parts.pierAt, undefined)
  assert.equal(loadOptions(world, '建 601 kg 通船桥，不加梁').survey, undefined)
  assert.equal(loadOptions(world, '建 600 kg 通船桥，不设墩，不加梁').survey, undefined)
  assert.equal(loadOptions(world, '建 1200 kg 通船桥').survey.find(0).parts.pierAt, 2)
  assert.equal(loadOptions({ ...world, stone: 9 }, '建 600 kg 通船桥，不加梁').survey, undefined)
  assert.deepEqual(world, initial())
})
test('图纸可选择保留或移动支点，试车减重不能绕过原承重与通航条件', () => {
  const world = relocate(initial(), 0)
  const fit = (movePier) => fitDrawing(world, bridge, { load: 600, noBeam: true, movePier }).rows[0]
  assert.equal(fit(false).count, 0)
  assert.throws(() => fit(1))
  const chosen = fit(true).variants[0]
  assert.deepEqual(chosen.changes, ['pierAt'])
  assert.equal(chosen.parts.pierAt, 2)
  const limits = { minimum: 600, boat: true, noBeam: true }
  const build = (changes) => commissionPier(world, { ...chosen.parts, kg: 80, ...changes }, limits)
  assert.match(build({ pierAt: 1 }).reason, /至少需要 600 kg/)
  assert.match(build({ pierAt: 3 }).reason, /通船/)
  assert.match(build({ beam: true }).reason, /不加梁/)
  assert.deepEqual(build({}).world.bridge.plan, chosen.recipe)
  assert.equal(bridge.components.pierAt, undefined)
})
