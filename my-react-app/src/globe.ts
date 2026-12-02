import type { Object3D } from 'three'
import { WORLD_UNITS } from './simulation/Scale'

/**
 * Flat-valley pose. Objects are already placed in plot coordinates
 * (`x = (u-0.5)*world`, `y = terrain height`, `z = (v-0.5)*world`).
 * This only publishes that matrix. The name remains so the valley fields
 * share one grounding call.
 */
export function commitGlobe(object: Object3D, _worldSize = WORLD_UNITS) {
  object.updateMatrix()
}
