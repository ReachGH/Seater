import { Canvas, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import * as T from 'three'
import Viewer, { panOrbit, type Controls, type OrbitPose } from './Viewer'
import { isNightEvent, type SeaterEvent } from './catalog'
import { disposeGroup, riverstageBackrest, selectedChairChecks, selectedChairColor } from './chairs'
import { pickNearTouch, V } from './geometry'
import { buildSeatedVenue } from './riverstage'
import { lawnHeight } from './riverLayout'
import { sectionOutlineColor, ticketOutlineColor } from './sectionOutline'
import { createUnavailableMarker } from './unavailableMarker'
import { moveOrbit, turnOrbit, type MoveVenue, type TurnVenue } from './orbit'
import SeatView, { type Sightline } from './SeatView'
import SeatTarget from './SeatTarget'
import { isUnavailable, keyOf, type Seat } from './venues'

export type VenueControls = { zoom: (factor: number) => void; reset: () => void; resetView: () => void; move: MoveVenue; turn: TurnVenue }
type Props = {
  event: SeaterEvent
  crowd: boolean
  performers: boolean
  anchor: Seat
  focus: Seat | null
  inspectedSeat: Seat | null
  sightline: Sightline | null
  seats: Seat[]
  selected: ReadonlySet<string>
  pose: RefObject<OrbitPose | null>
  controls: RefObject<VenueControls | null>
  onZoom: (zoomed: boolean) => void
  onPick: (seat: Seat) => void
  onHover: (seat: Seat | null) => void
  onLost: () => void
}

const idle = () => false
const noop = () => {}

function StadiumPicker({ event, crowd, performers, anchor, focus, inspectedSeat, sightline, seats, pose, controls, onZoom, onPick, onHover, onLost }: Props) {
  const stadium = useRef<Controls | null>(null)
  const marker = useRef<HTMLButtonElement>(null)
  const preview = useRef<HTMLDivElement>(null)
  const pick = useRef(onPick)
  useLayoutEffect(() => { pick.current = onPick }, [onPick])
  const onSeat = useCallback((seat: Seat, clicked: boolean) => {
    if (clicked) pick.current(seat)
  }, [])
  const unavailable = useCallback((seat: Seat) => isUnavailable(event, seat), [event])
  const booking = useMemo(() => ({
    pose,
    focus,
    sightline,
    unavailable,
    onLost,
  }), [focus, sightline, onLost, pose, unavailable])

  useLayoutEffect(() => {
    controls.current = {
      zoom: (factor) => stadium.current?.zoom(factor),
      reset: () => stadium.current?.resetZoom(),
      resetView: () => stadium.current?.reset(),
      move: (...movement) => stadium.current?.roam?.(...movement),
      turn: (radians) => stadium.current?.turn?.(radians),
    }
    return () => { controls.current = null }
  }, [controls])

  return (
    <Viewer state={{ ...anchor, view: 'overview', night: isNightEvent(event), crowd, players: performers }}
      controls={stadium} marker={marker} preview={preview} ticketSeats={seats}
      inputLocked={idle} onMoving={noop} onZoomChange={onZoom} onSeat={onSeat} onPreview={onHover}
      booking={booking} inspectedSeat={inspectedSeat} />
  )
}

function SeatedPicker({ event, crowd, performers, focus, inspectedSeat, sightline, seats, selected, pose, controls, onZoom, onPick, onHover, onLost }: Props) {
  const { gl, camera: sharedCamera, size, invalidate } = useThree()
  const camera = sharedCamera as T.PerspectiveCamera
  const night = isNightEvent(event)
  const arena = event.venue === 'gccec'
  const horizon = arena ? '#10101b' : night ? '#243752' : '#d7e8ed'
  const model = useMemo(() => buildSeatedVenue(night, horizon, arena), [night, horizon, arena])
  useLayoutEffect(() => {
    if (model.interior) model.interior.visible = !!sightline
    model.showPeople(crowd, performers, event)
    invalidate()
  }, [model, event, crowd, performers, invalidate, sightline])
  const callbacks = useRef({ onPick, onHover })
  useLayoutEffect(() => { callbacks.current = { onPick, onHover } }, [onPick, onHover])
  useEffect(() => () => disposeGroup(model.group), [model])
  const ticketChecks = useMemo(() => selectedChairChecks(seats.map(model.pose), riverstageBackrest), [seats, model])
  useEffect(() => () => disposeGroup(ticketChecks), [ticketChecks])
  const unavailableMarker = useMemo(createUnavailableMarker, [])
  useEffect(() => () => unavailableMarker.dispose(), [unavailableMarker])
  const section = focus?.stand
  const ticketSection = seats[0]?.stand
  useLayoutEffect(() => {
    for (const [stand, { outline }] of model.blocks) {
      outline.visible = !sightline && (stand === section || stand === ticketSection)
      outline.material.color.set(stand === ticketSection ? ticketOutlineColor : sectionOutlineColor)
    }
    const color = new T.Color()
    for (const [index, seat] of model.seats.entries()) {
      if (selected.has(keyOf(seat))) color.copy(selectedChairColor).multiplyScalar(night ? 2.5 : 1)
      else if (arena && (sightline || (!isUnavailable(event,seat) && seat.stand !== section))) {
        const upper = seat.stand.endsWith('A')
        color.set('#e02733').multiplyScalar((upper ? 0.86 : 1.15) - seat.row * 0.024)
      } else color.set(isUnavailable(event, seat) ? '#666973'
        : !sightline && seat.stand === section ? '#93d8ff' : seat.stand.includes('-') ? '#4884bb' : '#f5fbff')
      model.chairs.setColorAt(index, color)
    }
    model.chairs.instanceColor!.needsUpdate = true
    invalidate()
  }, [event, model, selected, section, ticketSection, invalidate, night, sightline, arena])

  useLayoutEffect(() => {
    if (sightline) return
    const canvas = gl.domElement
    camera.fov = 53
    camera.near = arena && !focus ? 0.35 : 0.08
    camera.updateProjectionMatrix()
    const portrait = size.width < size.height
    const yaw = focus || portrait || arena ? 0 : 0.18
    const pitch = focus ? 1.05 : arena ? 0.93 : portrait ? 0.61 : 0.54
    const current = pose.current ?? { yaw, pitch, zoom: 1 }
    const previousEye = camera.position.clone()
    const previousRotation = camera.quaternion.clone()
    pose.current = current
    const bounds = focus && model.blocks.get(focus.stand)!.bounds
    const centre = bounds ? bounds.getCenter(V()) : arena ? V(0, 3.8, 3) : V(0, 4.5, 5)
    const ray = new T.Raycaster()
    const point = new T.Vector2()
    const pointers = new Map<number, T.Vector2>()
    let press: T.Vector2 | undefined
    let hovered: Seat | null = null
    let flight: number | undefined
    const aspect = Math.max(arena ? 0.25 : 0.45, size.width / Math.max(size.height, 1))
    const extent = bounds?.getSize(V())
    const distance = extent ? Math.max(extent.z * 1.48, extent.x * 1.2 / aspect + 3)
      : arena ? Math.max(78, 83 / aspect + 16) : Math.max(49, 44 / aspect + 13)
    function render() {
      const target = centre.clone()
      if (current.offset) target.add(current.offset)
      camera.position.setFromSphericalCoords(distance / current.zoom, Math.PI / 2 - current.pitch, current.yaw).add(target)
      const eye = camera.position
      const floor = arena ? 0 : eye.z < -102 ? Math.min(5, (-eye.z - 102) * 6 / 13) : lawnHeight(eye.z)
      // Keep the whole bowl centred even when a narrow phone needs a high overview.
      const limit = arena ? Math.max(145, distance / 0.7 + 10) : 145
      const allowed = V(T.MathUtils.clamp(eye.x, -105, 105), T.MathUtils.clamp(eye.y, floor + 0.85, limit - 10),
        T.MathUtils.clamp(eye.z, -115, limit))
      if (!allowed.equals(eye)) {
        current.offset ??= V()
        const correction = allowed.sub(eye)
        current.offset.add(correction)
        eye.add(correction)
        target.add(correction)
      }
      camera.lookAt(target)
      camera.updateMatrixWorld()
      canvas.dataset.eye = camera.position.toArray().join(',')
      canvas.dataset.rotation = camera.quaternion.toArray().join(',')
      canvas.dataset.fov = String(camera.fov)
      invalidate()
    }
    function stopFlight() {
      if (flight !== undefined) cancelAnimationFrame(flight)
      flight = undefined
      delete canvas.dataset.moving
    }
    function zoom(factor: number) {
      stopFlight()
      hover(null)
      const next = T.MathUtils.clamp(current.zoom * factor, 0.7, 2.6)
      current.zoom = Math.abs(next - 1) < 1e-6 ? 1 : next
      onZoom(current.zoom !== 1)
      render()
    }
    function hit(x: number, y: number) {
      const bounds = canvas.getBoundingClientRect()
      point.set((x - bounds.left) / bounds.width * 2 - 1, 1 - (y - bounds.top) / bounds.height * 2)
      ray.setFromCamera(point, camera)
      return model.pick(ray)
    }
    function hover(seat: Seat | null) {
      if (hovered === seat) return
      hovered = seat
      const taken = !!seat && isUnavailable(event, seat)
      if (taken) unavailableMarker.show(model.pose(seat), camera as T.PerspectiveCamera, size.height)
      else unavailableMarker.hide()
      canvas.classList.toggle('picking', !!seat)
      canvas.classList.toggle('seat-unavailable', taken)
      callbacks.current.onHover(seat)
      invalidate()
    }
    function down(e: PointerEvent) {
      if (flight !== undefined) return
      if (e.button !== 0) return
      hover(null)
      const point = new T.Vector2(e.clientX, e.clientY)
      press = pointers.size === 0 ? point.clone() : undefined
      pointers.set(e.pointerId, point)
      canvas.setPointerCapture(e.pointerId)
    }
    function gap() {
      const [a, b] = pointers.values()
      return a.distanceTo(b)
    }
    function move(e: PointerEvent) {
      const previous = pointers.get(e.pointerId)
      if (!previous) {
        if (e.pointerType === 'mouse') hover(hit(e.clientX, e.clientY))
        return
      }
      if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) return
      press = undefined
      const before = pointers.size === 2 ? gap() : 0
      const dx = e.clientX - previous.x
      const dy = e.clientY - previous.y
      previous.set(e.clientX, e.clientY)
      hover(null)
      if (before > 0) zoom(gap() / before)
      else if (pointers.size === 1) {
        if (e.shiftKey) {
          panOrbit(current, camera as T.PerspectiveCamera, dx, dy, distance, size.height)
        } else {
          current.yaw -= dx * 0.005
          current.pitch = T.MathUtils.clamp(current.pitch + dy * 0.004, 0.22, 1.54)
        }
        render()
      }
    }
    function end(e: PointerEvent) {
      if (press && pointers.has(e.pointerId) && e.type === 'pointerup' &&
          Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) {
        const seat = e.pointerType === 'touch' ? pickNearTouch(hit, e.clientX, e.clientY) : hit(e.clientX, e.clientY)
        if (seat) {
          if (isUnavailable(event, seat)) hover(seat)
          callbacks.current.onPick(seat)
        }
      }
      pointers.delete(e.pointerId)
      press = undefined
    }
    function wheel(e: WheelEvent) {
      e.preventDefault()
      const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? size.height : 1)
      zoom(Math.exp(-T.MathUtils.clamp(pixels, -140, 140) * 0.0018))
    }
    const leave = () => hover(null)
    controls.current = { zoom, reset: () => zoom(1 / current.zoom),
      resetView: () => {
        current.yaw = yaw
        current.pitch = pitch
        current.offset = undefined
        zoom(1 / current.zoom)
      },
      move: (right, up, forward, seconds) => {
        if (flight !== undefined) return
        hover(null)
        moveOrbit(current, distance, right, up, forward, seconds)
        render()
      },
      turn: (radians) => {
        if (flight !== undefined) return
        hover(null)
        turnOrbit(current, distance, radians)
        render()
      },
    }
    const animate = canvas.dataset.mode === 'overview' && !matchMedia('(prefers-reduced-motion: reduce)').matches
    canvas.dataset.mode = 'overview'
    canvas.dataset.area = focus ? focus.stand : 'venue'
    render()
    if (animate && previousEye.distanceTo(camera.position) > 0.5) {
      const destination = camera.position.clone()
      const rotation = camera.quaternion.clone()
      camera.position.copy(previousEye)
      camera.quaternion.copy(previousRotation)
      camera.updateMatrixWorld()
      const start = performance.now()
      canvas.dataset.moving = 'true'
      const frame = (now: number) => {
        const progress = Math.min((now - start) / 410, 1)
        const amount = progress * progress * (3 - 2 * progress)
        camera.position.lerpVectors(previousEye, destination, amount)
        camera.quaternion.slerpQuaternions(previousRotation, rotation, amount)
        camera.updateMatrixWorld()
        invalidate()
        if (progress < 1) flight = requestAnimationFrame(frame)
        else stopFlight()
      }
      flight = requestAnimationFrame(frame)
    }
    canvas.addEventListener('wheel', wheel, { passive: false })
    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', end)
    canvas.addEventListener('pointercancel', end)
    canvas.addEventListener('lostpointercapture', end)
    canvas.addEventListener('pointerleave', leave)
    canvas.addEventListener('webglcontextlost', onLost)
    return () => {
      stopFlight()
      leave()
      controls.current = null
      canvas.removeEventListener('wheel', wheel)
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', end)
      canvas.removeEventListener('pointercancel', end)
      canvas.removeEventListener('lostpointercapture', end)
      canvas.removeEventListener('pointerleave', leave)
      canvas.removeEventListener('webglcontextlost', onLost)
    }
  }, [arena, camera, controls, event, focus, sightline, gl, invalidate, model, onLost, onZoom, pose, size, unavailableMarker])

  return (
    <>
      <color attach="background" args={[horizon]} />
      {!arena && <fog attach="fog" args={[horizon, 84, 245]} />}
      <hemisphereLight args={arena ? ['#d5d6ff','#675b7b',1.14] : night ? ['#acc4ff', '#84718f', 0.95] : ['#e1ecff', '#b7aa94', 1.65]} />
      <directionalLight castShadow={!night && !arena} position={[-22, 32, 16]}
        color={night ? '#bbcfff' : '#fff9eb'} intensity={arena ? 1.58 : night ? 0.46 : 2.1}
        shadow-autoUpdate={false} shadow-needsUpdate
        shadow-mapSize-width={2048} shadow-mapSize-height={2048}
        shadow-camera-left={-36} shadow-camera-right={36} shadow-camera-top={36}
        shadow-camera-bottom={-36} shadow-camera-far={100} shadow-normalBias={0.035} />
      {arena && <directionalLight color="#a4acff" intensity={0.78} position={[0, 8, -22]} />}
      <primitive object={model.group} />
      <primitive object={ticketChecks} />
      <primitive object={unavailableMarker.marker} />
      {inspectedSeat && <SeatTarget point={model.pose(inspectedSeat).point} />}
      {sightline && <SeatView venueId={event.venue} {...sightline} onLost={onLost} />}
    </>
  )
}

export default function BookingScene(props: Props) {
  if (props.event.venue === 'stadium') return <StadiumPicker {...props} />
  return (
    <Canvas shadows frameloop="demand" dpr={[1, 1.5]} camera={{ fov: 53, near: 0.08, far: 420 }}
      gl={{ antialias: true, toneMapping: T.NoToneMapping }}>
      <SeatedPicker {...props} />
    </Canvas>
  )
}
