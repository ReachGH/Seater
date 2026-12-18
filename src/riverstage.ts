import * as T from 'three'
import { chairGeometry } from './chairs'
import { add, instances, random, Surface, V } from './geometry'
import { rowSeats, venues, type Seat } from './venues'
import { sectionOutlineColor } from './sectionOutline'

export function buildRiverstage() {
  const group = new T.Group()
  const surfaces = new Surface()
  const venue = venues.riverstage
  const chairs = instances(group, chairGeometry(), 180)
  const seats: Seat[] = []
  const outlines = new Map<string, T.Group>()
  const rand = random(854)
  const box = (width: number, height: number, depth: number, x: number, y: number, z: number, color: string, glow = false) => {
    const material = glow ? new T.MeshBasicMaterial({ color }) : new T.MeshStandardMaterial({ color, roughness: 0.86 })
    const mesh = new T.Mesh(new T.BoxGeometry(width, height, depth), material)
    mesh.position.set(x, y, z)
    group.add(mesh)
    return mesh
  }
  surfaces.quad(V(-39, -0.07, -0.25), V(39, -0.07, -0.25), V(39, 5.59, 27), V(-39, 5.59, 27), '#49654e')
  surfaces.quad(V(-39, -0.07, -0.25), V(-39, -0.07, -25), V(39, -0.07, -25), V(39, -0.07, -0.25), '#385442')
  surfaces.quad(V(-90, -0.55, -25), V(90, -0.55, -25), V(90, -0.55, -58), V(-90, -0.55, -58), '#346483')
  for (const section of venue.sections) {
    const front = venue.pose({ stand: section.id, row: 1, seat: 1 }).point
    const back = venue.pose({ stand: section.id, row: section.rows, seat: venue.seatsInRow() }).point
    const corners = [
      V(front.x - 0.38, front.y + 0.04, front.z - 0.48),
      V(back.x + 0.38, front.y + 0.04, front.z - 0.48),
      V(back.x + 0.38, back.y + 0.14, back.z + 0.48),
      V(front.x - 0.38, back.y + 0.14, back.z + 0.48),
    ]
    const boundary = new Surface()
    corners.forEach((point, index) => {
      boundary.beam(point, corners[(index + 1) % corners.length], 0.12, sectionOutlineColor, 0.045)
    })
    const outline = new T.Group()
    boundary.mesh(outline, false, false)
    outline.visible = false
    group.add(outline)
    outlines.set(section.id, outline)
    for (let row = 1; row <= section.rows; row++) {
      for (const seat of rowSeats(venue, section.id, row)) {
        const { point, yaw } = venue.pose(seat)
        seats.push(seat)
        add(chairs, point, yaw, row % 2 ? '#44485e' : '#4b5068')
      }
    }
  }
  box(21, 0.85, 8, 0, 0.4, -15, '#1b2233')
  box(21.5, 0.22, 8.4, 0, 8.2, -15, '#202939')
  box(16.3, 6.4, 0.25, 0, 4, -18.8, '#15182d')
  box(11.7, 4.1, 0.12, 0, 4.24, -18.6, '#533f9e', true)
  for (let i = 0; i < 13; i++) {
    const height = 2.7 + Math.sin(i * 0.7) * 0.9
    box(0.26, height, 0.13, (i - 6) * 0.78, 4.24, -18.47, i % 3 === 0 ? '#eeb9ef' : '#8d78ef', true)
  }
  for (const x of [-10.3, 10.3]) {
    for (const z of [-11.15, -18.8]) {
      box(0.25, 8.4, 0.25, x, 4.18, z, '#8194ab')
    }
    box(1.35, 4.2, 0.9, x * 0.94, 5.1, -11.25, '#151c28')
    box(2.2, 2.9, 0.15, x * 1.22, 3.55, -14.9, '#7759a6', true)
  }
  for (let i = 0; i < 11; i++) {
    box(0.26, 0.22, 0.18, (i - 5) * 1.6, 7.69, -12.7, i % 2 ? '#f1b3dc' : '#9993ff', true)
  }
  for (let i = 0; i < 20; i++) {
    const x = -69 + i * 7.2
    const height = 4 + rand() * 13
    const z = -66 - rand() * 20
    box(3.5 + rand() * 4, height, 4 + rand() * 5, x, height / 2 - 1.6, z, '#536786')
    for (let level = 2; level < height - 1; level += 2) {
      if (rand() < 0.48) box(1.3, 0.38, 0.08, x + 0.1, level, z + 4.8, '#d4c3ac', true)
    }
  }
  const trees = instances(group, new T.IcosahedronGeometry(1, 2), 135)
  const trunks = instances(group, new T.CylinderGeometry(0.14, 0.24, 1, 7), 45)
  for (let i = 0; i < 45; i++) {
    const side = i % 2 ? 1 : -1
    const x = side * (15 + rand() * 24)
    const z = (i < 20 ? -39 : -19) + rand() * (i < 20 ? 18 : 43)
    const height = 3.6 + rand() * 5
    add(trunks, V(x, height / 2, z), 0, '#45473e', 1, height, 1)
    for (let j = 0; j < 3; j++) {
      add(trees, V(x + j - 1, height + j * 0.15, z + rand() - 0.5), rand() * 6,
        ['#2c543f', '#396751', '#4a7358'][j], 1.7 + rand() * 2, 2.1 + rand() * 2, 2.1 + rand())
    }
  }
  surfaces.mesh(group, false)
  const wash = new T.PointLight('#b797ff', 170, 26, 1.6)
  wash.position.set(0, 5.2, -14)
  group.add(wash)
  return { group, chairs, seats, outlines }
}
