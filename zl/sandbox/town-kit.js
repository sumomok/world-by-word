import * as T from 'three'
import { buildModel } from './town-models.js'

import { buildRealModel } from './real-models.js'
import { buildTechModel } from './tech-models.js'
import { finishModel } from './town-surfaces.js'
import { rigModel, motionClip } from './town-motion.js'
import { packVertices } from './town-packing.js'
import { machineryParts, craftMachine } from './town-machinery.js'
import { roofParts, craftRoof } from './town-roofs.js'
import { architecturalParts, craftPart } from './town-parts.js'
import { cutBox } from './town-bevel.js'
import { frontParts, craftFront } from './town-fronts.js'
import { structureParts, craftStructure } from './town-structure.js'
import { utilityParts, craftUtility } from './town-utilities.js'

const builders = new Map()
for (const [parts, build] of [
  [architecturalParts, craftPart],
  [roofParts, craftRoof],
  [machineryParts, craftMachine],
  [frontParts, craftFront],
  [structureParts, craftStructure],
  [utilityParts, craftUtility],
])
  for (const kind of parts) builders.set(kind, build)

function shape(type, style) {
  const detailed = style !== 'storybook'
  if (type === 'box' && detailed) return cutBox(style === 'tech' ? 0.041 : 0.016)
  if (type === 'box') return new T.BoxGeometry()
  if (type === 'pillar' || type === 'cone')
    return new T.CylinderGeometry(type === 'cone' ? 0 : 0.5, 0.5, 1, detailed ? 32 : 12)
  if (type === 'dome')
    return new T.SphereGeometry(
      0.5,
      detailed ? 40 : 16,
      detailed ? 16 : 8,
      0,
      Math.PI * 2,
      0,
      Math.PI / 2,
    )
      .scale(1, 2, 1)
      .translate(0, -0.5, 0)
  const ridge = type === 'gable' ? 0.5 : 0.19
  const points = [
    [-0.5, -0.5, -0.5],
    [0.5, -0.5, -0.5],
    [0.5, -0.5, 0.5],
    [-0.5, -0.5, 0.5],
    [-ridge, 0.5, 0],
    [ridge, 0.5, 0],
  ]
  const geo = new T.BufferGeometry()
  const indices = [0, 1, 2, 0, 2, 3, 3, 2, 5, 3, 5, 4, 1, 0, 4, 1, 4, 5, 0, 3, 4, 2, 1, 5]
  geo.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      indices.flatMap((i) => points[i]),
      3,
    ),
  )
  geo.computeVertexNormals()
  return geo
}
const factories = { storybook: buildModel, tech: buildTechModel, real: buildRealModel }
function inferFinish(shape, style, y, h) {
  if (frontParts.includes(shape))
    return style === 'tech' ? 'paint' : shape === 'awning' ? 'fabric' : 'wood'
  if (structureParts.includes(shape))
    return style === 'tech' ? 'metal' : shape === 'arcade' ? 'stone' : 'wood'
  if (utilityParts.includes(shape)) {
    if (style === 'tech') return shape === 'chimney' ? 'metal' : 'paint'
    if (shape === 'chimney') return 'stone'
    return style === 'real' ? 'metal' : 'wood'
  }
  if (machineryParts.includes(shape)) return shape === 'rim' && style !== 'tech' ? 'wood' : 'metal'
  if (roofParts.includes(shape))
    return style === 'tech' ? 'paint' : shape === 'ribDome' ? 'ceramic' : 'tile'
  if (architecturalParts.includes(shape)) {
    if (style === 'tech') return shape === 'door' ? 'paint' : 'metal'
    return shape === 'arch' || shape === 'stairs' ? 'stone' : 'wood'
  }
  if (y === 0 && h < 40) return style === 'tech' ? 'metal' : 'stone'
  if (shape === 'dome') return 'ceramic'
  if (shape === 'gable' || shape === 'hip') return style === 'tech' ? 'paint' : 'tile'
  if (shape === 'pillar') return style === 'tech' ? 'metal' : 'wood'
  if (shape === 'cone') return 'metal'
  return style === 'tech' ? 'paint' : h > 60 ? 'plaster' : 'wood'
}
// Imported parts have their own dimensions. Keep the original blockout
// editable even if its surrounding procedural buildings change styles.
export function modelFor(theme, building, trackPart) {
  // Optional editor-only vertex spans. The public mesh batches, material
  // seams, draw calls and exported geometry stay exactly the same.
  const ranges = trackPart ? [] : null
  const style = building.style ?? 'storybook'
  if (!Object.hasOwn(factories, style)) throw Error('未知建筑风格。')
  const g = building.replace ? new T.Group() : factories[style](theme, building)
  const batches = {}
  const motion = new Map()
  for (const { axis, pivot, rpm, parts } of building.rotors ?? []) {
    const joint = {
      axis: ['x', 'y', 'z'].map((k) => Number(k === axis)),
      pivot: pivot.map((v) => v / 100),
      rpm,
    }
    for (const part of parts) motion.set(part - 1, joint)
  }
  for (const [index, [kind, paint, x, y, z, w, h, d, finish, degrees = 0]] of (
    building.parts ?? []
  ).entries()) {
    const rotor = motion.get(index)
    const builder = builders.get(kind)
    const crafted = !!builder
    const source = builder ? builder(kind, style, w / 100, h / 100, d / 100) : shape(kind, style)
    if (!crafted) source.scale(w / 100, h / 100, d / 100)
    if (degrees) source.rotateY((degrees * Math.PI) / 180)
    source.translate(x / 100, (y + h / 2) / 100, z / 100)
    if (style === 'storybook' && !finish && !rotor) {
      const mesh = new T.Mesh(
        source,
        new T.MeshStandardMaterial({
          color: paint,
          vertexColors: crafted,
          flatShading: true,
          roughness: 0.82,
        }),
      )
      mesh.castShadow = mesh.receiveShadow = true
      g.add(mesh)
      trackPart?.(index, mesh, 0, source.index?.count ?? source.attributes.position.count)
    } else {
      const key = finish ?? inferFinish(kind, style, y, h)
      const batch = (batches[key] ??= { positions: [], normals: [], colors: [] })
      const geo = source.index ? source.toNonIndexed() : source
      const color = new T.Color(paint)
      const { position, normal, color: tint } = geo.attributes
      ranges?.push([index, key, batch.positions.length / 3, position.count])
      if (rotor) {
        const start = batch.positions.length / 3
        ;(batch.rotors ??= []).push({ ...rotor, start, end: start + position.count })
      }
      for (let i = 0; i < position.count; i++) {
        batch.positions.push(position.getX(i), position.getY(i), position.getZ(i))
        batch.normals.push(normal.getX(i), normal.getY(i), normal.getZ(i))
        if (tint)
          batch.colors.push(color.r * tint.getX(i), color.g * tint.getY(i), color.b * tint.getZ(i))
        else batch.colors.push(color.r, color.g, color.b)
      }
      geo.dispose()
      if (geo !== source) source.dispose()
    }
  }
  if (Object.keys(batches).length) {
    const custom = finishModel('自定义构件', batches, style)
    g.add(custom)
    if (ranges)
      for (const [i, key, start, count] of ranges)
        trackPart(i, custom.getObjectByName(key), start, count)
  }
  g.rotation.y += ((building.turn ?? 0) * Math.PI) / 2
  g.name = building.name
  return g
}
export function placedModels(town, plan) {
  return plan.buildings.map((item) => ({
    x: item.x,
    z: item.z,
    building: {
      ...town.buildings.find((b) => b.id === item.id),
      ...item,
      style: plan.style ?? 'storybook',
    },
  }))
}
export async function exportGLB(
  town,
  plan,
  { animated = false, Exporter, streets = [], streetSide } = {},
) {
  const GLTFExporter = Exporter ?? (await import('./glb.js')).GLTFExporter
  const group = new T.Group()
  group.name = town.name
  group.userData = { theme: town.id, style: plan.style ?? 'storybook' }
  // Clone transforms only for repeated buildings. Reuse the same named
  // physical finishes across every plot so external editors see one palette.
  const joints = []
  const library = new Map(),
    palette = new Map(),
    resources = new Set()
  try {
    for (const { x, z, building } of placedModels(town, plan)) {
      const { id, variant, accent, parts, rotors, replace, turn = 0 } = building
      const key = JSON.stringify([id, variant, accent, parts, rotors, replace])
      const source = library.get(key)
      let obj
      if (source) {
        obj = source.model.clone()
        // A repeated mechanism shares immutable geometry and materials,
        // but each copy needs a track targeting its own node UUID.
        for (const joint of source.rig)
          joints.push({ ...joint, node: obj.getObjectByName(joint.node.name) })
      } else {
        obj = modelFor(town.id, { ...building, turn: 0 })
        const rig = animated ? rigModel(obj) : []
        joints.push(...rig)
        obj.traverse((o) => {
          if (!o.isMesh) return
          resources.add(o.geometry)
          delete o.geometry.userData.apertures
          delete o.geometry.userData.rotors
          packVertices(o.geometry)
          const m = o.material
          if (m.name && palette.has(m.name)) {
            o.material = palette.get(m.name)
            if (o.material !== m) m.dispose()
          } else {
            if (m.name) palette.set(m.name, m)
            resources.add(m)
          }
        })
        library.set(key, { model: obj, rig })
      }
      obj.rotation.y = (turn * Math.PI) / 2
      obj.userData = { id, x, z, variant, turn }
      if (plan.buildings.length > 1) obj.position.set(3 * (x - 3), 0, 3 * (z - 3))
      group.add(obj)
    }
    let clip = motionClip(joints)
    if (streets.length) {
      const { streetAsset } = await import('./town-street-file.js')
      const { root, tracks } = streetAsset(town.id, group.userData.style, streets, animated, streetSide)
      root.traverse((obj) => {
        if (!obj.isMesh) return
        resources.add(obj.geometry)
        resources.add(obj.material)
      })
      group.add(root)
      if (tracks.length) {
        clip ??= new T.AnimationClip('Mechanisms', 20, [])
        clip.tracks.push(...tracks)
      }
    }
    return await new GLTFExporter().parseAsync(group, { binary: true, animations: clip ? [clip] : [] })
  } finally {
    for (const resource of resources) resource.dispose()
  }
}
