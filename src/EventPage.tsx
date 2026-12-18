import { Component, lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft, ArrowRight, Armchair, CalendarDays, Check, ChevronDown, Eye, List, Map, MapPin, Minus,
  MousePointer2, Move, Plus, Scan, Ticket, X,
} from 'lucide-react'
import { firstEventId, money, type SeaterEvent } from './catalog'
import BookingScene, { type ZoomControls } from './BookingScene'
import type { OrbitPose } from './Viewer'
import { togetherNotice, useEventOrder } from './eventOrder'
import SectionMap, { tierNames } from './SectionMap'
import { rows, tiers } from './seats'
import { initialSeat, isUnavailable, keyOf, labelOf, rowSeats, seatPrice, validSeat, venues, type Seat, type Venue } from './venues'

const SeatView = lazy(() => import('./SeatView'))
type BookingScreen = { kind: 'review' } | { kind: 'preview'; seat: Seat }

function currentScreen(event: SeaterEvent): BookingScreen | null {
  const saved = history.state?.seater
  if (saved?.event !== event.id) return null
  if (saved.screen?.kind === 'review') return { kind: 'review' }
  if (saved.screen?.kind === 'preview' && validSeat(venues[event.venue], saved.screen.seat)) return saved.screen
  return null
}

function readStart(event: SeaterEvent, savedSeat?: Seat) {
  const query = new URLSearchParams(location.search)
  const requested = {
    stand: query.get('stand')?.toLowerCase() ?? '',
    row: Number(query.get('row')),
    seat: Number(query.get('seat')),
  }
  const venue = venues[event.venue]
  const legacySeat = event.id === firstEventId && validSeat(venue, requested) ? requested : null
  return {
    anchor: legacySeat ?? savedSeat ?? initialSeat(venue, event.defaultSection),
    preview: query.get('view') === 'seat' ? legacySeat : null,
  }
}

function readScreen(event: SeaterEvent): BookingScreen | null {
  const screen = currentScreen(event)
  if (screen) return screen
  const { preview } = readStart(event)
  return preview ? { kind: 'preview', seat: preview } : null
}

function supports3D() {
  try {
    const context = document.createElement('canvas').getContext('webgl2')
    if (!context) return false
    context.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}

class ViewBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() { this.props.onError() }
  render() { return this.state.failed ? null : this.props.children }
}

type Order = ReturnType<typeof useEventOrder>

function SeatButtons({ seats, event, venue, order, pick }: {
  seats: Seat[]
  event: SeaterEvent
  venue: Venue
  order: Order
  pick: (seat: Seat) => void
}) {
  return seats.map((seat) => {
    const booked = order.selected.has(keyOf(seat))
    const sold = !booked && isUnavailable(event, seat)
    const restricted = order.restriction(seat)
    const state = booked ? 'selected' : sold ? 'sold' : restricted || order.receipt ? 'restricted' : 'available'
    return (
      <button key={keyOf(seat)} aria-pressed={booked} disabled={!!restricted || !!order.receipt}
        data-seat-state={state}
        aria-label={labelOf(venue, seat) + (sold ? ' · Unavailable' : ' · ' + money(event, seatPrice(event, seat)))}
        title={!sold ? restricted : undefined}
        onClick={() => pick(seat)}>{seat.seat}{booked && <Check aria-hidden="true" />}</button>
    )
  })
}

function SeatKey() {
  return (
    <div className="seat-number-key" aria-label="Seat number key">
      <span data-seat-state="available"><i aria-hidden="true" />Available</span>
      <span data-seat-state="selected"><Check aria-hidden="true" />Selected</span>
      <span data-seat-state="sold"><i aria-hidden="true" />Sold out</span>
    </div>
  )
}

