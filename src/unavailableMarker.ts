import { MathUtils, Sprite, SpriteMaterial, Vector3, type PerspectiveCamera } from 'three'
import { texture } from './geometry'

export function createUnavailableMarker() {
  const map = texture(64, 64, (context) => {
    context.beginPath()
    context.arc(32, 32, 29, 0, 2 * Math.PI)
    context.fillStyle = '#fff'
    context.fill()
    context.beginPath()
    context.arc(32, 32, 21, 0, 2 * Math.PI)
    context.moveTo(17, 17)
    context.lineTo(47, 47)
    context.strokeStyle = '#b91c1c'
    context.lineWidth = 5.5
    context.stroke()
  })
  const material = new SpriteMaterial({
    map, sizeAttenuation: false, depthTest: false, depthWrite: false, toneMapped: false,
  })
  const marker = new Sprite(material)
  const viewPosition = new Vector3()
  marker.renderOrder = 10
  marker.visible = false
  return {
    marker,
    show({ point, yaw }: { point: Vector3; yaw: number }, camera: PerspectiveCamera, height: number) {
      const backrest = 0.15
      marker.position.set(
        point.x + Math.sin(yaw) * backrest,
        point.y + 0.55,
        point.z + Math.cos(yaw) * backrest,
      )
      const depth = -viewPosition.copy(marker.position).applyMatrix4(camera.matrixWorldInverse).z
      const pixel = 2 * Math.tan(MathUtils.degToRad(camera.fov / 2)) / Math.max(height, 1)
      marker.scale.setScalar(MathUtils.clamp(0.39 / Math.max(depth, camera.near), 12 * pixel, 26 * pixel))
      marker.visible = true
    },
    hide() { marker.visible = false },
    dispose() {
      map.dispose()
      material.dispose()
    },
  }
}
