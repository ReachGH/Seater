import * as T from 'three'
import { V, Surface, texture, random } from './geometry'
import { TAU } from './seats'

function turf(night: boolean) {
  return texture(3072, 2048, (c) => {
    c.scale(12, 12)
    c.translate(128, 2048 / 24)
    c.fillStyle = night ? '#195299' : '#2498df'
    c.beginPath()
    c.ellipse(0, 0, 108, 68, 0, 0, TAU)
    c.fill()
    function oval(r: number) {
      c.beginPath()
      c.arc(42, 0, r, -Math.PI / 2, Math.PI / 2)
      c.arc(-42, 0, r, Math.PI / 2, Math.PI * 1.5)
      c.closePath()
    }
    // The blue athletics surface continues through both sectors behind
    // the goals. Only the rounded rectangle of the football field is turf.
    const inner = 36.6,
      lane = 1.22,
      outer = inner + 8 * lane
    const track = night ? '#1740a2' : '#1256c7'
    oval(outer)
    c.fillStyle = track
    c.fill()
    c.fillRect(-60, inner, 120, outer - inner)
    c.strokeStyle = '#d2ecff'
    c.lineWidth = 0.085
    c.fillStyle = '#eef9ff'
    for (let j = 0; j <= 8; j++) {
      const r = inner + j * lane
      oval(r)
      c.stroke()
      c.beginPath()
      c.moveTo(-60, r)
      c.lineTo(60, r)
      c.stroke()
      if (j < 8) {
        c.font = 'bold .88px Arial'
        c.fillText(String(j + 1), -41.6, r + 0.95)
        c.save()
        c.translate(42, 0)
        c.rotate((-j * 2 * Math.PI * lane) / r)
        c.fillRect(0, r, 0.1, lane)
        c.restore()
      }
    }
    for (let i = -60; i <= 60; i += 10) {
      for (let j = 1; j < 8; j++) c.fillRect(i, inner + lane * j - 0.18, 0.06, 0.36)
    }
    c.fillRect(-42, inner, 0.11, outer - inner)
    c.fillRect(42, -outer, 0.11, outer - inner)
    // Long-jump runways, sand pits and the throwing circles.
    for (const side of [-1, 1]) {
      c.strokeRect(-32, -52 + side * 1.45, 64, 1.22)
      c.fillStyle = '#edd7ac'
      c.fillRect(32 * side - 4.5, -52 + side * 1.45, 9, 2.6)
      c.beginPath()
      c.arc(66 * side, 0, 1.25, 0, TAU)
      c.stroke()
      c.strokeRect(56 * side, -2.2, 13 * side, 4.4)
    }
    c.beginPath()
    c.roundRect(-54.6, -35.5, 109.2, 71, 6)
    c.fillStyle = night ? '#377b49' : '#629c4a'
    c.fill()
    c.save()
    c.clip()
    for (let i = 0; i < 18; i++) {
      c.fillStyle = night ? (i % 2 ? '#62b946' : '#54a93d') : i % 2 ? '#73b04c' : '#67a346'
      c.fillRect(-52.5 + (i * 105) / 18, -38, 105 / 18 + 0.01, 76)
    }
    const rand = random(81)
    for (let k = 0; k < 65000; k++) {
      c.fillStyle = rand() < 0.5 ? 'rgba(7,55,26,.1)' : 'rgba(235,255,152,.09)'
      c.fillRect(rand() * 108 - 54, rand() * 76 - 38, 0.17, 0.14)
    }
    if (night) {
      for (const s of [-1, 1])
        for (const t of [-1, 1]) {
          const x = s * 31,
            y = t * 25,
            g = c.createRadialGradient(x, y, 0, x, y, 45)
          g.addColorStop(0, 'rgba(213,255,180,.23)')
          g.addColorStop(1, 'rgba(218,255,198,0)')
          c.fillStyle = g
          c.fillRect(-86, -38, 172, 76)
        }
    }
    c.restore()
    c.strokeStyle = '#ffffff'
    c.lineWidth = 0.18
    c.strokeRect(-52.5, -34, 105, 68)
    c.fillStyle = 'white'
    c.fillRect(-0.08, -34, 0.16, 68)
    c.beginPath()
    c.arc(0, 0, 9.15, 0, TAU)
    c.stroke()
    c.fillRect(-0.2, -0.2, 0.4, 0.4)
    for (const s of [-1, 1]) {
      c.save()
      c.scale(s, 1)
      c.strokeRect(36, -20.16, 16.5, 40.32)
      c.strokeRect(47, -9.16, 5.5, 18.32)
      c.fillRect(41.3, -0.2, 0.4, 0.4)
      c.beginPath()
      c.arc(41.5, 0, 9.15, Math.PI - 0.925, Math.PI + 0.925)
      c.stroke()
      c.restore()
    }
  })
}

