import { Vector3 } from 'three'
import type { OrbitPose } from './Viewer'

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
