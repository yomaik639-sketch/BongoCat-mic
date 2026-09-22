// Shared registration for all four original PNGs; independent of alpha bounds.
export const MOUTH_REFERENCE = { canvasWidth: 612, canvasHeight: 354, x: 267, y: 135, width: 67, height: 59 } as const
export const DEFAULT_MOUTH_WIDTH = MOUTH_REFERENCE.width / MOUTH_REFERENCE.canvasWidth * 100
export type MouthPose = 'closed' | 'small' | 'mid' | 'large'

export interface Point { x: number, y: number }
export interface OverlayFrame {
  frameId?: number
  capturedAt?: number
  dpr?: number
  identity: object
  bounds: { x: number, y: number, width: number, height: number }
  meshes: { ids?: string[], vertexPositions: Float32Array[], indices: Uint16Array[], opacities: Float32Array }
  project: (x: number, y: number) => Point
}

export interface FaceBinding {
  mesh: number
  referenceAspect: number
  vertices: number[]
  reference: Point[]
  weights: number[]
}

function weights(p: Point, [a, b, c]: Point[]) {
  const determinant = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)
  if (Math.abs(determinant) < 1e-8) return null
  const v = ((p.x - a.x) * (c.y - a.y) - (c.x - a.x) * (p.y - a.y)) / determinant
  const w = ((b.x - a.x) * (p.y - a.y) - (p.x - a.x) * (b.y - a.y)) / determinant
  return [1 - v - w, v, w]
}

/** Attach the chosen point to a visible mesh triangle, preferring small face details. */
export function bindFace(frame: OverlayFrame, point: Point): FaceBinding | null {
  let best: FaceBinding | null = null
  let score = Infinity
  const head = frame.meshes.ids?.indexOf('cat3') ?? -1
  frame.meshes.vertexPositions.forEach((positions, mesh) => {
    if (frame.meshes.opacities[mesh] < 0.5) return
    if (head >= 0 && mesh !== head) return
    const points: Point[] = []
    for (let i = 0; i < positions.length; i += 2) points.push(frame.project(positions[i], positions[i + 1]))
    const xs = points.map(p => p.x)
    const ys = points.map(p => p.y)
    const area = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys))
    const indices = frame.meshes.indices[mesh]
    for (let i = 0; i < indices.length; i += 3) {
      const vertices = Array.from(indices.slice(i, i + 3))
      const reference = vertices.map(index => points[index])
      const barycentric = weights(point, reference)
      if (!barycentric || barycentric.some(value => value < -0.001)) continue
      // Prefer the mouth/face detail over the large body behind it.
      if (area >= score) continue
      score = area
      best = { mesh, vertices, reference, weights: barycentric, referenceAspect: frame.bounds.height / frame.bounds.width }
    }
  })
  return best
}

export function followFace(frame: OverlayFrame, binding: FaceBinding) {
  const positions = frame.meshes.vertexPositions[binding.mesh]
  if (!positions || frame.meshes.opacities[binding.mesh] < 0.05) return null
  const current = binding.vertices.map(i => frame.project(positions[i * 2], positions[i * 2 + 1]))
  const point = { x: 0, y: 0 }
  current.forEach((p, i) => {
    point.x += p.x * binding.weights[i]
    point.y += p.y * binding.weights[i]
  })
  const [a, b, c] = binding.reference
  const det = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)
  const u = { x: current[1].x - current[0].x, y: current[1].y - current[0].y }
  const v = { x: current[2].x - current[0].x, y: current[2].y - current[0].y }
  const transform = [
    (u.x * (c.y - a.y) - v.x * (b.y - a.y)) / det,
    (u.y * (c.y - a.y) - v.y * (b.y - a.y)) / det,
    (v.x * (b.x - a.x) - u.x * (c.x - a.x)) / det,
    (v.y * (b.x - a.x) - u.y * (c.x - a.x)) / det,
  ]
  if (![point.x, point.y, ...transform].every(Number.isFinite)) return null
  return { point, transform }
}

/** Continuous normalized volume envelope: threshold -> 0, 3.2 * threshold -> 1. */
export function mouthTarget(volume: number, threshold: number, talking: boolean) {
  if (!talking || !Number.isFinite(volume) || !Number.isFinite(threshold)) return 0
  return Math.max(0, Math.min(1, (volume / Math.max(0.001, threshold) - 1) / 2.2))
}

export function smoothMouth(current: number, target: number, deltaMS: number) {
  const duration = target > current ? 55 : 150
  const elapsed = Number.isFinite(deltaMS) ? Math.max(0, deltaMS) : 0
  const next = current + (target - current) * (1 - Math.exp(-elapsed / duration))
  return Math.abs(target - next) < 0.001 ? target : next
}

const poses: MouthPose[] = ['closed', 'small', 'mid', 'large']
const boundaries = [0.2, 0.45, 0.7]

/** Schmitt trigger: changing direction must cross the opposite side of the dead band. */
export function selectMouthPose(open: number, previous: MouthPose): MouthPose {
  let index = poses.indexOf(previous)
  while (index < 3 && open > boundaries[index] + 0.025) index++
  while (index > 0 && open < boundaries[index - 1] - 0.025) index--
  return poses[index]
}

/** One continuous shape curve for every pose; no image blending or anchor displacement. */
export function mouthShapeScale(open: number) {
  return 1 + 0.16 * Math.max(0, Math.min(1, open))
}

/** Convert normalized mesh deformation to pixels without rebasing on resize. */
export function mouthTransform(transform: number[], aspect: number, referenceAspect: number, angle = 0, heightScale = 1) {
  const [a, b, c, d] = transform
  const degrees = Number.isFinite(angle) ? Math.max(-15, Math.min(15, angle)) : 0
  const stretch = Number.isFinite(heightScale) ? Math.max(0.5, Math.min(1.5, heightScale)) : 1
  return `matrix(${a},${b * aspect},${c / referenceAspect},${d * aspect / referenceAspect},0,0) rotate(${degrees}deg) scaleY(${stretch}) translate(-50%, -50%)`
}
