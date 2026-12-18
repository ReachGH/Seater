import * as T from 'three'
import { Surface, V, instances, add, random, glow, texture } from './geometry'
import { TAU, bowl } from './seats'

const { sin, cos, PI } = Math
const ellipse = (a: number, x: number, z: number, y: number) => V(x * cos(a), y, z * sin(a))
// Independent tensile membranes. Each spans 278 m between the end masts
// and has a 65 m cantilever at the halfway line.
const panels = 24
function roof(side: number, u: number, r: number) {
  const a = u * PI
  const arch = Math.max(0, sin(a))
  const inner = V(139 * cos(a), 28 + 19 * arch ** 1.35, side * (23 + 47 * arch ** 1.28))
  const rimAngle = 0.24 + (PI - 0.48) * u
  const outer = ellipse(rimAngle, 139, side * 135, 28 + 11 * arch + 3 * sin(2 * a) ** 2)
  // Flare the perimeter over the corner blocks to keep the tilted
  // louvre screens and soffit outside the last row.
  outer.x += 12 * arch * cos(a)
  const p = inner.lerp(outer, r)
  const fold = Math.abs(sin(PI * u * panels))
  p.y += (1.3 + 1.42 * fold) * sin(PI * r) * (0.3 + 0.7 * arch)
  return p
}

function scoreboard(group: T.Group, sign: number, night: boolean) {
  const map = texture(768, 432, (c) => {
    const sky = c.createLinearGradient(0, 0, 768, 432)
    sky.addColorStop(0, '#092b59')
    sky.addColorStop(0.56, '#1558a1')
    sky.addColorStop(1, '#08244b')
    c.fillStyle = sky
    c.fillRect(0, 0, 768, 432)
    c.textAlign = 'center'
    c.fillStyle = '#fff'
    c.font = 'bold 37px Arial'
    c.fillText('MORODOK TECHO', 384, 78)
    c.font = 'bold 152px Arial'
    c.fillText('0  –  0', 384, 262)
    c.font = 'bold 35px Arial'
    c.fillText('HOME', 119, 357)
    c.fillText('AWAY', 649, 357)
    c.fillStyle = '#f34754'
    c.fillRect(45, 291, 148, 9)
    c.fillStyle = '#59c9ff'
    c.fillRect(575, 291, 148, 9)
  })
  const display = new T.Mesh(
    new T.PlaneGeometry(17.6, 9.9),
    new T.MeshBasicMaterial({ map, color: night ? '#ffffff' : '#cfdeea' }),
  )
  display.position.set(127.8 * sign, 23.9, 0)
  display.rotation.y = (-sign * PI) / 2
  group.add(display)
}

