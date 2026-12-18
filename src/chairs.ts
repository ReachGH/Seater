import * as T from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { texture } from './geometry'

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

export function addGlowingChairs(group: T.Group, geometry: T.BufferGeometry, seats: { point: T.Vector3; yaw: number }[]) {
  if (!seats.length) return
  const material = new T.MeshPhongMaterial({
    color: '#17c981', emissive: '#19ff94', emissiveIntensity: 0.52, toneMapped: false,
  })
  const map = texture(64, 64, (context) => {
    const gradient = context.createRadialGradient(32, 32, 2, 32, 32, 32)
    gradient.addColorStop(0, '#ffffffad')
    gradient.addColorStop(0.5, '#ffffff40')
    gradient.addColorStop(1, '#ffffff00')
    context.fillStyle = gradient
    context.fillRect(0, 0, 64, 64)
  })
  const spill = new T.SpriteMaterial({ map, color: '#4dffa9', transparent: true, depthWrite: false, opacity: 0.57 })
  for (const { point, yaw } of seats) {
    const chair = new T.Mesh(geometry, material)
    chair.position.copy(point)
    chair.rotation.y = yaw
    const glow = new T.Sprite(spill)
    glow.position.set(0, 0.48, 0.05)
    glow.scale.setScalar(1.12)
    chair.add(glow)
    group.add(chair)
  }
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
