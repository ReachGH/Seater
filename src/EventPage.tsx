import { Component, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft, ArrowRight, Armchair, CalendarDays, Check, ChevronDown, Eye, Map, MapPin, Minus,
  Shirt, List, Music, Plus, ScanEye, Ticket, Users, X, GraduationCap,
} from 'lucide-react'
import { money, stadiumEvent, type SeaterEvent } from './catalog'
import type { VenueControls } from './BookingScene'
import VenueMovement from './VenueMovement'
import type { OrbitPose } from './Viewer'
import { togetherNotice, useEventOrder } from './eventOrder'
import SectionMap, { tierNames } from './SectionMap'
import { rows, tiers } from './stadiumLayout'
import { initialSeat, isUnavailable, keyOf, labelOf, rowSeats, seatPrice, validSeat, venues, type Seat, type Venue } from './venues'
import { mobileBookingQuery, type SceneLoad } from './loadScene'

type BookingScreen = { kind: 'review' | 'sections' } | { kind: 'preview'; seat: Seat; fromReview?: boolean }

function currentScreen(event: SeaterEvent): BookingScreen | null {
  const saved = history.state?.seater
  if (saved?.event !== event.id) return null
  if (saved.screen?.kind === 'review') return { kind: 'review' }
  if (saved.screen?.kind === 'sections') return { kind: 'sections' }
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
  const legacySeat = event.id === stadiumEvent.id && validSeat(venue, requested) ? requested : null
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
        aria-description={!sold ? restricted : undefined}
        title={!sold ? restricted : undefined}
        onClick={() => pick(seat)}>{seat.seat}{booked && <Check aria-hidden="true" />}</button>
    )
  })
}