export function architecture(group: T.Group, night: boolean) {
  const frame = new Surface(),
    skin = new Surface(),
    lamps = new Surface()
  const rand = random(23)
  const light = new T.SpriteMaterial({
    map: glow(),
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
  })
  const pool = new T.SpriteMaterial({
    map: light.map,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    color: '#ffb338',
    opacity: 0.38,
  })
  for (const side of [-1, 1]) {
    const edge = (u: number, r = 0) => roof(side, u, r)
    const rail = (u: number) => edge(u).add(V(0, -1.75, 0))
    const resolution = panels * 4
    for (let i = 0; i < resolution; i++) {
      const a = i / resolution,
        b = (i + 1) / resolution
      for (let j = 0; j < 8; j++) {
        const t = j / 8,
          u = (j + 1) / 8
        skin.quad(edge(a, t), edge(b, t), edge(b, u), edge(a, u), '#f9f9f6', [0.95, 1, 0.99, 0.92][i % 4])
        if (i % 4 === 0) {
          frame.beam(edge(a, t), edge(a, u), 0.27, '#d8dce0', 0.38)
          const under = (r: number) => edge(a, r).add(V(0, -1.4 - 0.65 * sin(r * PI), 0))
          frame.beam(under(t), under(u), 0.22, '#394b5a')
          frame.beam(under(t), edge(a, u), 0.105, '#627380')
        }
      }
      frame.beam(edge(a, 1), edge(b, 1), 0.84, '#e6e7e4', 1.1)
      frame.beam(edge(a), edge(b), 0.44, '#364854', 0.63)
      frame.beam(rail(a), rail(b), 0.68, '#34404d', 0.35)
      frame.beam(rail(a), edge(b), 0.135, '#536574')
      frame.beam(rail(b), edge(a), 0.135, '#536574')
      // Cable web across the underside of each sail.
      if (i % 4 === 2) {
        const tie = edge(a, 0.58).add(V(0, -1.8, 0))
        for (const delta of [-2, 2]) {
          frame.beam(rail(a + delta / resolution), tie, 0.083, '#495764')
          frame.beam(tie, edge(a + delta / resolution, 1), 0.09, '#526677')
        }
      }
      if (i % 2 === 1 && i > 6 && i < resolution - 6) {
        const p = rail(a).add(V(0, -0.55, -side * 0.45))
        const v = rail(b).sub(rail(a)).normalize()
        frame.beam(
          p.clone().addScaledVector(v, -2.75),
          p.clone().addScaledVector(v, 2.75),
          0.86,
          '#263647',
          1.05,
        )
        for (let k = -4; k <= 4; k++) {
          const q = p
            .clone()
            .addScaledVector(v, k * 0.57)
            .add(V(0, -0.28, -side * 0.52))
          lamps.beam(
            q.clone().addScaledVector(v, -0.235),
            q.clone().addScaledVector(v, 0.235),
            0.38,
            night ? '#ffffff' : '#c3d1d8',
            0.78,
          )
        }
        if (night) {
          const halo = new T.Sprite(light)
          halo.position.copy(p).add(V(0, -0.48, -side * 1.1))
          halo.scale.set(20, 14, 1)
          group.add(halo)
        }
      }
    }

    // Horizontal gold louvres sit between slanted white ring columns.
    const facade = (u: number, t: number) => {
      const p = edge(u, 1)
      return V(p.x * 0.923, 9, p.z * 0.9).lerp(p, t)
    }
    const bays = 32
    for (let i = 0; i < bays; i++) {
      const a = i / bays,
        b = (i + 1) / bays
      const low = (u: number) =>
        facade(u, 0)
          .multiply(V(0.98, 1, 0.98))
          .setY(4.6)
      skin.quad(
        facade(a, 0),
        facade(b, 0),
        facade(b, 1),
        facade(a, 1),
        night ? '#a56116' : '#a87826',
        0.86 + rand() * 0.19,
      )
      skin.quad(low(a), low(b), facade(b, 0), facade(a, 0), '#243442')
      for (let j = 0; j < 24; j++) {
        const t = j / 24
        const q = (u: number, h: number) => facade(u, h).multiply(V(1.002, 1, 1.002))
        const c = night ? lamps : frame
        c.quad(
          q(a, t),
          q(b, t),
          q(b, t + 0.032),
          q(a, t + 0.032),
          night ? '#ffc459' : '#efb639',
          0.86 + 0.14 * Math.cos(t * PI * 3),
        )
      }
      for (const u of i === 0 ? [a, b] : [b]) {
        frame.beam(facade(u, 0), facade(u, 1), 0.91, '#f3f3ee', 0.98)
        frame.beam(facade(u, 0), low(u), 0.87, '#c5c8c5')
      }
      frame.beam(facade(a, 0), facade(b, 0), 1.05, '#edf0eb', 0.85)
      if (night) {
        const lamp = new T.Sprite(pool)
        lamp.position.copy(facade((a + b) / 2, 0.24)).multiply(V(1.02, 1, 1.02))
        lamp.scale.set(18, 26, 1)
        group.add(lamp)
      }
      if (night) lamps.beam(facade(a, 0.025), facade(b, 0.025), 1, '#ffda88', 0.24)
    }
    for (const u of [0, 1]) {
      frame.beam(edge(u, 0), edge(u, 1), 1.2, '#eaedf0')
      skin.quad(edge(u), edge(u, 1), facade(u, 0), edge(u).setY(10), '#677581')
    }
  }

  for (const sign of [-1, 1]) {
    // The 99 m pylons bow out in profile and converge above the screen.
    const x = (t: number) => sign * (129 + 19 * (1 - (1 - t) ** 2.5))
    const z = (t: number) => 1.05 + 38 * (1 - t) ** 2.08
    function leg(side: number, t: number, dx: number, dz: number) {
      return V(x(t) + dx * sign * (6.3 - 4.7 * t), 99 * t, side * (z(t) + dz * (4.75 - 3.57 * t)))
    }
    for (const side of [-1, 1]) {
      for (let i = 0; i < 36; i++) {
        const a = i / 36,
          b = (i + 1) / 36
        for (const s of [-1, 1]) {
          skin.quad(
            leg(side, a, s, -1),
            leg(side, a, s, 1),
            leg(side, b, s, 1),
            leg(side, b, s, -1),
            '#f9f9f6',
          )
          skin.quad(
            leg(side, a, -1, s),
            leg(side, a, 1, s),
            leg(side, b, 1, s),
            leg(side, b, -1, s),
            '#e9edf0',
          )
        }
      }
      for (let i = 0; i < 9; i++) {
        const u = (i + 2) / (panels - 2)
        const anchor = roof(side, sign === 1 ? u : 1 - u, 0)
        frame.beam(leg(side, 0.755 + i * 0.027, -1, 0), anchor, 0.21, '#adb8c1')
      }
      for (let j = 0; j < 4; j++) {
        frame.beam(
          leg(side, 0.81 + j * 0.052, 1, 0),
          V(sign * (178 + 2.4 * j), 0.3, side * 2),
          0.245,
          '#b1bcc4',
        )
      }
    }
    for (let i = 0; i < 18; i++) {
      const t = 0.575 + i * 0.022
      const glowBand = night ? lamps : frame
      glowBand.beam(V(x(t), 99 * t, -z(t)), V(x(t), 99 * t, z(t)), 1.8, night ? '#ffb129' : '#b88636', 2.08)
    }
    frame.beam(V(x(1), 99, -2.25), V(x(1), 99, 2.25), 3.35, '#f4f4f1', 0.25)
    for (const s of [-1, 1]) {
      frame.beam(V(128.9 * sign, 14, 2.7 * s), V(128.9 * sign, 20, 2.7 * s), 0.61, '#4b5a66')
      frame.beam(V(129 * sign, 28.9, s), V(x(0.58), 57.8, s), 0.094, '#556675')
    }
    frame.beam(V(129 * sign, 23.9, -9.25), V(129 * sign, 23.9, 9.25), 1.65, '#182430', 10.7)
    scoreboard(group, sign, night)
  }
  const shell = skin.mesh(group)
  return { shell, frame: frame.mesh(group), lamps: lamps.mesh(group, false, false) }
}