function SeatRows({ event, venue, order, preview, onEmpty }: {
  event: SeaterEvent
  venue: Venue
  order: Order
  preview?: (seat: Seat) => void
  onEmpty: () => void
}) {
  const list = useRef<HTMLUListElement | null>(null)
  const removedIndex = useRef<number | null>(null)
  useLayoutEffect(() => {
    const index = removedIndex.current
    if (index === null) return
    removedIndex.current = null
    const buttons = list.current?.querySelectorAll<HTMLButtonElement>('.remove-seat:not(:disabled)')
    if (buttons?.length) buttons[Math.min(index, buttons.length - 1)].focus()
    else onEmpty()
  }, [order.seats, onEmpty])

  if (!order.seats.length) return null
  return (
    <ul className="selected-seats" ref={list}>
      {order.seats.map((seat, index) => (
        <li key={keyOf(seat)}>
          <div className="seat-row-details">
            <strong>{labelOf(venue, seat)}</strong>
            {preview && <button className="seat-preview-link" onClick={() => preview(seat)}
              aria-label={'Preview ' + labelOf(venue, seat)}><Eye aria-hidden="true" /> Preview seat view</button>}
          </div>
          <span>{money(event, seatPrice(event, seat))}</span>
          {!order.receipt && <button className="plain-icon remove-seat" aria-label={'Remove ' + labelOf(venue, seat)}
            disabled={!!order.restriction(seat)} title={order.restriction(seat)}
            onClick={(event) => {
              if (document.activeElement === event.currentTarget) removedIndex.current = index
              order.toggle(seat)
            }}><X aria-hidden="true" /></button>}
        </li>
      ))}
    </ul>
  )
}

