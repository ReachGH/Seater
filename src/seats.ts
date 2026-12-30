import { Vector3 } from 'three'
import { bowlXZ, clamp, count, rowCount, rowLayout, rows, stands, type Selection } from './stadiumLayout.ts'
export * from './stadiumLayout.ts'

export function bowl(a: number, depth: number, height: number) {
  const { x, z } = bowlXZ(a, depth)
  return new Vector3(x, height, z)
}
export function position({ stand, row, seat }: Selection) {
  const { d, h } = rows[row - 1]
  const a = rowLayout(stand, row).angles[seat - 1]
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
