import * as T from 'three'
import { add, instances, random, Surface, texture, V } from './geometry'
import { lawnHeight } from './riverLayout'

const ground = (x: number, z: number) => V(x, lawnHeight(z) - 0.02, z)

function sky(group: T.Group, night: boolean, horizon: string) {
  const randomCloud = random(458)
  const map = texture(2048, 512, ctx => {
    const gradient = ctx.createLinearGradient(0, 0, 0, 256)
    gradient.addColorStop(0, night ? '#060a19' : '#387abb')
    gradient.addColorStop(0.67, night ? '#111e36' : '#87bde7')
    gradient.addColorStop(1, horizon)
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 2048, 512)
    if (night) {
      for (let i = 0; i < 420; i++) {
        ctx.fillStyle = `rgba(212, 228, 255, ${0.18 + randomCloud() * 0.56})`
        const size = 0.5 + randomCloud() * 1.25
        ctx.fillRect(randomCloud() * 2048, randomCloud() * 210, size, size)
      }
      return
    }
    for (let i = 0; i < 27; i++) {
      const x = randomCloud() * 2048
      const y = 130 + randomCloud() * 109
      for (let j = 0; j < 15; j++) {
        ctx.save()
        ctx.translate(x + randomCloud() * 125, y + randomCloud() * 20)
        ctx.scale(1, 0.32)
        const r = 12 + randomCloud() * 45
        const mist = ctx.createRadialGradient(0, 0, 0, 0, 0, r)
        mist.addColorStop(0, '#fffef64a')
        mist.addColorStop(1, '#fffef600')
        ctx.fillStyle = mist
        ctx.fillRect(-r, -r, r * 2, r * 2)
        ctx.restore()
      }
    }
  })
  const dome = new T.Mesh(new T.SphereGeometry(330, 48, 24),
    new T.MeshBasicMaterial({ map, side: T.BackSide, fog: false, depthWrite: false }))
  dome.renderOrder = -1
  dome.frustumCulled = false
  dome.onBeforeRender = (_, __, camera) => dome.matrixWorld.setPosition(camera.position)
  group.add(dome)
}

