import { Box3, Mesh, Ray, Sphere, Triangle, Vector3 } from 'three'

const radius = 0.65
type Run = { box: Box3; seats: { center: Vector3 }[] }

export function stadiumCollision(surfaces: Mesh[], runs: Run[]) {
  // Surface generates consecutive, unindexed triangles in stadium coordinates.
  // Bound small batches once so a movement only tests nearby triangles.
  const point = new Vector3()
  const batches = surfaces.flatMap(({ geometry }) => {
    const vertices = geometry.getAttribute('position')
    const result = []
    for (let start = 0; start < vertices.count; start += 96) {
      const end = Math.min(start + 96, vertices.count)
      const box = new Box3()
      for (let i = start; i < end; i++) box.expandByPoint(point.fromBufferAttribute(vertices, i))
      result.push({ box: box.expandByScalar(radius), vertices, start, end })
    }
    return result
  })
  const ray = new Ray()
  const bounds = new Box3()
  const triangle = new Triangle()
  const normal = new Vector3()
  const chair = new Sphere(new Vector3(), radius + 0.45)
  const seatBlocks = runs.map(({ seats, box }) => ({ seats, box: box.clone().expandByScalar(radius) }))

  // Advance to the supporting plane of the closest point. Recompute it at
  // edges and corners so even grazing movements maintain camera clearance.
  function limitTriangle(limit: number) {
    let distance = 0
    for (let step = 0; step < 12; step++) {
      ray.at(distance, point)
      triangle.closestPointToPoint(point, normal)
      normal.subVectors(point, normal)
      const separation = normal.length()
      const approach = -ray.direction.dot(normal)
      if (approach <= 1e-9) return limit
      if (separation <= radius + 1e-5) return distance
      distance += (separation - radius) * separation / approach
      if (distance >= limit) return limit
    }
    return distance
  }

  function permittedTravel(from: Vector3, to: Vector3, contactNormal?: Vector3) {
    const length = from.distanceTo(to)
    if (!length) return 1
    ray.origin.copy(from)
    ray.direction.subVectors(to, from).normalize()
    let limit = length
    if (ray.direction.y < 0) {
      const floorLimit = Math.max(0, (from.y - radius) / -ray.direction.y)
      if (floorLimit < limit) {
        limit = floorLimit
        contactNormal?.set(0, 1, 0)
      }
    }
    if (limit <= 0) return 0
    bounds.makeEmpty().expandByPoint(from).expandByPoint(ray.at(limit, point))
    for (const { box, vertices, start, end } of batches) {
      if (!bounds.intersectsBox(box) || !ray.intersectsBox(box)) continue
      for (let i = start; i < end; i += 3) {
        triangle.a.fromBufferAttribute(vertices, i)
        triangle.b.fromBufferAttribute(vertices, i + 1)
        triangle.c.fromBufferAttribute(vertices, i + 2)
        const hit = limitTriangle(limit)
        if (hit < limit) {
          limit = hit
          contactNormal?.copy(normal).normalize()
        }
        if (!limit) return 0
      }
    }
    for (const { box, seats } of seatBlocks) {
      if (!bounds.intersectsBox(box) || !ray.intersectsBox(box)) continue
      for (const seat of seats) {
        chair.center.copy(seat.center)
        if (normal.subVectors(from, chair.center).dot(ray.direction) >= 0) continue
        const startsInside = chair.containsPoint(from)
        if (!startsInside && !ray.intersectSphere(chair, point)) continue
        const hit = startsInside ? 0 : from.distanceTo(point)
        if (hit < limit) {
          limit = hit
          contactNormal?.subVectors(startsInside ? from : point, chair.center).normalize()
          if (!limit) return 0
        }
      }
    }
    return limit / length
  }

  const remaining = new Vector3()
  const next = new Vector3()
  const contactNormal = new Vector3()

  function slide(from: Vector3, to: Vector3, result: Vector3) {
    remaining.subVectors(to, from)
    result.copy(from)
    // Sweep again along the contact plane so sliding cannot cross a second surface.
    for (let contact = 0; contact < 4 && remaining.lengthSq() > 1e-12; contact++) {
      next.copy(result).add(remaining)
      const fraction = permittedTravel(result, next, contactNormal)
      result.addScaledVector(remaining, fraction)
      if (fraction === 1) break
      remaining.multiplyScalar(1 - fraction)
      remaining.addScaledVector(contactNormal, -Math.min(0, remaining.dot(contactNormal)))
    }
    return result
  }

  return { permittedTravel, slide }
}
