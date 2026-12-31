import { Canvas, useThree, useFrame } from '@react-three/fiber'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import * as T from 'three'
import { clamp, stands, span, position, rows, type Selection, type State } from './seats'
import { sectionOutline, ticketOutlineColor } from './sectionOutline'
import { createUnavailableMarker } from './unavailableMarker'
import SeatTarget from './SeatTarget'
import { moveOrbit, turnOrbit, type MoveVenue, type TurnVenue } from './orbit'
import SeatView, { type Sightline } from './SeatView'
import { disposeGroup, selectedChairChecks, stadiumBackrest } from './chairs'
import { architecture, plaza } from './architecture'
import { stadiumCollision } from './stadiumCollision'
import { seating } from './bowl'
import { field, match } from './field'
import { pickNearTouch, texture, V } from './geometry'

const movementKeys = {
  w: 'forward',
  arrowup: 'forward',
  s: 'back',
  arrowdown: 'back',
  a: 'left',
  arrowleft: 'left',
  d: 'right',
  arrowright: 'right',
  ' ': 'up',
  shift: 'down',
} as const
export type Direction = (typeof movementKeys)[keyof typeof movementKeys]
export type OrbitPose = { yaw: number; pitch: number; zoom: number; offset?: T.Vector3 }

export function panOrbit(pose: OrbitPose, camera: T.PerspectiveCamera, dx: number, dy: number, distance: number, height: number) {
  const scale = 2 * distance / pose.zoom * Math.tan(T.MathUtils.degToRad(camera.fov / 2)) / Math.max(height, 1)
  pose.offset ??= V()
  pose.offset.add(V(-dx, dy, 0).applyQuaternion(camera.quaternion).multiplyScalar(scale))
  pose.offset.clampLength(0, distance * 2)
}
export type Controls = {
  zoom: (factor: number) => void
  reset: () => void
  resetZoom: () => void
  move: (direction: Direction, source: string, active: boolean) => void
  roam?: MoveVenue
  turn?: TurnVenue
}
type Props = {
  state: State
  controls: RefObject<Controls | null>
  marker: RefObject<HTMLButtonElement | null>
  preview: RefObject<HTMLDivElement | null>
  inputLocked: () => boolean
  ticketSeats: Selection[]
  inspectedSeat?: Selection | null
  onMoving: (moving: boolean) => void
  onZoomChange: (zoomed: boolean) => void
  onPreview: (selection: Selection | null) => void
  onSeat: (selection: Selection, clicked: boolean) => void
  booking?: {
    pose: RefObject<OrbitPose | null>
    focus: Selection | null
    sightline: Sightline | null
    unavailable: (seat: Selection) => boolean
    onLost: () => void
  }
}

function createLastSeatMarker() {
  const map = texture(64, 80, (context) => {
    context.beginPath()
    context.moveTo(32, 75)
    context.bezierCurveTo(25, 63, 8, 48, 8, 29)
    context.arc(32, 29, 24, Math.PI, 0)
    context.bezierCurveTo(56, 48, 39, 63, 32, 75)
    context.closePath()
    context.fillStyle = '#10233e'
    context.fill()
    context.strokeStyle = '#67e8f9'
    context.lineJoin = 'round'
    context.lineWidth = 5
    context.stroke()
    context.beginPath()
    context.arc(32, 28, 8, 0, Math.PI * 2)
    context.fillStyle = '#67e8f9'
    context.fill()
  })
  const marker = new T.Sprite(
    new T.SpriteMaterial({
      map,
      transparent: true,
      depthWrite: false,
      sizeAttenuation: false,
    }),
  )
  marker.center.set(0.5, 0)
  marker.scale.set(0.033, 0.04125, 1)
  marker.visible = false
  return marker
}

