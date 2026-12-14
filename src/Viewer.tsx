import { Canvas, useThree, useFrame } from '@react-three/fiber'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import * as T from 'three'
import { clamp, stands, span, position, type Selection, type State } from './seats'
import { architecture, plaza } from './architecture'
import { seating } from './bowl'
import { field, match } from './field'
import { texture, V } from './geometry'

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
export type Controls = {
  zoom: (factor: number) => void
  reset: () => void
  move: (direction: Direction, source: string, active: boolean) => void
}
type Props = {
  state: State
  controls: RefObject<Controls | null>
  marker: RefObject<HTMLButtonElement | null>
  preview: RefObject<HTMLDivElement | null>
  inputLocked: () => boolean
  onMoving: (moving: boolean) => void
  onPreview: (selection: Selection | null) => void
  onSeat: (selection: Selection, enter: boolean) => void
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

function build(night: boolean) {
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
  plaza(group, night)
  const shell = architecture(group, night)
  field(group, night)
  const { crowd, pick, highlight, chairDetail, labelEdges } = seating(group, night)
  const players = match()
  const lastSeatMarker = createLastSeatMarker()
  group.add(crowd.group, players.group, lastSeatMarker)
  return { group, crowd, players, sun, shell, pick, highlight, chairDetail, labelEdges, lastSeatMarker }
}

function Scene({ state, controls, marker, preview, inputLocked, onMoving, onSeat, onPreview }: Props) {
  const { gl, camera, size, invalidate, setDpr } = useThree()
  const cam = camera as T.PerspectiveCamera
  const { stand, row, seat, view, night, lastSeated } = state
  const inside = view === 'seat'
  const free = view === 'free'
  const firstPerson = inside || free
  const model = useMemo(() => build(night), [night])
  const selection = useMemo(() => ({ stand, row, seat }), [stand, row, seat])
  const selected = useMemo(() => position(selection).point, [selection])
  const eye = useMemo(() => selected.clone().add(V(0, 1.21, 0)), [selected])
  const pose = useRef({ yaw: 0, pitch: 0, zoom: 1 })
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

  const occupiedSeat = inside ? selected : null
  useLayoutEffect(() => {
    model.chairDetail(occupiedSeat)
    model.crowd.group.visible = state.crowd
    if (state.crowd) model.crowd.arrange(occupiedSeat)
    invalidate()
  }, [occupiedSeat, state.crowd, model, invalidate])
  useLayoutEffect(() => {
    model.highlight(free ? null : selection)
    invalidate()
  }, [model, selection, view, free, state.crowd, invalidate])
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
    if (canvas.dataset.mode !== view || free) return
    if (inside || canvas.dataset.stand !== stand) controls.current?.reset()
    else projectMarker()
    canvas.dataset.stand = stand
  }, [stand, selected, selection, eye, inside, free, view, gl, controls, projectMarker])

  useLayoutEffect(() => {
    const canvas = gl.domElement
    const { width: w, height: h } = size
    const mobile = w <= 800 || h <= 590
    const landscape = mobile && h < 540
    const fit = Math.min((mobile ? w * 0.987 : w - 408) / 393, (h - (mobile ? 205 : 175)) / 280)
    const distance = (1.96 * h) / Math.max(0.45, fit)
    let settle: number | undefined
    let flight: number | undefined
    const destination = new T.PerspectiveCamera()
    let hovered: Selection | undefined
    let press: T.Vector2 | undefined
    const pointer = new T.Vector2()
    const anchor = new T.Vector3()
    const edge = new T.Vector3()
    const upAxis = V(0, 1, 0)
    function hit(e: PointerEvent) {
      const rect = canvas.getBoundingClientRect()
      pointer.set(
        (2 * (e.clientX - rect.left)) / rect.width - 1,
        1 - (2 * (e.clientY - rect.top)) / rect.height,
      )
      return model.pick(pointer, cam, model.shell, view)
    }
    function clearHover() {
      if (firstPerson && hovered) {
        if (inside) onPreview(null)
        model.highlight(free ? null : seatRef.current.selection)
        invalidate()
      }
      if (preview.current) preview.current.hidden = true
      hovered = undefined
      canvas.classList.remove('picking')
    }
    function choose(target: Selection, enter: boolean) {
      // Preserve the orbit when hovering across stands. Only the stand
      // selector and map should automatically reframe the overview.
      canvas.dataset.stand = target.stand
      onSeat(target, enter)
    }
    function hover(e: PointerEvent) {
      const seat = hit(e)
      if (!seat) return clearHover()
      const target = seat.selection
      if (target === hovered) return
      if (firstPerson) {
        if (inside) onPreview(target)
        model.highlight(target)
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
      if (!firstPerson) choose(target, false)
    }
    const overviewX = mobile ? 0 : -131
    const overviewY = mobile && !landscape ? 6 : landscape ? 3 : 0
    const near = firstPerson ? 0.075 : 3
    const offsetX = firstPerson ? 0 : overviewX
    const offsetY = firstPerson ? 0 : overviewY
    function resolveDestination() {
      const { yaw, pitch, zoom } = pose.current
      if (firstPerson) {
        destination.position.copy(free ? freeEye.current : seatRef.current.eye)
        destination.rotation.set(pitch, yaw, 0, 'YXZ')
        const fieldOfView = mobile && !landscape ? 78 : 64
        destination.fov = free ? fieldOfView : fieldOfView / zoom
      } else {
        destination.position.setFromSphericalCoords(distance / zoom, Math.PI / 2 - pitch, yaw)
        destination.position.y += 4
        destination.lookAt(0, 4, 0)
        destination.fov = 29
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
    function draw(moving = false) {
      stopFlight()
      resolveDestination()
      finishCamera()
      window.clearTimeout(settle)
      setDpr(moving ? Math.min(maxDpr, 0.86) : maxDpr)
      if (moving)
        settle = window.setTimeout(() => {
          setDpr(maxDpr)
          invalidate()
        }, 160)
    }
    function fly(zooming = false) {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        draw()
        return
      }
      resolveDestination()
      const from = cam.position.clone()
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
      const duration = zooming ? 240 : clamp(300 + Math.sqrt(travel) * 47, 320, 1500)
      const lift = zooming || !inside ? 0 : clamp((travel - 2) * 0.09, 0, 24)
      const mix = T.MathUtils.lerp
      stopFlight()
      stopMovement()
      press = undefined
      pointers.clear()
      window.clearTimeout(settle)
      setDpr(Math.min(maxDpr, 0.86))
      canvas.dataset.moving = 'true'
      onMoving(true)
      let start: number | undefined
      function frame(now: number) {
        start ??= now
        const progress = Math.min((now - start) / duration, 1)
        const t = progress * progress * (3 - 2 * progress)
        if (progress === 1) {
          finishCamera()
          setDpr(maxDpr)
          stopFlight()
          return
        }
        if (!firstPerson) {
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
      const { stand } = seatRef.current
      const eye = free ? freeEye.current.set(42, 9, 61) : seatRef.current.eye
      pose.current = firstPerson
        ? { yaw: Math.atan2(eye.x, eye.z), pitch: -Math.atan2(eye.y, Math.hypot(eye.x, eye.z)), zoom: 1 }
        : { yaw: Math.PI + 0.56 - (stands.indexOf(stand) - 4) * span, pitch: 0.665, zoom: 1 }
      if (animate && !free) fly()
      else draw()
    }
    function zoom(factor: number, direct = false) {
      if (inputLocked()) return
      if (free) {
        // Use the same travel per proportional step for wheel, pinch and buttons.
        const travel = clamp(Math.log(factor) * 65, -15, 15)
        if (!travel) return
        shiftFreeCamera(cam.getWorldDirection(motion), travel)
        if (cam.position.equals(freeEye.current)) return
      } else {
        const zoom = clamp(pose.current.zoom * factor, inside ? 0.78 : 0.63, inside ? 2.6 : 3.25)
        if (zoom === pose.current.zoom) return
        pose.current.zoom = zoom
      }
      clearHover()
      if (direct) draw(true)
      else fly(true)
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
    controls.current = { reset, zoom, move: setDirection }
    const pointers = new Map<number, T.Vector2>()
    const gap = () => {
      const [a, b] = Array.from(pointers.values())
      return a.distanceTo(b)
    }
    function down(e: PointerEvent) {
      if (inputLocked()) return
      clearHover()
      press = !pointers.size && e.button === 0 ? new T.Vector2(e.clientX, e.clientY) : undefined
      canvas.setPointerCapture(e.pointerId)
      pointers.set(e.pointerId, new T.Vector2(e.clientX, e.clientY))
    }
    function move(e: PointerEvent) {
      if (inputLocked()) return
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
        zoom(gap() / before, true)
        return
      }
      const p = pose.current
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
        const target = hit(e)?.selection
        if (target) choose(target, firstPerson || e.pointerType !== 'touch')
      }
      press = undefined
      pointers.delete(e.pointerId)
    }
    function wheel(e: WheelEvent) {
      e.preventDefault()
      const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? h : 1)
      zoom(Math.exp(-clamp(pixels, -140, 140) * 0.00165))
    }
    canvas.addEventListener('pointerdown', down)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerleave', clearHover)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('pointercancel', up)
    canvas.addEventListener('lostpointercapture', up)
    canvas.addEventListener('wheel', wheel, { passive: false })
    if (free) {
      window.addEventListener('keydown', movementKey)
      window.addEventListener('keyup', movementKey)
      window.addEventListener('blur', stopMovement)
      document.addEventListener('visibilitychange', stopMovement)
    }
    if (!canvas.dataset.eye || canvas.dataset.mode !== view) reset(false)
    else draw()
    canvas.dataset.mode = view
    canvas.dataset.stand = seatRef.current.stand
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
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerleave', clearHover)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      canvas.removeEventListener('lostpointercapture', up)
      canvas.removeEventListener('wheel', wheel)
    }
  }, [
    size,
    gl,
    cam,
    controls,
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
    inputLocked,
    onMoving,
    onSeat,
    onPreview,
  ])
  return <primitive object={model.group} />
}

export default function Viewer(props: Props) {
  return (
    <Canvas
      shadows={{ type: T.PCFShadowMap }}
      frameloop="demand"
      gl={{ antialias: true, alpha: true, toneMapping: T.NoToneMapping }}
      camera={{ near: 0.045, far: 3500 }}
      fallback={<p>This viewer needs WebGL 2. Please enable hardware acceleration.</p>}
    >
      <Scene {...props} />
    </Canvas>
  )
}
