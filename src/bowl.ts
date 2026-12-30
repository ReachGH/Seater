import * as T from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { add, instances, random, Surface, texture, V, type P } from './geometry'
import {
  bowl,
  count,
  position,
  rows,
  rowCount,
  span,
  stands,
  TAU,
  upperStart,
  tunnelSections,
  tunnelHalfWidth,
  type Selection,
  type State,
} from './seats'
import { isSold } from './ticketing'
import { selectedChairColor } from './chairs'

// The upper deck stops short of the two ends. All of its detailing
// follows the same arc limits as the selectable seats.
function arcs(tier: number, draw: (a: number, b: number, n: number) => void) {
  if (tier === 0) {
    // Cut out the four access passages rather than covering selectable chairs.
    tunnelSections.forEach((section, i) => {
      const start = section * span + tunnelHalfWidth
      const end = (tunnelSections[i + 1] ?? tunnelSections[0] + 16) * span - tunnelHalfWidth
      draw(start, end, Math.round(((end - start) * 192) / TAU))
    })
    return
  }
  if (tier === 1) return draw(0, TAU, 192)
  for (const offset of [0, Math.PI]) draw(offset + upperStart, offset + Math.PI - upperStart, 60)
}

type Spectator = { target: SeatTarget; shirt: string; skin: string; scale: number }
type SeatTarget = {
  baseColor: string
  center: P
  point: P
  yaw: number
  selection: Selection
  batch: T.InstancedMesh
  index: number
  detail: number
  person: number
}

// Each run stays within one row and one stand, so its bounds are tight
// enough for both picking and finding chairs near the viewer.
type SeatRun = { seats: SeatTarget[]; box: T.Box3 }
function seatPicker(blocks: SeatRun[], chair: T.Mesh, simplified: T.Mesh, concrete: T.Mesh) {
  const tolerance = 0.59
  const caster = new T.Raycaster()
  const hits: T.Intersection[] = []
  return (pointer: T.Vector2, camera: T.Camera, shell: T.Mesh, view: State['view']) => {
    const free = view === 'free'
    caster.setFromCamera(pointer, camera)
    caster.far = Infinity
    let nearest = Infinity
    let closest: SeatTarget | undefined
    let best = tolerance ** 2
    for (const block of blocks) {
      if (!caster.ray.intersectsBox(block.box)) continue
      for (const target of block.seats) {
        const distance = caster.ray.distanceSqToPoint(target.center)
        if (view !== 'overview' && distance < 0.7 ** 2) {
          const range = caster.ray.origin.distanceToSquared(target.center)
          if (!free && range < 0.4) continue
          // Near the camera a cushion or back spans many pixels. Test the
          // actual shape, including its sides, before using distant centers.
          if (free || target.detail >= 0) {
            const mesh = target.detail >= 0 ? chair : simplified
            hits.length = 0
            mesh.matrixWorld.makeRotationY(target.yaw).setPosition(target.point)
            mesh.raycast(caster, hits)
            for (const hit of hits) {
              if (hit.distance >= nearest) continue
              nearest = hit.distance
              closest = target
            }
            continue
          }
        }
        if (!free && nearest === Infinity && distance < best) {
          best = distance
          closest = target
        }
      }
    }
    if (!closest) return
    caster.far = free ? nearest : Math.min(nearest, caster.ray.origin.distanceTo(closest.center))
    if (caster.intersectObject(shell, false).length) return
    if (free && caster.intersectObject(concrete, false).length) return
    return closest
  }
}

