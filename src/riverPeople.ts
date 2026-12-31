import * as T from 'three'
import type { SeaterEvent } from './catalog'
import { instances, random, Surface, V } from './geometry'
import { riverPose } from './riverLayout'
import { isUnavailable, type Seat } from './venues'

const skins = ['#d89469', '#975637', '#f3bc92', '#834939', '#e8a276']
const hairstyles = ['#241f26', '#312623', '#ad7845', '#542e20']
const shirts = ['#e56443', '#4a84ad', '#ece5d5', '#30364e', '#f0b338', '#3b937c', '#be506e']

// Share one instanced mesh across all the figures in each toggle.
function figures(count: number, segments: number) {
  const group = new T.Group()
  const parts = instances(group, new T.SphereGeometry(1, segments, segments - 2), count * 28)
  const part = new T.Object3D()
  const up = V(0, 1, 0)
  const color = new T.Color()
  function figure(origin: T.Vector3, yaw: number, skin: string, hair: string, shirt: string) {
    const local = (x: number, y: number, z: number) => V(x, y, z).applyAxisAngle(up, yaw).add(origin)
    function shape(centre: T.Vector3, width: number, height: number, depth: number, tint: string, axis?: T.Vector3) {
      part.position.copy(centre)
      if (axis) part.quaternion.setFromUnitVectors(up, axis)
      else part.rotation.set(0, yaw, 0)
      part.scale.set(width, height, depth)
      part.updateMatrix()
      parts.setMatrixAt(parts.count, part.matrix)
      parts.setColorAt(parts.count++, color.set(tint))
    }
    function limb(a: T.Vector3, b: T.Vector3, radius: number, tint: string) {
      const axis = b.clone().sub(a)
      shape(a.clone().lerp(b, 0.5), radius, axis.length() * 0.62, radius, tint, axis.normalize())
    }
    function body(hip: number) {
      shape(local(0, hip, 0), 0.195, 0.14, 0.14, '#252736')
      shape(local(0, hip + 0.28, 0), 0.213, 0.36, 0.148, shirt)
      shape(local(0, hip + 0.61, 0), 0.075, 0.115, 0.073, skin)
      shape(local(0, hip + 0.78, 0.025), 0.122, 0.16, 0.129, skin)
      shape(local(0, hip + 0.86, -0.016), 0.136, 0.116, 0.146, hair)
      shape(local(0, hip + 0.76, 0.146), 0.024, 0.035, 0.026, skin)
    }
    function arm(side: number, hip: number, elbow: T.Vector3, hand: T.Vector3) {
      limb(local(side * 0.17, hip + 0.48, 0), elbow, 0.076, shirt)
      limb(elbow, hand, 0.052, skin)
      shape(hand, 0.048, 0.068, 0.05, skin)
    }
    return { local, shape, limb, body, arm }
  }
  return { group, figure }
}

export function audience(seats: Seat[], event: SeaterEvent, pose = riverPose) {
  const occupied = seats.filter(seat => isUnavailable(event, seat))
  const { group, figure } = figures(occupied.length, 6)
  const rand = random(741)
  const pick = (colors: string[]) => colors[Math.floor(rand() * colors.length)]
  for (const seat of occupied) {
    const { point, yaw } = pose(seat)
    const { local, shape, limb, body, arm } = figure(point, yaw + Math.PI, pick(skins), pick(hairstyles), pick(shirts))
    const hip = 0.50 + rand() * 0.055
    body(hip)
    for (const s of [-1, 1]) {
      const knee = local(s * 0.12, 0.48, 0.34)
      limb(local(s * 0.09, hip, 0), knee, 0.093, '#283247')
      limb(knee, local(s * 0.12, 0.075, 0.36), 0.073, '#273043')
      shape(local(s * 0.12, 0.067, 0.41), 0.08, 0.06, 0.135, '#eee5d6')
      arm(s, hip, local(s * 0.206, 0.70, 0.065), local(s * 0.12, 0.60, 0.31))
    }
  }
  return group
}

export function band() {
  const { group, figure } = figures(4, 12)
  const instruments = new Surface()
  for (const side of [-1, 0, 1]) {
    const x = side * 4
    const { local, shape, limb, arm, body } = figure(V(x, 0.72, -14.31), -side * 0.13,
      skins[side + 2], hairstyles[side + 1], ['#307e99', '#f44360', '#e9bf56'][side + 1])
    body(0.86)
    for (const s of [-1, 1]) {
      const knee = local(s * 0.18, 0.48, 0.05)
      limb(local(s * 0.095, 0.87, 0), knee, 0.104, '#222433')
      limb(knee, local(s * 0.23, 0.08, 0), 0.083, '#252638')
      shape(local(s * 0.23, 0.058, 0.056), 0.093, 0.064, 0.16, '#ebe8da')
    }
    if (!side) {
      arm(1, 0.86, local(0.28, 1.21, 0.17), local(0.05, 1.56, 0.31))
      arm(-1, 0.86, local(-0.40, 1.22, 0.04), local(-0.62, 1.37, 0.17))
      continue
    }
    const finish = side === 1 ? '#cc482e' : '#f5e4bc'
    shape(local(-0.19, 0.94, 0.205), 0.22, 0.25, 0.065, finish)
    shape(local(0.03, 1, 0.205), 0.16, 0.19, 0.063, finish)
    instruments.beam(local(-0.14, 0.94, 0.26), local(0.78, 1.29, 0.26), 0.062, '#664131')
    instruments.beam(local(0.71, 1.26, 0.26), local(0.87, 1.33, 0.26), 0.092, '#daa76e')
    instruments.beam(local(-0.22, 1.39, 0), local(0.09, 1.04, 0.2), 0.046, '#191826')
    arm(1, 0.86, local(0.31, 1.02, 0.06), local(0.49, 1.19, 0.27))
    arm(-1, 0.86, local(-0.34, 1.17, 0.08), local(-0.13, 0.97, 0.3))
  }
  const drummer = figure(V(0, 1.12, -18.32), 0, skins[1], hairstyles[0], '#ead9cb')
  drummer.body(0.59)
  for (const s of [-1, 1]) {
    const hand = drummer.local(0.32 * s, 1, 0.37)
    drummer.arm(s, 0.59, drummer.local(0.32 * s, 0.85, 0.1), hand)
    instruments.beam(hand, drummer.local(0.5 * s, 1.15 + s * 0.16, 0.74), 0.017, '#fad497')
  }
  instruments.mesh(group, false)
  return group
}