function build(night: boolean, unavailable?: (seat: Selection) => boolean) {
  const group = new T.Group()
  const ambient = new T.HemisphereLight(
    night ? '#bacfff' : '#f5f9ff',
    night ? '#716986' : '#ddd2c8',
    night ? 0.94 : 1.74,
  )
  const sun = new T.DirectionalLight(night ? '#b7caff' : '#fff9eb', night ? 0.48 : 2.18)
  sun.position.set(115, 190, 150)
  sun.castShadow = !night
  Object.assign(sun.shadow.camera, { left: -220, right: 220, top: 220, bottom: -220, near: 1, far: 550 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.00026
  sun.shadow.normalBias = 0.065
  sun.shadow.radius = 3.5
  sun.shadow.autoUpdate = false
  sun.shadow.needsUpdate = true
  group.add(ambient, sun)
  const map = texture(256, 256, (c) => {
    const g = c.createRadialGradient(128, 128, 0, 128, 128, 128)
    g.addColorStop(0, 'rgba(28,49,82,.58)')
    g.addColorStop(0.78, 'rgba(29,50,80,.38)')
    g.addColorStop(0.86, 'rgba(40,55,79,.18)')
    g.addColorStop(1, 'rgba(62,86,131,0)')
    c.fillStyle = g
    c.fillRect(0, 0, 256, 256)
  })
  const shadow = new T.Mesh(
    new T.PlaneGeometry(460, 450),
    new T.MeshBasicMaterial({ transparent: true, map, depthWrite: false }),
  )
  shadow.rotation.x = -Math.PI / 2
  shadow.position.set(3, -7, -4)
  group.add(shadow)
  const deck = plaza(group, night)
  const { shell, frame, lamps } = architecture(group, night)
  field(group, night)
  const { crowd, pick, highlight, chairDetail, labelEdges, markTickets, markSection, terraces, railings, runs } = seating(group, night, unavailable, !!unavailable)
  const { permittedTravel, slide } = stadiumCollision([...deck, shell, frame, lamps, terraces, railings], runs)
  const players = match()
  const lastSeatMarker = createLastSeatMarker()
  group.add(crowd.group, players.group, lastSeatMarker)
  return { group, crowd, players, sun, shell, permittedTravel, slide, pick, highlight, chairDetail, labelEdges, lastSeatMarker, markTickets, markSection }
}

function Scene({
  state, controls, marker, preview, inputLocked, ticketSeats, inspectedSeat, onMoving, onZoomChange, onSeat, onPreview, booking,
}: Props) {
  const { gl, camera, size, invalidate, setDpr } = useThree()
  const cam = camera as T.PerspectiveCamera
  const { stand, row, seat, view, night, lastSeated } = state
  const inside = view === 'seat'
  const free = view === 'free'
  const firstPerson = inside || free
  const unavailable = booking?.unavailable
  const sightline = booking?.sightline
  const viewSeat = sightline?.seat
  const viewPoint = useMemo(() => viewSeat ? position(viewSeat).point : null, [viewSeat])
  const focus = booking?.focus
  const sectionPose = useMemo(() => focus ? position(focus) : null, [focus])
  const sectionStand = focus?.stand
  const sectionTier = focus ? rows[focus.row - 1].tier : 0
  const ticketStand = booking && ticketSeats[0]?.stand
  const ticketTier = ticketStand ? rows[ticketSeats[0].row - 1].tier : 0
  const outline = useMemo(() => sectionStand ? sectionOutline(sectionStand, sectionTier) : null, [sectionStand, sectionTier])
  const ticketOutline = useMemo(() => ticketStand ? sectionOutline(ticketStand, ticketTier, ticketOutlineColor) : null, [ticketStand, ticketTier])
  const focusHasTickets = !!ticketStand && sectionStand === ticketStand && sectionTier === ticketTier
  const bookingPicker = !!booking
  const ticketChecks = useMemo(() => bookingPicker ? selectedChairChecks(ticketSeats.map(position), stadiumBackrest) : null,
    [bookingPicker, ticketSeats])
  const unavailableMarker = useMemo(() => bookingPicker ? createUnavailableMarker() : null, [bookingPicker])
  useEffect(() => () => { if (outline) disposeGroup(outline.group) }, [outline])
  useEffect(() => () => { if (ticketOutline) disposeGroup(ticketOutline.group) }, [ticketOutline])
  useEffect(() => () => { if (ticketChecks) disposeGroup(ticketChecks) }, [ticketChecks])
  useEffect(() => () => unavailableMarker?.dispose(), [unavailableMarker])
  useLayoutEffect(() => { invalidate() }, [outline, ticketOutline, focusHasTickets, invalidate])
  const model = useMemo(() => build(night, unavailable), [night, unavailable])
  const selection = useMemo(() => ({ stand, row, seat }), [stand, row, seat])
  const selected = useMemo(() => position(selection).point, [selection])
  const eye = useMemo(() => selected.clone().add(V(0, 1.21, 0)), [selected])
  const pose = useRef<OrbitPose>(booking?.pose.current ?? { yaw: 0, pitch: 0, zoom: 1 })
  const freeEye = useRef(V())
  const seatRef = useRef({ stand, selected, selection, eye })
  const maxDpr = Math.min(window.devicePixelRatio, 1.75, Math.sqrt(2600000 / (size.width * size.height)))
  useEffect(
    () => () => {
      model.group.traverse((o) => {
        if (o instanceof T.InstancedMesh) o.dispose()
        if (o instanceof T.Mesh || o instanceof T.Sprite) {
          o.geometry.dispose()
          o.material.map?.dispose()
          o.material.dispose()
        }
      })
      model.sun.shadow.dispose()
    },
    [model],
  )

  const occupiedSeat = inside ? selected : viewPoint ?? sectionPose?.point ?? null
  useLayoutEffect(() => {
    model.chairDetail(occupiedSeat)
    model.crowd.group.visible = state.crowd
    if (state.crowd) model.crowd.arrange(occupiedSeat, bookingPicker)
    invalidate()
  }, [occupiedSeat, state.crowd, model, invalidate, bookingPicker])
  useLayoutEffect(() => {
    model.highlight(free || booking ? null : selection)
    invalidate()
  }, [model, selection, view, free, booking, state.crowd, invalidate])
  useLayoutEffect(() => {
    model.markTickets(ticketSeats)
    invalidate()
  }, [model, ticketSeats, invalidate])
  useLayoutEffect(() => {
    model.markSection(sightline ? undefined : sectionStand, sectionTier)
    invalidate()
  }, [model, sectionStand, sectionTier, sightline, invalidate])
  useLayoutEffect(() => {
    const pin = model.lastSeatMarker
    pin.visible = free && !!lastSeated
    if (pin.visible && lastSeated) {
      const { point, yaw } = position(lastSeated)
      pin.position.copy(point).add(V(Math.sin(yaw) * 0.26, 0.92, Math.cos(yaw) * 0.26))
    }
    invalidate()
  }, [model, free, lastSeated, invalidate])
  useLayoutEffect(() => {
    model.players.group.visible = state.players
    invalidate()
  }, [model, state.players, invalidate])
  useEffect(() => {
    if (!state.players) return
    const timer = setInterval(() => invalidate(), 1000 / 30)
    return () => clearInterval(timer)
  }, [state.players, invalidate])
  useFrame(({ clock }) => {
    if (state.players) model.players.update(clock.elapsedTime)
  })

  // Updating the HTML marker does not require a new WebGL frame or new
  // gesture handlers. Keep active drags intact as selection changes.
  const projectMarker = useCallback(() => {
    if (!marker.current) return
    const v = seatRef.current.selected
      .clone()
      .add(V(0, 0.62, 0))
      .project(cam)
    marker.current.style.left = (v.x + 1) * 50 + '%'
    marker.current.style.top = (1 - v.y) * 50 + '%'
    marker.current.hidden = v.z > 1 || v.z < 0
  }, [cam, marker])

  useLayoutEffect(() => {
    seatRef.current = { stand, selected, selection, eye }
    const canvas = gl.domElement
    if (canvas.dataset.mode !== view || free || booking) return
    if (inside || canvas.dataset.stand !== stand) controls.current?.reset()
    else projectMarker()
    canvas.dataset.stand = stand
  }, [stand, selected, selection, eye, inside, free, view, gl, controls, projectMarker, booking])

  useLayoutEffect(() => {
    if (sightline) return
    const canvas = gl.domElement
    const { width: w, height: h } = size
    const mobile = w <= 800 || h <= 590
    const landscape = mobile && h < 540
    const fit = Math.min((mobile ? w * 0.987 : w - 408) / 393, (h - (mobile ? 205 : 175)) / 280)
    const sectionFov = w < 600 ? 55 : 40
    const sectionPitch = sectionTier === 2 ? 0.29 : sectionTier === 1 ? 0.48 : 0.68
    const sectionView = outline && fitSection(outline)
    const distance = sectionView ? sectionView.distance
      : booking ? Math.max(640, 760 * h / Math.max(w, 1)) : (1.96 * h) / Math.max(0.45, fit)
    const targetCentre = outline?.target ?? V(0, 4, 0)
    function fitSection({ boundary, target, yaw }: NonNullable<ReturnType<typeof sectionOutline>>) {
      const halfHeight = Math.tan(T.MathUtils.degToRad(sectionFov / 2)) * 0.76
      const halfWidth = halfHeight * w / Math.max(h, 1)
      const ray = new T.Raycaster()
      const frame = new T.PerspectiveCamera()
      function atPitch(pitch: number) {
        const direction = V().setFromSphericalCoords(1, Math.PI / 2 - pitch, yaw)
        frame.position.copy(target).add(direction)
        frame.lookAt(target)
        const inverse = frame.quaternion.clone().invert()
        let distance = 24
        for (const point of boundary) {
          const p = point.clone().sub(target).applyQuaternion(inverse)
          distance = Math.max(distance, p.z + Math.max(Math.abs(p.x) / halfWidth, Math.abs(p.y) / halfHeight) + 1)
        }
        return { yaw, pitch, distance, direction }
      }
      for (const pitch of [sectionPitch, sectionPitch * 0.66]) {
        const view = atPitch(pitch)
        const { distance, direction } = view
        ray.far = distance
        ray.set(target.clone().addScaledVector(direction, distance), direction.negate())
        if (ray.intersectObject(model.shell, false).length === 0) return view
      }
      return atPitch(0.08)
    }
    let settle: number | undefined
    let flight: number | undefined
    const destination = new T.PerspectiveCamera()
    let hovered: Selection | undefined
    let press: T.Vector2 | undefined
    const pointer = new T.Vector2()
    const anchor = new T.Vector3()
    const edge = new T.Vector3()
    const upAxis = V(0, 1, 0)
    function hit(x: number, y: number) {
      const rect = canvas.getBoundingClientRect()
      pointer.set(
        (2 * (x - rect.left)) / rect.width - 1,
        1 - (2 * (y - rect.top)) / rect.height,
      )
      return model.pick(pointer, cam, model.shell, sectionPose ? 'seat' : view)
    }
    function clearHover() {
      if (booking && hovered) {
        onPreview(null)
        if (sectionPose) model.highlight(null)
        unavailableMarker?.hide()
        invalidate()
      }
      if (firstPerson && hovered) {
        if (inside) onPreview(null)
        model.highlight(free ? null : seatRef.current.selection)
        invalidate()
      }
      if (preview.current) preview.current.hidden = true
      hovered = undefined
      canvas.classList.remove('picking', 'seat-unavailable')
    }
    function choose(target: Selection, clicked: boolean) {
      // Preserve the orbit when hovering across stands. Only the stand
      // selector and map should automatically reframe the overview.
      if (!booking) canvas.dataset.stand = target.stand
      onSeat(target, clicked)
    }
    function hover(e: PointerEvent) {
      const seat = hit(e.clientX, e.clientY)
      if (!seat) return clearHover()
      const target = seat.selection
      if (target === hovered) return
      if (firstPerson) {
        if (inside) onPreview(target)
        model.highlight(target, true)
        invalidate()
      }
      if (firstPerson && preview.current) {
        const el = preview.current
        const nearby = seat.detail >= 0 || (free && cam.position.distanceToSquared(seat.center) < 144)
        el.classList.toggle('near', nearby)
        anchor.copy(seat.center).project(cam)
        if (nearby) {
          // Keep both coordinates on one visible edge, even from a steep
          // side angle. Fall back to the hit if both edges are offscreen.
          anchor.set(pointer.x, pointer.y, 0)
          let highest = -Infinity
          for (const local of model.labelEdges) {
            edge.copy(local).applyAxisAngle(upAxis, seat.yaw).add(seat.point).project(cam)
            if (Math.abs(edge.x) > 1 || Math.abs(edge.y) > 1 || Math.abs(edge.z) > 1 || edge.y <= highest)
              continue
            highest = edge.y
            anchor.copy(edge)
          }
        }
        const seatX = ((anchor.x + 1) * w) / 2
        const seatY = ((1 - anchor.y) * h) / 2
        const x = clamp(seatX, 96, w - 96)
        el.style.left = x + 'px'
        el.style.setProperty('--pin-offset', seatX - x + 'px')
        el.style.top = (nearby ? clamp(seatY, 92, h - 10) : seatY) + 'px'
        el.hidden = false
        el.textContent = target.stand.toUpperCase() + ' · Row ' + target.row + ' · Seat ' + target.seat
      }
      hovered = target
      canvas.classList.add('picking')
      if (booking) {
        const taken = booking.unavailable(target)
        canvas.classList.toggle('seat-unavailable', taken)
        if (taken) unavailableMarker?.show(seat, cam, h)
        else unavailableMarker?.hide()
        onPreview(target)
        if (sectionPose) model.highlight(taken ? null : target)
        invalidate()
      }
      else if (!firstPerson) choose(target, false)
    }
    const overviewX = booking || mobile ? 0 : -131
    const overviewY = booking ? 0 : mobile && !landscape ? 6 : landscape ? 3 : 0
    const near = firstPerson || sectionPose ? 0.075 : booking ? 0.2 : 3
    const offsetX = firstPerson ? 0 : overviewX
    const offsetY = firstPerson ? 0 : overviewY
    const { permittedTravel, slide } = model
    const allowed = V()
    function resolveDestination() {
      const { yaw, pitch, zoom } = pose.current
      if (firstPerson) {
        destination.position.copy(free ? freeEye.current : seatRef.current.eye)
        destination.rotation.set(pitch, yaw, 0, 'YXZ')
        const fieldOfView = mobile && !landscape ? 78 : 64
        destination.fov = free ? fieldOfView : fieldOfView / zoom
      } else {
        destination.position.setFromSphericalCoords(distance / zoom, Math.PI / 2 - pitch, yaw)
        const centre = targetCentre.clone()
        if (pose.current.offset) centre.add(pose.current.offset)
        destination.position.add(centre)
        destination.lookAt(centre)
        destination.fov = outline ? sectionFov : 29
      }
    }
    function renderCamera(fov: number) {
      cam.fov = fov
      cam.near = near
      cam.aspect = w / h
      cam.setViewOffset(w, h, offsetX, offsetY, w, h)
      cam.updateProjectionMatrix()
      cam.updateMatrixWorld()
      canvas.dataset.eye = cam.position.toArray().join(',')
      if (booking) {
        canvas.dataset.rotation = cam.quaternion.toArray().join(',')
        canvas.dataset.fov = String(fov)
      }
      if (!firstPerson) projectMarker()
      invalidate()
    }
    function stopFlight() {
      if (flight === undefined) return
      cancelAnimationFrame(flight)
      flight = undefined
      delete canvas.dataset.moving
      onMoving(false)
    }
    function finishCamera() {
      cam.position.copy(destination.position)
      cam.quaternion.copy(destination.quaternion)
      renderCamera(destination.fov)
    }
    function draw(moving = false, checkCollision = moving) {
      stopFlight()
      resolveDestination()
      if (checkCollision && (booking || free)) {
        slide(cam.position, destination.position, allowed)
        if (allowed.distanceToSquared(destination.position) > 1e-12) {
          if (free) freeEye.current.copy(allowed)
          else {
            // Keep the orbit target aligned with the collision-adjusted eye.
            pose.current.offset ??= V()
            pose.current.offset.add(allowed.clone().sub(destination.position))
          }
          destination.position.copy(allowed)
        }
      }
      if (booking) booking.pose.current = pose.current
      finishCamera()
      // Resizing the drawing buffer can expose a blank frame during booking.
      if (booking) return
      window.clearTimeout(settle)
      setDpr(moving ? Math.min(maxDpr, 0.86) : maxDpr)
      if (moving)
        settle = window.setTimeout(() => {
          setDpr(maxDpr)
          invalidate()
        }, 160)
    }
    function fly() {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        draw()
        return
      }
      resolveDestination()
      const from = cam.position.clone()
      // A direct flight across a wall or roof would briefly put the viewer inside it.
      // Reframe directly at the destination when the path is obstructed.
      if (booking && permittedTravel(from, destination.position) < 1) {
        draw()
        return
      }
      const rotation = cam.quaternion.clone()
      const fov = cam.fov
      const travel = from.distanceTo(destination.position)
      const center = V(0, 4, 0)
      const fromOrbit = new T.Spherical().setFromVector3(from.clone().sub(center))
      const toOrbit = new T.Spherical().setFromVector3(destination.position.clone().sub(center))
      const orbitAngle = Math.atan2(
        Math.sin(toOrbit.theta - fromOrbit.theta),
        Math.cos(toOrbit.theta - fromOrbit.theta),
      )
      const duration = booking ? 460 : clamp(300 + Math.sqrt(travel) * 47, 320, 1500)
      const lift = inside ? clamp((travel - 2) * 0.09, 0, 24) : 0
      const mix = T.MathUtils.lerp
      stopFlight()
      stopMovement()
      press = undefined
      pointers.clear()
      window.clearTimeout(settle)
      if (!booking) setDpr(Math.min(maxDpr, 0.86))
      canvas.dataset.moving = 'true'
      onMoving(true)
      let start: number | undefined
      function frame(now: number) {
        start ??= now
        const progress = Math.min((now - start) / duration, 1)
        const t = progress * progress * (3 - 2 * progress)
        if (progress === 1) {
          finishCamera()
          if (!booking) setDpr(maxDpr)
          stopFlight()
          return
        }
        if (!firstPerson && !booking) {
          cam.position
            .setFromSphericalCoords(
              mix(fromOrbit.radius, toOrbit.radius, t),
              mix(fromOrbit.phi, toOrbit.phi, t),
              fromOrbit.theta + orbitAngle * t,
            )
            .add(center)
        } else {
          cam.position.lerpVectors(from, destination.position, t)
          cam.position.y += 4 * t * (1 - t) * lift
        }
        cam.quaternion.slerpQuaternions(rotation, destination.quaternion, t)
        renderCamera(mix(fov, destination.fov, t))
        flight = requestAnimationFrame(frame)
      }
      flight = requestAnimationFrame(frame)
    }
    function reset(animate = true) {
      clearHover()
      stopMovement()
      setZoomLevel(1)
      const { stand } = seatRef.current
      const eye = free ? freeEye.current.set(42, 9, 61) : seatRef.current.eye
      pose.current = firstPerson
        ? { yaw: Math.atan2(eye.x, eye.z), pitch: -Math.atan2(eye.y, Math.hypot(eye.x, eye.z)), zoom: 1 }
        : sectionView ? { yaw: sectionView.yaw, pitch: sectionView.pitch, zoom: 1 }
        : { yaw: Math.PI + 0.56 - (stands.indexOf(stand) - 4) * span, pitch: 0.665, zoom: 1 }
      if (booking) booking.pose.current = pose.current
      if (animate && !free) fly()
      else draw()
    }
    function setZoomLevel(level: number) {
      const previous = pose.current.zoom
      if (level === previous) return false
      pose.current.zoom = level
      if (previous === 1 || level === 1) onZoomChange(level !== 1)
      return true
    }
    function zoom(factor: number) {
      if (inputLocked()) return
      if (free) {
        // Use the same travel per proportional step for wheel, pinch and buttons.
        const travel = clamp(Math.log(factor) * 65, -15, 15)
        if (!travel) return
        shiftFreeCamera(cam.getWorldDirection(motion), travel)
        if (cam.position.equals(freeEye.current)) return
      } else {
        const zoom = clamp(pose.current.zoom * factor, inside ? 0.78 : 0.63, inside ? 2.6 : 3.25)
        if (!setZoomLevel(Math.abs(zoom - 1) < 1e-6 ? 1 : zoom)) return
      }
      clearHover()
      draw(true)
    }
    function resetZoom() {
      if (free || inputLocked() || !setZoomLevel(1)) return
      clearHover()
      draw(false, !!booking)
    }
    const held = new Map<string, Direction>()
    const motion = V()
    let movementFrame: number | undefined
    let lastFrame = 0

    function shiftFreeCamera(direction: T.Vector3, distance: number) {
      const position = freeEye.current.addScaledVector(direction, distance)
      position.set(clamp(position.x, -235, 235), clamp(position.y, 0.65, 150), clamp(position.z, -185, 185))
    }
    function stopMovement() {
      if (movementFrame !== undefined) cancelAnimationFrame(movementFrame)
      movementFrame = undefined
      held.clear()
    }
    function step(now: number) {
      if (inputLocked()) return stopMovement()
      if (hovered) clearHover()
      const seconds = clamp((now - lastFrame) / 1000, 0, 0.12)
      lastFrame = now
      const directions = new Set(held.values())
      const forward = Number(directions.has('forward')) - Number(directions.has('back'))
      const right = Number(directions.has('right')) - Number(directions.has('left'))
      const up = Number(directions.has('up')) - Number(directions.has('down'))
      const { yaw } = pose.current
      motion.set(
        right * Math.cos(yaw) - forward * Math.sin(yaw),
        up,
        -right * Math.sin(yaw) - forward * Math.cos(yaw),
      )
      shiftFreeCamera(motion.normalize(), 24 * seconds)
      draw(true)
      movementFrame = requestAnimationFrame(step)
    }
    function setDirection(direction: Direction, source: string, active: boolean) {
      if (!free) return
      if (!active) {
        held.delete(source)
        if (!held.size) stopMovement()
        return
      }
      if (inputLocked()) return
      held.set(source, direction)
      if (movementFrame === undefined) {
        lastFrame = performance.now()
        movementFrame = requestAnimationFrame(step)
      }
    }
    function movementKey(event: KeyboardEvent) {
      const key = event.key.toLowerCase()
      if (!Object.hasOwn(movementKeys, key)) return
      const direction = movementKeys[key as keyof typeof movementKeys]
      const down = event.type === 'keydown'
      if (down) {
        if (
          event.defaultPrevented ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          document.querySelector('dialog[open]')
        )
          return
      }
      event.preventDefault()
      setDirection(direction, event.code || key, down)
    }
    controls.current = { reset, resetZoom, zoom, move: setDirection, roam: (right, up, forward, seconds) => {
      if (!booking || flight !== undefined) return
      clearHover()
      moveOrbit(pose.current, distance, right, up, forward, seconds)
      draw(true)
    }, turn: (radians) => {
      if (!booking || flight !== undefined) return
      clearHover()
      turnOrbit(pose.current, distance, radians)
      draw()
    } }
    const pointers = new Map<number, T.Vector2>()
    const gap = () => {
      const [a, b] = Array.from(pointers.values())
      return a.distanceTo(b)
    }
    function down(e: PointerEvent) {
      if (inputLocked() || (booking && flight !== undefined)) return
      clearHover()
      press = !pointers.size && e.button === 0 ? new T.Vector2(e.clientX, e.clientY) : undefined
      canvas.setPointerCapture(e.pointerId)
      pointers.set(e.pointerId, new T.Vector2(e.clientX, e.clientY))
    }
    function move(e: PointerEvent) {
      if (inputLocked() || (booking && flight !== undefined)) return
      const prev = pointers.get(e.pointerId)
      if (!prev) {
        if (!e.buttons && !pointers.size && !held.size && e.pointerType !== 'touch') hover(e)
        return
      }
      if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 5) return
      press = undefined
      const before = pointers.size === 2 ? gap() : 0
      const dx = e.clientX - prev.x,
        dy = e.clientY - prev.y
      prev.set(e.clientX, e.clientY)
      if (before) {
        zoom(gap() / before)
        return
      }
      const p = pose.current
      if (booking && (e.shiftKey || (e.buttons & 2))) {
        panOrbit(p, cam, dx, dy, distance, h)
        draw(true)
        return
      }
      p.yaw += dx * (firstPerson ? 0.0029 / p.zoom : -0.005)
      p.pitch = clamp(
        p.pitch + dy * (firstPerson ? 0.0029 / p.zoom : 0.004),
        firstPerson ? -1.38 : 0.085,
        firstPerson ? 1.42 : 1.53,
      )
      draw(true)
    }
    function up(e: PointerEvent) {
      if (
        !inputLocked() &&
        press &&
        e.type === 'pointerup' &&
        Math.hypot(e.clientX - press.x, e.clientY - press.y) < 5
      ) {
        const target = (booking && e.pointerType === 'touch'
          ? pickNearTouch(hit, e.clientX, e.clientY)
          : hit(e.clientX, e.clientY))?.selection
        if (target) {
          if (booking?.unavailable(target)) hover(e)
          choose(target, true)
        }
      }
      press = undefined
      pointers.delete(e.pointerId)
    }
    function wheel(e: WheelEvent) {
      e.preventDefault()
      const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? h : 1)
      zoom(Math.exp(-clamp(pixels, -140, 140) * 0.00165))
    }
    const seatMarker = marker.current
    canvas.addEventListener('pointerdown', down)
    const suppressMenu = (event: MouseEvent) => event.preventDefault()
    if (booking) canvas.addEventListener('contextmenu', suppressMenu)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerleave', clearHover)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('pointercancel', up)
    canvas.addEventListener('lostpointercapture', up)
    canvas.addEventListener('wheel', wheel, { passive: false })
    seatMarker?.addEventListener('wheel', wheel, { passive: false })
    if (booking) canvas.addEventListener('webglcontextlost', booking.onLost)
    if (free) {
      window.addEventListener('keydown', movementKey)
      window.addEventListener('keyup', movementKey)
      window.addEventListener('blur', stopMovement)
      document.addEventListener('visibilitychange', stopMovement)
    }
    if ((!canvas.dataset.eye || canvas.dataset.mode !== view) && !booking?.pose.current) reset(false)
    else if (booking && !booking.pose.current) reset()
    else draw()
    canvas.dataset.mode = view
    canvas.dataset.stand = seatRef.current.stand
    if (booking) canvas.dataset.area = focus?.stand ?? 'venue'
    return () => {
      stopFlight()
      stopMovement()
      if (free) {
        window.removeEventListener('keydown', movementKey)
        window.removeEventListener('keyup', movementKey)
        window.removeEventListener('blur', stopMovement)
        document.removeEventListener('visibilitychange', stopMovement)
      }
      window.clearTimeout(settle)
      clearHover()
      canvas.removeEventListener('pointerdown', down)
      if (booking) canvas.removeEventListener('contextmenu', suppressMenu)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerleave', clearHover)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('lostpointercapture', up)
      canvas.removeEventListener('wheel', wheel)
      seatMarker?.removeEventListener('wheel', wheel)
      if (booking) canvas.removeEventListener('webglcontextlost', booking.onLost)
    }
  }, [
    size,
    gl,
    cam,
    controls,
    marker,
    projectMarker,
    preview,
    inside,
    free,
    firstPerson,
    view,
    invalidate,
    setDpr,
    maxDpr,
    model,
    unavailableMarker,
    sectionPose, outline, sectionTier,
    focus,
    inputLocked,
    onMoving,
    onZoomChange,
    onSeat,
    onPreview,
    booking,
    sightline,
  ])
  return <>
    {booking && <color attach="background" args={[night ? '#14243d' : '#93c7ef']} />}
    <primitive object={model.group} />
    {outline && <primitive object={outline.group} visible={!sightline && !focusHasTickets} />}
    {ticketOutline && <primitive object={ticketOutline.group} visible={!sightline} />}
    {ticketChecks && <primitive object={ticketChecks} />}
    {unavailableMarker && <primitive object={unavailableMarker.marker} />}
    {inspectedSeat && <SeatTarget point={position(inspectedSeat).point} />}
    {sightline && booking && <SeatView venueId="stadium" {...sightline} onLost={booking.onLost} />}
  </>
}

const bookingDpr: [number, number] = [1, 1.5]

export default function Viewer(props: Props) {
  return (
    <Canvas
      shadows={{ type: T.PCFShadowMap }}
      frameloop="demand"
      dpr={props.booking ? bookingDpr : undefined}
      gl={{ antialias: true, alpha: true, toneMapping: T.NoToneMapping }}
      camera={{ near: 0.045, far: 3500 }}
      fallback={<p>This viewer needs WebGL 2. Please enable hardware acceleration.</p>}
    >
      <Scene {...props} />
    </Canvas>
  )
}
