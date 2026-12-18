import { useEffect, useRef, type RefObject } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronDown, ChevronUp } from 'lucide-react'
import { Vector3 } from 'three'
import type { OrbitPose } from './Viewer'

const directions = {
  KeyW: [0, 0, 1],
  KeyA: [-1, 0, 0],
  KeyS: [0, 0, -1],
  KeyD: [1, 0, 0],
  KeyQ: [0, -1, 0],
  KeyE: [0, 1, 0],
} as const

type MoveKey = keyof typeof directions
export type MoveVenue = (right: number, up: number, forward: number, seconds: number) => void

export function moveOrbit(pose: OrbitPose, distance: number, right: number, up: number, forward: number, seconds: number) {
  const { yaw, zoom } = pose
  const direction = new Vector3(
    right * Math.cos(yaw) - forward * Math.sin(yaw),
    up,
    -right * Math.sin(yaw) - forward * Math.cos(yaw),
  )
  pose.offset ??= new Vector3()
  pose.offset.addScaledVector(direction.normalize(), Math.min(100, distance / zoom * 0.9) * seconds)
}

const movementButtons = [
  ['KeyW', 'Move forward', ArrowUp],
  ['KeyA', 'Move left', ArrowLeft],
  ['KeyS', 'Move back', ArrowDown],
  ['KeyD', 'Move right', ArrowRight],
  ['KeyE', 'Move up', ChevronUp],
  ['KeyQ', 'Move down', ChevronDown],
] as const

export default function VenueMovement({ controls, enabled, reset }: {
  controls: RefObject<{ move: MoveVenue } | null>
  enabled: boolean
  reset: () => void
}) {
  const held = useRef(new Map<string, MoveKey>())
  const frame = useRef<number | null>(null)
  const last = useRef(0)

  function tick(now: number) {
    frame.current = null
    const seconds = Math.min(0.05, (now - last.current) / 1000)
    last.current = now
    let right = 0, up = 0, forward = 0
    for (const key of new Set(held.current.values())) {
      const [x, y, z] = directions[key]
      right += x
      up += y
      forward += z
    }
    if (right || up || forward) controls.current?.move(right, up, forward, seconds)
    if (held.current.size) frame.current = requestAnimationFrame(tick)
  }

  function start(source: string, key: MoveKey) {
    if (!enabled || held.current.has(source)) return
    held.current.set(source, key)
    if (frame.current !== null) return
    last.current = performance.now() - 16
    tick(performance.now())
  }

  function stop(source: string) {
    held.current.delete(source)
    if (held.current.size || frame.current === null) return
    cancelAnimationFrame(frame.current)
    frame.current = null
  }

  useEffect(() => {
    if (!enabled) return
    function clear() {
      held.current.clear()
      if (frame.current !== null) cancelAnimationFrame(frame.current)
      frame.current = null
    }
    function down(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
          event.target instanceof Element && event.target.closest('input, select, textarea, [contenteditable]')) return
      if (event.code === 'Escape') {
        clear()
        reset()
      } else if (Object.hasOwn(directions, event.code)) {
        event.preventDefault()
        start(event.code, event.code as MoveKey)
      }
    }
    function up(event: KeyboardEvent) { stop(event.code) }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    document.addEventListener('visibilitychange', clear)
    return () => {
      clear()
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', clear)
      document.removeEventListener('visibilitychange', clear)
    }
  }, [controls, enabled, reset])

  return <div className="venue-movement" role="group" aria-label="Camera movement">
    {movementButtons.map(([key, label, Icon]) => (
      <button key={key} type="button" className="plain-icon" data-direction={key} aria-label={label} disabled={!enabled}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          start(String(event.pointerId), key)
        }}
        onLostPointerCapture={(event) => stop(String(event.pointerId))}
        onClick={(event) => {
          if (event.detail !== 0) return
          const [x, y, z] = directions[key]
          controls.current?.move(x, y, z, 0.08)
        }}>
        <Icon aria-hidden="true" />
      </button>
    ))}
  </div>
}