export function plaza(group: T.Group, night: boolean) {
  const base = new Surface(),
    detail = new Surface(),
    lit = new Surface()
  const e = (a: number, r: number, y: number) => ellipse(a, 154 + r, 149 + r, y)
  const ring = (r: number, h: number, r2: number, h2: number, c: string) =>
    base.strip(
      256,
      (a) => e(a, r, h),
      (a) => e(a, r2, h2),
      c,
    )
  ring(-100, -0.49, 0, -0.49, '#c7cbd0')
  ring(0, -0.49, 0, -1.4, '#627587')
  ring(0, -1.4, 22, -1.4, night ? '#223c5b' : '#73bfd2')
  ring(22, -1.4, 22, -0.44, '#738998')
  ring(22, -0.44, 39, -0.44, '#dce1e5')
  ring(39, -0.44, 39, -3, '#bcc7cd')
  ring(39, -3, 37, -3.6, '#f2f5f7')
  ring(37, -3.6, 37, -6, '#8f9dad')
  ring(37, -6, -70, -6, '#bfcbd5')
  for (const r of [-1, 22, 27, 38]) ring(r, -0.41, r + 0.52, -0.41, '#fafcff')
  const rand = random(109)
  const trunks = instances(group, new T.CylinderGeometry(0.16, 0.28, 1, 5), 180)
  const leaves = instances(group, new T.IcosahedronGeometry(1, 0), 400)
  // Raised circulation deck, open colonnade and radial staircases.
  const amber = new T.SpriteMaterial({
    map: glow(),
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    color: '#ffbe53',
  })
  const n = 192
  const deck = (t: number, r: number, h: number) => ellipse(t, 151 + r, 143 + r, h)
  const bridge = (t: number) => Math.abs(sin(t)) < 0.25
  for (let i = 0; i < n; i++) {
    const a = (TAU * i) / n,
      b = (TAU * (i + 1)) / n
    base.quad(bowl(a, 12, 4.6), deck(a, 0, 4.6), deck(b, 0, 4.6), bowl(b, 12, 4.6), '#ced3d6')
    base.quad(deck(a, 0, 4.6), deck(a, 0, 3.55), deck(b, 0, 3.55), deck(b, 0, 4.6), '#edece8')
    if (i % 2 === 0) detail.beam(deck(a, -1.5, -0.48), deck(a, -1.5, 3.6), 0.85, '#bac1c5')
    if (i % 2 === 0) detail.beam(deck(a, -29, 4.63), deck(a, -0.2, 4.63), 0.17, '#fbf9f5', 0.05)
    const major = bridge((a + b) * 0.5)
    const stairs = major || Math.abs(cos((a + b) * 0.5)) < 0.09
    if (stairs) {
      const end = major ? 38 : 22
      base.quad(deck(a, 0, -0.43), deck(b, 0, -0.43), e(b, end, -0.43), e(a, end, -0.43), '#dedfdd')
      for (let step = 0; step < 22; step++) {
        const p = (u: number, j: number, y: number) => deck(u, 0, y).lerp(e(u, end - 1, y), j / 22)
        const h = 4.6 - (5 * step) / 22
        base.quad(p(a, step, h), p(b, step, h), p(b, step + 1, h), p(a, step + 1, h), '#e1e1dd')
        base.quad(
          p(a, step + 1, h),
          p(b, step + 1, h),
          p(b, step + 1, h - 0.24),
          p(a, step + 1, h - 0.24),
          '#83919a',
        )
      }
      if (i % 2 === 0) detail.beam(deck(a, 0, 5.48), e(a, end - 1, 0.56), 0.11, '#747e84')
    } else {
      detail.beam(deck(a, 0, 5), deck(b, 0, 5), 0.36, '#eaecea', 0.85)
      if (night) lit.beam(deck(a, -0.8, 4.78), deck(b, -0.8, 4.78), 0.46, '#ffcb75')
      if (i % 24 === 0)
        base.strip(
          3,
          (t) => e(t, -0.2, -0.4),
          (t) => e(t, 22.2, -0.4),
          '#e2e7e9',
          a - 0.019,
          a + 0.019,
        )
      if (i % 2 === 0) {
        base.strip(
          4,
          (t) => e(t, 29, -0.36),
          (t) => e(t, 36, -0.36),
          '#84a16b',
          a - 0.031,
          a + 0.031,
        )
        const p = e(a, 32, 0),
          h = 3 + rand() * 2
        add(trunks, p.clone().setY(h / 2), a, '#756458', 1, h, 1)
        add(leaves, p.clone().setY(h), a, '#427e55', 2.36, 2.72, 2.36)
        add(leaves, p.clone().setY(h + 1.4), a, '#7aab64', 2.05)
      }
    }
    if (night && i % 3 === 0) {
      for (const [p, size] of [
        [e(a, 24, 4.4), 6],
        [deck(a, -4, 5.8), 14],
      ] as const) {
        const lamp = new T.Sprite(amber)
        lamp.position.copy(p)
        lamp.scale.set(size, size * 0.9, 1)
        group.add(lamp)
      }
    }
    if (i % 3 === 0) {
      detail.beam(e(a, 24, -0.4), e(a, 24, 3.8), 0.12, '#71808d')
      const fixture = night ? lit : detail
      fixture.beam(e(a, 24, 3.8), e(a, 24, 4.12), 0.54, night ? '#ffdfaa' : '#f5f7ff')
    }
  }
  for (let i = 0; i < 430; i++) {
    const a = rand() * TAU,
      r = 1 + rand() * 20
    detail.beam(e(a, r, -1.35), e(a + 0.011, r, -1.35), 0.12, night ? '#334661' : '#b3e2ec', 0.04)
  }
  const surfaces = [base.mesh(group, false), detail.mesh(group)]
  if (night) surfaces.push(lit.mesh(group, false, false))
  leaves.castShadow = trunks.castShadow = true
  return surfaces
}
