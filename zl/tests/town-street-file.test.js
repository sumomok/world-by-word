import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { services } from '../sandbox/town-routes.js'
import { streetAssembly } from '../sandbox/town-alleys.js'
import { streetAsset, streetPortrait } from '../sandbox/town-street-file.js'

const sites = Object.entries(services).flatMap(([type, { color }], i) => [
  { x: -3 + i * 3, z: 4.5, type, color, along: 'x' },
  { x: -4.5, z: 6 - i * 3, type, color, along: 'z' },
  { x: -4.5 + i * 3, z: -4.5, type, color, along: 'corner' },
])

function release(root) {
  const materials = new Set()
  root.traverse((o) => {
    if (!o.isMesh) return
    if (o.isInstancedMesh) o.dispose()
    o.geometry.dispose()
    materials.add(o.material)
  })
  for (const m of materials) m.dispose()
}

function count(root) {
  let n = 0
  root.traverse((o) => {
    if (o.isMesh)
      n +=
        (o.geometry.index?.count ?? o.geometry.attributes.position.count) *
        (o.isInstancedMesh ? o.count : 1)
  })
  return n / 3
}

test('整图导出按机关合并而不丢失三角面或顶点颜色，单件保持原尺寸', () => {
  for (const style of ['real', 'storybook', 'tech']) {
    const { group } = streetAssembly('river', style, sites)
    for (const animated of [true, false]) {
      const { root, tracks } = streetAsset('river', style, sites, animated)
      assert.equal(count(root), count(group))
      assert.equal(!!tracks.length, animated)
      const seen = new Set()
      root.traverse((mesh) => {
        if (!mesh.isMesh) return
        assert.ok(!mesh.isInstancedMesh)
        const { position, color, normal } = mesh.geometry.attributes
        assert.equal(color.count, position.count)
        assert.equal(normal.count, position.count)
        assert.ok(mesh.material.vertexColors)
        seen.add(mesh.material.name)
      })
      assert.deepEqual(seen, new Set(['Street_Lamp', 'Street_Solid']))
      release(root)
    }
    release(group)
    for (const side of ['short', 'long', 'corner']) {
      const { root } = streetAsset('snow', style, [sites[side === 'corner' ? 2 : 0]], true, side)
      const bounds = new T.Box3().setFromObject(root)
      assert.ok(bounds.min.x > -0.37 && bounds.max.x < 0.37)
      assert.ok(bounds.min.z > -0.185 && bounds.max.z < 0.185)
      assert.ok(bounds.min.y > -0.01 && bounds.max.y < 0.7 && bounds.max.y > 0.2)
      release(root)
    }
  }
})

test('20 秒 GLB 轨道与纵横街道和转角的动件逐件对位，含水滴与锤砧', () => {
  for (const style of ['storybook', 'real', 'tech']) {
    const { group, drives } = streetAssembly('river', style, sites)
    const { root, tracks } = streetAsset('river', style, sites, true)
    assert.equal(tracks.length, drives.length)
    for (const track of tracks) {
      assert.equal(track.times[0], 0)
      assert.equal(track.times.at(-1), 20)
      for (let i = 1; i < track.times.length; i++) assert.ok(track.times[i] > track.times[i - 1])
    }
    const clip = new T.AnimationClip('Mechanisms', 20, tracks)
    const mixer = new T.AnimationMixer(root)
    const action = mixer.clipAction(clip)
    action.setLoop(T.LoopOnce, 1)
    action.clampWhenFinished = true
    action.play()
    const rest = new T.Vector3(),
      live = new T.Vector3(),
      vertex = new T.Vector3()
    const m = new T.Matrix4()
    for (const t of [0, 0.073, 0.596, 1.327, 3.79, 8.721, 11.977, 18.17, 19.994, 20]) {
      group.userData.pose(t)
      mixer.setTime(t)
      root.updateMatrixWorld(true)
      for (const [j, { bindings, pivot }] of drives.entries()) {
        const transform = root.getObjectByName('StreetJoint_' + (j + 1)).matrixWorld
        for (const { mesh, i, matrix } of bindings) {
          mesh.getMatrixAt(i, m)
          const { position } = mesh.geometry.attributes
          for (const k of [0, Math.floor(position.count / 2), position.count - 1]) {
            vertex.fromBufferAttribute(position, k)
            rest.copy(vertex).applyMatrix4(matrix).sub(pivot).applyMatrix4(transform)
            live.copy(vertex).applyMatrix4(m)
            const error = rest.distanceTo(live)
            assert.ok(error < 0.0002, style + ' t=' + t + ' joint ' + j + ' error=' + error)
          }
        }
      }
    }
    mixer.stopAllAction()
    mixer.uncacheRoot(root)
    release(group)
    release(root)
  }
})

