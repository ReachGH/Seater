import { useThree } from '@react-three/fiber'
import { useLayoutEffect } from 'react'
import * as T from 'three'
import type { SeaterEvent } from './catalog'
import { V } from './geometry'
import { venues, type Seat } from './venues'

export type Sightline = { seat: Seat; showChair: boolean }

export default function SeatView({ venueId, seat, showChair, onLost }: Sightline & {
  venueId: SeaterEvent['venue']
  onLost: () => void
}) {
  const { camera: sharedCamera, gl, invalidate, size } = useThree()
  const camera = sharedCamera as T.PerspectiveCamera
  useLayoutEffect(() => {
    camera.clearViewOffset()
    camera.aspect = size.width / size.height
    camera.fov = 65
    camera.near = 0.07
    camera.updateProjectionMatrix()
    invalidate()
  }, [camera, invalidate, size.width, size.height])
  useLayoutEffect(() => {
    const venue = venues[venueId]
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
    canvas.dataset.mode = 'preview'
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
  }, [camera, gl, invalidate, onLost, seat, showChair, venueId])
  return <color attach="background" args={[venueId === 'riverstage' ? '#8b9dc4' : '#93c7ef']} />
}
