import { Vector3 } from 'three'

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

export function bowl(a: number, depth: number, height: number) {
  const c = Math.cos(a),
    s = Math.sin(a)
  return new Vector3(c * (100 + depth + 16 * s * s), height, s * (59 + depth + 13 * c * c))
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
const layout = rows.map(({ d, tier }) =>
  stands.map((_, index) => {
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
        lengths.push(lengths[i - 1] + bowl(a, d, 0).distanceTo(bowl(a - step, d, 0)))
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
    return { angles, aisleAfter }
  }),
)
export function count(stand: string, row: number) {
  return layout[row - 1][stands.indexOf(stand)].angles.length
}
export function seatBlock({ stand, row, seat }: Selection) {
  return seat <= layout[row - 1][stands.indexOf(stand)].aisleAfter ? 0 : 1
}
export function position({ stand, row, seat }: Selection) {
  const { d, h } = rows[row - 1]
  const a = layout[row - 1][stands.indexOf(stand)].angles[seat - 1]
  const point = bowl(a, d, h)
  const tangent = bowl(a + 0.001, d, h).sub(point)
  const yaw = Math.atan2(tangent.z, -tangent.x)
  return { point, yaw }
}
export type State = Selection & {
  view: 'seat' | 'overview' | 'free'
  lastSeated?: Selection
  night: boolean
  crowd: boolean
  players: boolean
}
function normalizeSelection(s: Selection): Selection {
  const row = clamp(s.row, 1, rowCount(s.stand))
  return { stand: s.stand, row, seat: clamp(s.seat, 1, count(s.stand, row)) }
}
export function normalize(s: State) {
  const selection = normalizeSelection(s)
  return { ...s, ...selection, lastSeated: s.view === 'seat' ? selection : s.lastSeated }
}
export function readState(): State {
  const p = new URLSearchParams(location.search)
  const stand = p.get('stand')?.toLowerCase() || 'b1'
  const view = p.get('view')
  const [lastStand, lastRow, lastNumber] = (p.get('last') ?? '').split('.')
  const row = Number(lastRow)
  const seat = Number(lastNumber)
  const lastSeated =
    stands.includes(lastStand) &&
    Number.isSafeInteger(row) &&
    row > 0 &&
    Number.isSafeInteger(seat) &&
    seat > 0
      ? normalizeSelection({ stand: lastStand, row, seat })
      : undefined
  return normalize({
    stand: stands.includes(stand) ? stand : 'b1',
    row: parseInt(p.get('row') || '') || 11,
    seat: parseInt(p.get('seat') || '') || 33,
    view: view === 'seat' || view === 'free' ? view : 'overview',
    lastSeated,
    night: p.get('time') === 'night',
    crowd: p.get('crowd') === 'on',
    players: p.get('players') !== 'off',
  })
}
export function path(s: State) {
  const params = new URLSearchParams({
    stand: s.stand,
    row: String(s.row),
    seat: String(s.seat),
    view: s.view,
    time: s.night ? 'night' : 'day',
    crowd: s.crowd ? 'on' : 'off',
    players: s.players ? 'on' : 'off',
  })
  if (s.view !== 'seat' && s.lastSeated) {
    const { stand, row, seat } = s.lastSeated
    params.set('last', [stand, row, seat].join('.'))
  }
  return '/viewer?' + params
}
