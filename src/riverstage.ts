import { arenaHall, graduates } from './arena'
import { arenaChair, arenaOutline, arenaPose } from './arenaBowl'
import { arenaSections } from './arenaSections'
import * as T from 'three'
import { chairGeometry } from './chairs'
import { add, instances, random, Surface, texture, V } from './geometry'
import { rowSeats, venues, type Seat } from './venues'
import { riverPose, riverSeatCount, riverSections } from './riverLayout'
import { gardens } from './riverGardens'
import { audience, band } from './riverPeople'
import type { SeaterEvent } from './catalog'

// The haze and light pools share one transparent draw call. Only the static
// sun casts a shadow, so adding lanterns doesn't add shadow passes.
function stageLighting(group: T.Group) {
  const beams = new Surface()
  const alpha: number[] = []
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const x = side * (0.75 + 1.5 * i)
      const color = i % 2 ? '#f98a60' : '#9673ff'
      const source = V(x, 8.3, -15.5)
      const pool = V(x * 1.25, 0.735, -16.3 + (i % 2) * 2.2)
      const rim = (a: number, radius: number) => V(radius * Math.cos(a), 0, radius * Math.sin(a))
      for (let j = 0; j < 16; j++) {
        const a = j * Math.PI / 8, b = (j + 1) * Math.PI / 8
        const p = pool.clone().add(rim(a, 1.12))
        const q = pool.clone().add(rim(b, 1.12))
        beams.quad(source.clone().add(rim(a, 0.12)), source.clone().add(rim(b, 0.12)), q, p, color)
        alpha.push(0.16, 0.16, 0.012, 0.16, 0.012, 0.012)
        beams.quad(pool, p, q, pool, color)
        alpha.push(0.46, 0, 0.46, 0, 0, 0.46)
      }
    }
  }
  const geometry = beams.geometry()
  const rgba = alpha.flatMap((a, i) => [...beams.colors.slice(i * 3, i * 3 + 3), a])
  geometry.setAttribute('color', new T.Float32BufferAttribute(rgba, 4))
  group.add(new T.Mesh(geometry, new T.MeshBasicMaterial({
    transparent: true, vertexColors: true, depthWrite: false, side: T.DoubleSide,
    blending: T.AdditiveBlending, forceSinglePass: true,
  })))
}

