import { Vector3 } from 'three'
import { firstEventId, type SeaterEvent } from './catalog'
import { count, position, rowCount, rows, seatBlock, stands, type Selection } from './seats'

export type Seat = Selection
export type VenueSection = { id: string; label: string; rows: number }

const stadiumSections = stands.map((id) => ({ id, label: id.toUpperCase(), rows: rowCount(id) }))
const riverSections = ['left', 'centre', 'right'].map((id) => ({
  id,
  label: id[0].toUpperCase() + id.slice(1),
  rows: 6,
}))

export const venues = {
  stadium: {
    sections: stadiumSections,
    seatsInRow: count,
    seatBlock,
    pose: position,
    aim: new Vector3(0, 1.2, 0),
    eyeHeight: 1.21,
  },
  riverstage: {
    sections: riverSections,
    seatsInRow: () => 10,
    seatBlock: () => 0,
    pose({ stand, row, seat }: Seat) {
      const block = riverSections.findIndex(({ id }) => stand === id) - 1
      return { point: new Vector3(block * 7.3 + (seat - 5.5) * 0.57, (row - 1) * 0.19, (row - 1) * 0.9), yaw: 0 }
    },
    aim: new Vector3(0, 2.4, -13),
    eyeHeight: 1.2,
  },
}

export type Venue = (typeof venues)[keyof typeof venues]

export function keyOf({ stand, row, seat }: Seat) {
  return `${stand}.${row}.${seat}`
}

export function labelOf(venue: Venue, { stand, row, seat }: Seat) {
  return `${venue.sections.find(({ id }) => stand === id)?.label} · Row ${row} · Seat ${seat}`
}

export function rowSeats(venue: Venue, stand: string, row: number): Seat[] {
  return Array.from({ length: venue.seatsInRow(stand, row) }, (_, index) => ({ stand, row, seat: index + 1 }))
}

export function seatsTogether(venue: Venue, seats: Seat[]) {
  if (seats.length < 2) return true
  const sorted = [...seats].sort((a, b) => a.seat - b.seat)
  const first = sorted[0]
  const block = venue.seatBlock(first)
  return sorted.every((seat, index) => seat.stand === first.stand && seat.row === first.row &&
    seat.seat === first.seat + index && venue.seatBlock(seat) === block)
}

export function validSeat(venue: Venue, value: unknown): value is Seat {
  if (!value || typeof value !== 'object') return false
  const { stand, row, seat } = value as Seat
  const section = venue.sections.find(({ id }) => stand === id)
  return !!section && Number.isInteger(row) && row >= 1 && row <= section.rows &&
    Number.isInteger(seat) && seat >= 1 && seat <= venue.seatsInRow(stand, row)
}

export function isUnavailable(event: SeaterEvent, { stand, row, seat }: Seat) {
  const section = venues[event.venue].sections.findIndex(({ id }) => stand === id)
  const offset = event.id === firstEventId ? 0 : section * 2 + event.seed
  return (seat + row + offset) % 7 === 0
}

export function seatPrice(event: SeaterEvent, { stand, row }: Seat) {
  if (event.venue === 'riverstage') return stand === 'centre' ? 52 : 38
  return [25, 18, 12][rows[row - 1].tier]
}

export function initialSeat(venue: Venue, section: string): Seat {
  if (venue === venues.riverstage) return { stand: section, row: 3, seat: 5 }
  const row = 11
  return { stand: section, row, seat: section === 'b1' ? 33 : Math.ceil(venue.seatsInRow(section, row) / 2) }
}
