import { useCallback, useEffect, useMemo, useState } from 'react'
import type { SeaterEvent } from './catalog'
import { emptyOrder, storageKey, type EventOrder } from './orderStorage'
import { isUnavailable, keyOf, seatPrice, seatsTogether, validSeat, venues, type Seat } from './venues'

export const togetherNotice = 'Seats in one booking must be next to each other in the same row, with no aisle between them.'

function seatChange(event: SeaterEvent, draft: Seat[], seat: Seat): { seats: Seat[] } | { problem: string } {
  const venue = venues[event.venue]
  if (!validSeat(venue, seat) || isUnavailable(event, seat)) return { problem: 'This seat is unavailable.' }
  const key = keyOf(seat)
  const remaining = draft.filter((item) => keyOf(item) !== key)
  if (remaining.length !== draft.length) {
    if (seatsTogether(venue, draft) && !seatsTogether(venue, remaining)) {
      return { problem: 'Remove a seat from either end to keep your group together.' }
    }
    return { seats: remaining }
  }
  const added = [...draft, seat]
  return seatsTogether(venue, added) ? { seats: added } : { problem: togetherNotice }
}

function readOrder(event: SeaterEvent): EventOrder {
  const venue = venues[event.venue]
  function readSeats(value: unknown) {
    if (!Array.isArray(value)) return []
    const seats = value.filter((item) => validSeat(venue, item))
    return [...new Map(seats.map((seat) => [keyOf(seat), seat])).values()]
  }
  try {
    const stored = sessionStorage.getItem(storageKey(event.id))
    const order = stored ? JSON.parse(stored) : emptyOrder
    const booked = readSeats(order?.receipt?.seats)
    if (booked.length && typeof order.receipt.reference === 'string') {
      return { draft: [], receipt: { reference: order.receipt.reference, seats: booked } }
    }
    return { draft: readSeats(order?.draft).filter((seat) => !isUnavailable(event, seat)), receipt: null }
  } catch {
    return emptyOrder
  }
}

export function useEventOrder(event: SeaterEvent) {
  const [order, setOrder] = useState(() => readOrder(event))
  const seats = order.receipt?.seats ?? order.draft
  const selected = useMemo(() => new Set(seats.map(keyOf)), [seats])
  const together = seatsTogether(venues[event.venue], order.draft)

  useEffect(() => {
    function restoreOrder(page: PageTransitionEvent) {
      if (page.persisted) setOrder(readOrder(event))
    }
    window.addEventListener('pageshow', restoreOrder)
    return () => window.removeEventListener('pageshow', restoreOrder)
  }, [event])

  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey(event.id), JSON.stringify(order))
    } catch {
      // The current order remains usable in memory.
    }
  }, [event, order])

  const toggle = useCallback((seat: Seat) => {
    setOrder((current) => {
      if (current.receipt) return current
      const next = seatChange(event, current.draft, seat)
      return 'seats' in next ? { ...current, draft: next.seats } : current
    })
  }, [event])

  const restriction = useCallback((seat: Seat) => {
    const next = seatChange(event, order.draft, seat)
    return 'problem' in next ? next.problem : undefined
  }, [event, order.draft])

  function confirm() {
    const reference = 'ST-' + crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, '0').toUpperCase()
    setOrder((current) => current.receipt || !current.draft.length || !seatsTogether(venues[event.venue], current.draft)
      ? current
      : { draft: [], receipt: { reference, seats: current.draft } })
  }

  return {
    seats,
    selected,
    receipt: order.receipt,
    together,
    total: seats.reduce((amount, seat) => amount + seatPrice(event, seat), 0),
    toggle,
    restriction,
    confirm,
    clear: () => setOrder((current) => current.receipt ? current : emptyOrder),
    restore: (draft: Seat[]) => setOrder((current) =>
      current.receipt || current.draft.length ? current : { draft, receipt: null }),
    reset: () => setOrder(emptyOrder),
  }
}
