import { useEffect, useRef, type PointerEvent, type RefObject } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronDown, ChevronUp, RotateCcw, RotateCw } from 'lucide-react'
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
type Action = MoveKey | 'lookLeft' | 'lookRight'
export type MoveVenue = (right: number, up: number, forward: number, seconds: number) => void
export type TurnVenue = (radians: number) => void

export function moveOrbit(pose: OrbitPose, distance: number, right: number, up: number, forward: number, seconds: number) {
  const { yaw, zoom } = pose
  const direction = new Vector3(
    right * Math.cos(yaw) - forward * Math.sin(yaw),
    up,
    -right * Math.sin(yaw) - forward * Math.cos(yaw),
  )
  pose.offset ??= new Vector3()
  pose.offset.addScaledVector(direction.clampLength(0, 1), Math.min(100, distance / zoom * 0.9) * seconds)
}

export function turnOrbit(pose: OrbitPose, distance: number, radians: number) {
  const radius = distance / pose.zoom * Math.cos(pose.pitch)
  const previous = pose.yaw
  pose.yaw += radians
  // Compensate for the orbit so turning keeps the eye in place.
  pose.offset ??= new Vector3()
  pose.offset.x += radius * (Math.sin(previous) - Math.sin(pose.yaw))
  pose.offset.z += radius * (Math.cos(previous) - Math.cos(pose.yaw))
}

const elevationButtons = [
  ['KeyE', 'Move up', ChevronUp],
  ['KeyQ', 'Move down', ChevronDown],
] as const
const lookButtons = [
  ['lookLeft', 'Look left', RotateCcw],
  ['lookRight', 'Look right', RotateCw],
] as const
const stickKeys = { ArrowUp: 'KeyW', ArrowLeft: 'KeyA', ArrowDown: 'KeyS', ArrowRight: 'KeyD' } as const
const turnSpeed = 1.7

export default function VenueMovement({ controls, enabled, reset }: {
  controls: RefObject<{ move: MoveVenue; turn: TurnVenue } | null>
  enabled: boolean
  reset: () => void
}) {
  const held = useRef(new Map<string, Action>())
  const joystick = useRef<HTMLButtonElement>(null)
  const stick = useRef({ pointer: null as number | null, right: 0, forward: 0 })
  const frame = useRef<number | null>(null)
  const last = useRef(0)

  function tick(now: number) {
    frame.current = null
    const seconds = Math.min(0.05, (now - last.current) / 1000)
    last.current = now
    let { right, forward } = stick.current
    let up = 0, turn = 0
    for (const key of new Set(held.current.values())) {
      if (key === 'lookLeft' || key === 'lookRight') {
        turn += key === 'lookLeft' ? 1 : -1
        continue
      }
      const [x, y, z] = directions[key]
      right += x
      up += y
      forward += z
    }
    if (turn) controls.current?.turn(turn * turnSpeed * seconds)
    if (right || up || forward) controls.current?.move(right, up, forward, seconds)
    if (held.current.size || stick.current.pointer !== null) frame.current = requestAnimationFrame(tick)
  }

  function startLoop() {
    if (frame.current !== null) return
    last.current = performance.now() - 16
    tick(performance.now())
  }

  function start(source: string, key: Action) {
    if (!enabled || held.current.has(source)) return
    held.current.set(source, key)
    startLoop()
  }

  function stop(source: string) {
    held.current.delete(source)
    stopIfIdle()
  }

  function stopIfIdle() {
    if (held.current.size || stick.current.pointer !== null || frame.current === null) return
    cancelAnimationFrame(frame.current)
    frame.current = null
  }

  function resetStick() {
    stick.current = { pointer: null, right: 0, forward: 0 }
    joystick.current?.style.removeProperty('--stick-x')
    joystick.current?.style.removeProperty('--stick-y')
  }

  function steer(event: PointerEvent<HTMLButtonElement>) {
    if (stick.current.pointer !== event.pointerId) return
    const bounds = event.currentTarget.getBoundingClientRect()
    const radius = bounds.width * 0.29
    const x = (event.clientX - bounds.left - bounds.width / 2) / radius
    const y = (event.clientY - bounds.top - bounds.height / 2) / radius
    const reach = Math.hypot(x, y)
    const deadZone = 0.15
    const force = Math.max(0, Math.min(1, (reach - deadZone) / (1 - deadZone)))
    const scale = reach > 0 ? force / reach : 0
    stick.current.right = x * scale
    stick.current.forward = -y * scale
    event.currentTarget.style.setProperty('--stick-x', `${x * scale * radius}px`)
    event.currentTarget.style.setProperty('--stick-y', `${y * scale * radius}px`)
  }

  function releaseStick(event: PointerEvent<HTMLButtonElement>) {
    if (stick.current.pointer !== event.pointerId) return
    resetStick()
    stopIfIdle()
  }

  useEffect(() => {
    if (!enabled) return
    function clear() {
      held.current.clear()
      resetStick()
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

  function controlButton([key, label, Icon]: (typeof elevationButtons | typeof lookButtons)[number]) {
    const release = (event: PointerEvent<HTMLButtonElement>) => stop(String(event.pointerId))
    return (
      <button key={key} type="button" className="plain-icon" aria-label={label} disabled={!enabled}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          start(String(event.pointerId), key)
        }}
        onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}
        onClick={(event) => {
          if (event.detail !== 0) return
          if (key === 'lookLeft' || key === 'lookRight') {
            controls.current?.turn(key === 'lookLeft' ? 0.14 : -0.14)
          } else {
            const [x, y, z] = directions[key]
            controls.current?.move(x, y, z, 0.08)
          }
        }}>
        <Icon aria-hidden="true" />
      </button>
    )
  }

  return <div className="venue-movement" role="group" aria-label="Camera movement">
    <div className="venue-translation">
      <button ref={joystick} type="button" className="venue-joystick" disabled={!enabled}
        aria-label="Movement joystick" aria-description="Drag or use the arrow keys to move."
        onPointerDown={(event) => {
          if (!enabled || event.button !== 0 || stick.current.pointer !== null) return
          event.currentTarget.setPointerCapture(event.pointerId)
          stick.current.pointer = event.pointerId
          steer(event)
          startLoop()
        }}
        onPointerMove={steer} onPointerUp={releaseStick} onPointerCancel={releaseStick} onLostPointerCapture={releaseStick}
        onKeyDown={(event) => {
          if (!Object.hasOwn(stickKeys, event.key)) return
          event.preventDefault()
          start('stick:' + event.key, stickKeys[event.key as keyof typeof stickKeys])
        }}
        onKeyUp={(event) => stop('stick:' + event.key)}
        onBlur={() => { for (const key of Object.keys(stickKeys)) stop('stick:' + key) }}
        onClick={(event) => { if (event.detail === 0) controls.current?.move(0, 0, 1, 0.08) }}>
        <ArrowUp className="stick-north" aria-hidden="true" />
        <ArrowLeft className="stick-west" aria-hidden="true" />
        <span className="stick-thumb" aria-hidden="true" />
        <ArrowRight className="stick-east" aria-hidden="true" />
        <ArrowDown className="stick-south" aria-hidden="true" />
      </button>
      <div className="venue-elevation">{elevationButtons.map(controlButton)}</div>
    </div>
    <div className="venue-look" role="group" aria-label="Look around">{lookButtons.map(controlButton)}</div>
  </div>
}
