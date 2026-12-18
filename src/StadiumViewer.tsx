import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import {
  Armchair,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  CircleHelp,
  Compass,
  Expand,
  Hand,
  MapPin,
  Minus,
  Moon,
  Mouse,
  MousePointer2,
  Plus,
  RotateCcw,
  Share2,
  Shirt,
  Sun,
  UsersRound,
  X,
  Minimize,
} from 'lucide-react'
import '@fontsource-variable/manrope'
import Viewer, { type Controls, type Direction } from './Viewer'
import {
  count,
  normalize,
  path,
  readState,
  rowCount,
  rows,
  span,
  stands,
  type Selection,
  type State,
} from './seats'
import './style.css'
import Tickets, { SeatAction, useTicketOrder } from './Tickets'
import { eventName, eventTime } from './ticketing'

type Change = (patch: Partial<State>) => void

const movementButtons = [
  ['forward', 'Move forward', ArrowUp],
  ['left', 'Move left', ArrowLeft],
  ['back', 'Move backward', ArrowDown],
  ['right', 'Move right', ArrowRight],
  ['up', 'Rise', ChevronUp],
  ['down', 'Descend', ChevronDown],
] as const

function FreeControls({ move }: { move: Controls['move'] }) {
  function stop(direction: Direction, pointer: number) {
    move(direction, 'pointer:' + pointer, false)
  }
  return (
    <div className="free-controls">
      <div className="tile flight-pad" role="group" aria-label="Free view movement">
        {movementButtons.map(([direction, label, Icon]) => (
          <button
            key={direction}
            className={'flight-' + direction}
            type="button"
            aria-label={label}
            title={label}
            onPointerDown={(e) => {
              if (e.button !== 0) return
              e.currentTarget.setPointerCapture(e.pointerId)
              move(direction, 'pointer:' + e.pointerId, true)
            }}
            onPointerUp={(e) => stop(direction, e.pointerId)}
            onPointerCancel={(e) => stop(direction, e.pointerId)}
            onLostPointerCapture={(e) => stop(direction, e.pointerId)}
            onKeyDown={(e) => {
              if (e.key !== ' ' && e.key !== 'Enter') return
              e.preventDefault()
              move(direction, 'button:' + direction, true)
            }}
            onKeyUp={(e) => {
              if (e.key === ' ' || e.key === 'Enter') move(direction, 'button:' + direction, false)
            }}
            onBlur={() => move(direction, 'button:' + direction, false)}
          >
            <Icon />
          </button>
        ))}
      </div>
      <div className="free-instructions">
        <strong>Free view</strong>
        <span>Drag to look · Select a seat to sit</span>
        <span className="flight-keys">WASD to move · Space to rise · Shift to descend</span>
      </div>
    </div>
  )
}