function chairModel() {
  // Local +Z points toward the back of the chair.
  const panels = [
    {
      width: 0.444,
      length: 0.432,
      corner: 0.042,
      depth: 0.064,
      angle: -Math.PI / 2,
      origin: V(0, 0.36, -0.022),
    },
    {
      width: 0.444,
      length: 0.444,
      corner: 0.046,
      depth: 0.054,
      angle: Math.atan(0.2),
      origin: V(0, 0.628, 0.225),
    },
  ]
  // The top of the backrest and the front lip of the cushion are the two
  // possible upper edges in a seated view. Keep them tied to the moulds.
  const labelEdges = panels.map(({ length, depth, angle, origin }) =>
    V(0, length / 2, depth / 2)
      .applyAxisAngle(V(1, 0, 0), angle)
      .add(origin),
  )
  const shells = panels.map(({ width, length, corner, depth, angle, origin }) => {
    // A clipped octagon retains the silhouette without bevel rings.
    const x = width / 2,
      y = length / 2
    const shape = new T.Shape(
      [
        [-x + corner, -y],
        [x - corner, -y],
        [x, -y + corner],
        [x, y - corner],
        [x - corner, y],
        [-x + corner, y],
        [-x, y - corner],
        [-x, -y + corner],
      ].map(([u, v]) => new T.Vector2(u, v)),
    )
    const shell = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false })
    // Bake a little shading into the hinge end of each panel.
    const vertices = shell.getAttribute('position')
    const colors = new Float32Array(vertices.count * 3)
    for (let i = 0; i < vertices.count; i++) {
      colors.fill(0.88 + (0.64 * vertices.getY(i)) / length, i * 3, i * 3 + 3)
    }
    shell.rotateX(angle).translate(origin.x, origin.y, origin.z)
    shell.deleteAttribute('uv')
    shell.setAttribute('color', new T.BufferAttribute(colors, 3))

    return shell
  })

  const supports = new Surface()
  for (const x of [-0.143, 0.143]) {
    supports.beam(V(x, 0, 0.064), V(x, 0.367, 0.112), 0.056, '#84909d')
  }
  const parts = [...shells, supports.geometry()]
  const combined = mergeGeometries(parts)
  const geometry = mergeVertices(combined)
  combined.dispose()
  for (const part of parts) part.dispose()
  const glowStrength = 0.2
  const halo = new T.Mesh(
    geometry,
    new T.MeshPhongMaterial({
      color: '#ffdb22',
      emissive: '#ffc900',
      emissiveIntensity: glowStrength,
      specular: '#fff3ad',
      shininess: 18,
      toneMapped: false,
    }),
  )
  // Soft light spill just around this chair. Normal depth testing keeps it
  // behind railings and the roof, with no full-screen bloom pass.
  const map = texture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, '#ffef51')
    g.addColorStop(0.4, '#ffe21ba8')
    g.addColorStop(0.68, '#ffdf0036')
    g.addColorStop(1, '#ffd60000')
    c.fillStyle = g
    c.fillRect(0, 0, 128, 128)
  })
  const light = new T.SpriteMaterial({
    map,
    transparent: true,
    opacity: 0.69 * glowStrength,
    depthWrite: false,
  })
  for (const [y, z] of [
    [0.63, 0.25],
    [0.39, -0.04],
    [0.21, 0.09],
  ]) {
    const spill = new T.Sprite(light)
    spill.position.set(0, y, z)
    spill.scale.setScalar(y < 0.3 ? 0.73 : 0.95)
    halo.add(spill)
  }
  halo.visible = false
  return { geometry, halo, labelEdges }
}

function aisleStairs(concrete: Surface, lower: (typeof rows)[number], upper: (typeof rows)[number]) {
  const start = lower.d - lower.run / 2
  const end = upper.d - upper.run / 2
  const rise = upper.h - lower.h
  const steps = Math.ceil(rise / 0.2)
  const tread = (end - start) / steps
  const stepHeight = rise / steps

  for (let aisle = 0; aisle < stands.length * 2; aisle++) {
    const angle = (aisle * span) / 2
    if (lower.tier === 0 && tunnelSections.includes(aisle / 2)) continue
    if (upper.tier === 2 && Math.abs(Math.sin(angle)) < Math.sin(upperStart) - 1e-6) continue
    const metresPerRadian = bowl(angle + 0.001, lower.d, 0).distanceTo(bowl(angle, lower.d, 0)) * 1000
    const halfWidth = (aisle % 2 ? 0.83 : 0.36) / metresPerRadian
    const left = angle - halfWidth
    const right = angle + halfWidth
    for (let step = 0; step < steps; step++) {
      const depth = start + step * tread
      const height = lower.h + step * stepHeight
      const nextDepth = start + (step + 1) * tread
      concrete.quad(
        bowl(left, depth, height + 0.008),
        bowl(right, depth, height + 0.008),
        bowl(right, nextDepth, height + 0.008),
        bowl(left, nextDepth, height + 0.008),
        lower.tier === 2 ? '#c61f38' : lower.tier === 1 ? '#1195c5' : '#a8b0b9',
      )
      if (step > 0) {
        concrete.quad(
          bowl(left, depth, height - stepHeight),
          bowl(right, depth, height - stepHeight),
          bowl(right, depth, height),
          bowl(left, depth, height),
          lower.tier === 2 ? '#af1f32' : '#626d7c',
        )
        for (const edge of [left, right]) {
          concrete.quad(
            bowl(edge, depth, lower.h),
            bowl(edge, nextDepth, lower.h),
            bowl(edge, nextDepth, height),
            bowl(edge, depth, height),
            '#737d89',
          )
        }
      }
      concrete.quad(
        bowl(left, depth, height + 0.012),
        bowl(right, depth, height + 0.012),
        bowl(right, depth + 0.036, height + 0.012),
        bowl(left, depth + 0.036, height + 0.012),
        '#d5dbe0',
      )
    }
  }
}

