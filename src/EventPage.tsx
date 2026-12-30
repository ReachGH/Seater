import { Component, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft, ArrowRight, Armchair, CalendarDays, Check, ChevronDown, Eye, Map, MapPin, Minus,
  Shirt, List, Music, Plus, Ticket, Users, X,
} from 'lucide-react'
import { firstEventId, money, type SeaterEvent } from './catalog'
import type { VenueControls } from './BookingScene'
import VenueMovement from './VenueMovement'
import type { OrbitPose } from './Viewer'
import { togetherNotice, useEventOrder } from './eventOrder'
import SectionMap, { tierNames } from './SectionMap'
import { rows, tiers } from './stadiumLayout'
import { initialSeat, isUnavailable, keyOf, labelOf, rowSeats, seatPrice, validSeat, venues, type Seat, type Venue } from './venues'
import type { SceneLoad } from './loadScene'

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

function SeatRows({ event, venue, order, preview, previewedSeat, onEmpty }: {
  event: SeaterEvent
  venue: Venue
  order: Order
  preview?: (seat: Seat) => void
  previewedSeat?: string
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
              aria-pressed={previewedSeat === keyOf(seat)}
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

export default function EventPage({ event, scene }: { event: SeaterEvent; scene: SceneLoad }) {
  const order = useEventOrder(event)
  const [initial] = useState(() => readStart(event, order.seats.at(-1)).anchor)
  const [has3D, setHas3D] = useState(!!scene)
  const [BookingScene, setBookingScene] = useState<Awaited<SceneLoad>>(null)
  useEffect(() => {
    scene?.then(component => {
      if (component) setBookingScene(() => component)
      else setHas3D(false)
    })
  }, [scene])
  const [screen, setScreen] = useState(() => readScreen(event))
  const [anchor, setAnchor] = useState<Seat>(initial)
  const [focus, setFocus] = useState<Seat>(initial)
  const [cameraFocus, setCameraFocus] = useState<Seat | null>(null)
  const [mapOpen, setMapOpen] = useState(false)
  const [list, setList] = useState(false)
  const [revealedSeat, setRevealedSeat] = useState<Seat | null>(null)
  const [zoomed, setZoomed] = useState(false)
  const [hover, setHover] = useState<Seat | null>(null)
  const [crowd, setCrowd] = useState(false)
  const [performers, setPerformers] = useState(false)
  const [status, setStatus] = useState('')
  const pickerPose = useRef<OrbitPose | null>(null)
  const venueControls = useRef<VenueControls | null>(null)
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
    setRevealedSeat(null)
    if (viewSeat && has3D) {
      if (!wasPreviewing.current) backToSeats.current?.focus({ preventScroll: true })
      wasPreviewing.current = true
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
  const latest = order.seats.at(-1)
  const ticketTier = latest && event.venue === 'stadium' ? rows[latest.row - 1].tier : 0
  const countLabel = order.seats.length === 1 ? '1 seat' : order.seats.length + ' seats'
  const unavailable3D = useCallback(() => {
    setHas3D(false)
  }, [])
  const showList = list || !has3D
  const previewing = has3D && !!viewSeat
  const canReveal = !!viewSeat && order.selected.has(keyOf(viewSeat))
  const showChair = canReveal && revealedSeat === viewSeat
  const sightline = useMemo(() => viewSeat ? { seat: viewSeat, showChair } : null, [viewSeat, showChair])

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
      if (previewing) closeScreen()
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

  const showVenue = useCallback(() => {
    setZoomed(false)
    setHover(null)
    setStatus('')
    if (cameraFocus) {
      pickerPose.current = null
      setCameraFocus(null)
    } else venueControls.current?.resetView()
  }, [cameraFocus])

  function closeMap() {
    setMapOpen(false)
    mapToggle.current?.focus({ preventScroll: true })
  }

  const { receipt, restriction, toggle } = order
  const pick = useCallback((seat: Seat, fromModel = false) => {
    if (receipt) return
    const problem = restriction(seat)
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
    toggle(seat)
  }, [receipt, restriction, toggle, cameraFocus, event.venue])
  const pickFromModel = useCallback((seat: Seat) => pick(seat, true), [pick])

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
    if (!has3D || (viewSeat && keyOf(viewSeat) === keyOf(seat))) return
    setHover(null)
    setMapOpen(false)
    const next: BookingScreen = { kind: 'preview', seat }
    if (!viewSeat) {
      openScreen(next)
      return
    }
    if (currentScreen(event)) {
      history.replaceState({ ...history.state, seater: { event: event.id, screen: next } }, '')
    } else {
      const url = new URL(location.href)
      url.searchParams.set('stand', seat.stand)
      url.searchParams.set('row', String(seat.row))
      url.searchParams.set('seat', String(seat.seat))
      history.replaceState(history.state, '', url)
    }
    setScreen(next)
  }

  const openSeatView = has3D ? openPreview : undefined
  const previewedSeat = viewSeat ? keyOf(viewSeat) : undefined
  const orderAction = order.receipt ? 'View tickets' : 'Review order'
  const concert = event.venue === 'riverstage'
  const feedback = status || (hover && labelOf(venue, hover) + ' · ' +
    (isUnavailable(event, hover) ? 'Unavailable' : money(event, seatPrice(event, hover))))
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
                  </div>
                </>
              )}
            </div>
            {showList && !previewing && (
              <div className="seat-list" id="numbered-seats">
                {!has3D && <p>3D is unavailable on this device. Choose seats from the list.</p>}
                <label className="section-select">
                  <span>Section</span>
                  <select aria-label="Section" value={section.id} onChange={(event) => changeSection(event.target.value)}>
                    {venue.sections.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                  </select>
                  <ChevronDown aria-hidden="true" />
                </label>
                {rowPicker}
                <div className="list-grid">
                  <SeatButtons seats={rowSeats(venue, focus.stand, focus.row)} event={event} venue={venue} order={order} pick={pick} />
                </div>
                <SeatKey />
              </div>
            )}
            {has3D && (
              <div hidden={showList && !previewing}
                className={'seat-viewport ' + (previewing ? 'preview-viewport' : 'full-venue-viewport')}
                aria-label={previewing ? '3D seat sightline' : 'Interactive 3D seat picker'}>
                <ViewBoundary onError={unavailable3D}>
                  {BookingScene ? (
                    <BookingScene event={event} anchor={anchor} focus={cameraFocus} seats={order.seats} selected={order.selected}
                      crowd={crowd} performers={performers}
                      pose={pickerPose} controls={venueControls} sightline={sightline}
                      onPick={pickFromModel}
                      onHover={setHover} onZoom={setZoomed} onLost={unavailable3D} />
                  ) : <div className="scene-loading" role="status">Loading 3D view…</div>}
                </ViewBoundary>
                {previewing && canReveal && (
                  <button className="seater-secondary show-glowing-seat" onClick={() => setRevealedSeat(showChair ? null : viewSeat)}>
                    {showChair ? <Eye aria-hidden="true" /> : <Armchair aria-hidden="true" />}
                    {showChair ? 'Back to seat view' : 'Show selected seat'}
                  </button>
                )}
                {!previewing && !showList && (
                  <>
                    {feedback && <p className="pick-feedback">{feedback}</p>}
                    <VenueMovement controls={venueControls} enabled={!reviewing && !mapOpen} reset={showVenue} />
                    <div className="pick-zoom">
                      <button className="reset-picking-zoom" inert={!zoomed}
                        onClick={() => venueControls.current?.reset()}>Reset zoom</button>
                      <button className="plain-icon" aria-label="Zoom in" onClick={() => venueControls.current?.zoom(1.2)}><Plus /></button>
                      <button className="plain-icon" aria-label="Zoom out" onClick={() => venueControls.current?.zoom(1 / 1.2)}><Minus /></button>
                    </div>
                  </>
                )}
              </div>
            )}
            {has3D && <div className="picker-footer">
              {(!showList || previewing) && <>
                <button type="button" aria-pressed={crowd} onClick={() => setCrowd(value => !value)}>
                  <Users aria-hidden="true" />Crowd
                </button>
                <button type="button" aria-pressed={performers} onClick={() => setPerformers(value => !value)}>
                  {concert ? <Music aria-hidden="true" /> : <Shirt aria-hidden="true" />}
                  {concert ? 'Musicians' : 'Players'}
                </button>
              </>}
              {!previewing && <button type="button" className="picker-list-link"
                aria-label={showList ? 'Back to 3D' : 'Choose by seat number'} onClick={() => {
                setList(!list)
                setMapOpen(false)
                setStatus('')
                setHover(null)
              }}>{showList ? <><ArrowLeft aria-hidden="true" />Back to 3D</> : <><List aria-hidden="true" />Seat list</>}</button>}
            </div>}
          </section>
          <aside className="booking-sidebar order-card" aria-label="Order summary">
            <div className="booking-sidebar-scroll">
              <section ref={mapRegion} className={'section-guide' + (mapOpen ? ' map-open' : '')} id="section-guide" aria-labelledby="map-title"
                onKeyDown={(event) => { if (event.key === 'Escape' && mapOpen) closeMap() }}>
                <div className="section-guide-title">
                  <h2 id="map-title">Choose a section</h2>
                  <button className="plain-icon section-map-close" aria-label="Close section map" onClick={closeMap}><X /></button>
                </div>
                <SectionMap venue={event.venue} section={section.id} tier={activeTier}
                  ticketSection={latest?.stand} ticketTier={ticketTier}
                  choose={(id, tier) => changeSection(id, true, tier)} />
                <div className="tier-key">
                  {event.venue === 'stadium' && <div>
                    {tierNames.map((name, tier) => <span key={name} data-tier={tier}>{name}</span>)}
                  </div>}
                  <div>
                    <span className="current-section-key">Current section</span>
                    {latest && <span className="ticket-section-key">Your seats</span>}
                  </div>
                </div>
              </section>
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
                <SeatRows event={event} venue={venue} order={order} preview={openSeatView} previewedSeat={previewedSeat}
                  onEmpty={previewing ? () => backToSeats.current?.focus() : focusPicker} />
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
            aria-pressed={previewedSeat === keyOf(latest)}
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
