import { sampleHeightField, type HeightField } from '../heightField'
import type { NoiseParams } from '../perlin'
import { carveRiver, defaultHydro, isInundated, type HydroState } from './Hydrology'

export const PLACE_DRAG_PX = 8

export function isDryPlace(
  params: NoiseParams,
  field: HeightField,
  u: number,
  v: number,
  hydro: HydroState = defaultHydro,
) {
  if (u < 0.02 || u > 0.98 || v < 0.02 || v > 0.98) return false
  const n = carveRiver(sampleHeightField(field, u, v), u, v, params.seaLevel)
  return !isInundated(n, u, v, hydro, params.seaLevel)
}

export function samplePlacePoint(
  params: NoiseParams,
  field: HeightField,
  point: { x: number; z: number },
  hydro: HydroState = defaultHydro,
) {
  const u = point.x / params.worldSize + 0.5
  const v = point.z / params.worldSize + 0.5
  if (u < 0 || u > 1 || v < 0 || v > 1) return null
  return { u, v, dry: isDryPlace(params, field, u, v, hydro) }
}