function landscape(group: T.Group, night: boolean) {
  const land = new Surface()
  const paths = new Surface()
  // All surfaces continue past the far fog distance, including when roaming
  // around the back of the stage. The two banks meet the same water plane.
  for (const [front, back] of [[-33, 0], [0, 29], [29, 420]]) {
    land.quad(ground(-420, front), ground(420, front), ground(420, back), ground(-420, back), '#779846')
  }
  land.quad(V(-420, -1, -102), V(420, -1, -102), V(420, 5, -115), V(-420, 5, -115), '#628052')
  land.quad(V(-420, 5, -115), V(420, 5, -115), V(420, 5, -420), V(-420, 5, -420), '#658150')
  land.quad(V(-420, 0, -33), V(420, 0, -33), V(420, -1, -33), V(-420, -1, -33), '#736453')

  const rand = random(854)
  const lawn = land.mesh(group, false)
  const pos = lawn.geometry.getAttribute('position')
  const uv = []
  for (let i = 0; i < pos.count; i++) uv.push(pos.getX(i) / 24, pos.getZ(i) / 24)
  lawn.geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  const turf = texture(512, 512, ctx => {
    const data = ctx.createImageData(512, 512)
    for (let i = 0; i < 512 * 512; i++) {
      const x = i % 512, y = i >> 9
      const v = 228 + 12 * Math.sin(x * Math.PI / 64) + 8 * Math.cos((x + y) * Math.PI / 128) + 45 * (rand() - 0.5)
      const offset = i * 4
      data.data[offset] = data.data[offset + 1] = v
      data.data[offset + 2] = v - 8
      data.data[offset + 3] = 255
    }
    ctx.putImageData(data, 0, 0)
  })
  turf.wrapS = turf.wrapT = T.RepeatWrapping
  lawn.material.map = turf

  // Concrete apron, river walk and the paths up both sides of the hill.
  const apron = (a: number) => V(Math.sin(a) * 22, -0.004, -15 + Math.cos(a) * 14.7)
  paths.strip(64, apron, a => apron(a).setZ(-25), '#b4a698', -Math.PI / 2, Math.PI / 2)
  const path = (x: number, z: number) => V(x, lawnHeight(z) + 0.01, z)
  function paving(x: number, z: number, w: number, d: number) {
    paths.quad(path(x,z), path(x+w,z), path(x+w,z+d), path(x,z+d), '#cabfad')
  }
  paving(-210, -32, 420, 3.2)
  paving(-25, 31, 50, 3)
  for (const side of [-1, 1]) {
    for (const [front, back] of [[-29, 0], [0, 29], [29, 34]]) {
      paving(side * 22.5, front, side * 2.5, back - front)
    }
  }
  const promenade = paths.mesh(group, false)
  const pavingMap = texture(256, 256, ctx => {
    ctx.fillStyle = '#d0ccc5'
    ctx.fillRect(0, 0, 256, 256)
    ctx.fillStyle = '#fff'
    ctx.fillRect(1, 1, 255, 255)
    ctx.fillStyle = '#38281822'
    for (let i = 0; i < 13000; i++) ctx.fillRect(rand() * 256, rand() * 256, 1, 1)
  })
  pavingMap.wrapS = pavingMap.wrapT = T.RepeatWrapping
  const pathVertices = promenade.geometry.getAttribute('position')
  const pavingUV = []
  for (let i = 0; i < pathVertices.count; i++) pavingUV.push(pathVertices.getX(i) / 2.5, pathVertices.getZ(i) / 2.5)
  promenade.geometry.setAttribute('uv', new T.Float32BufferAttribute(pavingUV, 2))
  promenade.material.map = pavingMap
  const ripples = texture(512, 256, ctx => {
    const water = ctx.createLinearGradient(0, 0, 0, 256)
    water.addColorStop(0, '#3f7061')
    water.addColorStop(0.2, '#689999')
    water.addColorStop(0.55, '#78a5ad')
    water.addColorStop(0.89, '#568884')
    water.addColorStop(1, '#3e6556')
    ctx.fillStyle = water
    ctx.fillRect(0, 0, 512, 256)
    for (let i = 0; i < 4500; i++) {
      ctx.fillStyle = i % 2 ? '#c0ebdf55' : '#24596944'
      ctx.fillRect(rand() * 512, rand() * 256, 1 + rand() * 18, 0.25 + rand() * 0.5)
    }
  })
  ripples.wrapS = ripples.wrapT = T.RepeatWrapping
  ripples.repeat.set(42, 1)
  const river = new T.Mesh(new T.PlaneGeometry(840, 71),
    new T.MeshBasicMaterial({ map: ripples, color: night ? '#5475a4' : '#ffffff' }))
  river.rotation.x = -Math.PI / 2
  river.position.set(0, -0.78, -68.5)
  group.add(river)

  // Low riverside buildings, with staggered balconies on the opposite bank.
  const bank = new Surface()
  for (let x = -160; x < 160; x += 4) {
    bank.beam(V(x, 0, -32.8), V(x, 1, -32.8), 0.07, '#415350')
    bank.beam(V(x, 1, -32.8), V(x+4, 1, -32.8), 0.07, '#415350')
    if (x % 16 === 0) {
      bank.beam(V(x, 0, -32.4), V(x, 3.6, -32.4), 0.095, '#34494e')
      bank.beam(V(x, 3.6, -32.4), V(x, 3.6, -31.45), 0.19, '#34494e', 0.08)
    }
  }
  for (let i = 0; i < 26; i++) {
    const x = i * 11 - 140
    const z = -123 - rand() * 35
    const h = 10 + Math.floor(rand() * 9) * 2.9
    const width = 6 + rand() * 5
    bank.beam(V(x, 4, z), V(x, h, z), width, '#738c94', 8)
    for (let y = 9; y < h; y += 2.9) {
      bank.beam(V(x - width / 2, y, z), V(x + width / 2, y, z), 9, '#e9decf', 0.6)
    }
    bank.beam(V(x - width / 2, h, z), V(x + width / 2, h, z), 9, '#ece9db', 0.72)
    bank.beam(V(x, h, z), V(x, h + 1.6, z), width * 0.5, '#a7aaa4', 4)
  }
  bank.mesh(group, false)
}

