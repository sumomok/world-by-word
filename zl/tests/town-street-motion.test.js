import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { alleyModels } from '../sandbox/town-alleys.js'
import { services, streetLayout } from '../sandbox/town-routes.js'
import { lightTerrain } from '../sandbox/town-lighting.js'
import { towns, evaluateTown } from '../skill-engine/towns.js'
import { exhibitionPlan } from '../skill-engine/town-plan.js'

const styles = ['storybook', 'real', 'tech']
const sites = [
  ['x', -3, 4.5],
  ['z', -4.5, 3],
  ['corner', -4.5, 4.5],
  ['x', 6, -7.5],
  ['z', 7.5, -6],
  ['corner', 7.5, -7.5],
]
const matrices = (group) => group.children.map((mesh) => mesh.instanceMatrix.array.slice())
function release(group) {
  for (const mesh of group.children) {
    mesh.dispose()
    mesh.geometry.dispose()
    mesh.material.dispose()
  }
}

test('四境三风格的街口与河上设施运动时保持桥面和相邻建筑净空', () => {
  const matrix = new T.Matrix4(),
    box = new T.Box3()
  for (const { id } of towns)
    for (const style of styles)
      for (const type of Object.keys(services))
        for (const [along, x, z] of sites) {
          const group = alleyModels(id, style, [{ x, z, along, type, color: services[type].color }])
          const pose = group.userData.pose
          const label = [id, style, type, along, x, z].join('/')
          const start = matrices(group)
          pose(0.573)
          assert.notDeepEqual(matrices(group), start, label)
          for (const mesh of group.children) mesh.geometry.computeBoundingBox()
          const dx = along === 'x' ? 1.18 : 0.185,
            dz = along === 'z' ? 1.18 : 0.185
          for (let i = 0; i < 43; i++) {
            pose((20 * i) / 43)
            for (const mesh of group.children) {
              if (mesh.instanceMatrix.usage !== T.DynamicDrawUsage) continue
              for (let j = 0; j < mesh.count; j++) {
                mesh.getMatrixAt(j, matrix)
                box.copy(mesh.geometry.boundingBox).applyMatrix4(matrix)
                const { min, max } = box
                assert.ok(matrix.determinant() > 0, label)
                assert.ok(
                  min.x >= x - dx && max.x <= x + dx && min.z >= z - dz && max.z <= z + dz,
                  label,
                )
                assert.ok(min.y >= -0.18 && max.y <= 0.7, label)
                if (along !== 'corner') {
                  const center = along === 'x' ? x : z
                  assert.ok(min[along] >= center + 0.43 || max[along] <= center - 0.43, label)
                }
              }
            }
          }
          pose(20)
          assert.deepEqual(matrices(group), start, label)
          release(group)
        }
})

test('整街暂停、换光、跳帧和复位无需重建实例或累积矩阵误差', () => {
  assert.equal(alleyModels('river', 'real', []).userData.pose, undefined)
  for (const town of towns)
    for (const style of styles) {
      const plan = exhibitionPlan(town)
      const { sites } = streetLayout(evaluateTown(town, plan.buildings).active)
      const group = alleyModels(town.id, style, sites)
      assert.ok(group.children.length <= 7)
      const pose = group.userData.pose
      const start = matrices(group)
      const buffers = group.children.map((m) => m.instanceMatrix)
      const versions = () => buffers.map((b) => b.version)
      pose(1.125)
      const at = matrices(group)
      const written = versions()
      assert.notDeepEqual(at, start)
      for (const time of ['night', 'dusk', 'day']) {
        lightTerrain(group, time)
        pose(1.125)
        assert.deepEqual(matrices(group), at)
        assert.deepEqual(versions(), written)
      }
      for (let i = 0; i < 100; i++) pose(i * 0.193)
      pose(21.125)
      assert.deepEqual(matrices(group), at)
      pose(null)
      assert.deepEqual(matrices(group), start)
      for (const [i, mesh] of group.children.entries()) {
        assert.equal(mesh.instanceMatrix, buffers[i])
        assert.equal(
          mesh.instanceMatrix.version,
          mesh.instanceMatrix.usage === T.DynamicDrawUsage ? 103 : 0,
        )
      }
      release(group)
    }
})

test('锯齿围绕同一轮心旋转，转向另一条街后保持轴向与轮径', () => {
  for (const [along, x, z] of sites.slice(0, 2)) {
    const group = alleyModels('snow', 'real', [
      { along, x, z, type: 'craft', color: services.craft.color },
    ])
    const m = new T.Matrix4()
    const teeth = []
    const point = () => new T.Vector3().setFromMatrixPosition(m)
    for (const mesh of group.children)
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m)
        if (
          mesh.geometry.type === 'BoxGeometry' &&
          Math.abs(m.determinant() - 0.036 * 0.043 * 0.023) < 1e-10
        )
          teeth.push({ mesh, i })
      }
    assert.equal(teeth.length, 20)
    let previous
    for (const t of [0, 0.17, 1.2, 11.7, 19.99]) {
      group.userData.pose(t)
      const points = teeth.map(({ mesh, i }) => {
        mesh.getMatrixAt(i, m)
        return point()
      })
      const center = points.reduce((s, p) => s.add(p), new T.Vector3()).multiplyScalar(1 / 20)
      if (previous) assert.ok(previous.distanceTo(center) < 1e-6)
      previous = center
      for (const v of points) {
        assert.ok(Math.abs(v.distanceTo(center) - 0.166) < 1e-6)
        assert.equal(along === 'x' ? v.z : v.x, along === 'x' ? z : x)
      }
    }
    release(group)
  }
})
