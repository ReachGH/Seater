import { useRef } from 'react'
import { ArrowRight, Check, Eye, Minus, Plus, Ticket, X } from 'lucide-react'
import type { Selection } from './seats'
import { events, firstEventId } from './catalog'
import { togetherNotice, useEventOrder } from './eventOrder'
import { eventName, eventTime, isSold, seatKey, seatLabel, seatPrice } from './ticketing'
import './tickets.css'

const friendly = events.find((event) => event.id === firstEventId)!

export function useTicketOrder() {
  const order = useEventOrder(friendly)
  return { ...order, booking: order.receipt, toggleSeat: order.toggle }
}

type TicketOrder = ReturnType<typeof useTicketOrder>

export function SeatAction({ selection, order }: { selection: Selection; order: TicketOrder }) {
  const selected = order.seats.some((seat) => seatKey(seat) === seatKey(selection))
  const sold = isSold(selection)
  const text = sold ? 'Seat unavailable'
    : order.booking ? (selected ? 'Booked seat' : 'Booking confirmed')
    : selected ? 'Remove seat' : 'Add seat'
  return (
    <button
      className="seat-action"
      aria-label={text + ' · ' + seatLabel(selection)}
      disabled={!!order.restriction(selection) || !!order.booking}
      title={order.restriction(selection)}
      data-selected={selected}
      onClick={() => {
        const { stand, row, seat } = selection
        order.toggleSeat({ stand, row, seat })
      }}
    >
      {!sold && !order.booking && (selected ? <Minus /> : <Plus />)}
      {text}
      {!sold && !order.booking && <strong>${seatPrice(selection)}</strong>}
    </button>
  )
}

export default function Tickets({ order, preview }: {
  order: TicketOrder
  preview: (target: Selection) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const { booking, seats, total } = order
  const quantity = seats.length + (seats.length === 1 ? ' seat' : ' seats')
  return (
    <>
      <button className="tile ticket-trigger" onClick={() => dialog.current?.showModal()} aria-haspopup="dialog">
        <Ticket />{booking ? 'My tickets' : 'Order'} <b>{seats.length}</b>
        {seats.length > 0 && !booking && <span className="order-amount">${total}</span>}
      </button>
      <span className="ticket-announcement" role="status">
        {!booking && quantity + ' selected · USD $' + total}
      </span>
      <dialog ref={dialog} className="tickets" aria-labelledby="order-title">
        <div className="match">
          <button aria-label="Close order" onClick={() => dialog.current?.close()}><X /></button>
          <p>{eventName}</p>
          <h2 id="order-title">{booking ? 'Your tickets' : 'Review your order'}</h2>
          <p>{eventTime} · Demo event</p>
        </div>
        <div className="order">
          {booking && (
            <div className="receipt" role="status">
              <Check /> Booking confirmed <strong>{booking.reference}</strong>
            </div>
          )}
          {seats.length === 0 && <p>Choose seats in the 3D stadium to start your order.</p>}
          {seats.map((seat) => (
            <div className="ticket-line entry" key={seatKey(seat)}>
              <button onClick={() => {
                dialog.current?.close()
                preview(seat)
              }} aria-label={'Preview ' + seatLabel(seat)}>
                <Eye />{seatLabel(seat)}
              </button>
              <strong>${seatPrice(seat)}</strong>
              {!booking && (
                <button aria-label={'Remove ' + seatLabel(seat)} disabled={!!order.restriction(seat)}
                  title={order.restriction(seat)} onClick={() => order.toggleSeat(seat)}><X /></button>
              )}
            </div>
          ))}
          <div className="ticket-line total">
            {quantity} <strong>USD ${total}</strong>
          </div>
          {booking ? (
            <>
              <p>Demo tickets · Invalid for entry</p>
              <button className="primary" onClick={() => dialog.current?.close()}>Back to stadium</button>
              <button className="secondary" onClick={order.reset}>Start a new demo order</button>
            </>
          ) : (
            <>
              {seats.length > 0 && (
                <>
                  <p>{togetherNotice}</p>
                  <button className="primary" disabled={!order.together} onClick={order.confirm}>Confirm demo booking <ArrowRight /></button>
                  <button className="secondary" onClick={order.clear}>Clear seats</button>
                </>
              )}
              <button className={seats.length ? 'secondary' : 'primary'} onClick={() => dialog.current?.close()}>
                {seats.length ? 'Keep choosing seats' : 'Choose seats'}
              </button>
            </>
          )}
        </div>
      </dialog>
    </>
  )
}