// The atlas contains the branching silhouette and an overhead crown. A single
// billboard blends between them as the eye moves above the tree.
function gumTexture() {
  const rand = random(8472)
  return texture(1024, 512, ctx => {
    const tips: [number, number][] = []
    function branch(x: number, y: number, length: number, angle: number, depth: number) {
      const u = x + Math.sin(angle) * length
      const v = y - Math.cos(angle) * length
      ctx.strokeStyle = depth > 2 ? '#877766' : '#594f3c'
      ctx.lineCap = 'round'
      ctx.lineWidth = 0.42 * depth * depth + 0.8
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(u, v)
      ctx.stroke()
      if (!depth) {
        tips.push([u, v])
        return
      }
      for (const dir of [-1, 0, 1]) {
        branch(u, v, length * (0.59 + rand() * 0.21), angle * 0.64 + dir * (0.38 + rand() * 0.63), depth - 1)
      }
    }
    function cluster(x: number, y: number, light: number) {
      for (let j = 0; j < 22; j++) {
        const a = rand() * Math.PI * 2, r = rand() * 27
        const u = x + Math.sin(a) * r, v = y + Math.cos(a) * r
        ctx.fillStyle = `hsl(${80 + rand() * 38} 32% ${light - Math.cos(a) * 10}%)`
        ctx.beginPath()
        ctx.ellipse(u, v, 2 + rand() * 7, 4 + rand() * 9, a, 0, Math.PI * 2)
        ctx.fill()
        for (let k = 0; k < 5; k++) ctx.fillRect(u + rand() * 24 - 12, v + rand() * 24 - 12, 2, 3)
      }
    }
    ctx.save()
    ctx.translate(48, 82)
    ctx.scale(0.81, 0.84)
    branch(256, 512, 146, 0, 5)
    for (const [x, y] of tips.sort((a, b) => b[1] - a[1])) {
      cluster(x, y, 24 + rand() * 12 + (260 - y) / 18)
    }
    ctx.restore()
    for (let i = 0; i < 225; i++) {
      const a = i * 2.4
      const r = Math.sqrt(1 - i / 225) * (154 + rand() * 48)
      cluster(768 + Math.cos(a) * r, 256 + Math.sin(a) * r, 40 - r / 13 + rand() * 8)
    }
  })
}

function plantTrees(group: T.Group) {
  const rand = random(1438)
  const grove = instances(group, new T.PlaneGeometry(1, 1), 300)
  grove.material.map = gumTexture()
  grove.material.map.repeat.x = 0.5
  grove.castShadow = true
  grove.material.alphaTest = 0.32
  grove.material.alphaToCoverage = true
  // Keep low side orbits clear by hiding trees between the eye and the seats.
  grove.material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying float overhead;\n' + shader.vertexShader.replace('#include <project_vertex>', `
      vec3 centre = instanceMatrix[3].xyz;
      vec3 toEye = normalize(cameraPosition - centre);
      vec3 across = normalize(vec3(toEye.z, 0.0, -toEye.x));
      overhead = smoothstep(0.35, 0.88, toEye.y);
      vec3 up = normalize(mix(vec3(0.0, 1.0, 0.0), cross(toEye, across), overhead));
      vec3 world = centre + across * position.x * instanceMatrix[0].x;
      world += up * position.y * instanceMatrix[1].y;
      world.y += overhead * 0.18 * instanceMatrix[1].y;
      vec4 mvPosition = viewMatrix * vec4(world, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      float range = max(length(cameraPosition.xz), 1.0);
      vec2 axis = cameraPosition.xz / range;
      float along = dot(centre.xz, axis);
      float nearEdge = along - 0.5 * instanceMatrix[0].x;
      float sightline = mix(4.0, cameraPosition.y, clamp((nearEdge - 25.0) / max(range - 25.0, 1.0), 0.0, 1.0));
      float top = centre.y + 0.5 * instanceMatrix[1].y;
      if (top > sightline && along > 0.0 && along < range + 8.0 && length(centre.xz - axis * along) < 25.0) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }
    `)
    shader.fragmentShader = 'varying float overhead;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      diffuseColor *= mix(texture2D(map, vMapUv), texture2D(map, vMapUv + vec2(0.5, 0.0)), overhead);
    `)
  }
  for (let i = 0; i < 300; i++) {
    const side = i % 2 ? 1 : -1
    let x = side * (28 + rand() * 61)
    let z = -28 + rand() * 108
    if (i < 70) {
      x = rand() * 230 - 115
      z = -112 - rand() * 9
    } else if (i < 135) {
      x = rand() * 58 - 29
      z = 39 + rand() * 62
    }
    const height = 8 + rand() * 14
    const base = z < -100 ? 4 : lawnHeight(z)
    const tint = ['#fff2bd', '#cde0d8', '#fffbe3', '#b7d2be'][i % 4]
    add(grove, V(x, base + height / 2, z), 0, tint, height * (0.85 + rand() * 0.4), height, 1)
  }

  const shrubs = instances(group, new T.IcosahedronGeometry(1, 0), 600)
  for (let i = 0; i < 600; i++) {
    const x = rand() * 250 - 125
    const height = 1.1 + rand() * 2.1
    add(shrubs, V(x, 1.8 + rand() * 1.7, -108 - rand() * 6), rand() * 6,
      ['#556b3c', '#435c39', '#638348'][i % 3], 3.8, height, 3)
  }
  const palms = new Surface()
  for (const side of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const foot = V(side * (16 + rand() * 6), 0, -17 - rand() * 11)
      const crown = foot.clone().add(V(rand() * 2 - 1, 9 + rand() * 6, 0))
      palms.beam(foot, crown, 0.32, '#87735b')
      for (let j = 0; j < 26; j++) {
        const a = j * 2.4
        const reach = 2 + rand() * 2
        const lift = rand() * 5 - 3
        const leaf = (t: number, side: number) => {
          const w = side * 0.38 * Math.sin(t * Math.PI)
          return crown.clone().add(V(Math.cos(a) * reach * t + Math.sin(a) * w,
            lift * t + 5 * t * (1 - t), Math.sin(a) * reach * t - Math.cos(a) * w))
        }
        for (let k = 0; k < 7; k++) {
          const start = k / 7, end = (k + 1) / 7
          palms.quad(leaf(start,-1), leaf(start,1), leaf(end,1), leaf(end,-1), ['#516e30','#799536','#405f29'][j % 3])
        }
      }
    }
  }
  palms.mesh(group)
}

