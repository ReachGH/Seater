import * as T from 'three'
import { TAU } from './seats'
export const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
export type P = T.Vector3

export function pickNearTouch<Result>(
  pick: (x: number, y: number) => Result | null | undefined,
  x: number,
  y: number,
) {
  const direct = pick(x, y)
  if (direct) return direct
  // Also test the seats just beside a tap that lands in a gap.
  for (const [dx, dy] of [[-7, 0], [7, 0], [0, -7], [0, 7]]) {
    const nearby = pick(x + dx, y + dy)
    if (nearby) return nearby
  }
  return null
}
export function random(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
// Batch architectural surfaces by material to keep draw calls independent of row count.
export class Surface {
  vertices: number[] = []
  colors: number[] = []
  tint = new T.Color()
  quad(a: P, b: P, c: P, d: P, color: string, shade = 1) {
    const { r, g, b: blue } = this.tint.set(color).multiplyScalar(shade)
    for (const p of [a, b, d, b, c, d]) {
      this.vertices.push(p.x, p.y, p.z)
      this.colors.push(r, g, blue)
    }
  }
  beam(a: P, b: P, width: number, color: string, height = width) {
    const direction = b.clone().sub(a).normalize()
    const side = V(0, 1, 0).cross(direction)
    if (side.lengthSq() < 0.0001) side.set(1, 0, 0)
    side.normalize().multiplyScalar(width / 2)
    const up = direction
      .cross(side)
      .normalize()
      .multiplyScalar(height / 2)
    const ends = [a, b].map((p) =>
      [1, 1, -1, -1].map((s, j) =>
        p
          .clone()
          .addScaledVector(side, s)
          .addScaledVector(up, j === 0 || j === 3 ? 1 : -1),
      ),
    )
    const [e, f] = ends
    for (let i = 0; i < 4; i++) this.quad(e[i], f[i], f[(i + 1) % 4], e[(i + 1) % 4], color)
    this.quad(e[0], e[1], e[2], e[3], color)
    this.quad(f[0], f[1], f[2], f[3], color)
  }
  strip(n: number, from: (a: number) => P, to: (a: number) => P, color: string, start = 0, end = TAU) {
    for (let i = 0; i < n; i++) {
      const a = start + ((end - start) * i) / n,
        b = start + ((end - start) * (i + 1)) / n
      this.quad(from(a), to(a), to(b), from(b), color)
    }
  }
  geometry() {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.vertices, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    geometry.computeVertexNormals()
    return geometry
  }
  mesh(group: T.Group, shadow = true, lit = true) {
    const material = lit
      ? new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
      : new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
    const mesh = new T.Mesh(this.geometry(), material)
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }
}
export function texture(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  paint(canvas.getContext('2d')!)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return map
}
export function glow() {
  return texture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, 'white')
    g.addColorStop(0.14, 'rgba(219,244,255,.61)')
    g.addColorStop(0.37, 'rgba(170,211,255,.2)')
    g.addColorStop(1, 'rgba(158,181,254,0)')
    c.fillStyle = g
    c.fillRect(0, 0, 128, 128)
  })
}
export function instances(group: T.Group, geometry: T.BufferGeometry, n: number, vertexColors = false) {
  const mesh = new T.InstancedMesh(
    geometry,
    new T.MeshLambertMaterial({ vertexColors, side: T.DoubleSide }),
    n,
  )
  mesh.count = 0
  mesh.receiveShadow = true
  group.add(mesh)
  return mesh
}
const obj = new T.Object3D(),
  tint = new T.Color()
export function add(mesh: T.InstancedMesh, p: P, yaw = 0, color?: string, x = 1, y = x, z = x) {
  obj.position.copy(p)
  obj.rotation.set(0, yaw, 0)
  obj.scale.set(x, y, z)
  obj.updateMatrix()
  mesh.setMatrixAt(mesh.count, obj.matrix)
  if (color) mesh.setColorAt(mesh.count, tint.set(color))
  mesh.count++
}