function Plan({ selection, change }: { selection: Selection; change?: Change }) {
  const { stand, row, seat } = selection
  // Same clockwise order as the bowl. B1 is at the top in the initial overview.
  function point(angle: number, depth: number) {
    return [-(91 + depth) * Math.cos(angle), -(49 + depth) * Math.sin(angle)]
  }
  function block(i: number, depth: number, size: number) {
    const a = (i - 0.5) * span,
      b = (i + 0.5) * span
    const outer = depth + size
    return `M${point(a, depth)} A${91 + depth} ${49 + depth} 0 0 1 ${point(b, depth)} L${point(b, outer)} A${91 + outer} ${49 + outer} 0 0 0 ${point(a, outer)}Z`
  }
  const angle = (stands.indexOf(stand) + 0.5 - (seat - 0.5) / count(stand, row)) * span
  const [x, y] = point(angle, -1)
  return (
    <svg
      className={change ? 'plan' : 'mini-plan'}
      viewBox="-126 -88 252 176"
      aria-label={change ? 'Interactive stand map' : undefined}
      aria-hidden={!change}
    >
      <rect x="-86" y="-44" width="172" height="88" rx="44" fill="#3768ac" />
      <rect x="-81" y="-39" width="162" height="78" rx="39" stroke="#7197d4" fill="none" />
      <rect x="-77" y="-35" width="154" height="70" rx="35" fill="#358e75" />
      <g fill="none" stroke="#ecfff9" strokeWidth="1.2">
        <rect x="-52" y="-31" width="104" height="62" fill="#44a87e" />
        <path d="M0 -31V31 M-52 -15H-37V15H-52 M52 -15H37V15H52 M-52 -7H-46V7H-52 M52 -7H46V7H52" />
        <circle r="9" />
        <circle r="1" fill="white" />
      </g>
      {stands.map((s, i) => {
        const [cx, cy] = point(i * span, 12)
        return (
          <g
            key={s}
            className={'section' + (s === stand ? ' selected' : '')}
            role={change && 'button'}
            aria-label={change && 'Stand ' + s.toUpperCase()}
            aria-pressed={change && s === stand}
            tabIndex={change && 0}
            onClick={change && (() => change({ stand: s }))}
            onKeyDown={
              change &&
              ((event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  change({ stand: s })
                }
              })
            }
          >
            <title>Stand {s.toUpperCase()}</title>
            <path d={block(i, 0, 24)} />
            {rowCount(s) === rows.length && <path d={block(i, 24, 9)} />}
            {change && (
              <text x={cx} y={cy} dy="0.35em">
                {s.toUpperCase()}
              </text>
            )}
          </g>
        )
      })}
      {change && (
        <circle
          cx={x}
          cy={y}
          r="4.2"
          fill="var(--yellow)"
          stroke="#122543"
          strokeWidth="2"
          pointerEvents="none"
        />
      )}
    </svg>
  )
}

function Stepper({
  label,
  value,
  max,
  update,
}: {
  label: string
  value: number
  max: number
  update: (v: number) => void
}) {
  return (
    <div className="field">
      <label htmlFor={label}>{label}</label>
      <div className="stepper">
        <button aria-label={'Previous ' + label} disabled={value <= 1} onClick={() => update(value - 1)}>
          <Minus />
        </button>
        <select
          value={value}
          id={label}
          onChange={(e) => {
            update(+e.target.value)
            e.target.blur()
          }}
        >
          {Array.from({ length: max }, (_, i) => (
            <option key={i}>{i + 1}</option>
          ))}
        </select>
        <button aria-label={'Next ' + label} disabled={value >= max} onClick={() => update(value + 1)}>
          <Plus />
        </button>
      </div>
    </div>
  )
}

