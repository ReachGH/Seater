import { rows, type Selection } from './seats'

export const eventName = 'Cambodia vs Thailand'
export const eventTime = 'Sat 16 Jan 2027 · 7:00 pm'

export function seatKey({ stand, row, seat }: Selection) {
  return `${stand}.${row}.${seat}`
}

export function seatLabel({ stand, row, seat }: Selection) {
  return `${stand.toUpperCase()} · Row ${row} · Seat ${seat}`
}

export function seatPrice({ row }: Selection) {
  return [25, 18, 12][rows[row - 1].tier]
}

export function isSold({ seat, row }: Selection) {
  return (seat + row) % 7 === 0
}