export default function EventPage({ event }: { event: SeaterEvent }) {
  const order = useEventOrder(event)
  const [initial] = useState(() => readStart(event, order.seats.at(-1)).anchor)
  const [has3D, setHas3D] = useState(supports3D)
  const [screen, setScreen] = useState(() => readScreen(event))
  const [anchor, setAnchor] = useState<Seat>(initial)
  const [focus, setFocus] = useState<Seat>(initial)
  const [cameraFocus, setCameraFocus] = useState<Seat | null>(null)
  const [mapOpen, setMapOpen] = useState(false)
  const [panning, setPanning] = useState(false)
  const pan = useRef(false)
  const [list, setList] = useState(false)
  const [zoomed, setZoomed] = useState(false)
  const [hover, setHover] = useState<Seat | null>(null)
  const [status, setStatus] = useState('')
  const pickerPose = useRef<OrbitPose | null>(null)
  const zoomControls = useRef<ZoomControls | null>(null)
  const dialog = useRef<HTMLDialogElement | null>(null)
  const reviewTitle = useRef<HTMLHeadingElement | null>(null)
  const reviewScroll = useRef<HTMLDivElement | null>(null)
  const backToSeats = useRef<HTMLButtonElement | null>(null)
  const pickerHeading = useRef<HTMLHeadingElement | null>(null)
  const mapToggle = useRef<HTMLButtonElement | null>(null)
  const mapRegion = useRef<HTMLElement | null>(null)
  const closingScreen = useRef(false)
  const wasPreviewing = useRef(false)
  const reviewing = screen?.kind === 'review'
  const viewSeat = screen?.kind === 'preview' ? screen.seat : null
  const focusPicker = useCallback(() => pickerHeading.current?.focus(), [])
  const focusReview = useCallback(() => reviewTitle.current?.focus(), [])

  useEffect(() => {
    function restoreScreen() {
      closingScreen.current = false
      setHover(null)
      setScreen(readScreen(event))
    }
    window.addEventListener('popstate', restoreScreen)
    return () => window.removeEventListener('popstate', restoreScreen)
  }, [event])

  useLayoutEffect(() => {
    const modal = dialog.current
    if (reviewing && !modal?.open) modal?.showModal()
    if (!reviewing && modal?.open) {
      modal.close()
      if (!order.seats.length) focusPicker()
    }
  }, [reviewing, order.seats.length, focusPicker])

  useLayoutEffect(() => {
    if (viewSeat && has3D) {
      wasPreviewing.current = true
      backToSeats.current?.focus()
    } else if (wasPreviewing.current) {
      wasPreviewing.current = false
      if (!reviewing) focusPicker()
    }
  }, [viewSeat, has3D, reviewing, focusPicker])
  useEffect(() => {
    if (!has3D && viewSeat && currentScreen(event)?.kind === 'preview' && !closingScreen.current) {
      closingScreen.current = true
      history.back()
    }
  }, [event, has3D, viewSeat])
  useLayoutEffect(() => {
    if (order.receipt && dialog.current?.open) {
      reviewScroll.current?.scrollTo(0, 0)
      focusReview()
    }
  }, [order.receipt, focusReview])
  useLayoutEffect(() => {
    if (mapOpen) mapRegion.current?.querySelector<SVGGElement>('[aria-pressed="true"]')?.focus({ preventScroll: true })
  }, [mapOpen])
  const venue = venues[event.venue]
  const section = venue.sections.find(({ id }) => focus.stand === id)!
  const activeTier = event.venue === 'stadium' ? rows[focus.row - 1].tier : 0
  const row = rowSeats(venue, focus.stand, focus.row)
  const latest = order.seats.at(-1)
  const quickFocus = latest ?? focus
  const quickRow = latest ? rowSeats(venue, latest.stand, latest.row) : row
  const quickSection = venue.sections.find(({ id }) => id === quickFocus.stand)!
  const quickLabel = quickSection.label + ' · Row ' + quickFocus.row
  const quickTier = event.venue === 'stadium' ? rows[quickFocus.row - 1].tier : 0
  const showQuickSection = !cameraFocus || quickFocus.stand !== focus.stand || quickTier !== activeTier
  const quickCentre = latest
    ? (Math.min(...order.seats.map(({ seat }) => seat)) + Math.max(...order.seats.map(({ seat }) => seat))) / 2
    : focus.seat
  const nearbyStart = Math.max(0, Math.min(Math.floor(quickCentre) - 4, quickRow.length - 7))
  const nearby = order.seats.length > 5
    ? quickRow.filter((seat) => !order.selected.has(keyOf(seat)) && !order.restriction(seat))
    : quickRow.slice(nearbyStart, nearbyStart + 7)
  const countLabel = order.seats.length === 1 ? '1 seat' : order.seats.length + ' seats'
  const unavailable3D = useCallback(() => {
    setHas3D(false)
  }, [])
  const showList = list || !has3D
  const previewing = has3D && !!viewSeat

  function changeSection(id: string, fromMap = false, tier = 0) {
    const next = initialSeat(venue, id)
    if (event.venue === 'stadium' && tier > 0) {
      next.row = rows.findIndex((row) => row.tier === tier) + Math.ceil(tiers[tier].rows / 2)
      next.seat = Math.ceil(venue.seatsInRow(id, next.row) / 2)
    }
    pickerPose.current = null
    setZoomed(false)
    setHover(null)
    setStatus('')
    setAnchor(next)
    setFocus(next)
    setCameraFocus(next)
    if (fromMap) {
      setList(false)
      if (mapOpen) closeMap()
    }
  }

  function changeRow(row: number) {
    setStatus('')
    const next = { ...focus, row, seat: Math.min(focus.seat, venue.seatsInRow(focus.stand, row)) }
    setFocus(next)
    if (cameraFocus) {
      pickerPose.current = null
      setZoomed(false)
      setCameraFocus(next)
    }
  }

  function showVenue() {
    pickerPose.current = null
    setZoomed(false)
    setHover(null)
    setStatus('')
    pan.current = false
    setPanning(false)
    setCameraFocus(null)
  }

  function closeMap() {
    setMapOpen(false)
    mapToggle.current?.focus({ preventScroll: true })
  }

  function pick(seat: Seat, fromModel = false) {
    if (order.receipt) return
    const problem = order.restriction(seat)
    if (problem) return setStatus(problem)
    if (fromModel) {
      setFocus(seat)
      if (!cameraFocus || cameraFocus.stand !== seat.stand ||
          (event.venue === 'stadium' && rows[cameraFocus.row - 1].tier !== rows[seat.row - 1].tier)) {
        pickerPose.current = null
        setZoomed(false)
        setCameraFocus(seat)
      }
    }
    setStatus('')
    order.toggle(seat)
  }

  function openScreen(next: BookingScreen) {
    history.pushState({ ...history.state, seater: { event: event.id, screen: next } }, '')
    setScreen(next)
  }

  function openReview() {
    if (!reviewing) openScreen({ kind: 'review' })
  }

  function closeScreen() {
    if (currentScreen(event)) {
      if (closingScreen.current) return
      closingScreen.current = true
      history.back()
    } else if (viewSeat) {
      const url = new URL(location.href)
      url.searchParams.delete('view')
      history.replaceState(history.state, '', url)
      setScreen(null)
    }
  }

  function clearSeats() {
    order.clear()
    setStatus('')
    if (reviewing) focusReview()
    else if (previewing) backToSeats.current?.focus()
    else focusPicker()
  }

  function openPreview(seat: Seat) {
    if (!has3D || previewing) return
    setHover(null)
    setMapOpen(false)
    openScreen({ kind: 'preview', seat })
  }

  const openSeatView = has3D && !previewing ? openPreview : undefined
  const orderAction = order.receipt ? 'View tickets' : 'Review order'
  const message = hover && !previewing
    ? labelOf(venue, hover) + ' · ' + (isUnavailable(event, hover) ? 'Unavailable' : money(event, seatPrice(event, hover)))
    : previewing ? 'Approximate view · Drag to look around'
      : order.receipt ? 'Drag to rotate.' : cameraFocus
      ? panning ? 'Drag to move around. Tap a chair to select it.' : 'Drag to rotate. Tap a chair to select it.'
      : 'Choose a section for a closer view, or tap a chair.'
  const rowPicker = (
    <label className="section-select">
      <span>Row</span>
      <select aria-label="Row" value={focus.row} onChange={(event) => changeRow(Number(event.target.value))}>
        {Array.from({ length: section.rows }, (_, i) => <option key={i + 1}>{i + 1}</option>)}
      </select>
      <ChevronDown aria-hidden="true" />
    </label>
  )

  return (
    <div className="seater booking-shell">
      <main className="booking-page">
        <header className="booking-heading">
          <a href="/" className="back-link" aria-label="All events"><ArrowLeft aria-hidden="true" /><span>All events</span></a>
          <div className="booking-event">
            <h1>{event.name}</h1>
            <div className="booking-meta">
              <span><CalendarDays aria-hidden="true" />{event.date} · {event.time}</span>
              <span><MapPin aria-hidden="true" /><span>{event.place}<span className="booking-city">, {event.city}</span></span></span>
            </div>
          </div>
          <span className="demo-label">Booking demo</span>
        </header>
        <div className="booking-layout">
          <section className="picking-card" aria-labelledby="picker-title">
            <div className="picker-header">
              {previewing && viewSeat ? (
                <>
                  <div>
                    <h2 id="picker-title" tabIndex={-1}>View from your seat</h2>
                    <p>{order.selected.has(keyOf(viewSeat)) && <span className="preview-selected-label"><Check aria-hidden="true" />Selected</span>}
                      {labelOf(venue, viewSeat)}
                    </p>
                  </div>
                  <button className="seater-secondary" ref={backToSeats} onClick={closeScreen}>
                    <ArrowLeft aria-hidden="true" /> Back to seats
                  </button>
                </>
              ) : (
                <>
                  <h2 id="picker-title" className={cameraFocus && !showList ? 'active-section-title' : undefined}
                    tabIndex={-1} ref={pickerHeading}>
                    {cameraFocus && !showList ? 'Section ' + section.label
                      + (event.venue === 'stadium' ? ' · ' + tierNames[activeTier] : '')
                      : order.receipt ? 'Venue' : 'Choose seats'}
                  </h2>
                  <div className="picker-options">
                    <button className="seater-secondary section-map-toggle" ref={mapToggle} aria-label="Section map" aria-controls="section-guide"
                      aria-expanded={mapOpen} onClick={() => setMapOpen(!mapOpen)}>
                      <Map aria-hidden="true" /> Sections
                    </button>
                    <label className="section-select">
                      <span>Section</span>
                      <select aria-label="Section" value={section.id} onChange={(event) => changeSection(event.target.value)}>
                        {venue.sections.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                      </select>
                      <ChevronDown aria-hidden="true" />
                    </label>
                    {has3D && (
                      <button className="seater-secondary view-toggle" onClick={() => {
                        setList(!list)
                        setMapOpen(false)
                        setStatus('')
                        setHover(null)
                      }}>
                        {showList ? <Armchair aria-hidden="true" /> : <List aria-hidden="true" />}
                        {showList ? '3D view' : 'Seat list'}
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
            {previewing && viewSeat ? (
              <div className="seat-viewport preview-viewport" aria-label="3D seat sightline">
                <ViewBoundary onError={unavailable3D}>
                  <Suspense fallback={<div className="scene-loading" role="status">Loading seat view…</div>}>
                    <SeatView key={keyOf(viewSeat)} event={event} seat={viewSeat} selectedSeats={order.seats} onLost={unavailable3D} />
                  </Suspense>
                </ViewBoundary>
              </div>
            ) : showList ? (
              <div className="seat-list" id="numbered-seats">
                {!has3D && <p>3D is unavailable on this device. Choose seats from the list.</p>}
                {rowPicker}
                <div className="list-grid">
                  <SeatButtons seats={row} event={event} venue={venue} order={order} pick={pick} />
                </div>
                <SeatKey />
              </div>
            ) : (
              <div className="seat-viewport full-venue-viewport" aria-label="Interactive 3D seat picker">
                <ViewBoundary onError={unavailable3D}>
                  <BookingScene event={event} anchor={anchor} focus={cameraFocus} seats={order.seats} selected={order.selected}
                    pose={pickerPose} pan={pan} controls={zoomControls}
                    onPick={(seat) => pick(seat, true)}
                    onHover={setHover} onZoom={setZoomed} onLost={unavailable3D} />
                </ViewBoundary>
                {status && <p className="pick-feedback">{status}</p>}
                {cameraFocus && (
                  <>
                    <button className="seater-secondary venue-pan" aria-pressed={panning} onClick={() => {
                      pan.current = !pan.current
                      setPanning(pan.current)
                    }}><Move aria-hidden="true" /> Pan</button>
                    <button className="seater-secondary venue-reset" onClick={showVenue}>
                      <Scan aria-hidden="true" /> Full venue
                    </button>
                  </>
                )}
                <div className="pick-zoom">
                  <button className="reset-picking-zoom" inert={!zoomed}
                    onClick={() => zoomControls.current?.reset()}>Reset zoom</button>
                  <button className="plain-icon" aria-label="Zoom in" onClick={() => zoomControls.current?.zoom(1.2)}><Plus /></button>
                  <button className="plain-icon" aria-label="Zoom out" onClick={() => zoomControls.current?.zoom(1 / 1.2)}><Minus /></button>
                </div>
              </div>
            )}
            <div className="picker-footer">
              <p><MousePointer2 aria-hidden="true" />{showList && !previewing ? 'Select seats next to each other.' : message}</p>
            </div>
          </section>
          <aside className="booking-sidebar order-card" aria-label="Order summary">
            <div className="booking-sidebar-scroll">
              {!previewing && (
                <section ref={mapRegion} className={'section-guide' + (mapOpen ? ' map-open' : '')} id="section-guide" aria-labelledby="map-title"
                  onKeyDown={(event) => { if (event.key === 'Escape' && mapOpen) closeMap() }}>
                  <div className="section-guide-title">
                    <h2 id="map-title">Choose a section</h2>
                    <button className="plain-icon section-map-close" aria-label="Close section map" onClick={closeMap}><X /></button>
                  </div>
                  <SectionMap venue={event.venue} section={section.id} tier={activeTier}
                    ticketSection={latest?.stand} ticketTier={quickTier}
                    choose={(id, tier) => changeSection(id, true, tier)} />
                  {(event.venue === 'stadium' || latest) && <div className="tier-key">
                    {event.venue === 'stadium' && tierNames.map((name, tier) => <span key={name} data-tier={tier}>{name}</span>)}
                    {latest && <span className="ticket-section-key">Your seats</span>}
                  </div>}
                </section>
              )}
              {!previewing && !showList && !order.receipt && (
                <div className="quick-pick" role="group" aria-label="Quick seat selection">
                  <div className="quick-pick-heading">
                    <div>
                      <strong>{order.seats.length ? 'Add seats beside yours' : 'Pick a seat number'}</strong>
                      <span>{latest && quickLabel + ' · '}{money(event, seatPrice(event, quickFocus))} per seat</span>
                    </div>
                    {!latest ? rowPicker : showQuickSection && (
                      <button className="seater-secondary" onClick={() => {
                        pickerPose.current = null
                        setZoomed(false)
                        setHover(null)
                        setStatus('')
                        setFocus(quickFocus)
                        setCameraFocus(quickFocus)
                      }}>Show section</button>
                    )}
                  </div>
                  {nearby.length ? <div className="list-grid quick-seat-grid">
                    <SeatButtons seats={nearby} event={event} venue={venue} order={order} pick={pick} />
                  </div> : <p>No adjacent seats available.</p>}
                  <SeatKey />
                </div>
              )}
              <div className="order-details">
                <div className="order-card-title">
                  <Ticket aria-hidden="true" /><h2>Your tickets</h2>
                  {!order.receipt && order.seats.length > 0 &&
                    <button className="seat-preview-link clear-seats" onClick={clearSeats}>Clear seats</button>}
                </div>
                {!order.seats.length && (
                  <div className="order-empty">
                    <Armchair aria-hidden="true" />
                    <strong>No seats selected</strong>
                    <p>Select seats to start your order.</p>
                  </div>
                )}
                <SeatRows event={event} venue={venue} order={order} preview={openSeatView} onEmpty={focusPicker} />
                {!order.together && <p className="group-note">Your saved seats are separated. Remove seats or clear the order to continue.</p>}
              </div>
            </div>
            <div className="order-footer">
              <div><span>{countLabel}</span><strong>{money(event, order.total)}</strong></div>
              <button className="seater-primary" disabled={!order.seats.length} onClick={openReview}>
                {orderAction} <ArrowRight aria-hidden="true" />
              </button>
            </div>
          </aside>
        </div>
        <div className="mobile-order">
          <div><strong>{money(event, order.total)}</strong><span>{countLabel}</span></div>
          {latest && openSeatView && <button className="seater-secondary mobile-preview"
            onClick={() => openSeatView(latest)}><Eye aria-hidden="true" /> Preview</button>}
          <button disabled={!order.seats.length} className="seater-primary" onClick={openReview}>{orderAction}</button>
        </div>
        <p role="status" className="sr-only">{status || countLabel + ' selected · ' + money(event, order.total)}</p>
        <dialog className="review-dialog" ref={dialog} aria-labelledby="review-title"
          onCancel={(event) => { event.preventDefault(); closeScreen() }}
          onClick={(event) => { if (event.target === dialog.current) closeScreen() }}>
          <div className="review-content">
            <div className="review-title">
              <h2 id="review-title" ref={reviewTitle} tabIndex={-1}>{order.receipt ? 'Booking confirmed' : 'Review your order'}</h2>
              <button className="plain-icon" aria-label="Close order" onClick={closeScreen}><X /></button>
            </div>
            <div className="review-scroll" ref={reviewScroll}>
              <p>{event.name} · {event.date} · {event.time}</p>
              <p>{event.place}, {event.city}</p>
              {order.receipt && <strong className="confirmation" role="status"><Check aria-hidden="true" /> {order.receipt.reference}</strong>}
              <SeatRows event={event} venue={venue} order={order} preview={openSeatView} onEmpty={focusReview} />
            </div>
            <div className="review-footer">
              <div className="review-total"><span>{countLabel}</span><strong>{money(event, order.total)}</strong></div>
              <p>{order.receipt ? 'Demo tickets · Invalid for entry'
                : !order.together ? togetherNotice
                : order.seats.length ? 'Simulated checkout · No payment required' : 'Your order is empty. Add seats to continue.'}</p>
              {order.receipt ? (
                <div className="review-actions">
                  <button className="seater-secondary" onClick={() => { order.reset(); closeScreen() }}>Start over</button>
                  <a className="seater-primary" href="/">Browse events <ArrowRight aria-hidden="true" /></a>
                </div>
              ) : (
                <div className="review-actions">
                  {order.seats.length > 0 &&
                    <button className="seat-preview-link clear-seats" onClick={clearSeats}>Clear seats</button>}
                  <button className="seater-secondary" onClick={closeScreen}>Back to seats</button>
                  {order.seats.length > 0 && (
                    <button className="seater-primary" onClick={order.confirm} disabled={!order.together}>
                      Confirm demo booking <ArrowRight aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </dialog>
      </main>
    </div>
  )
}