export function seating(group: T.Group, night: boolean, unavailableSeat = isSold, solidSeats = false) {
  const concrete = new Surface()
  const randomSeat = random(370)
  const { geometry, halo, labelEdges } = chairModel()
  const material = new T.MeshPhongMaterial({
    vertexColors: true,
    shininess: 26,
    specular: '#363d47',
  })
  // Far chairs share just a pan and backrest. Batching by stand gives
  // Three.js bounds to reject before it submits the instance arrays.
  const panels = new Surface()
  const mountHeight = 0.36
  const leftHinge = V(-0.22, mountHeight, 0.2)
  const rightHinge = V(0.22, mountHeight, 0.2)
  panels.quad(leftHinge, rightHinge, V(0.22, 0.85, 0.29), V(-0.22, 0.85, 0.29), '#ffffff')
  panels.quad(leftHinge, rightHinge, V(0.22, 0.4, -0.24), V(-0.22, 0.4, -0.24), '#ffffff')
  const profile = new T.Shape()
  profile.moveTo(-0.24, 0.34)
  profile.lineTo(0.21, 0.34)
  profile.lineTo(0.30, 0.85)
  profile.lineTo(0.23, 0.86)
  profile.lineTo(0.13, 0.43)
  profile.lineTo(-0.24, 0.43)
  profile.closePath()
  const distant = mergeVertices(solidSeats
    ? new T.ExtrudeGeometry(profile, { depth: 0.44, bevelEnabled: false })
        .rotateY(-Math.PI / 2).translate(0.22, 0, 0).deleteAttribute('uv')
    : panels.geometry())
  const chairMatrix = new T.Matrix4()
  const paletteColors = new Map<string, T.Color>()
  const batches = new Map<string, T.InstancedMesh>()
  for (const stand of stands) {
    let capacity = 0
    for (let row = 1; row <= rowCount(stand); row++) capacity += count(stand, row)
    const batch = instances(group, distant, capacity)
    batch.boundingBox = new T.Box3()
    batches.set(stand, batch)
  }

  const detailRadius = 7.5
  const detailed = new T.InstancedMesh(geometry, material, 768)
  detailed.count = 0
  detailed.receiveShadow = true
  detailed.instanceMatrix.setUsage(T.DynamicDrawUsage)
  group.add(detailed, halo)

  const runs: SeatRun[] = []
  const targets: SeatTarget[] = []
  const offsets = rows.map(() => new Map<string, number>())
  const people: Spectator[] = []
  const unavailable = '#667583'
  const lower = ['#008cd9', '#11a4ec', '#0e96de', '#068ada', '#c5ecff']
  const middle = ['#239ed8', '#7dcff1', '#1686ce', '#cdecff', '#f3f6fa']
  const upper = ['#40acd9', '#f3f7fa', '#d93851', '#0077c0', '#dbe9f3', '#169cc6', '#27a0ce']
  const shirts = [
    '#fefafa',
    '#d92e48',
    '#1745ab',
    '#e8bc41',
    '#923541',
    '#eef5ff',
    '#3c71c3',
    '#327673',
    '#30324d',
    '#d8e8fa',
    '#8cb3f3',
  ]
  const rails = new Surface()
  const upAxis = V(0, 1, 0)
  const railHeight = V(0, mountHeight, 0)
  rows.forEach(({ h, d, run, index, tier }, j) => {
    const front = d - run / 2
    const previous = j ? rows[j - 1].h : -0.6
    arcs(tier, (a, b, n) => {
      const band = (r: number, y: number, r2: number, y2: number, color: string) =>
        concrete.strip(
          n,
          (t) => bowl(t, r, y),
          (t) => bowl(t, r2, y2),
          color,
          a,
          b,
        )
      band(front, h, d + run / 2, h, '#b3bdc6')
      band(front, previous, front, h, '#718394')
      if (index === 0) {
        const face = front - (tier === 0 ? 1.25 : 1.55)
        band(face, h, front, h, '#bec9d3')
        band(face, h - (tier === 0 ? 2.3 : 1.05), face, h, '#dee6e9')
        if (tier > 0) {
          band(face, h - 1.05, front, h - 1.05, '#4f6170')
          band(front - 0.06, previous, front - 0.06, h - 1.04, night ? '#101a32' : '#274352')
        }
        for (const y of [0.16, 0.46, 0.76]) {
          rails.strip(
            n,
            (t) => bowl(t, face, h + y),
            (t) => bowl(t, face, h + y + 0.045),
            '#5b7387',
            a,
            b,
          )
        }
        for (let k = 0; k <= n; k++) {
          const t = a + ((b - a) * k) / n
          rails.beam(bowl(t, face, h), bowl(t, face, h + 0.8), 0.065, '#596b76')
          if (tier > 0)
            rails.beam(
              bowl(t, front - 0.13, previous),
              bowl(t, front - 0.13, h - 1),
              k % 4 === 0 ? 0.48 : 0.095,
              '#acbbc2',
            )
        }
      }
      if (tier === 2) {
        for (const t of [a, b]) {
          concrete.quad(
            bowl(t, front, h + 0.4),
            bowl(t, d + run / 2, h + 0.4),
            bowl(t, d + run / 2, 16),
            bowl(t, front, 16),
            '#bec9d1',
          )
        }
      }
    })
    if (rows[j + 1]) aisleStairs(concrete, rows[j], rows[j + 1])
    for (const stand of stands) {
      if (j >= rowCount(stand)) continue
      const batch = batches.get(stand)!
      const start = targets.length
      offsets[j].set(stand, start)
      const n = count(stand, j + 1)
      for (let seat = 1; seat <= n; seat++) {
        const selection = { stand, row: j + 1, seat }
        const { point, yaw } = position(selection)
        const w = randomSeat()
        const palette = tier === 0 ? lower : tier === 1 ? middle : upper
        const shade = tier === 0 ? (w > 0.96 ? 4 : Math.floor(w * 4)) : Math.floor(w * palette.length)
        const sold = unavailableSeat(selection)
        const baseColor = sold ? unavailable : palette[shade]
        const target = {
          baseColor,
          selection,
          point,
          yaw,
          center: V(point.x, point.y + 0.62, point.z),
          batch,
          index: batch.count,
          detail: -1,
          person: -1,
        }
        targets.push(target)
        let tint = paletteColors.get(baseColor)
        if (!tint) {
          tint = new T.Color(baseColor)
          paletteColors.set(baseColor, tint)
        }
        batch.setMatrixAt(batch.count, chairMatrix.makeRotationY(yaw).setPosition(point))
        batch.setColorAt(batch.count++, tint)
        batch.boundingBox!.expandByPoint(point)
        if (solidSeats ? sold : randomSeat() < 0.81)
          people.push({
            target,
            scale: 0.91 + randomSeat() * 0.15,
            shirt: shirts[Math.floor(randomSeat() * shirts.length)],
            skin: ['#9f6447', '#e9ae7c', '#af7457', '#ce8b65'][Math.floor(randomSeat() * 4)],
          })
      }
      // One mounting rail per short run replaces a support panel on every
      // distant chair. Split at the aisle so the steps stay clear.
      const railPoint = (seat: SeatTarget, offset: number) =>
        V(offset, 0, 0.14).applyAxisAngle(upAxis, seat.yaw).add(seat.point)
      let i = start
      while (i < targets.length) {
        let end = i + 1
        while (
          end < targets.length &&
          end - i < 16 &&
          targets[end - 1].point.distanceToSquared(targets[end].point) < 1
        )
          end++
        const seats = targets.slice(i, end)
        const box = new T.Box3().setFromPoints(seats.map((s) => s.center)).expandByScalar(0.7)
        runs.push({ seats, box })
        const left = railPoint(seats[0], -0.25)
        const right = railPoint(seats.at(-1)!, 0.25)
        rails.quad(left, right, right.clone().add(railHeight), left.clone().add(railHeight), '#40536a')
        i = end
      }
    }
  })
  // Pad by the largest chair extent instead of transforming every instance
  // a second time to compute culling bounds.
  for (const batch of batches.values()) {
    batch.boundingSphere = batch.boundingBox!.expandByScalar(1).getBoundingSphere(new T.Sphere())
  }
  // The end promenades sit immediately below the scoreboards.
  const last = rows.at(-1)!
  arcs(2, (a, b, n) => {
    concrete.strip(
      n,
      (t) => bowl(t, 44, last.h),
      (t) => bowl(t, 44, last.h + 2.4),
      '#8b9ca6',
      a,
      b,
    )
  })
  for (const a of [0, TAU / 2]) {
    const level = rows[rowCount('a1') - 1].h
    concrete.strip(
      36,
      (t) => bowl(t, 26.8, level),
      (t) => bowl(t, 30, level),
      '#b9c5ce',
      a - upperStart,
      a + upperStart,
    )
    concrete.strip(
      36,
      (t) => bowl(t, 30, level),
      (t) => bowl(t, 30, 5),
      '#a4b5c0',
      a - upperStart,
      a + upperStart,
    )
  }
  for (const i of tunnelSections) {
    const a = i * span - tunnelHalfWidth,
      b = i * span + tunnelHalfWidth
    const level = rows[rows.findIndex((r) => r.tier === 1)].h - 0.9
    for (const t of [a, b]) {
      concrete.quad(bowl(t, -1.25, 0), bowl(t, 19, 0), bowl(t, 19, level), bowl(t, -1.25, 1.78), '#8896a2')
      rails.beam(bowl(t, -1.25, 1.8), bowl(t, 19, level), 0.21, '#e4e9ea')
      rails.beam(bowl(t, -1.25, 2.45), bowl(t, 19, level + 0.65), 0.085, '#657785')
    }
    concrete.quad(bowl(a, -1.25, 0.04), bowl(b, -1.25, 0.04), bowl(b, 19, 0.04), bowl(a, 19, 0.04), '#607488')
    concrete.quad(bowl(a, 11, 0), bowl(b, 11, 0), bowl(b, 11, 5), bowl(a, 11, 5), '#162538')
    rails.beam(bowl(a, 11, 5), bowl(b, 11, 5), 0.6, '#bbc5d0', 0.54)
  }
  const railings = rails.mesh(group, false)
  const terraces = concrete.mesh(group, false)
  const crowdGroup = new T.Group()
  let spectatorsModel: ReturnType<typeof spectators> | undefined
  const crowd = {
    group: crowdGroup,
    arrange(eye: P | null, booking: boolean) {
      if (!spectatorsModel) {
        spectatorsModel = spectators(people)
        crowdGroup.add(spectatorsModel.group)
      }
      spectatorsModel.arrange(eye, booking)
    },
  }
  const hidden: { mesh: T.InstancedMesh; index: number; matrix: T.Matrix4 }[] = []
  const zero = new T.Matrix4().makeScale(0, 0, 0)
  function update(mesh: T.InstancedMesh, index: number, matrix: T.Matrix4) {
    mesh.setMatrixAt(index, matrix)
    mesh.instanceMatrix.addUpdateRange(index * 16, 16)
    mesh.instanceMatrix.needsUpdate = true
  }
  function hide(mesh: T.InstancedMesh, index: number) {
    const matrix = new T.Matrix4()
    mesh.getMatrixAt(index, matrix)
    hidden.push({ mesh, index, matrix })
    update(mesh, index, zero)
  }
  function restore() {
    for (const { mesh, index, matrix } of hidden) update(mesh, index, matrix)
    hidden.length = 0
  }
  function getTarget({ stand, row, seat }: Selection) {
    return targets[offsets[row - 1].get(stand)! + seat - 1]
  }
  let focused: SeatTarget | undefined
  function updateHalo() {
    const inOrder = focused !== undefined && tickets.has(focused)
    halo.material.color.set(inOrder ? ticketColor : '#ffdb22')
    halo.material.emissive.set(inOrder ? '#0a6d48' : '#ffc900')
    for (const spill of halo.children) spill.visible = !inOrder
  }
  function highlight(selection: Selection | null, preview = false) {
    restore()
    focused = undefined
    halo.visible = selection !== null
    if (!selection) return
    const target = getTarget(selection)
    if (!preview) focused = target
    updateHalo()
    if (target.detail >= 0) hide(detailed, target.detail)
    else hide(target.batch, target.index)
    if (crowd.group.visible) spectatorsModel?.clearSeat(target, hide)
    halo.position.copy(target.point)
    halo.rotation.y = target.yaw
  }
  const nearby: SeatTarget[] = []
  const matrix = new T.Matrix4()
  const color = new T.Color()
  const ticketColor = selectedChairColor
  const sectionColor = new T.Color('#83e3ff')
  let tickets = new Set<SeatTarget>()
  let sectionSeats = new Set<SeatTarget>()
  function paint(mesh: T.InstancedMesh, index: number, shade: T.Color) {
    mesh.setColorAt(index, shade)
    const buffer = mesh.instanceColor!
    buffer.addUpdateRange(index * buffer.itemSize, buffer.itemSize)
    buffer.needsUpdate = true
  }
  function paintSeat(target: SeatTarget) {
    const shade = tickets.has(target) ? ticketColor : color.set(target.baseColor)
    if (shade !== ticketColor && sectionSeats.has(target) && target.baseColor !== unavailable) {
      shade.lerp(sectionColor, 0.48)
    }
    paint(target.batch, target.index, shade)
    if (target.detail >= 0) paint(detailed, target.detail, shade)
  }
  function repaintChanged(previous: Set<SeatTarget>, next: Set<SeatTarget>) {
    for (const target of previous) if (!next.has(target)) paintSeat(target)
    for (const target of next) if (!previous.has(target)) paintSeat(target)
  }
  function markTickets(seats: Selection[]) {
    const previous = tickets
    tickets = new Set(seats.map(getTarget))
    repaintChanged(previous, tickets)
    updateHalo()
  }
  function markSection(stand: string | undefined, tier: number) {
    const previous = sectionSeats
    sectionSeats = new Set()
    if (stand) {
      rows.forEach((row, index) => {
        const start = offsets[index].get(stand)
        if (row.tier !== tier || start === undefined) return
        const total = count(stand, index + 1)
        for (let seat = 0; seat < total; seat++) sectionSeats.add(targets[start + seat])
      })
    }
    repaintChanged(previous, sectionSeats)
  }
  const neighborhood = new T.Sphere(V(), detailRadius)
  let lastSeat: P | null = null
  detailed.visible = false
  function chairDetail(eye: P | null) {
    restore()
    if (lastSeat === eye) return
    lastSeat = eye
    if (eye) neighborhood.center.copy(eye)
    // Only the boundary of the neighborhood changes on a one-seat move.
    // Recover the original transform from the seat instead of retaining
    // a duplicate buffer of the entire stadium.
    for (const seat of nearby) {
      if (eye && neighborhood.containsPoint(seat.center)) continue
      update(seat.batch, seat.index, matrix.makeRotationY(seat.yaw).setPosition(seat.point))
      seat.detail = -1
    }
    nearby.length = 0
    if (eye) {
      for (const run of runs) {
        if (!run.box.intersectsSphere(neighborhood)) continue
        for (const seat of run.seats) {
          if (!neighborhood.containsPoint(seat.center)) continue
          if (seat.detail < 0) update(seat.batch, seat.index, zero)
          seat.detail = nearby.length
          nearby.push(seat)
          detailed.setMatrixAt(seat.detail, matrix.makeRotationY(seat.yaw).setPosition(seat.point))
          seat.batch.getColorAt(seat.index, color)
          detailed.setColorAt(seat.detail, color)
        }
      }
    }
    detailed.count = nearby.length
    detailed.visible = detailed.count > 0
    if (!detailed.visible) return
    detailed.boundingSphere = neighborhood
    for (const attr of [detailed.instanceMatrix, detailed.instanceColor!]) {
      attr.clearUpdateRanges()
      attr.addUpdateRange(0, detailed.count * attr.itemSize)
      attr.needsUpdate = true
    }
  }
  return {
    crowd,
    terraces,
    railings,
    runs,
    pick: seatPicker(
      runs,
      new T.Mesh(geometry, halo.material),
      new T.Mesh(distant, batches.get(stands[0])!.material),
      terraces,
    ),
    highlight,
    markTickets,
    markSection,
    chairDetail,
    labelEdges,
  }
}

