import * as T from 'three'
import { Surface, V } from './geometry'

export const selectedChairColor = new T.Color('#1bff8b').multiplyScalar(1.55)

type ChairPose = { point: T.Vector3; yaw: number }
export const stadiumBackrest = { height: 0.64, front: 0.166, back: 0.303, tilt: Math.atan(0.2) }
export const riverstageBackrest = { height: 0.55, front: 0.072, back: 0.188, tilt: 0.12 }

export function selectedChairChecks(seats: ChairPose[], backrest: typeof stadiumBackrest) {
  const group = new T.Group()
  if (!seats.length) return group
  const check = new T.Shape()
  check.moveTo(-0.118, 0.006)
  check.lineTo(-0.083, 0.041)
  check.lineTo(-0.034, -0.008)
  check.lineTo(0.086, 0.104)
  check.lineTo(0.121, 0.066)
  check.lineTo(-0.033, -0.079)
  check.closePath()
  const geometry = new T.ShapeGeometry(check)
  const material = new T.MeshBasicMaterial({ color: '#fff', side: T.DoubleSide })
  for (const { point, yaw } of seats) {
    const chair = new T.Group()
    chair.position.copy(point)
    chair.rotation.y = yaw
    const front = new T.Mesh(geometry, material)
    front.position.set(0, backrest.height, backrest.front)
    front.rotation.x = backrest.tilt
    front.scale.x = -1
    const rear = new T.Mesh(geometry, material)
    rear.position.set(0, backrest.height, backrest.back)
    rear.rotation.x = backrest.tilt
    chair.add(front, rear)
    group.add(chair)
  }
  return group
}

export function chairGeometry() {
  const chair = new Surface()
  // Folding frame with a chamfered backrest. The instance tint colours the
  // moulded shell while the frame stays dark.
  for (const side of [-1, 1]) {
    const x = side * 0.173
    chair.beam(V(x, -0.045, 0.17), V(x, 0.38, -0.17), 0.03, '#535966')
    chair.beam(V(x, -0.045, -0.21), V(x, 0.58, 0.14), 0.032, '#535966')
  }
  chair.beam(V(-0.218, 0.39, -0.05), V(0.218, 0.39, -0.05), 0.39, '#fff', 0.065)
  const edge = (x: number, y: number, depth: number) => V(x, y, 0.13 + (y - 0.55) * 0.12 + depth)
  for (const d of [-0.04, 0.04]) {
    chair.quad(edge(-0.214, 0.42, d), edge(0.214, 0.42, d), edge(0.214, 0.67, d), edge(-0.214, 0.67, d), '#fff')
    chair.quad(edge(-0.214, 0.67, d), edge(0.214, 0.67, d), edge(0.17, 0.715, d), edge(-0.17, 0.715, d), '#fff')
  }
  const profile = [[-0.214, 0.42], [-0.214, 0.67], [-0.17, 0.715], [0.17, 0.715], [0.214, 0.67], [0.214, 0.42]]
  profile.forEach(([x, y], i) => {
    const [u, v] = profile[(i + 1) % profile.length]
    chair.quad(edge(x, y, -0.04), edge(u, v, -0.04), edge(u, v, 0.04), edge(x, y, 0.04), '#eee')
  })
  return chair.geometry()
}

export function disposeGroup(group: T.Group) {
  const geometries = new Set<T.BufferGeometry>()
  const materials = new Set<T.Material>()
  const textures = new Set<T.Texture>()
  group.traverse((object) => {
    if (object instanceof T.InstancedMesh) object.dispose()
    if (object instanceof T.Mesh || object instanceof T.Sprite) {
      geometries.add(object.geometry)
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        materials.add(material)
        for (const value of Object.values(material)) {
          if (value instanceof T.Texture) textures.add(value)
        }
      }
    }
  })
  for (const texture of textures) texture.dispose()
  for (const material of materials) material.dispose()
  for (const geometry of geometries) geometry.dispose()
}
