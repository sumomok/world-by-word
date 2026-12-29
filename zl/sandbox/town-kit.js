import * as T from 'three'
import { buildModel } from './town-models.js'

function shape(type) {
  if (type === 'box') return new T.BoxGeometry()
  if (type === 'pillar' || type === 'cone')
    return new T.CylinderGeometry(type === 'cone' ? 0 : 0.5, 0.5, 1, 12)
  if (type === 'dome')
    return new T.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)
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
export function modelFor(theme, building) {
  const g = building.replace ? new T.Group() : buildModel(theme, building)
  for (const [kind, paint, x, y, z, w, h, d] of building.parts ?? []) {
    const mesh = new T.Mesh(
      shape(kind),
      new T.MeshStandardMaterial({ color: paint, flatShading: true, roughness: 0.82 }),
    )
    mesh.position.set(x / 100, (y + h / 2) / 100, z / 100)
    mesh.scale.set(w / 100, h / 100, d / 100)
    mesh.castShadow = mesh.receiveShadow = true
    g.add(mesh)
  }
  g.rotation.y += ((building.turn ?? 0) * Math.PI) / 2
  g.name = building.name
  return g
}
export function placedModels(town, plan) {
  return plan.buildings.map((item) => ({
    x: item.x,
    z: item.z,
    building: { ...town.buildings.find((b) => b.id === item.id), ...item },
  }))
}
export async function exportGLB(town, plan) {
  const { GLTFExporter } = await import('./glb.js')
  const group = new T.Group()
  for (const { x, z, building } of placedModels(town, plan)) {
    const obj = modelFor(town.id, building)
    if (plan.buildings.length > 1) obj.position.set(3 * (x - 3), 0, 3 * (z - 3))
    group.add(obj)
  }
  try {
    return await new GLTFExporter().parseAsync(group, { binary: true })
  } finally {
    group.traverse((o) => {
      o.geometry?.dispose()
      o.material?.dispose()
    })
  }
}