function concertSite(group: T.Group) {
  const site = new Surface()
  const steel = '#929b9b'
  const black = '#262933'
  function tent(x: number, z: number, width: number, color: string) {
    const level = lawnHeight(z)
    const apex = V(x, level + 2.65 + width * 0.35, z)
    const corners = [[1,1], [1,-1], [-1,-1], [-1,1]].map(([dx, dz]) =>
      V(x + dx * width / 2, level + 2.5, z + dz * width / 2))
    corners.forEach((a, i) => {
      const b = corners[(i + 1) % 4]
      site.beam(ground(a.x, a.z), a, 0.07, steel)
      site.beam(a, b, 0.07, color, 0.28)
      site.quad(a, b, b.clone().lerp(apex, 0.62).setY(apex.y - width * 0.2),
        a.clone().lerp(apex, 0.62).setY(apex.y - width * 0.2), color)
      site.quad(a.clone().lerp(apex, 0.62).setY(apex.y - width * 0.2),
        b.clone().lerp(apex, 0.62).setY(apex.y - width * 0.2), apex, apex, color)
    })
    site.beam(V(x - width * 0.45, level + 0.5, z), V(x + width * 0.45, level + 0.5, z), 1.3, black, 1)
  }
  tent(0, 28.3, 4.8, '#41444e')
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) tent(side * (9 + i * 4.3), 29, 4, '#fff9e9')
    for (let i = 0; i < 2; i++) tent(side * (13.4 + i * 3.4), -11.3, 3.2, '#fff9e9')
    // Perimeter handrails with breaks at the cross aisles.
    for (const [front, back] of [[0, 9], [12, 23]]) {
      const x = side * 21.65
      for (const h of [0.48, 1.04]) {
        site.beam(ground(x, front).add(V(0,h)), ground(x, back).add(V(0,h)), 0.06, steel)
      }
      for (let z = front; z <= back; z += 0.5) site.beam(ground(x, z), ground(x, z).add(V(0,1.04)), 0.04, steel)
    }
  }
  site.mesh(group)
}

export function gardens(group: T.Group, night: boolean, horizon: string) {
  sky(group, night, horizon)
  landscape(group, night)
  plantTrees(group)
  concertSite(group)
}