function spectators(people: Spectator[]) {
  const group = new T.Group()
  const body = new Surface()
  body.quad(V(-0.2, 0.51, 0), V(0.2, 0.51, 0), V(0.24, 1.07, 0), V(-0.24, 1.07, 0), '#ffffff')
  body.quad(V(-0.24, 1.07, 0), V(0.24, 1.07, 0), V(0.16, 0.85, -0.27), V(-0.16, 0.85, -0.27), '#ffffff')
  const far = instances(group, body.geometry(), people.length)
  const farHeads = instances(group, new T.TetrahedronGeometry(0.21), people.length)
  // Higher detail only in the immediate sightline around the viewer.
  const shirts = instances(group, new T.CylinderGeometry(0.234, 0.21, 0.55, 9), 1500)
  const arms = instances(group, new T.CylinderGeometry(0.085, 0.079, 0.47, 5), 3000)
  const heads = instances(group, new T.IcosahedronGeometry(0.144, 1), 1500)
  const hair = instances(group, new T.IcosahedronGeometry(0.153, 1), 1500)
  const collar = instances(group, new T.CylinderGeometry(0.16, 0.178, 0.064, 10), 1500)
  const ears = instances(group, new T.IcosahedronGeometry(0.037, 0), 3000)
  const shorts = instances(group, new T.BoxGeometry(0.4, 0.21, 0.45), 1500)
  const parts = [far, farHeads, shirts, arms, heads, hair, shorts, ears, collar]
  const nearby = new Set<SeatTarget>()
  function arrange(selected: P | null, booking = false) {
    nearby.clear()
    for (const m of parts) m.count = 0
    for (const { target, shirt, skin, scale } of people) {
      target.person = -1
      const { point, yaw } = target
      const distance = selected?.distanceToSquared(point) ?? Infinity
      if (!booking && distance < 0.05) continue
      const co = Math.cos(yaw),
        si = Math.sin(yaw)
      const local = (x: number, y: number, z: number) =>
        V(point.x + x * co + z * si, point.y + 0.45 + (y - 0.45) * scale, point.z + z * co - x * si)
      if (distance < 9 * 9) {
        nearby.add(target)
        target.person = shirts.count
        add(shirts, local(0, 0.825, 0.006), yaw, shirt, 0.98, scale, 0.68)
        for (const s of [-1, 1]) add(arms, local(0.238 * s, 0.825, -0.04), yaw, shirt)
        add(collar, local(0, 1.08, 0.02), yaw, scale > 0.98 ? '#e8edf7' : '#191f34', 1, 1, 0.96)
        for (const s of [-1, 1]) add(ears, local(0.134 * s, 1.189, -0.025), yaw, skin, 0.65, 1.22, 0.89)
        add(heads, local(0, 1.205, -0.04), yaw, skin, 0.92, 1.17, 1)
        add(hair, local(0, 1.27, -0.014), yaw, scale > 1 ? '#352b2d' : '#49302a', 0.95, 0.95, 1)
        add(shorts, local(0, 0.55, -0.135), yaw, '#232d4a')
      } else {
        target.person = far.count
        add(far, point, yaw, shirt, 1, scale, 1)
        add(farHeads, local(0, 1.17, 0), yaw, '#65453c')
      }
    }
    for (const m of parts) {
      m.instanceMatrix.clearUpdateRanges()
      m.instanceMatrix.addUpdateRange(0, m.instanceMatrix.array.length)
      m.instanceMatrix.needsUpdate = true
      if (m.instanceColor) m.instanceColor.needsUpdate = true
      m.boundingSphere = null
    }
  }
  function clearSeat(target: SeatTarget, hide: (mesh: T.InstancedMesh, index: number) => void) {
    const i = target.person
    if (i < 0) return
    if (!nearby.has(target)) {
      hide(far, i)
      hide(farHeads, i)
      return
    }
    for (const mesh of [shirts, collar, heads, hair, shorts]) hide(mesh, i)
    for (const mesh of [arms, ears]) {
      hide(mesh, 2 * i)
      hide(mesh, 2 * i + 1)
    }
  }
  return { group, arrange, clearSeat }
}