export default function StadiumViewer() {
  const [state, set] = useState(readState)
  const order = useTicketOrder()
  const { toggleSeat } = order
  const { view, night, crowd, players, lastSeated } = state
  const inside = view === 'seat'
  const free = view === 'free'
  const [open, toggle] = useState(false)
  const [hoverSeat, setHoverSeat] = useState<Selection | null>(null)
  const previewing = inside && !open && hoverSeat !== null
  const displayed = previewing ? hoverSeat : state
  const { stand, row, seat } = displayed
  const tier = ['Lower', 'Middle', 'Upper'][rows[row - 1].tier]
  const [copied, copy] = useState(false)
  const [full, fullscreen] = useState(false)
  const [zoomed, setZoomed] = useState(false)
  const zoomIn = useRef<HTMLButtonElement>(null)
  const controls = useRef<Controls | null>(null)
  const marker = useRef<HTMLButtonElement>(null)
  const preview = useRef<HTMLDivElement>(null)
  const hovering = useRef(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const copyTimer = useRef(0)
  const fade = useRef<HTMLDivElement>(null)
  const movingRef = useRef(false)
  const switchingRef = useRef(false)
  const [moving, setMoving] = useState(false)
  const [switching, setSwitching] = useState(false)
  const busy = moving || switching
  const inputLocked = useCallback(() => movingRef.current || switchingRef.current, [])
  const onMoving = useCallback((active: boolean) => {
    movingRef.current = active
    setMoving(active)
  }, [])
  const switchView = useCallback(
    async (next: State['view'], target?: Selection) => {
      if (inputLocked()) return
      const apply = () => {
        hovering.current = false
        set((s) => normalize({ ...s, ...target, view: next }))
        toggle(false)
      }
      const overlay = fade.current
      if (!overlay || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        apply()
        return
      }
      switchingRef.current = true
      setSwitching(true)
      const cover = overlay.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 110,
        easing: 'ease-in',
        fill: 'forwards',
      })
      try {
        await cover.finished
        flushSync(apply)
        // Give the renderer a frame at the new camera position before revealing it.
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        )
        await overlay.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 180,
          easing: 'ease-out',
        }).finished
      } finally {
        cover.cancel()
        switchingRef.current = false
        setSwitching(false)
      }
    },
    [inputLocked],
  )
  const pickSeat = useCallback(
    (target: Selection, clicked: boolean) => {
      if (inputLocked()) return
      if (clicked && free) {
        void switchView('seat', target)
        return
      }
      if (clicked && !inside) toggleSeat(target)
      hovering.current = !clicked
      set((s) => {
        if (target.stand === s.stand && target.row === s.row && target.seat === s.seat) return s
        return normalize({ ...s, ...target })
      })
    },
    [free, inside, inputLocked, switchView, toggleSeat],
  )
  function change(patch: Partial<State>) {
    if (inputLocked()) return
    hovering.current = false
    set((s) => normalize({ ...s, ...patch }))
  }
  function enter() {
    if (inputLocked()) return
    if (inside) toggle(false)
    else void switchView('seat')
  }
  function overview() {
    void switchView('overview')
  }
  useLayoutEffect(() => {
    // Only delay browser history writes during a sweep across the bowl.
    const sync = () => history.replaceState(null, '', path(state))
    if (!hovering.current) return sync()
    hovering.current = false
    const timer = window.setTimeout(sync, 140)
    return () => window.clearTimeout(timer)
  }, [state])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (inputLocked()) {
        if (e.key === 'Escape' || e.key.startsWith('Arrow')) e.preventDefault()
        return
      }
      if (e.target instanceof HTMLSelectElement || document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey)
        return
      if (e.key === 'Escape') {
        if (open) toggle(false)
        else if (inside || free) overview()
        return
      }
      if (free) return
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return
      e.preventDefault()
      set((s) =>
        normalize({
          ...s,
          seat: s.seat + Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft'),
          row: s.row + Number(e.key === 'ArrowUp') - Number(e.key === 'ArrowDown'),
        }),
      )
    }
    function sync() {
      fullscreen(!!document.fullscreenElement)
    }
    function restore() {
      set(readState())
    }
    window.addEventListener('keydown', key)
    window.addEventListener('popstate', restore)
    document.addEventListener('fullscreenchange', sync)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('popstate', restore)
      document.removeEventListener('fullscreenchange', sync)
    }
  }, [open, inside, free, inputLocked, switchView])
  async function share() {
    history.replaceState(null, '', path(state))
    try {
      await navigator.clipboard.writeText(location.href)
    } catch {
      window.prompt('Copy this view link', location.href)
      return
    }
    copy(true)
    clearTimeout(copyTimer.current)
    copyTimer.current = window.setTimeout(() => copy(false), 2000)
  }
  return (
    <main
      className={
        (night ? 'night ' : '') +
        (inside || free ? 'inside ' : '') +
        (free ? 'free ' : '') +
        (open ? 'open' : '')
      }
      aria-busy={busy}
      inert={busy}
    >
      <div className="scene">
        <Viewer
          state={state}
          marker={marker}
          preview={preview}
          controls={controls}
          inputLocked={inputLocked}
          ticketSeats={order.seats}
          onMoving={onMoving}
          onZoomChange={setZoomed}
          onSeat={pickSeat}
          onPreview={setHoverSeat}
        />
        {(inside || free) && <div className="pin seat-preview" ref={preview} hidden />}
        {view === 'overview' && (
          <button
            ref={marker}
            className="pin"
            aria-label="View selected seat"
            title={`Stand ${stand.toUpperCase()} · Row ${row} · Seat ${seat}`}
            onClick={enter}
          >
            <Armchair size={17} />
            <b>{stand.toUpperCase()}</b>
            <span>
              Row {row} · Seat {seat}
            </span>
          </button>
        )}
      </div>
      <header>
        <div className="identity">
          <img src="/stadium.svg" alt="" width="49" height="49" />
          <div>
            <h1>{eventName}</h1>
            <div className="metadata">
              <MapPin size={14} />
              Morodok Techo National Stadium <i /> {eventTime}
            </div>
            <div className="event-demo">Demo tickets <span>· {eventTime}</span></div>
          </div>
        </div>
        <div className="actions">
          <button
            className="tile help"
            title="Viewer help"
            aria-label="Viewer help"
            onClick={() => dialog.current?.showModal()}
          >
            <CircleHelp />
          </button>
          <button className="tile share" aria-label="Share view" onClick={share}>
            {copied ? <Check /> : <Share2 />}
            <span>{copied ? 'Link copied' : 'Share view'}</span>
          </button>
          <Tickets order={order} preview={(target) => void switchView('seat', target)} />
        </div>
      </header>
      {(inside || free) && (
        <div className="back view-navigation">
          <button className="tile" onClick={overview}>
            <ArrowLeft />
            Overview
          </button>
          {free && lastSeated && (
            <button className="tile last-seat" onClick={() => void switchView('seat', lastSeated)}>
              <MapPin />
              <span>
                <small>Last seat</small>
                {lastSeated.stand.toUpperCase()} · Row {lastSeated.row} · Seat {lastSeated.seat}
              </span>
              <ArrowRight className="last-seat-arrow" />
            </button>
          )}
        </div>
      )}
      {free && (
        <FreeControls
          move={(direction, source, active) => controls.current?.move(direction, source, active)}
        />
      )}
      {open && <button className="scrim" aria-label="Close seat picker" onClick={() => toggle(false)} />}
      <aside
        className={inside && !open ? 'tile seat-picker' : 'tile picker'}
        hidden={free}
        onFocus={() => setHoverSeat(null)}
      >
        {inside && !open && (
          <button
            className="show-map"
            title="Open stand map"
            aria-label="Open stand map"
            onClick={() => toggle(true)}
          >
            <Plan selection={displayed} />
            {previewing && <small>Preview</small>}
          </button>
        )}
        {(!inside || open) && (
          <div className="map-panel">
            <div className="picker-title">
              <Armchair />
              <h2>Choose seats</h2>
              <span>{tier} tier</span>
              <button aria-label="Collapse picker" onClick={() => toggle(false)}>
                <ChevronDown />
              </button>
            </div>
            <Plan selection={state} change={change} />
            {!inside && (
              <p className="seat-guide">
                Click or tap chairs to add or remove them. Green seats are in your order.
              </p>
            )}
          </div>
        )}
        <div className="field">
          <label htmlFor="stand">Stand</label>
          <div className="select">
            <select
              id="stand"
              value={stand}
              onChange={(e) => {
                change({ stand: e.target.value })
                e.target.blur()
              }}
            >
              {[...stands].sort().map((s) => (
                <option key={s} value={s}>
                  {s.toUpperCase()}
                </option>
              ))}
            </select>
            <ChevronDown size={18} />
          </div>
        </div>
        <div className="numbers">
          <Stepper label="Row" max={rowCount(stand)} value={row} update={(row) => change({ row })} />
          <Stepper label="Seat" max={count(stand, row)} value={seat} update={(seat) => change({ seat })} />
        </div>
        <SeatAction selection={state} order={order} />
        <button className="view-seat-action primary" onClick={enter}>
          {inside ? 'Done' : 'View from seat'}
          {inside ? <Check /> : <ArrowRight />}
        </button>
      </aside>
      {view === 'overview' && (
        <div className="tile compact">
          <button onClick={() => toggle(true)} aria-label="Change seat">
            <strong>{stand.toUpperCase()}</strong>
            <i />
            Row {row}
            <i />
            Seat {seat}
            <ChevronUp />
          </button>
          <button className="primary" onClick={enter}>
            View seat <ArrowRight />
          </button>
          <SeatAction selection={state} order={order} />
        </div>
      )}
      <div className="tile toolbar">
        <div className="time">
          <button aria-pressed={!night} onClick={() => change({ night: false })}>
            <Sun />
            Day
          </button>
          <button aria-pressed={night} onClick={() => change({ night: true })}>
            <Moon />
            Night
          </button>
        </div>
        <div className="separator" />
        <button role="switch" aria-checked={crowd} onClick={() => change({ crowd: !crowd })}>
          <UsersRound />
          Crowd
          <span className="switch" />
        </button>
        <button role="switch" aria-checked={players} onClick={() => change({ players: !players })}>
          <Shirt />
          Players
          <span className="switch" />
        </button>
      </div>
      <div className="tools">
        {!free && (
          <button className="tile free-entry" onClick={() => void switchView('free')}>
            <Compass /> Free view
          </button>
        )}
        <div className="zoom-controls">
          <div className="tile zoom">
            <button ref={zoomIn} title="Zoom in" aria-label="Zoom in" onClick={() => controls.current?.zoom(1.18)}>
              <Plus />
            </button>
            <button title="Zoom out" aria-label="Zoom out" onClick={() => controls.current?.zoom(1 / 1.18)}>
              <Minus />
            </button>
          </div>
          {!free && (
            <button
              className="tile reset-zoom"
              inert={!zoomed}
              onClick={(event) => {
                controls.current?.resetZoom()
                if (event.detail === 0) zoomIn.current?.focus()
              }}
            >
              Reset zoom
            </button>
          )}
        </div>
        <button
          className="tile"
          title="Reset view"
          aria-label="Reset view"
          onClick={() => controls.current?.reset()}
        >
          <RotateCcw />
        </button>
        {document.fullscreenEnabled && (
          <button
            className="tile fullscreen"
            title="Fullscreen"
            aria-label="Fullscreen"
            onClick={() => (full ? document.exitFullscreen() : document.documentElement.requestFullscreen())}
          >
            {full ? <Minimize /> : <Expand />}
          </button>
        )}
      </div>
      <div className="hint">
        <MousePointer2 />
        Click chairs to select
        <i />
        <Hand />
        Drag to {inside ? 'look around' : 'orbit'}
        <i />
        <Mouse />
        Scroll to zoom
      </div>
      {copied && (
        <div role="status" className="toast">
          Link copied
        </div>
      )}
      <dialog
        ref={dialog}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close()
        }}
      >
        <div className="dialog-body">
          <button aria-label="Close help" onClick={() => dialog.current?.close()}>
            <X />
          </button>
          <h2>Explore the stadium</h2>
          <p>
            Drag to orbit or look around. Scroll or pinch to zoom. Use the reset button to return to the
            starting angle.
          </p>
          <p>
            Click or tap chairs in the overview to add them to your order. Select the same chair again
            to remove it. Green chairs are in your order and grey chairs are unavailable.
          </p>
          <p>
            In seat view, use the stand, row and seat controls to move. Hover over another seat to see its
            number, then click or tap it to move there. Use <b>Add seat</b> to add the seat you’re viewing.
          </p>
          <p>
            Choose a stand on the map or in the list. Pick a row and seat, then select <b>View from seat</b>.
          </p>
          <p>
            Use ← and → to move between seat numbers, ↑ and ↓ to change rows, and Esc to return to the
            overview.
          </p>
          <p>
            In Free view, drag to look and use WASD or the movement buttons. Hold Space to rise or Shift to
            descend. Scroll or pinch to move toward or away from where you’re looking. Click or tap a seat to
            sit there.
          </p>
          <p>Approximate seat views. Stadium dimensions, stand labels and seating layouts are estimates.</p>
        </div>
      </dialog>
      <div className="view-fade" ref={fade} aria-hidden="true" />
    </main>
  )
}
