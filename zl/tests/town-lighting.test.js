import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { towns } from '../skill-engine/towns.js'
import { looks, readPlan, townPrompt } from '../skill-engine/town-plan.js'
import { modelFor, placedModels } from '../sandbox/town-kit.js'
import { illuminateBuilding, groundLight, localLights, lightTerrain } from '../sandbox/town-lighting.js'

function release(root) {
  root.traverse((o) => {
    o.geometry?.dispose()
    o.material?.dispose()
  })
}

test('窗户随时段变化，玻璃器皿不发光，灯带恢复原亮度', () => {
  for (const style of Object.keys(looks)) {
    const plan = readPlan({
      version: 1,
      theme: 'river',
      style,
      buildings: [
        {
          id: 'river-house',
          x: 0,
          z: 0,
          replace: true,
          parts: [
            ['box', '#873014', 0, 0, 0, 120, 150, 110, 'wood'],
            ['box', '#335588', -25, 65, 56, 44, 58, 5, 'window'],
            ['box', '#335588', 25, 65, 56, 44, 58, 5, 'glass'],
            ['box', '#dd4337', 0, 134, 57, 80, 7, 6, 'glow'],
          ],
        },
      ],
    })
    const goal = townPrompt(plan, '使用不发光的仪表外罩')
    assert.match(goal, /glass.*仪表/)
    assert.match(goal, /window.*透光/)
    const model = modelFor('river', placedModels(towns[0], plan)[0].building)
    const get = (id) => model.getObjectByName(id).material
    const base = get('glow').emissiveIntensity
    const levels = []
    for (const phase of ['day', 'dusk', 'night', 'night', 'dusk', 'day']) {
      const lights = illuminateBuilding(model, plan.theme, style, phase)
      assert.equal(get('glass').emissive.getHex(), 0)
      const win = get('window')
      levels.push(win.emissive.r * win.emissiveIntensity)
      if (phase === 'day') {
        assert.equal(get('glow').emissiveIntensity, base)
        assert.equal(lights.length, 0)
      } else {
        assert.ok(get('glow').emissiveIntensity > base)
        assert.ok(lights.length > 0 && lights.length <= 2)
      }
    }
    assert.equal(levels[0], 0)
    assert.ok(levels[1] > levels[0] && levels[2] > levels[1])
    assert.deepEqual(levels, [...levels].reverse())
    release(model)
  }
})

test('四境门窗及灯光跟随建筑旋转和平移，模型坐标保持不变', () => {
  for (const t of towns)
    for (const style of Object.keys(looks)) {
      const model = modelFor(t.id, { ...t.buildings.find((b) => b.form === 'hall'), style })
      const points = illuminateBuilding(model, t.id, style, 'night')
      assert.ok(points.length > 0 && points.length <= 2, t.id + ' ' + style)
      if (style === 'storybook') {
        assert.equal(model.children.length, 1)
        const { uv } = model.children[0].geometry.attributes
        assert.ok(uv.array.includes(0) && uv.array.includes(0.5))
      }
      for (let i = 0; i < 4; i++) {
        model.rotation.y = (i * Math.PI) / 2
        model.position.set(3 * i, 0, -3 * i)
        const origins = illuminateBuilding(model, t.id, style, 'night')
        for (const [index, source] of origins.entries()) {
          for (const name of ['point', 'foot']) {
            const expected = points[index][name]
              .clone()
              .applyQuaternion(model.quaternion)
              .add(model.position)
            assert.ok(source[name].distanceTo(expected) < 1e-6)
          }
        }
      }
      release(model)
    }
})

test('铺满 49 格时只生成一组地面光斑与两盏近景灯，隐藏和白天均可清空', () => {
  const light = groundLight()
  const local = localLights()
  const plots = new Map()
  const model = modelFor('river', {
    ...towns[0].buildings.find((b) => b.form === 'hall'),
    style: 'real',
  })
  const sources = illuminateBuilding(model, 'river', 'real', 'night')
  assert.equal(sources.length, 2)
  for (let i = 0; i < 49; i++) plots.set(i, { model, sources })
  const cam = new T.OrthographicCamera()
  light.faceCamera(cam)
  assert.equal(light.mesh.visible, false)
  light.update(plots)
  light.faceCamera(cam)
  assert.ok(light.mesh.count <= light.mesh.instanceMatrix.count)
  assert.equal(light.mesh.count, 196)
  local.aim(sources, false)
  assert.equal(local.lights.filter((l) => l.intensity > 0).length, 2)
  cam.zoom = 8
  light.faceCamera(cam)
  assert.equal(light.mesh.count, 98)
  model.visible = false
  light.update(plots)
  assert.equal(light.mesh.count, 0)
  local.aim([], false)
  assert.equal(local.lights.filter((l) => l.intensity > 0).length, 0)
  light.mesh.userData.disposeMaps()
  light.mesh.dispose()
  release(model)
  release(light.mesh)
})

test('岸灯和晶核的自发光不会在来回切换时累加', () => {
  const m = new T.MeshStandardMaterial({ emissive: 0x100601 })
  const terrain = new T.Mesh(new T.BoxGeometry(), m)
  m.userData.nightGlow = 0xffaa77
  lightTerrain(terrain, 'night')
  assert.equal(m.emissive.getHex(), m.userData.nightGlow)
  lightTerrain(terrain, 'dusk')
  const dusk = m.emissive.getHex()
  lightTerrain(terrain, 'dusk')
  assert.equal(m.emissive.getHex(), dusk)
  lightTerrain(terrain, 'day')
  assert.equal(m.emissive.getHex(), 0x100601)
  release(terrain)
})