test('四境 144 件街景的高清单件保留真实尺寸，贴图切线有效，单件与展厅网格一致', () => {
  const kinds = new Set()
  let total = 0
  for (const theme of ['river', 'snow', 'sky', 'dune'])
    for (const style of ['storybook', 'real', 'tech'])
      for (const type of Object.keys(services))
        for (const side of ['corner', 'long', 'short']) {
          const site = {
            type,
            color: services[type].color,
            along: side === 'corner' ? 'corner' : 'x',
            x: 3,
            z: 4.5,
          }
          const { root, tracks } = streetAsset(theme, style, [site], true, side)
          const view = streetPortrait(theme, style, { site, side })
          total++
          assert.equal(!!tracks.length, !!view.userData.pose)
          assert.equal(count(view), count(root))
          const box = new T.Box3().setFromObject(root)
          assert.ok(box.min.x > -0.37 && box.max.x < 0.37 && box.min.y > -0.01 && box.max.y < 0.66)
          assert.ok(box.min.z > -0.185 && box.max.z < 0.185)
          const v = new T.Vector3(),
            n = new T.Vector3()
          let mapped = 0
          root.traverse((o) => {
            if (!o.isMesh) return
            if (style !== 'storybook') {
              const shown = view.getObjectByName(o.name)
              assert.equal(shown.material.name, o.material.name)
              assert.deepEqual(
                shown.geometry.attributes.position.array,
                o.geometry.attributes.position.array,
              )
            }
            if (!o.material.normalMap) return
            mapped++
            kinds.add(o.material.name)
            const { position, uv, normal, tangent } = o.geometry.attributes
            assert.equal(position.count, uv.count)
            assert.equal(position.count, tangent.count)
            for (let i = 0; i < tangent.count; i += 7) {
              v.fromBufferAttribute(tangent, i)
              n.fromBufferAttribute(normal, i)
              assert.ok(Math.abs(v.lengthSq() - 1) < 1e-5)
              assert.ok(Math.abs(v.dot(n)) < 1e-5)
              assert.equal(Math.abs(tangent.getW(i)), 1)
              assert.ok(Number.isFinite(uv.getX(i) + uv.getY(i)))
            }
          })
          assert.equal(!!mapped, style !== 'storybook')
          release(view)
          release(root)
        }
  assert.equal(total, 144)
  for (const k of ['wood', 'stone', 'fabric', 'water', 'metal', 'paint'])
    assert.ok(kinds.has('Street_' + k))
})

test('写实街景展厅与导出保留同一组旋转轴、锤砧与水柱高度', () => {
  for (const type of Object.keys(services))
    for (const side of ['long', 'short', 'corner']) {
      const site = {
        type,
        along: side === 'corner' ? 'corner' : 'z',
        x: -4.5,
        z: 3,
        color: services[type].color,
      }
      const view = streetPortrait('snow', 'real', { site, side })
      const { root, tracks } = streetAsset('snow', 'real', [site], true, side)
      if (tracks.length) {
        const mixer = new T.AnimationMixer(root)
        mixer.clipAction(new T.AnimationClip('Mechanisms', 20, tracks)).play()
        for (const t of [0, 0.82, 1.171, 3.775, 19.999, 20]) {
          mixer.setTime(t)
          view.userData.pose(t)
          for (const o of root.children) {
            if (!o.name.startsWith('StreetJoint_')) continue
            const live = view.getObjectByName(o.name)
            assert.ok(live.position.distanceTo(o.position) < 0.0002)
            assert.ok(live.quaternion.angleTo(o.quaternion.clone().normalize()) < 0.0005)
          }
        }
        mixer.stopAllAction()
        mixer.uncacheRoot(root)
      }
      release(view)
      release(root)
    }
})
