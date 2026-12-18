import { Vector3 } from 'three'
import type { Selection } from './seats'

// Temporary concert seating, in metres. Keep the original three section IDs
// first so saved tickets retain their seat numbers and availability.
const banks = [
  { id: '', label: '', start: -8.1, rows: 9, middle: 16, wings: 14 },
  { id: 'lawn-', label: 'Lawn ', start: 2.3, rows: 10, middle: 20, wings: 18 },
  { id: 'rear-', label: 'Rear ', start: 13.1, rows: 10, middle: 22, wings: 22 },
]
const spacing = 0.56
const rowPitch = 0.9
export const riverSections = banks.flatMap((bank, level) =>
  ['Left', 'Centre', 'Right'].map((name, column) => ({
    id: bank.id + name.toLowerCase(),
    label: bank.label + name,
    level,
    column,
    rows: bank.rows,
    width: column === 1 ? bank.middle : bank.wings,
    x: (column - 1) * ((bank.middle + bank.wings) * spacing / 2 + 1.6),
    z: bank.start,
  })),
)
const sections = new Map(riverSections.map(section => [section.id, section]))
export const riverSeatCount = riverSections.reduce((sum, section) => sum + section.rows * section.width, 0)

export function riverRowWidth(stand: string) {
  return sections.get(stand)!.width
}

export function lawnHeight(z: number) {
  return Math.max(0, Math.min(z, 29)) * 0.21
}

export function riverPose({ stand, row, seat }: Selection) {
  const section = sections.get(stand)!
  const x = section.x + (seat - (section.width + 1) / 2) * spacing
  const z = section.z + (row - 1) * rowPitch - 0.006 * x * x
  return { point: new Vector3(x, lawnHeight(z), z), yaw: Math.atan(0.024 * x) }
}