function SeatKey({ hasGroup }: { hasGroup: boolean }) {
  return (
    <div className="seat-number-key" aria-label="Seat number key">
      <span data-seat-state="available"><i aria-hidden="true" />Available</span>
      <span data-seat-state="selected"><Check aria-hidden="true" />Selected</span>
      <span data-seat-state="sold"><i aria-hidden="true" />Sold out</span>
      {hasGroup && <span data-seat-state="restricted"><i aria-hidden="true" />Outside your group</span>}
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
            {preview && <button className="seat-view-button" onClick={() => preview(seat)}
              aria-pressed={previewedSeat === keyOf(seat)}
              aria-label={'See your 3D view for ' + labelOf(venue, seat)}>
              <ScanEye aria-hidden="true" /> See your 3D view
            </button>}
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
  const [sceneFailed, setSceneFailed] = useState(scene === null)
  const [BookingScene, setBookingScene] = useState<Awaited<SceneLoad>>(null)
  useEffect(() => {
    scene?.then(component => {
      if (component) setBookingScene(() => component)
      else setSceneFailed(true)
    })
  }, [scene])
  const [screen, setScreen] = useState(() => readScreen(event))
  const [anchor, setAnchor] = useState<Seat>(initial)
  const [focus, setFocus] = useState<Seat>(initial)
  const [cameraFocus, setCameraFocus] = useState<Seat | null>(null)
  const [mobile, setMobile] = useState(() => matchMedia(mobileBookingQuery).matches)
  const [list, setList] = useState(false)
  const [cameraTools, setCameraTools] = useState(false)
  const [mapTier, setMapTier] = useState(0)
  const [showWholeRow, setShowWholeRow] = useState(false)
  const [cleared, setCleared] = useState<Seat[]>([])
  const [revealedSeat, setRevealedSeat] = useState<Seat | null>(null)
  const [zoomed, setZoomed] = useState(false)
  const [hover, setHover] = useState<Seat | null>(null)
  const [crowd, setCrowd] = useState(false)
  const [performers, setPerformers] = useState(event.venue === 'gccec')
  const [status, setStatus] = useState('')
  const pickerPose = useRef<OrbitPose | null>(null)
  const venueControls = useRef<VenueControls | null>(null)
  const dialog = useRef<HTMLDialogElement | null>(null)
  const reviewTitle = useRef<HTMLHeadingElement | null>(null)
  const reviewScroll = useRef<HTMLDivElement | null>(null)
  const backToSeats = useRef<HTMLButtonElement | null>(null)
  const pickerHeading = useRef<HTMLHeadingElement | null>(null)
  const mapToggle = useRef<HTMLButtonElement | null>(null)
  const sectionDialog = useRef<HTMLDialogElement | null>(null)
  const inspectButton = useRef<HTMLButtonElement | null>(null)
  const sectionChosen = useRef(false)
  const closingScreen = useRef(false)
  const wasPreviewing = useRef(false)
  const reviewing = screen?.kind === 'review'
  const mapOpen = screen?.kind === 'sections'
  const previewScreen = screen?.kind === 'preview' ? screen : null
  const viewSeat = previewScreen && (!currentScreen(event) || order.selected.has(keyOf(previewScreen.seat)))
    ? previewScreen.seat : null
  const focusPicker = useCallback(() => pickerHeading.current?.focus(), [])
  const focusReview = useCallback(() => reviewTitle.current?.focus(), [])

  useEffect(() => {
    const query = matchMedia(mobileBookingQuery)
    function update() { setMobile(query.matches) }
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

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
    const modal = sectionDialog.current
    if (mapOpen && !modal?.open) modal?.showModal()
    if (!mapOpen && modal?.open) {
      modal.close()
      if (sectionChosen.current && list) document.getElementById('seat-row')?.focus({ preventScroll: true })
      else if (sectionChosen.current && inspectButton.current?.matches(':enabled')) inspectButton.current.focus({ preventScroll: true })
      else mapToggle.current?.focus({ preventScroll: true })
      sectionChosen.current = false
    }
  }, [mapOpen, list])

  useLayoutEffect(() => {
    setRevealedSeat(null)
    if (viewSeat && !sceneFailed) {
      if (!wasPreviewing.current) backToSeats.current?.focus({ preventScroll: true })
      wasPreviewing.current = true
    } else if (wasPreviewing.current) {
      wasPreviewing.current = false
      if (!reviewing) focusPicker()
    }
  }, [viewSeat, sceneFailed, reviewing, focusPicker])
  useEffect(() => {
    if (sceneFailed && viewSeat && currentScreen(event)?.kind === 'preview' && !closingScreen.current) {
      closingScreen.current = true
      history.back()
    }
  }, [event, sceneFailed, viewSeat])
  useLayoutEffect(() => {
    if (order.receipt && dialog.current?.open) {
      reviewScroll.current?.scrollTo(0, 0)
      focusReview()
    }
  }, [order.receipt, focusReview])
  const venue = venues[event.venue]
  const section = venue.sections.find(({ id }) => focus.stand === id)!
  const activeTier = event.venue === 'stadium' ? rows[focus.row - 1].tier : 0
  const latest = order.seats.at(-1)
  const ticketTier = latest && event.venue === 'stadium' ? rows[latest.row - 1].tier : 0
  const countLabel = order.seats.length === 1 ? '1 seat' : order.seats.length + ' seats'
  const unavailable3D = useCallback(() => {
    setSceneFailed(true)
  }, [])
  const showList = list || sceneFailed
  const previewing = !sceneFailed && !!viewSeat
  const canReveal = !!viewSeat && order.selected.has(keyOf(viewSeat))
  const showChair = canReveal && revealedSeat === viewSeat
  const sightline = useMemo(() => viewSeat ? { seat: viewSeat, showChair } : null, [viewSeat, showChair])

  const chooseRow = useCallback((next: Seat) => {
    pickerPose.current = null
    setZoomed(false)
    setHover(null)
    setStatus('')
    setShowWholeRow(false)
    setAnchor(next)
    setFocus(next)
    setCameraFocus(next)
  }, [])

  function changeSection(id: string, tier = 0) {
    const next = initialSeat(venue, id)
    if (event.venue === 'stadium' && tier > 0) {
      next.row = rows.findIndex((row) => row.tier === tier) + Math.ceil(tiers[tier].rows / 2)
      next.seat = Math.ceil(venue.seatsInRow(id, next.row) / 2)
    }
    if (mobile && isUnavailable(event, next)) {
      const nearby = { ...next, seat: next.seat + 1 }
      next.seat = validSeat(venue, nearby) ? nearby.seat : Math.max(1, next.seat - 1)
    }
    chooseRow(next)
  }

  function chooseMapSection(id: string, tier: number) {
    changeSection(id, tier)
    sectionChosen.current = true
    closeScreen()
  }

  function changeRow(row: number) {
    setStatus('')
    setShowWholeRow(false)
    const next = { ...focus, row, seat: Math.min(focus.seat, venue.seatsInRow(focus.stand, row)) }
    setFocus(next)
    if (cameraFocus && event.venue === 'stadium' && rows[cameraFocus.row - 1].tier !== rows[row - 1].tier) {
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

  function exploreVenue() {
    setList(false)
    setStatus('')
    setHover(null)
  }

  const { receipt, restriction, toggle } = order
  const pick = useCallback((seat: Seat, fromModel = false) => {
    if (receipt) return
    const problem = restriction(seat)
    if (problem) return setStatus(problem)
    setCleared([])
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
  const pickFromModel = useCallback((seat: Seat) => {
    if (mobile) {
      if (!cameraFocus || cameraFocus.stand !== seat.stand ||
          (event.venue === 'stadium' && rows[cameraFocus.row - 1].tier !== rows[seat.row - 1].tier)) chooseRow(seat)
      else {
        setFocus(seat)
        setStatus('')
        setHover(null)
      }
    } else pick(seat, true)
  }, [chooseRow, pick, cameraFocus, event.venue, mobile])

  function openScreen(next: BookingScreen) {
    history.pushState({ ...history.state, seater: { event: event.id, screen: next } }, '')
    setScreen(next)
  }

  function replaceScreen(next: BookingScreen) {
    history.replaceState({ ...history.state, seater: { event: event.id, screen: next } }, '')
    setScreen(next)
  }

  function openSections() {
    setMapTier(activeTier)
    openScreen({ kind: 'sections' })
  }

  function openReview() {
    if (reviewing) return
    if (previewScreen?.fromReview) closeScreen()
    else if (currentScreen(event)?.kind === 'preview') replaceScreen({ kind: 'review' })
    else openScreen({ kind: 'review' })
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
    setCleared(order.seats)
    order.clear()
    setStatus('')
    if (reviewing) focusReview()
    else if (previewing) backToSeats.current?.focus()
    else focusPicker()
  }

  function undoClear() {
    order.restore(cleared)
    setCleared([])
    if (reviewing) focusReview()
    else if (showList) document.getElementById('seat-row')?.focus({ preventScroll: true })
    else focusPicker()
  }

  function openPreview(seat: Seat) {
    if ((viewSeat && keyOf(viewSeat) === keyOf(seat)) || sceneFailed) return
    setHover(null)
    const next: BookingScreen = { kind: 'preview', seat, fromReview: reviewing || previewScreen?.fromReview }
    if (!viewSeat) {
      openScreen(next)
      return
    }
    if (currentScreen(event)) {
      replaceScreen(next)
      return
    } else {
      const url = new URL(location.href)
      url.searchParams.set('stand', seat.stand)
      url.searchParams.set('row', String(seat.row))
      url.searchParams.set('seat', String(seat.seat))
      history.replaceState(history.state, '', url)
    }
    setScreen(next)
  }

  const openSeatView = sceneFailed ? undefined : openPreview
  const previewedSeat = viewSeat ? keyOf(viewSeat) : undefined
  const orderAction = order.receipt ? 'View tickets' : 'Review order'
  const concert = event.venue === 'riverstage'
  const performersName = event.venue === 'gccec' ? 'Graduates' : concert ? 'Musicians' : 'Players'
  const visibleSeats = rowSeats(venue, focus.stand, focus.row)
  const selectedRow = latest?.stand === focus.stand && latest.row === focus.row
  const filterGroup = !!latest && !order.receipt && !showWholeRow
  const canExtend = !!latest && visibleSeats.some((seat) =>
    !order.selected.has(keyOf(seat)) && !order.restriction(seat))
  const rowPrice = money(event, seatPrice(event, focus))
  const focusSelected = order.selected.has(keyOf(focus))
  const focusProblem = order.receipt ? 'Booking confirmed' : restriction(focus)
  const choicesInRow = visibleSeats.filter((seat) => !restriction(seat) || order.selected.has(keyOf(seat)))
  const previousSeat = choicesInRow.filter((seat) => seat.seat < focus.seat).at(-1)
  const nextSeat = choicesInRow.find((seat) => seat.seat > focus.seat)
  const feedback = status || (hover && labelOf(venue, hover) + ' · ' +
    (isUnavailable(event, hover) ? 'Unavailable' : money(event, seatPrice(event, hover))))
  const rowPicker = (
    <label className="section-select">
      <span>Row</span>
      <select id="seat-row" aria-label="Row" value={focus.row} onChange={(event) => changeRow(Number(event.target.value))}>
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
            {event.venue === 'gccec' && <small>Demo guest seating</small>}
            <div className="booking-meta">
              <span><CalendarDays aria-hidden="true" color="#3523bd"  />{event.date} · {event.time}</span>
              <span><MapPin aria-hidden="true" color="#3523bd"  /><span>{event.place}<span className="booking-city">, {event.city}</span></span></span>
            </div>
          </div>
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
                    <ArrowLeft aria-hidden="true" /> {previewScreen?.fromReview ? 'Back to order' : 'Back to seats'}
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
                    {!showList && <button className="seater-secondary section-map-toggle" ref={mapToggle} aria-label="Section map"
                      aria-haspopup="dialog" aria-controls="mobile-sections" aria-expanded={mapOpen} onClick={openSections}>
                      <Map aria-hidden="true" /> Sections
                    </button>}
                  </div>
                </>
              )}
            </div>
            {showList && !previewing && (
              <div className="seat-list" id="numbered-seats">
                <div className="seat-list-header">
                  {sceneFailed && <p className="scene-failure">3D is unavailable. You can still book from this list.{' '}
                    {scene && <button className="seat-preview-link" onClick={() => location.reload()}>Reload 3D</button>}
                  </p>}
                  <div className="seat-list-controls">
                    <label className="section-select desktop-section-select">
                      <span>Section</span>
                      <select aria-label="Section" value={section.id} onChange={(event) => changeSection(event.target.value)}>
                        {venue.sections.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                      </select>
                      <ChevronDown aria-hidden="true" />
                    </label>
                    <button className="seater-secondary section-map-toggle" ref={mapToggle} aria-label="Section map"
                      aria-haspopup="dialog" aria-controls="mobile-sections" aria-expanded={mapOpen} onClick={openSections}>
                      <span>Section {section.label}</span><ChevronDown aria-hidden="true" />
                    </button>
                    {rowPicker}
                    <strong className="row-price">{rowPrice} each</strong>
                  </div>
                  {order.receipt && <div className="group-tools">
                    <p>Booking confirmed. Open your tickets to see the receipt.</p>
                  </div>}
                  {latest && !order.receipt && <div className="group-tools">
                    <p>{selectedRow
                      ? canExtend ? 'Add a seat next to your selection.' : 'There are no adjacent seats left in this row.'
                      : 'Seats in one order must be together in the same row.'}</p>
                    {selectedRow
                      ? <button className="seat-preview-link mobile-row-filter" onClick={() => setShowWholeRow(!showWholeRow)}>
                        {showWholeRow ? 'Show eligible seats' : 'Show all seats'}
                      </button>
                      : <button className="seat-preview-link" onClick={() => chooseRow(latest)}>Go to selected row</button>}
                    <button className="seat-preview-link list-clear" onClick={clearSeats}>Clear seats</button>
                  </div>}
                  {!latest && cleared.length > 0 && <div className="group-tools">
                    <p>Seats cleared.</p><button className="seat-preview-link" onClick={undoClear}>Undo</button>
                  </div>}
                  <div className="seat-list-key" data-filter-group={filterGroup || undefined}>
                    <SeatKey hasGroup={!!latest} />
                    {!sceneFailed && <button className="seater-secondary list-explore" onClick={exploreVenue}>
                      <Eye aria-hidden="true" />Explore 3D
                    </button>}
                  </div>
                </div>
                <div className="list-grid" data-filter-group={filterGroup || undefined}>
                  <SeatButtons seats={visibleSeats} event={event} venue={venue} order={order} pick={pick} />
                </div>
              </div>
            )}
            {!sceneFailed && (
              <div hidden={showList && !previewing}
                className={'seat-viewport ' + (previewing ? 'preview-viewport' : 'full-venue-viewport')}
                aria-label={previewing ? '3D seat sightline' : 'Interactive 3D seat picker'}>
                <ViewBoundary onError={unavailable3D}>
                  {BookingScene ? (
                    <BookingScene event={event} anchor={anchor} focus={cameraFocus} seats={order.seats} selected={order.selected}
                      inspectedSeat={mobile && !showList && !previewing && cameraFocus ? focus : null}
                      crowd={crowd} performers={performers}
                      pose={pickerPose} controls={venueControls} sightline={sightline}
                      onPick={pickFromModel}
                      onHover={setHover} onZoom={setZoomed} onLost={unavailable3D} />
                  ) : <div className="scene-loading">
                    <p role="status">Loading {previewing ? 'your seat view' : 'the 3D venue'}…</p>
                    {!previewing && <button className="seater-secondary" onClick={() => setList(true)}>Choose by seat number</button>}
                  </div>}
                </ViewBoundary>
                {previewing && canReveal && BookingScene && (
                  <button className="seater-secondary show-glowing-seat" onClick={() => setRevealedSeat(showChair ? null : viewSeat)}>
                    {showChair ? <Eye aria-hidden="true" /> : <Armchair aria-hidden="true" />}
                    {showChair ? 'Back to seat view' : 'Show selected seat'}
                  </button>
                )}
                {!previewing && !showList && BookingScene && (
                  <>
                    {feedback && <p className="pick-feedback">{feedback}</p>}
                    {!feedback && !cameraFocus && <p className="pick-feedback mobile-pick-hint">Tap the seating or open Sections.</p>}
                    <div className={'camera-tools' + (cameraTools ? ' camera-tools-open' : '')}>
                      <VenueMovement controls={venueControls} enabled={!reviewing && !mapOpen} reset={showVenue} />
                      <div className="pick-zoom">
                        <button className="reset-picking-zoom desktop-zoom-reset" inert={!zoomed}
                          onClick={() => venueControls.current?.reset()}>Reset zoom</button>
                        <button className="reset-picking-zoom mobile-view-reset" onClick={showVenue}>Reset view</button>
                        <button className="plain-icon" aria-label="Zoom in" onClick={() => venueControls.current?.zoom(1.2)}><Plus /></button>
                        <button className="plain-icon" aria-label="Zoom out" onClick={() => venueControls.current?.zoom(1 / 1.2)}><Minus /></button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
            {mobile && !showList && !previewing && BookingScene && cameraFocus && <div className="seat-inspector">
              <div className="seat-inspector-pick">
                {rowPicker}
                <div className="seat-stepper">
                  <button className="plain-icon" aria-label="Previous available seat" disabled={!previousSeat}
                    onClick={() => previousSeat && setFocus(previousSeat)}><ArrowLeft aria-hidden="true" /></button>
                  <div aria-live="polite"><strong>Seat {focus.seat}</strong><span>{focusSelected ? 'Selected' : rowPrice}</span></div>
                  <button className="plain-icon" aria-label="Next available seat" disabled={!nextSeat}
                    onClick={() => nextSeat && setFocus(nextSeat)}><ArrowRight aria-hidden="true" /></button>
                </div>
                <button className={focusSelected ? 'seater-secondary' : 'seater-primary'} ref={inspectButton}
                  disabled={!!focusProblem} onClick={() => pick(focus)}>{focusSelected ? 'Remove' : 'Add seat'}</button>
              </div>
              {focusProblem && <p className="inspector-note">{focusProblem}</p>}
              {latest && !selectedRow && <button className="seat-preview-link" onClick={() => chooseRow(latest)}>Go to selected row</button>}
            </div>}
            {!sceneFailed && (BookingScene || showList) && <div className={'picker-footer' + (showList && !previewing ? ' list-footer' : '')}>
              {(!showList || previewing) && BookingScene && <>
                <button type="button" className="scene-toggle" aria-label="Crowd" title="Crowd"
                  aria-pressed={crowd} onClick={() => setCrowd(value => !value)}>
                  <Users aria-hidden="true" /><span>Crowd</span>
                </button>
                <button type="button" className="scene-toggle" aria-label={performersName} title={performersName}
                  aria-pressed={performers} onClick={() => setPerformers(value => !value)}>
                  {event.venue === 'gccec' ? <GraduationCap aria-hidden="true" /> : concert ? <Music aria-hidden="true" /> : <Shirt aria-hidden="true" />}
                  <span>{performersName}</span>
                </button>
                {!previewing && <button className="camera-tools-toggle" type="button" aria-expanded={cameraTools}
                  onClick={() => setCameraTools(!cameraTools)}>Camera</button>}
              </>}
              {!previewing && (BookingScene || showList) && <button type="button" className="picker-list-link"
                aria-label={showList ? 'Explore 3D' : 'Choose by seat number'} onClick={() => {
                if (showList) exploreVenue()
                else setList(true)
                setStatus('')
                setHover(null)
              }}>{showList ? <><Eye aria-hidden="true" />Explore 3D</> : <><List aria-hidden="true" />Seat list</>}</button>}
            </div>}
          </section>
          <aside className="booking-sidebar order-card" aria-label="Order summary">
            <div className="booking-sidebar-scroll">
              <section className="section-guide" id="section-guide" aria-labelledby="map-title">
                <div className="section-guide-title">
                  <h2 id="map-title">Choose a section</h2>
                </div>
                <SectionMap venue={event.venue} section={cameraFocus?.stand} tier={activeTier}
                  ticketSection={latest?.stand} ticketTier={ticketTier}
                  choose={(id, tier) => {
                    changeSection(id, tier)
                    if (previewing) closeScreen()
                  }} />
                <div className="tier-key">
                  {event.venue === 'stadium' && <div>
                    {tierNames.map((name, tier) => <span key={name} data-tier={tier}>{name}</span>)}
                  </div>}
                  <div>
                    {cameraFocus && <span className="current-section-key">Current section</span>}
                    {latest && <span className="ticket-section-key">Your seats</span>}
                  </div>
                </div>
              </section>
              <div className="order-details">
                <div className="order-card-title">
                  <Ticket aria-hidden="true" /><h2>Your tickets</h2>
                  {!order.receipt && order.seats.length > 0 &&
                    <button className="seat-preview-link clear-seats" onClick={clearSeats}>Clear seats</button>}
                  {!order.seats.length && cleared.length > 0 &&
                    <button className="seat-preview-link clear-seats" onClick={undoClear}>Undo clear</button>}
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
              <button className={latest && openSeatView ? 'seater-secondary' : 'seater-primary'}
                disabled={!order.seats.length} onClick={openReview}>
                {orderAction} <ArrowRight aria-hidden="true" />
              </button>
            </div>
          </aside>
        </div>
        <div className="mobile-order">
          <div><strong>{money(event, order.total)}</strong><span>{countLabel}</span></div>
          {latest && openSeatView && !previewing && <button className="seater-secondary mobile-preview"
            onClick={() => openSeatView(latest)}><Eye aria-hidden="true" /> Seat view</button>}
          <button disabled={!order.seats.length} className="seater-primary"
            onClick={openReview}>{orderAction}</button>
        </div>
        <p role="status" className="sr-only">{status || countLabel + ' selected · ' + money(event, order.total)}</p>
        <dialog className="section-dialog section-guide" id="mobile-sections" ref={sectionDialog}
          aria-labelledby="mobile-sections-title" onCancel={(event) => { event.preventDefault(); closeScreen() }}
          onClick={(event) => { if (event.target === sectionDialog.current) closeScreen() }}>
          {mapOpen && <div className="section-dialog-content">
            <div className="section-guide-title">
              <h2 id="mobile-sections-title">Choose a section</h2>
              <button className="plain-icon" aria-label="Close section map" onClick={closeScreen}><X /></button>
            </div>
            {event.venue === 'stadium' && <div className="section-tier-options" aria-label="Seating tier" role="group">
              {tierNames.map((name, tier) => <button key={name} className="seater-secondary"
                aria-pressed={tier === mapTier} onClick={() => setMapTier(tier)}>{name}</button>)}
            </div>}
            <details className="section-diagram">
              <summary>View venue map</summary>
              <SectionMap venue={event.venue} section={focus.stand} tier={activeTier} ticketSection={latest?.stand}
                ticketTier={ticketTier} choose={chooseMapSection} />
            </details>
            <div className="section-choices">
              {venue.sections.filter((item) => event.venue !== 'stadium' ||
                item.rows > rows.findIndex((row) => row.tier === mapTier)).map((item) =>
                <button key={item.id} className="seater-secondary" aria-pressed={item.id === focus.stand && mapTier === activeTier}
                  onClick={() => chooseMapSection(item.id, mapTier)}>Section {item.label}</button>)}
            </div>
          </div>}
        </dialog>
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
              {order.receipt && <p>Your demo tickets stay available in this tab.</p>}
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
                  {!order.seats.length && cleared.length > 0 &&
                    <button className="seat-preview-link" onClick={undoClear}>Undo clear</button>}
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