// Brisbane City Council's Level 3 plan gives the rigging bay spacing.
// The folded fascia and terraced wings are estimated from audience photos.
function pavilion(group: T.Group) {
  const steel = new Surface()
  const brick = new Surface()
  const lights = new Surface()
  const green = '#395e55'
  const charcoal = '#20212a'
  const beam = (a: T.Vector3, b: T.Vector3, size = 0.16) => steel.beam(a, b, size, green)
  const across = (width: number, y: number, z: number, depth: number, height: number, color: string) =>
    steel.beam(V(-width / 2, y, z), V(width / 2, y, z), depth, color, height)

  // Rolled leading edge, with a ribbed underside returning to the flat ceiling.
  const edge = (side: number, t: number) =>
    V(side * 11.7, 11.8 - 1.75 * Math.sin(t), -7.5 - 2.6 * (1 - Math.cos(t)))
  across(23.4, 10.925, -17.55, 14.9, 1.75, '#223632')
  for (let i = 0; i < 18; i++) {
    const a = i * Math.PI / 36
    const b = (i + 1) * Math.PI / 36
    steel.quad(edge(-1, a), edge(1, a), edge(1, b), edge(-1, b), green)
    beam(edge(-1, a), edge(1, a), 0.047)
    for (const side of [-1, 1]) {
      const rear = (t: number) => edge(side, t).setZ(-25)
      steel.quad(edge(side, a), rear(a), rear(b), edge(side, b), green)
      beam(edge(side, a), rear(a), 0.05)
    }
  }
  for (let i = -65; i <= 65; i++) {
    beam(V(i * 0.178, 11.8, -25), V(i * 0.178, 11.8, -7.5), 0.055)
  }
  const mast = (side: number, y: number) => V(side * 4.8, y, -19)
  for (const h of [13, 16.6, 18.3]) beam(mast(-1, h), mast(1, h), 0.11)
  for (let i = -35; i <= 35; i++) {
    beam(V(i * 0.13, 13, -19), V(i * 0.13, 16.6, -19), 0.028)
  }
  for (const side of [-1, 1]) {
    beam(mast(side, 8), mast(side, 18.65), 0.31)
    for (const x of [1, 10.7]) {
      beam(mast(side, 18.3), V(side * x, 11.82, -8), 0.19)
      beam(mast(side, 18.3), V(side * x, 11.82, -24.6), 0.19)
    }
    // Splayed masonry walls with terracotta courses and red service screens.
    const wing = (u: number, h: number) => V(side * (5.7 + u), h, -21 + u * 0.49)
    for (let i = 0; i < 4; i++) {
      const start = [0, 5.7, 9, 12.5][i]
      const end = [5.7, 9, 12.5, 15][i]
      const height = [9, 6.3, 3.3, 2.7][i]
      const a = wing(start, 0), b = wing(end, 0)
      const c = b.clone().setZ(-25), d = a.clone().setZ(-25)
      for (const [p, q] of [[a,b], [b,c], [c,d], [d,a]]) {
        brick.quad(p, q, q.clone().setY(height), p.clone().setY(height), '#965e4c')
      }
      const [e, f, g, h] = [a, b, c, d].map(p => p.clone().setY(height))
      steel.quad(e, f, g, h, '#554544')
      for (let h = 1.55; h <= height + 0.1; h += 1.5) {
        steel.beam(wing(start, h), wing(end, h), 0.13, '#c66940', 0.29)
      }
      if (i > 0) {
        for (let u = end - 1.6; u < end; u += 0.1) {
          steel.beam(wing(u, 0), wing(u, height), 0.12, '#83243a')
        }
        for (let h = height; h < height + 1; h += 0.2) {
          steel.beam(wing(start, h), wing(end, h), 0.052, '#7d3039')
        }
      }
    }
    for (let x = 6; x < 11.6; x += 1.4) {
      beam(V(side * x, 8.95, -19), V(side * (x - 0.7), 10.1, -19))
      beam(V(side * (x - 0.7), 10.1, -19), V(side * (x - 1.4), 8.95, -19))
    }
  }
  across(11.5, 4.5, -23, 4, 9, '#392d33')
  across(11.5, 4.1, -20.95, 0.18, 8.2, '#100f1a')
  // Rear loading bay and gallery on the river side.
  for (const y of [1.6, 3.1, 4.6, 6.1, 7.6, 9]) across(22.8, y, -25.04, 0.1, 0.22, '#ad573b')
  across(6.2, 2.25, -25.15, 0.16, 4.5, '#3f4243')
  for (let i = 0; i < 23; i++) across(6.2, i * 0.19, -25.25, 0.055, 0.04, '#676866')
  across(20, 6.3, -25.7, 1.6, 0.24, '#615758')
  across(20, 7.45, -26.47, 0.065, 0.07, '#46474c')
  for (let x = -10; x <= 10; x += 0.5) steel.beam(V(x, 6.3, -26.47), V(x, 7.45, -26.47), 0.04, charcoal)
  for (let i = 0; i < 3; i++) across(17 - i * 0.42, 0.12 + i * 0.24, -16.6 - i * 0.16, 9.6 - i * 0.32, 0.24, i === 2 ? '#38343a' : '#211e26')

  const masonry = brick.mesh(group)
  const map = texture(512, 512, ctx => {
    ctx.fillStyle = '#948783'
    ctx.fillRect(0, 0, 512, 512)
    const rand = random(12)
    for (let y = 0; y < 32; y++) {
      for (let x = -1; x < 8; x++) {
        ctx.fillStyle = `hsl(17 18% ${55 + rand() * 30}%)`
        ctx.fillRect(x * 64 + (y % 2) * 32, y * 16, 62, 14)
      }
    }
  })
  map.wrapS = map.wrapT = T.RepeatWrapping
  const pos = masonry.geometry.getAttribute('position')
  const uv = []
  for (let i = 0; i < pos.count; i++) uv.push((Math.abs(pos.getX(i)) + pos.getZ(i)) / 4, pos.getY(i) / 3)
  masonry.geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  masonry.material.map = map

  // Flown speaker arrays, lighting truss and concert backdrop.
  stageLighting(group)
  across(16, 8.85, -15.5, 0.27, 0.17, '#383640')
  for (let x = -5.25; x <= 5.25; x += 1.5) {
    steel.beam(V(x, 8.85, -15.5), V(x, 8.36, -15.5), 0.34, charcoal)
    lights.beam(V(x, 8.36, -15.5), V(x, 8.29, -15.5), 0.29, '#ffe6b9')
  }
  for (const h of [8.8, 9.25]) across(19, h, -11, 0.08, 0.08, '#868887')
  for (let i = 0; i < 38; i++) {
    const x = i * 0.5 - 9.5
    steel.beam(V(x, 8.8, -11), V(x + 0.5, 9.25, -11), 0.055, '#919896')
    if (i % 3 === 0) {
      steel.beam(V(x, 8.8, -11), V(x, 8.35, -11), 0.32, charcoal)
      lights.beam(V(x, 8.36, -10.82), V(x, 8.5, -10.82), 0.2, i % 2 ? '#ffdda5' : '#c6baff')
    }
  }
  for (const side of [-1, 1]) {
    const x = side * 8.45
    beam(V(x, 10.1, -11), V(x, 8.6, -11))
    for (let i = 0; i < 12; i++) {
      const z = -11 + Math.max(0, i - 6) ** 2 * 0.023
      steel.beam(V(x - 0.57, 8.55 - i * 0.36, z), V(x + 0.57, 8.55 - i * 0.36, z), 0.78, '#121420', 0.33)
    }
    for (let i = 0; i < 3; i++) {
      const x = side * (5.5 + i * 0.85)
      lights.beam(V(x, 1, -17), V(x, 6.6 - i * 0.7, -17), 0.09, '#ff957c')
      steel.beam(V(x - 0.52, 0.94, -13), V(x + 0.52, 0.94, -13), 0.66, charcoal, 0.44)
    }
  }
  const screen = texture(1024, 512, ctx => {
    const sky = ctx.createLinearGradient(0, 0, 0, 512)
    sky.addColorStop(0, '#211552')
    sky.addColorStop(0.64, '#a54bb6')
    sky.addColorStop(1, '#ff8761')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, 1024, 512)
    const rand = random(213)
    ctx.fillStyle = '#fff9dcaa'
    for (let i = 0; i < 460; i++) {
      const size = 0.4 + rand() * 1.6
      ctx.fillRect(rand() * 1024, rand() * 280, size, size)
    }
    const halo = ctx.createRadialGradient(512, 260, 150, 512, 260, 330)
    halo.addColorStop(0, '#ff9e68cd')
    halo.addColorStop(1, '#ffa68700')
    ctx.fillStyle = halo
    ctx.fillRect(0, 0, 1024, 512)
    ctx.fillStyle = '#ffd893'
    ctx.beginPath()
    ctx.arc(512, 259, 160, 0, Math.PI * 2)
    ctx.fill()
    for (let layer = 0; layer < 5; layer++) {
      ctx.fillStyle = ['#d56593','#bb4588','#7c337d','#442363','#21183e'][layer]
      for (let x = 0; x < 1024; x++) {
        ctx.fillRect(x, 295 + layer * 45 + 42 * Math.sin(x / 141 + layer) + 15 * Math.sin(x / 58 - layer), 1, 512)
      }
    }
  })
  const led = new T.Mesh(new T.PlaneGeometry(10, 5), new T.MeshBasicMaterial({ map: screen }))
  led.position.set(0, 4.25, -20.7)
  group.add(led)
  // Backline and microphones provide a human scale in the seat preview.
  across(4.4, 0.92, -18, 2.7, 0.4, charcoal)
  const kit = instances(group, new T.CylinderGeometry(1, 1, 1, 24), 17)
  kit.castShadow = true
  const part = new T.Object3D()
  const drum = (x: number, y: number, radius: number, depth: number, color: string, kick = false) => {
    part.position.set(x, y, -17.6)
    part.rotation.x = kick ? Math.PI / 2 : 0
    part.scale.set(radius, depth, radius)
    part.updateMatrix()
    kit.setMatrixAt(kit.count, part.matrix)
    kit.setColorAt(kit.count++, new T.Color(color))
    if (depth < 0.1) return
    for (const side of [-1, 1]) {
      part.position.set(x, y + (kick ? 0 : side * depth / 2), -17.6 + (kick ? side * depth / 2 : 0))
      part.scale.set(radius + 0.018, 0.03, radius + 0.018)
      part.updateMatrix()
      kit.setMatrixAt(kit.count, part.matrix)
      kit.setColorAt(kit.count++, new T.Color(kick ? '#34313d' : '#ddd4c7'))
    }
  }
  drum(0, 1.55, 0.43, 0.6, '#191923', true)
  for (const side of [-1, 1]) {
    drum(side * 0.29, 2.02, 0.24, 0.3, '#b34934')
    drum(side * 0.73, 1.62, 0.29, 0.42, '#a64932')
    const x = side * 1.05
    steel.beam(V(x, 1.1, -17.6), V(x, 2.38, -17.6), 0.03, '#bfc6c8')
    drum(x, 2.36, 0.36, 0.035, '#e4ac51')
    steel.beam(V(side * 3, 1.26, -18), V(side * 4.5, 1.26, -18), 0.9, '#161722', 1.08)
  }
  for (const x of [-4, 0, 4]) {
    steel.beam(V(x, 0.72, -14), V(x, 2.26, -14), 0.045, charcoal)
    steel.beam(V(x - 0.15, 2.24, -14), V(x + 0.17, 2.33, -14), 0.076, '#12131c')
    steel.beam(V(x - 0.45, 0.9, -12.95), V(x + 0.45, 0.9, -12.95), 0.56, charcoal, 0.36)
  }
  steel.mesh(group)
  lights.mesh(group, false, false)
}


