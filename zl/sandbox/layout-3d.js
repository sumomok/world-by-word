import * as T from 'three'
import { layoutModel } from './layout-model.js'

// One WebGL context paints both snapshots with the same camera. Copy each
// result immediately so no persistent drawing buffer or animation loop is needed.
export function pairViewer(cards, onFailure) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true })
  renderer.setClearColor(0, 0)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.setSize(800, 480, false)
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-8, 8, 4.8, -4.8, 0.1, 80)
  const sun = new T.DirectionalLight(0xffedd0, 2.15)
  sun.position.set(-8, 16, 9)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -10, right: 10, bottom: -10, top: 10, near: 0.1, far: 42 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.018
  sun.shadow.bias = -0.0004
  scene.add(sun, new T.HemisphereLight(0xfffdfa, 0xbecfbf, 1.82))
  const geometry = new T.BoxGeometry(),
    material = new T.MeshStandardMaterial({ roughness: 0.85 })
  const mesh = new T.InstancedMesh(geometry, material, 384)
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  scene.add(mesh)
  const color = new T.Color(),
    matrix = new T.Matrix4()
  let yaw = -0.32,
    tilt = 0.76,
    view = 'both',
    pending = 0,
    span,
    pair,
    drag,
    closed = false
  function home() {
    yaw = -0.32
    tilt = view === 'both' ? 0.76 : 0.42
  }
  function paint() {
    pending = 0
    if (closed || !pair) return
    const y = 1
    camera.position.set(
      25 * Math.sin(yaw) * Math.cos(tilt),
      y + 25 * Math.sin(tilt),
      25 * Math.cos(yaw) * Math.cos(tilt),
    )
    camera.lookAt(0, y, 0)
    camera.updateMatrixWorld()
    // Fit both views using fixed structural bounds, never the current water
    // level. This prevents jumps while the slider plays or the deck changes.
    const limits = new T.Box3()
    function include(w, h, d, z) {
      const bounds = new T.Box3(new T.Vector3(-w, -0.55, z - d), new T.Vector3(w, h, z + d))
      limits.union(bounds.applyMatrix4(camera.matrixWorldInverse))
    }
    if (view !== 'bridge') include(4.25, 3.2, 1.52, view === 'both' ? 2.1 : 0)
    if (view !== 'channel') include(span / 2 + 1.75, 2.52, 2, view === 'both' ? -2.45 : 0)
    const center = limits.getCenter(new T.Vector3())
    const radius = Math.max(limits.max.x - center.x, ((limits.max.y - center.y) * 5) / 3) * 1.06
    camera.left = center.x - radius
    camera.right = center.x + radius
    camera.top = center.y + radius * 0.6
    camera.bottom = center.y - radius * 0.6
    camera.updateProjectionMatrix()
    try {
      for (const [i, boxes] of pair.entries()) {
        if (boxes.length > mesh.instanceMatrix.count) throw new Error('部件数量超限')
        mesh.count = boxes.length
        boxes.forEach(({ color: t, x, y, z, w, h, d }, j) => {
          mesh.setMatrixAt(j, matrix.makeScale(w, h, d).setPosition(x, y, z))
          mesh.setColorAt(j, color.set(t))
        })
        mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true
        renderer.render(scene, camera)
        const ctx = targets[i].getContext('2d')
        ctx.clearRect(0, 0, 800, 480)
        ctx.drawImage(renderer.domElement, 0, 0)
      }
    } catch {
      onFailure()
    }
  }
  function invalidate() {
    if (!closed && !pending) pending = requestAnimationFrame(paint)
  }
  function turn(dx, dy) {
    yaw = T.MathUtils.clamp(yaw + dx, -1.04, 1.04)
    tilt = T.MathUtils.clamp(tilt + dy, 0.18, 1.34)
    invalidate()
  }
  const targets = cards.map((card, i) => {
    const canvas = document.createElement('canvas')
    canvas.width = 800
    canvas.height = 480
    canvas.tabIndex = 0
    canvas.setAttribute('aria-label', (i ? 'B' : 'A') + ' 组三维模型，方向键同步转动，Home 复位')
    canvas.onpointerdown = (e) => {
      if (!e.isPrimary || e.button !== 0) return
      canvas.setPointerCapture(e.pointerId)
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId }
    }
    canvas.onpointermove = (e) => {
      if (drag?.id !== e.pointerId) return
      turn((drag.x - e.clientX) * 0.009, (e.clientY - drag.y) * 0.009)
      drag.x = e.clientX
      drag.y = e.clientY
    }
    canvas.onpointerup =
      canvas.onlostpointercapture =
      canvas.onpointercancel =
        () => {
          drag = null
        }
    canvas.onkeydown = (e) => {
      const delta = {
        ArrowLeft: [-0.12, 0],
        ArrowRight: [0.12, 0],
        ArrowUp: [0, 0.12],
        ArrowDown: [0, -0.12],
      }
      if (e.key === 'Home') {
        home()
        invalidate()
      } else if (Object.hasOwn(delta, e.key)) turn(...delta[e.key])
      else return
      e.preventDefault()
    }
    card.querySelector('.filmArt').after(canvas)
    return canvas
  })
  renderer.domElement.addEventListener('webglcontextlost', onFailure)
  return {
    draw(readings, frame, next) {
      if (next !== view) {
        view = next
        home()
      }
      span = readings[0].width
      pair = [frame.a, frame.b].map((run, i) => layoutModel(run, readings[i], view))
      invalidate()
    },
    dispose() {
      if (closed) return
      closed = true
      cancelAnimationFrame(pending)
      renderer.domElement.removeEventListener('webglcontextlost', onFailure)
      targets.forEach((canvas) => canvas.remove())
      geometry.dispose()
      material.dispose()
      mesh.dispose()
      sun.shadow.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
