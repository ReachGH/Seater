import { Canvas, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { Armchair, Eye } from 'lucide-react'
import * as T from 'three'
import { architecture } from './architecture'
import { seating } from './bowl'
import type { SeaterEvent } from './catalog'
import { addGlowingChairs, disposeGroup, riverstageBackrest } from './chairs'
import { field } from './field'
import { V } from './geometry'
import { buildRiverstage } from './riverstage'
import { keyOf, venues, type Seat } from './venues'

function stadium(seat: Seat, selectedSeats: Seat[]) {
  const group = new T.Group()
  architecture(group, false)
  field(group, false)
  const bowl = seating(group, false, undefined, true)
  bowl.chairDetail(venues.stadium.pose(seat).point)
  bowl.glowTickets(selectedSeats)
  bowl.crowd.group.visible = false
  group.add(bowl.crowd.group)
  return group
}

function riverstage(selectedSeats: Seat[]) {
  const { group, chairs, seats } = buildRiverstage()
  const visibleSeats = new Set(selectedSeats.map(keyOf))
  const zero = new T.Matrix4().makeScale(0, 0, 0)
  for (const [index, seat] of seats.entries()) {
    if (visibleSeats.has(keyOf(seat))) chairs.setMatrixAt(index, zero)
  }
  chairs.instanceMatrix.needsUpdate = true
  addGlowingChairs(group, chairs.geometry, selectedSeats.map(venues.riverstage.pose), riverstageBackrest)
  return group
}

type SeatViewProps = { event: SeaterEvent; seat: Seat; selectedSeats: Seat[]; onLost: () => void }

function ViewScene({ event, seat, selectedSeats, onLost, showChair }: SeatViewProps & { showChair: boolean }) {
  const river = event.venue === 'riverstage'
  const { camera, gl, invalidate } = useThree()
  const model = useMemo(() => river ? riverstage(selectedSeats) : stadium(seat, selectedSeats), [river, seat, selectedSeats])
  useEffect(() => () => disposeGroup(model), [model])

  useLayoutEffect(() => {
    const venue = venues[event.venue]
    const { point, yaw } = venue.pose(seat)
    if (showChair) {
      const offset = V(0.8, 1.45, -1.45).applyAxisAngle(V(0, 1, 0), yaw)
      camera.position.copy(point).add(offset)
      camera.lookAt(point.clone().add(V(0, 0.42, 0)))
    } else {
      camera.position.copy(point).add(V(0, venue.eyeHeight, 0))
      camera.lookAt(venue.aim)
    }
    const rotation = new T.Euler().setFromQuaternion(camera.quaternion, 'YXZ')
    const canvas = gl.domElement
    let gesture: { id: number; x: number; y: number } | null = null
    function start(e: PointerEvent) {
      if (gesture || e.button !== 0) return
      canvas.setPointerCapture(e.pointerId)
      gesture = { id: e.pointerId, x: e.clientX, y: e.clientY }
    }
    function move(e: PointerEvent) {
      if (gesture?.id !== e.pointerId) return
      rotation.y -= (e.clientX - gesture.x) * 0.0027
      rotation.x = T.MathUtils.clamp(rotation.x - (e.clientY - gesture.y) * 0.0027, -1.35, 1.35)
      gesture.x = e.clientX
      gesture.y = e.clientY
      camera.quaternion.setFromEuler(rotation)
      invalidate()
    }
    function end(e: PointerEvent) {
      if (gesture?.id === e.pointerId) gesture = null
    }
    canvas.addEventListener('pointerdown', start)
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('lostpointercapture', end)
    canvas.addEventListener('webglcontextlost', onLost)
    invalidate()
    return () => {
      canvas.removeEventListener('pointerdown', start)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('lostpointercapture', end)
      canvas.removeEventListener('webglcontextlost', onLost)
    }
  }, [camera, event.venue, gl, invalidate, onLost, seat, showChair])

  return (
    <>
      <color attach="background" args={[river ? '#8b9dc4' : '#93c7ef']} />
      <hemisphereLight args={[river ? '#c0caff' : '#eef6ff', river ? '#7f5d77' : '#70866d', river ? 1.7 : 2.0]} />
      <directionalLight position={[-20, 35, 14]} color={river ? '#fcdac5' : '#fff7ec'} intensity={river ? 0.75 : 1.45} />
      <primitive object={model} />
    </>
  )
}

export default function SeatView(props: SeatViewProps) {
  const [reveal, setReveal] = useState(false)
  const selected = props.selectedSeats.some((chair) => keyOf(chair) === keyOf(props.seat))
  const showChair = reveal && selected
  return (
    <>
      <Canvas frameloop="demand" dpr={[1, 1.5]} camera={{ fov: 65, near: 0.07, far: 600 }}
        gl={{ antialias: true, toneMapping: T.NoToneMapping }}>
        <ViewScene {...props} showChair={showChair} />
      </Canvas>
      {selected && (
        <button className="seater-secondary show-glowing-seat" onClick={() => setReveal(!showChair)}>
          {showChair ? <Eye aria-hidden="true" /> : <Armchair aria-hidden="true" />}
          {showChair ? 'Back to seat view' : 'Show selected seat'}
        </button>
      )}
    </>
  )
}