export function field(group: T.Group, night: boolean) {
  const ground = new T.Mesh(
    new T.PlaneGeometry(256, 2048 / 12),
    new T.MeshLambertMaterial({ map: turf(night) }),
  )
  ground.rotation.x = -Math.PI / 2
  ground.material.alphaTest = 0.5
  ground.receiveShadow = true
  group.add(ground)
  const posts = new Surface()
  for (const sign of [-1, 1]) {
    const goal = (x: number, y: number, z: number) => V((52.5 + x) * sign, y, z)
    for (const s of [-1, 1]) {
      posts.beam(goal(0, 0, 3.66 * s), goal(0, 2.44, 3.66 * s), 0.14, 'white')
      posts.beam(goal(0, 2.44, 3.66 * s), goal(2, 2.44, 3.66 * s), 0.09, 'white')
      posts.beam(goal(2, 0, 3.66 * s), goal(2, 2.44, 3.66 * s), 0.09, 'white')
      posts.beam(goal(0, 0, s * 34), goal(0, 1.56, s * 34), 0.07, 'white')
      posts.beam(goal(0, 1.38, s * 34), goal(0.48, 1.38, s * 34), 0.05, '#ffb521', 0.34)
    }
    posts.beam(goal(0, 2.44, -3.66), goal(0, 2.44, 3.66), 0.14, 'white')
    for (let j = 0; j <= 36; j++) {
      const z = -3.66 + (7.32 * j) / 36
      posts.beam(goal(2, 0, z), goal(2, 2.44, z), 0.022, 'white')
      posts.beam(goal(2, 2.44, z), goal(0, 2.44, z), 0.022, 'white')
    }
    for (let j = 0; j <= 12; j++) posts.beam(goal(2, j * 0.2, -3.66), goal(2, j * 0.2, 3.66), 0.022, 'white')
    if (night)
      for (const z of [-1, 1]) {
        const light = new T.SpotLight('#f5fbff', 6200, 156, 1.02, 0.85, 2)
        light.position.set(sign * 43, 43, 64 * z)
        light.target.position.set(sign * 23, 0, 12 * z)
        group.add(light, light.target)
      }
  }
  posts.mesh(group)
}

export function match() {
  const group = new T.Group()
  const parts = new Surface()
  parts.beam(V(0, 0.8, 0), V(0, 1.43, 0), 0.5, '#ffffff')
  parts.beam(V(0, 0.68, 0), V(0, 0.93, 0), 0.48, '#222941')
  for (const s of [-1, 1]) parts.beam(V(s * 0.26, 1.37, 0), V(0.36 * s, 0.92, 0.19 * s), 0.14, '#f1cb9e')
  const body = parts.geometry()
  const head = new T.IcosahedronGeometry(0.182, 0)
  const legs = new T.BoxGeometry(0.15, 0.75, 0.18).translate(0, -0.37, 0)
  const skin = new T.MeshLambertMaterial({ color: '#a16d47' })
  const teams = [
    new T.MeshLambertMaterial({ color: '#ff253c', vertexColors: true }),
    new T.MeshLambertMaterial({ color: '#1467ff', vertexColors: true }),
  ]
  const kit = new T.MeshLambertMaterial({ color: '#fcfcff' })
  const people: T.Group[] = []
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < 11; i++) {
      const player = new T.Group()
      const shirt = new T.Mesh(body, teams[j])
      const face = new T.Mesh(head, skin)
      face.position.y = 1.62
      const left = new T.Mesh(legs, kit),
        right = new T.Mesh(legs, kit)
      left.position.set(-0.14, 0.74, 0)
      right.position.set(0.14, 0.74, 0)
      player.add(left, right, shirt, face)
      const shadow = new T.Mesh(
        new T.CircleGeometry(0.68, 8),
        new T.MeshBasicMaterial({ color: '#233524', transparent: true, opacity: 0.46 }),
      )
      shadow.rotation.x = -Math.PI / 2
      shadow.position.y = 0.03
      shadow.scale.y = 0.55
      player.add(shadow)
      group.add(player)
      people.push(player)
    }
  }
  const ball = new T.Mesh(new T.SphereGeometry(0.19, 8, 6), kit)
  group.add(ball)
  const formation = [
    [48, 0],
    [32, -24],
    [29, -7],
    [33, 9],
    [31, 25],
    [14, 21],
    [9, -22],
    [5, -4],
    [12, 7],
    [-12, 12],
    [-7, -9],
  ]
  function update(t: number) {
    people.forEach((p, i) => {
      const s = i < 11 ? 1 : -1,
        [x, z] = formation[i % 11],
        u = t * 0.72 + i * 8
      p.position.set(s * x + Math.sin(u) * (i % 11 ? 5 : 1), 0, s * z + Math.cos(u * 2) * 3)
      p.rotation.y = Math.atan2(4 * Math.cos(u), -6 * Math.sin(u * 2))
      p.children[0].rotation.x = Math.sin(u * 13) * 0.56
      p.children[1].rotation.x = -p.children[0].rotation.x
    })
    ball.position.set(5 * Math.sin(t * 0.94), 0.22 + Math.abs(Math.sin(t * 4)) * 0.34, 8 * Math.cos(t * 0.94))
  }
  return { group, update }
}
