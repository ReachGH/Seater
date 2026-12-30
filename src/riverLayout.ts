import { Vector3 } from 'three'
import type { Selection } from './seats'
import { sections, spacing } from './riverSections.ts'
export * from './riverSections.ts'

const rowPitch = 0.9
export function lawnHeight(z: number) {
  return Math.max(0, Math.min(z, 29)) * 0.21
}

export function riverPose({ stand, row, seat }: Selection) {
  const section = sections.get(stand)!
  const x = section.x + (seat - (section.width + 1) / 2) * spacing
  const z = section.z + (row - 1) * rowPitch - 0.006 * x * x
  return { point: new Vector3(x, lawnHeight(z), z), yaw: Math.atan(0.024 * x) }
}
