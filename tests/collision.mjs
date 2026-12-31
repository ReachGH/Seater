import assert from 'node:assert/strict'
import { Box3, Mesh, PlaneGeometry, Vector3 } from 'three'
import { stadiumCollision } from '../src/stadiumCollision.ts'

const wall = new Mesh(new PlaneGeometry(10, 10).toNonIndexed())
const { permittedTravel: travel } = stadiumCollision([wall], [])
function move(from, to) {
  return from.clone().lerp(to, travel(from, to))
}

const start = new Vector3(0, 2, 100)
const end = new Vector3(0, 2, -100)
const stopped = move(start, end)
assert(Math.abs(stopped.z - 0.65) < 1e-6)
assert(Math.abs(move(end, start).z + 0.65) < 1e-6)
assert.equal(travel(stopped, end), 0)
assert.equal(travel(stopped, start), 1)
assert.equal(travel(stopped, stopped.clone().setX(4)), 1)
assert(Math.abs(move(start, end.clone().setX(6)).z - 0.65) < 1e-6)

// The center ray misses the wall, but the camera would brush its edge.
const edge = move(start.clone().setX(5.4), end.clone().setX(5.4))
assert(Math.abs(Math.hypot(0.4, edge.z) - 0.65) < 1e-4)
assert.equal(travel(start.clone().setX(6), end.clone().setX(6)), 1)
assert(Math.abs(move(start, start.clone().setY(-2)).y - 0.65) < 1e-6)

const center = new Vector3(0, 2, 0)
const { permittedTravel: seats } = stadiumCollision([], [{ box: new Box3(center.clone(), center.clone()).expandByScalar(0.7), seats: [{ center }] }])
const contact = start.clone().lerp(end, seats(start, end))
assert(Math.abs(contact.z - 1.1) < 1e-6)
assert.equal(seats(contact, start), 1)

// Move diagonally while already touching the underside of the roof.
const roof = new Mesh(new PlaneGeometry(10, 10).rotateX(Math.PI / 2).translate(0, 5, 0).toNonIndexed())
const { slide } = stadiumCollision([roof, wall], [])
const underRoof = new Vector3(0, 4.35, 2)
const result = new Vector3()
slide(underRoof, new Vector3(3, 6, 2), result)
assert(result.distanceTo(new Vector3(3, 4.35, 2)) < 0.005)
// The camera must still stop at a wall it meets while sliding.
slide(result, new Vector3(4, 6, -2), result)
assert(result.distanceTo(new Vector3(4, 4.35, 0.65)) < 0.005)
slide(result, new Vector3(4, 3, 1), result)
assert(result.distanceTo(new Vector3(4, 3, 1)) < 1e-6)
