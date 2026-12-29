import * as T from 'three'
import { hasMotion, rigModel, motionSlices, poseMotion } from './town-motion.js'
import { prepareLighting } from './town-lighting.js'

// A template has no placement or dynamic state. Individual plot roots retain
// the same transforms, picking, materials and illumination as a unique model.
// This library belongs to one scene only. The last lease releases the buffers.
function meshes(group) {
  const list = []
  group.traverse((o) => {
    if (o.isMesh) list.push(o)
  })
  return list
}
function identity(theme, b) {
  return JSON.stringify([theme, b.style, b.id, b.variant, b.accent, b.parts, b.replace, b.rotors])
}

export function plotLibrary(scene, makeModel) {
  const templates = new Map(),
    leases = new Map()
  function acquire(theme, building, preview = false) {
    const id = identity(theme, building)
    if (!templates.has(id)) {
      const root = makeModel(theme, { ...building, turn: 0 })
      const parts = meshes(root)
      templates.set(id, {
        id,
        root,
        parts,
        movable: hasMotion(root),
        active: new Set(),
        batches: [],
        slots: [],
      })
    }
    const asset = templates.get(id)
    const root = asset.root.clone()
    root.rotation.y += ((building.turn ?? 0) * Math.PI) / 2
    const parts = meshes(root)
    for (const obj of parts) {
      obj.material = obj.material.clone()
      obj.castShadow = !preview
      obj.receiveShadow = true
      if (preview) {
        obj.material.transparent = true
        obj.material.opacity = 0.55
        obj.material.depthWrite = false
      }
    }
    const individual = new Set(
      parts.filter((m) => m.name === 'window' || m.geometry.userData.apertures).map((m) => m.material),
    )
    const lease = { root, parts, view: parts, individual, asset, preview }
    asset.active.add(lease)
    leases.set(root, lease)
    return root
  }
  function clearBatches(asset) {
    for (const { mesh } of asset.batches) {
      mesh.removeFromParent()
      mesh.dispose()
    }
    asset.batches = []
    asset.slots = []
  }
  function release(root) {
    const lease = leases.get(root)
    if (!lease) return
    const { asset, parts } = lease
    root.removeFromParent()
    for (const mesh of parts) mesh.material.dispose()
    leases.delete(root)
    asset.active.delete(lease)
    asset.slots = []
    if (asset.active.size < 2) clearBatches(asset)
    if (!asset.active.size) {
      templates.delete(asset.id)
      asset.slices?.dispose()
      for (const mesh of asset.parts) {
        mesh.material.dispose()
        mesh.geometry.dispose()
      }
    }
  }
  function movable() {
    for (const lease of leases.values()) if (lease.asset.movable && lease.root.visible) return true
    return false
  }
  function split(lease) {
    const { root, asset, parts } = lease
    prepareLighting(root)
    lease.staticParts = parts
      .filter((p) => p.geometry.userData.rotors?.length)
      .map((part) => ({ part, parent: part.parent, geometry: part.geometry }))
    lease.joints = rigModel(root, asset.slices)
    lease.view = meshes(root)
    if (root.userData.faded)
      for (const { node } of lease.joints)
        for (const part of node.children) part.userData.oldShadow = !lease.preview
  }
  function restore(lease) {
    if (!lease.joints) return
    for (const { node } of lease.joints) node.removeFromParent()
    for (const { part, parent, geometry } of lease.staticParts) {
      part.geometry = geometry
      if (!part.parent) parent.add(part)
      part.castShadow = !lease.preview && !lease.root.userData.faded
      if (lease.root.userData.faded) part.userData.oldShadow = !lease.preview
      else delete part.userData.oldShadow
    }
    lease.view = lease.parts
    lease.joints = lease.staticParts = null
  }
  // Pause retains the last pose. Passing null is a full reset, also freeing
  // the extra vertex buffers. Each placed copy has its own transforms.
  function pose(seconds) {
    for (const asset of templates.values()) {
      if (!asset.movable) continue
      if (seconds === null) {
        if (!asset.slices) continue
        clearBatches(asset)
        for (const lease of asset.active) restore(lease)
        asset.slices.dispose()
        asset.slices = null
        continue
      }
      if (!asset.slices) {
        clearBatches(asset)
        asset.slices = motionSlices()
      }
      for (const lease of asset.active) {
        if (!lease.joints) split(lease)
        poseMotion(lease.joints, seconds)
      }
    }
  }
  function prepare(asset, slots) {
    if (!asset.batches.length) {
      const first = slots[0]
      const parents = new Set(first.joints?.map((joint) => joint.node))
      for (const part of first.view) {
        const individual = first.individual.has(part.material)
        const moving = parents.has(part.parent)
        const mesh = new T.InstancedMesh(part.geometry, part.material, 49)
        mesh.castShadow = mesh.receiveShadow = true
        mesh.visible = false
        scene.add(mesh)
        asset.batches.push({ mesh, individual, moving })
      }
    }
    const same = slots.length === asset.slots.length && slots.every((s, i) => s === asset.slots[i])
    if (same && !asset.slices) return
    asset.slots = slots
    for (const [i, slot] of slots.entries()) {
      slot.root.updateWorldMatrix(true, true)
      for (const [j, part] of slot.view.entries()) {
        const batch = asset.batches[j]
        if (!same || batch.moving) batch.mesh.setMatrixAt(i, part.matrixWorld)
      }
    }
    for (const { mesh, moving } of asset.batches) {
      if (same && !moving) continue
      mesh.count = slots.length
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }
  // Instances are used only for rendering. Picking and inspection keep the
  // original meshes. The latter can fade one neighbour independently.
  function render(renderer, camera, time, closeUp) {
    if (closeUp || camera.zoom > 2.6) return renderer.render(scene, camera)
    const visible = [],
      hidden = []
    try {
      for (const asset of templates.values()) {
        if (asset.active.size < 2) continue
        const slots = [...asset.active].filter(
          (s) => !s.preview && s.root.visible && !s.root.userData.faded,
        )
        if (slots.length < 2 || slots.length > 49) continue
        prepare(asset, slots)
        for (const [j, { mesh, individual }] of asset.batches.entries()) {
          // Dusk and night use a separate colour and intensity per plot.
          if (individual && time !== 'day') continue
          // The first active plot owns a valid material for this time of day.
          mesh.material = slots[0].view[j].material
          mesh.visible = true
          visible.push(mesh)
          for (const slot of slots) {
            const part = slot.view[j]
            part.visible = false
            hidden.push(part)
          }
        }
      }
      return renderer.render(scene, camera)
    } finally {
      for (const mesh of visible) mesh.visible = false
      for (const part of hidden) part.visible = true
    }
  }
  function dispose() {
    for (const root of leases.keys()) release(root)
  }
  return {
    acquire,
    release,
    render,
    movable,
    pose,
    articulated: (model) => !!leases.get(model)?.joints,
    dispose,
  }
}