function blockOutline(section: { id: string; width: number; rows: number }, group: T.Group, pose: typeof riverPose) {
  const boundary = new Surface()
  const bounds = new T.Box3()
  const point = (row: number, seat: number) => {
    const { point } = pose({ stand: section.id, row, seat })
    point.y += 0.08
    bounds.expandByPoint(point)
    return point
  }
  const front = 0.5, back = section.rows + 0.5
  for (const row of [front, back]) {
    for (let i = 0; i <= section.width; i++) {
      boundary.beam(point(row, i), point(row, i + 1), 0.125, '#fff', 0.05)
    }
  }
  for (const seat of [0, section.width + 1]) {
    boundary.beam(point(front, seat), point(back, seat), 0.105, '#fff', 0.045)
  }
  bounds.max.y += 0.7
  const outline = boundary.mesh(group, false, false)
  outline.visible = false
  return { outline, bounds }
}

export function buildSeatedVenue(night: boolean, horizon: string, arena: boolean) {
  const group = new T.Group()
  const pose = arena ? arenaPose : riverPose
  const sections = arena ? arenaSections : riverSections
  const interior = arena ? arenaHall(group) : null
  if (!arena) {
    gardens(group, night, horizon)
    pavilion(group)
  }
  if (!arena && night) {
    for (const side of [-1, 1]) {
      const light = new T.SpotLight(side < 0 ? '#ffcdb4' : '#c2b7ff', 250, 26, 0.7, 0.72)
      light.position.set(side * 7, 8.4, -10.8)
      light.target.position.set(side * 3, 1, -17)
      group.add(light, light.target)
    }
  }
  const venue = arena ? venues.gccec : venues.riverstage
  const seatCount = arena ? arenaSections.flatMap(s => s.widths).reduce((n, w) => n + w, 0) : riverSeatCount
  const chairs = instances(group, arena ? arenaChair() : chairGeometry(), seatCount, true)
  chairs.castShadow = true
  const seats: Seat[] = []
  const blocks = new Map<string, ReturnType<typeof blockOutline>>()
  const runs: { bounds: T.Box3; start: number; end: number }[] = []
  for (const section of sections) {
    blocks.set(section.id, arena ? arenaOutline(section.id,group) : blockOutline(section, group, pose))
    for (let row = 1; row <= section.rows; row++) {
      const bounds = new T.Box3()
      const start = seats.length
      for (const seat of rowSeats(venue, section.id, row)) {
        const { point, yaw } = pose(seat)
        seats.push(seat)
        add(chairs, point, yaw, '#fff')
        bounds.expandByPoint(point)
      }
      bounds.expandByScalar(0.36)
      bounds.max.y += arena ? 0.5 : 0.4
      runs.push({ bounds, start, end: seats.length })
    }
  }

  // Reject entire rows before testing the actual chair surfaces. Both meshes
  // share geometry and material, and their transforms are in venue coordinates.
  const chair = new T.Mesh(chairs.geometry, chairs.material)
  const hits: T.Intersection[] = []
  function pick(ray: T.Raycaster) {
    let closest: Seat | null = null
    let distance = Infinity
    for (const { bounds, start, end } of runs) {
      if (!ray.ray.intersectsBox(bounds)) continue
      for (let i = start; i < end; i++) {
        chairs.getMatrixAt(i, chair.matrixWorld)
        chair.raycast(ray, hits)
        for (const hit of hits) {
          if (hit.distance < distance) {
            closest = seats[i]
            distance = hit.distance
          }
        }
        hits.length = 0
      }
    }
    return closest
  }
  let fans: T.Group | undefined
  let musicians: T.Group | undefined
  function showPeople(crowd: boolean, performers: boolean, event: SeaterEvent) {
    if (crowd && !fans) {
      fans = audience(seats, event, pose)
      group.add(fans)
    }
    if (performers && !musicians) {
      musicians = arena ? graduates() : band()
      group.add(musicians)
    }
    if (fans) fans.visible = crowd
    if (musicians) musicians.visible = performers
  }
  return { group, chairs, seats, blocks, pick, showPeople, pose, interior }
}
