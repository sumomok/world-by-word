import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { aimShadow, photoGrid, captureBoard, closeLight } from '../sandbox/town-shade.js'

test('日照投影随近景收紧，斜照、转向和缩放时仍覆盖可见的屋脊和地面', () => {
  const sun = new T.DirectionalLight()
  const camera = new T.OrthographicCamera(-21, 21, 15.8, -15.8, 0.1, 128)
  const shadow = sun.shadow.camera
  Object.assign(shadow, { left: -18, right: 18, bottom: -18, top: 18, near: 1, far: 64 })
  sun.shadow.mapSize.set(2048, 2048)
  let tightened = 0
  for (const light of [
    [-13, 25, 11],
    [-22, 11.8, -9],
    [-13, 20, 9],
  ]) {
    sun.position.set(...light)
    sun.updateMatrixWorld()
    for (const angle of [0, 0.46, 2, 4, 5.2]) {
      const at = new T.Vector3(6, 1, -5)
      camera.position.set(30 * Math.sin(angle), 17, 30 * Math.cos(angle)).add(at)
      camera.lookAt(at)
      camera.zoom = 6
      camera.updateProjectionMatrix()
      aimShadow(sun, camera)
      assert.ok(!aimShadow(sun, camera))
      sun.shadow.updateMatrices(sun)
      if (shadow.right - shadow.left < 25) tightened++
      for (let x = 0; x <= 10; x += 0.5)
        for (let h = 0; h <= 4.5; h += 0.5)
          for (let z = -10; z <= 0; z += 0.5) {
            const p = new T.Vector3(x, h, z)
            const uv = p.clone().project(camera)
            if (Math.max(Math.abs(uv.x), Math.abs(uv.y)) > 1) continue
            const q = p.applyMatrix4(sun.shadow.matrix)
            assert.ok(q.toArray().every((v) => v >= 0 && v <= 1))
          }
    }
  }
  assert.ok(tightened >= 10)
  camera.zoom = 1
  camera.updateProjectionMatrix()
  assert.ok(aimShadow(sun, camera))
  assert.equal(shadow.right - shadow.left, 36)
  assert.equal(sun.shadow.normalBias, 0.019)
})

test('每个输出像素都落入一个有效区，高清分块在接缝处保留完整取样半径', () => {
  for (const [width, height] of [
    [3840, 3840],
    [3840, 1003],
    [1281, 2560],
    [2560, 1643],
    [915, 321],
  ]) {
    for (const zoom of [0.76, 3, 8.5]) {
      const metres = 31.6 / height / zoom
      const tiles = photoGrid(width, height, metres)
      assert.equal(new Set(tiles.map(({ tw, th }) => tw + ',' + th)).size, 1)
      assert.equal(
        tiles.reduce((n, t) => n + t.w * t.h, 0),
        width * height,
      )
      const margin = Math.ceil((0.4 + 0.009) / metres)
      for (const [i, t] of tiles.entries()) {
        const { x, y, w, h, left, bottom, tw, th } = t
        assert.ok(w > 0 && h > 0 && x >= 0 && y >= 0 && x + w <= width && y + h <= height)
        assert.ok(left <= Math.max(0, x - margin) && bottom <= Math.max(0, y - margin))
        assert.ok(
          left + tw >= Math.min(width, x + w + margin) &&
            bottom + th >= Math.min(height, y + h + margin),
        )
        assert.ok(Math.max(tw, th) <= 1400)
        for (const u of tiles.slice(0, i))
          assert.ok(x >= u.x + u.w || y >= u.y + u.h || x + w <= u.x || y + h <= u.y)
      }
    }
  }
})

test('分块相机与天空构图保持一致，截图异常后恢复原视口、变焦和底图', () => {
  const cam = new T.OrthographicCamera(-20, 20, 16, -16, 0.1, 128)
  cam.position.set(2, 4, 9)
  cam.lookAt(0, 0, 0)
  cam.zoom = 2.5
  cam.updateProjectionMatrix()
  cam.updateMatrixWorld()
  const proj = cam.projectionMatrix.clone()
  const sky = new T.Texture()
  sky.repeat.set(0.76, 1)
  sky.offset.set(0.21, 0)
  sky.updateMatrix()
  const original = sky.matrix.clone()
  const draws = []
  const surface = { getContext: () => ({ drawImage: (...args) => draws.push(args) }) }
  const sizes = []
  const renderer = {
    domElement: { ownerDocument: { createElement: () => surface } },
    getSize: (o) => o.set(1200, 960),
    getPixelRatio: () => 1.5,
    setDrawingBufferSize: (...values) => sizes.push(values),
    extensions: { has: () => false },
  }
  assert.equal(closeLight(renderer), undefined)
  const position = new T.Vector3(1, 0.5, 0.27)
  const full = position.clone().project(cam)
  const uv = new T.Vector2(full.x, full.y).addScalar(1).multiplyScalar(0.5).applyMatrix3(original)
  const photo = captureBoard(renderer, cam, sky, 3840, () => {
    sky.updateMatrix()
    const clip = position.clone().project(cam)
    const point = new T.Vector2(clip.x, clip.y).addScalar(1).multiplyScalar(0.5).applyMatrix3(sky.matrix)
    assert.ok(uv.distanceTo(point) < 1e-8)
  })
  assert.equal(photo.width, 3840)
  assert.equal(photo.height, 3072)
  assert.ok(draws.length >= 9)
  assert.throws(
    () =>
      captureBoard(renderer, cam, sky, 2560, () => {
        throw Error('interrupted')
      }),
    /interrupted/,
  )
  assert.deepEqual(sizes.at(-1), [1200, 960, 1.5])
  assert.ok(sky.matrix.equals(original))
  assert.ok(cam.projectionMatrix.equals(proj))
  assert.equal(cam.view, null)
})
