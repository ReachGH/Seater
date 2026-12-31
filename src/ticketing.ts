import { rows, type Selection } from './seats'
import { stadiumEvent } from './catalog'
import { isUnavailable } from './venues'

export const eventName = stadiumEvent.name
export const eventTime = stadiumEvent.date + ' \u00b7 ' + stadiumEvent.time

export function seatKey({ stand, row, seat }: Selection) {
  return `${stand}.${row}.${seat}`
}

export function seatLabel({ stand, row, seat }: Selection) {
  return `${stand.toUpperCase()} · Row ${row} · Seat ${seat}`
}

export function seatPrice({ row }: Selection) {
  return [25, 18, 12][rows[row - 1].tier]
}

export function isSold(seat: Selection) {
  return isUnavailable(stadiumEvent, seat)
}
