import * as T from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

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
  const cushion = new RoundedBoxGeometry(0.43, 0.095, 0.39, 1, 0.035).translate(0, 0.4, -0.05)
  const back = new RoundedBoxGeometry(0.43, 0.30, 0.09, 1, 0.035).rotateX(0.12).translate(0, 0.55, 0.13)
  const frame = new RoundedBoxGeometry(0.31, 0.34, 0.235, 1, 0.015).translate(0, 0.18, 0.02)
  const combined = mergeGeometries([cushion, back, frame])
  const geometry = mergeVertices(combined)
  combined.dispose()
  cushion.dispose()
  back.dispose()
  frame.dispose()
  return geometry
}

export function addGlowingChairs(group: T.Group, geometry: T.BufferGeometry, seats: ChairPose[], backrest: typeof stadiumBackrest) {
  if (!seats.length) return
  const material = new T.MeshPhongMaterial({
    color: selectedChairColor, emissive: '#19ff94', emissiveIntensity: 0.65, toneMapped: false,
  })
  for (const { point, yaw } of seats) {
    const chair = new T.Mesh(geometry, material)
    chair.position.copy(point)
    chair.rotation.y = yaw
    group.add(chair)
  }
  group.add(selectedChairChecks(seats, backrest))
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
