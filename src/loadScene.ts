import { memo } from 'react'

export const mobileBookingQuery = '(max-width: 770px), (max-width: 960px) and (max-height: 460px)'

function supports3D() {
  try {
    const context = document.createElement('canvas').getContext('webgl2')
    if (!context) return false
    context.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}

// A failed 3D download leaves the independent seat list available.
export function loadScene() {
  if (!supports3D()) return null
  return import('./BookingScene').then(module => memo(module.default), error => {
    console.error(error)
    return null
  })
}

export type SceneLoad = ReturnType<typeof loadScene>
