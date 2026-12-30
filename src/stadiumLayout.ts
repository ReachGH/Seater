export const TAU = Math.PI * 2
// Indexed clockwise in plan view, starting at one goal.
export const stands = [
  'a1',
  'a2',
  'a3',
  'a4',
  'b1',
  'b2',
  'b3',
  'b4',
  'c1',
  'c2',
  'c3',
  'c4',
  'd1',
  'd2',
  'd3',
  'd4',
]
export const span = TAU / stands.length
export const tiers = [
  { rows: 24, run: 0.735, rise: 0.36, landing: 0, step: 0 },
  { rows: 8, run: 0.8, rise: 0.45, landing: 1.8, step: 2.1 },
  { rows: 22, run: 0.702, rise: 0.47, landing: 2.1, step: 3.4 },
]
let d = 0,
  h = 1.7
export const rows = tiers.flatMap(({ rows, run, rise, landing, step }, tier) => {
  d += landing
  h += step
  return Array.from({ length: rows }, (_, index) => {
    const r = { d: d + run / 2, h, run, rise, tier, index }
    d += run
    h += rise
    return r
  })
})

export function bowlXZ(a: number, depth: number) {
  const c = Math.cos(a),
    s = Math.sin(a)
  return { x: c * (100 + depth + 16 * s * s), z: s * (59 + depth + 13 * c * c) }
}
export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max))
export type Selection = { stand: string; row: number; seat: number }
// Only the two long sides have a third tier. The central end bays
// leave space for the A-shaped pylons and the two video boards.
export const upperStart = 1.5 * span
export const tunnelSections = [1, 7, 9, 15]
export const tunnelHalfWidth = span / 12
export function rowCount(stand: string) {
  const i = stands.indexOf(stand) % 8
  return i >= 2 && i <= 6 ? rows.length : rows.findIndex((r) => r.tier === 2)
}
// Measure the arc on each side of the aisle so the same chair width
// works on both the straight sides and the tighter bends.
const seatPitch = 0.498
const layout = rows.map(() => new Map<number, { angles: number[]; aisleAfter: number }>())
export function rowLayout(stand: string, row: number) {
  const index = stands.indexOf(stand)
  const cache = layout[row - 1]
  const saved = cache.get(index)
  if (saved) return saved
  const { d, tier } = rows[row - 1]
  const angles: number[] = []
  let aisleAfter = 0
  const tunnel = tier === 0 && tunnelSections.includes(index)
  for (const side of [1, -1]) {
    const center = index * span
    const start = center + side * (tunnel ? tunnelHalfWidth : 0)
    const end = center + (side * span) / 2
    const step = (end - start) / 16
    const lengths = [0]
    for (let i = 1; i <= 16; i++) {
      const a = start + step * i
      const p = bowlXZ(a, d)
      const q = bowlXZ(a - step, d)
      const dx = p.x - q.x
      const dz = p.z - q.z
      lengths.push(lengths[i - 1] + Math.sqrt(dx * dx + dz * dz))
    }
    const inset = tunnel ? 0.26 : 0.79
    const available = lengths[16] - inset - 0.85
    const n = Math.floor(available / seatPitch)
    const half: number[] = []
    for (let i = 0; i < n; i++) {
      const distance = inset + ((i + 0.5) * available) / n
      const j = lengths.findIndex((l) => l >= distance)
      const t = (distance - lengths[j - 1]) / (lengths[j] - lengths[j - 1])
      half.push(start + step * (j - 1 + t))
    }
    angles.push(...(side === 1 ? half.reverse() : half))
    if (side === 1) aisleAfter = angles.length
  }
  const result = { angles, aisleAfter }
  cache.set(index, result)
  return result
}
export function count(stand: string, row: number) {
  return rowLayout(stand, row).angles.length
}
export function seatBlock({ stand, row, seat }: Selection) {
  return seat <= rowLayout(stand, row).aisleAfter ? 0 : 1
}
