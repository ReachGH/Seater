import { Group } from 'three'
import { Surface } from './geometry'
import { bowl, rowCount, rows, span, stands } from './seats'

export const sectionOutlineColor = '#ffbf46'
export const ticketOutlineColor = '#43ed9b'

export function sectionOutline(stand: string, tier: number, color = sectionOutlineColor) {
  const group = new Group()
  const level = rows.slice(0, rowCount(stand)).filter((row) => row.tier === tier)
  const first = level[0]
  const last = level.at(-1)
  if (!first || !last) return null

  const center = stands.indexOf(stand) * span
  const start = center - span / 2 + 0.006
  const end = center + span / 2 - 0.006
  const front = { d: first.d - first.run * 0.44, h: first.h + 0.14 }
  const back = { d: last.d + last.run * 0.44, h: last.h + 0.82 }
  const outline = new Surface()
  const boundary: ReturnType<typeof bowl>[] = []
  const trace = (points: ReturnType<typeof bowl>[]) => {
    boundary.push(...points)
    for (let i = 1; i < points.length; i++) {
      outline.beam(points[i - 1], points[i], 0.32, color, 0.09)
    }
  }
  for (const edge of [front, back]) {
    trace(Array.from({ length: 25 }, (_, i) => bowl(start + (end - start) * i / 24, edge.d, edge.h)))
  }
  for (const angle of [start, end]) {
    trace([bowl(angle, front.d, front.h), ...level.map((row) => bowl(angle, row.d, row.h + 0.14)),
      bowl(angle, back.d, back.h)])
  }
  outline.mesh(group, false, false)
  const target = bowl(center, (front.d + back.d) / 2, (front.h + back.h) / 2)
  const yaw = Math.atan2(-target.x, -target.z)
  return { group, boundary, target, yaw }
}
