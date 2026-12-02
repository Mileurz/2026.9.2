/** Draw scales derived from the 120 m study plot in simulation/Scale.ts. */

import { Sphere, Vector3, type InstancedMesh } from 'three'
import { BEAVER_DRAW as BEAVER_FROM_SCALE } from './simulation/Scale'

export const BEAVER_DRAW = BEAVER_FROM_SCALE
/** Trunk height is stored already divided by this, so the drawn tree matches metres. Crowns use the same factor. */
export const TREE_DRAW = 1.2
export const STEM_DRAW = 1
export const LODGE_DRAW = 2
export const BRANCH_DRAW = 1

/** Crown width in local mesh units. Largest species are ~25% narrower than the prior pass. */
export function crownWidth(species: string) {
  if (species === 'willow') return 0.225
  if (species === 'maple') return 0.195
  if (species === 'poplar') return 0.098
  if (species === 'birch') return 0.112
  if (species === 'aspen') return 0.12
  return 0.135
}

/** UV radius of a mature crown, including a little puff overlap. */
export function canopyRadiusUv(species: string, scale: number, worldSize: number) {
  const fit = worldSize / 7.2
  const worldR = crownWidth(species) * Math.max(0.35, scale) * fit * TREE_DRAW * 0.82
  return worldR / Math.max(0.001, worldSize)
}

const WORLD_CENTER = new Vector3(0, 0.42, 0)

/** Presentation-only: shrink crowns that sit in the near cone between camera and subject. */
export function crownFade(
  cam: Vector3,
  look: Vector3,
  x: number,
  y: number,
  z: number,
) {
  const lx = look.x - cam.x
  const ly = look.y - cam.y
  const lz = look.z - cam.z
  const dist = Math.hypot(lx, ly, lz)
  if (dist < 0.2) return 1
  const dx = x - cam.x
  const dy = y - cam.y
  const dz = z - cam.z
  const along = (dx * lx + dy * ly + dz * lz) / dist
  if (along < 0.15 || along > dist + 0.45) return 1
  const px = dx - (lx / dist) * along
  const py = dy - (ly / dist) * along
  const pz = dz - (lz / dist) * along
  const perp = Math.hypot(px, py, pz)
  const cone = 0.16 + (along / dist) * 0.42
  if (perp > cone) return 1
  const cover = 1 - perp / cone
  return Math.max(0.72, 1 - cover * 0.28)
}

/** Keep instanced fields cullable without recomputing per-instance bounds every frame. */
export function bindWorldCull(mesh: InstancedMesh | null, worldSize = 7.2) {
  if (!mesh) return
  mesh.frustumCulled = true
  if (!mesh.boundingSphere) mesh.boundingSphere = new Sphere()
  mesh.boundingSphere.center.copy(WORLD_CENTER)
  mesh.boundingSphere.radius = worldSize * 0.82 + 8
}
