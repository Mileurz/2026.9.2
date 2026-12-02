import { sampleHeightField, type HeightField } from '../heightField'
import type { NoiseParams } from '../perlin'
import { canopyRadiusUv } from '../visual'
import {
  carveRiver,
  corridorMask,
  floodplainMask,
  riverCenter,
  riverHalfWidth,
  riverMask,
  updateRiverFromLand,
} from './Hydrology'
import { BACK_STREET, PLOTS, inTownFootprint, townV } from './Valley'

export type RiparianSpecies = 'willow' | 'aspen' | 'poplar' | 'alder' | 'birch' | 'maple'

export type GroundSpot = {
  u: number
  v: number
  yaw: number
  scale: number
}

export type TreeSpot = GroundSpot & { id: string; species: RiparianSpecies }

function hash(i: number) {
  const x = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b)
  return ((x ^ (x >>> 13)) >>> 0) / 4294967296
}

function heightAt(field: HeightField, params: NoiseParams, u: number, v: number) {
  return carveRiver(sampleHeightField(field, u, v), u, v, params.seaLevel)
}

function slope(field: HeightField, params: NoiseParams, u: number, v: number) {
  const e = 0.012
  const dx = heightAt(field, params, u + e, v) - heightAt(field, params, u - e, v)
  const dz = heightAt(field, params, u, v + e) - heightAt(field, params, u, v - e)
  return Math.hypot(dx, dz) / (e * 2)
}

export function buildRiparianLayout(field: HeightField, params: NoiseParams) {
  updateRiverFromLand(field, params)
  const sea = params.seaLevel
  const w = riverHalfWidth(sea)

  const grass: GroundSpot[] = []
  const shrubs: GroundSpot[] = []
  const reeds: GroundSpot[] = []
  const rocks: GroundSpot[] = []
  const wood: GroundSpot[] = []
  const trees: TreeSpot[] = []

  const grassOk = (u: number, v: number) => {
    const n = heightAt(field, params, u, v)
    if (n < 0.03 || n > 0.4 || riverMask(u, v, sea) > 0.45) return false
    if (inTownFootprint(u, v)) return false
    if (slope(field, params, u, v) > 8) return false
    return true
  }
  for (let h = 0; h < 90 && grass.length < 780; h += 1) {
    const u = hash(h * 3 + 1)
    const v = hash(h * 5 + 2)
    if (!grassOk(u, v)) continue
    const tufts = 6 + ((hash(h + 4) * 5) | 0)
    for (let k = 0; k < tufts && grass.length < 780; k += 1) {
      const ang = hash(h * 9 + k) * Math.PI * 2
      const dist = 0.004 + hash(h + k + 2) * 0.018
      const tu = u + Math.sin(ang) * dist
      const tv = v + Math.cos(ang) * dist
      if (!grassOk(tu, tv)) continue
      grass.push({ u: tu, v: tv, yaw: ang, scale: 0.7 + hash(h + k) * 0.55 })
    }
  }

  for (let i = 0; i < 720 && shrubs.length < 260; i += 1) {
    const u = hash(i * 7 + 3)
    const v = hash(i * 11 + 8)
    const n = heightAt(field, params, u, v)
    const center = riverCenter(u)
    const across = v - center
    const d = Math.abs(across)
    if (n < 0.04 || n > 0.34) continue
    const meadow = u > 0.52 && across < -0.02
    if (meadow) {
      if (d < w + 0.04 || d > w + 0.34) continue
    } else if (d < w + 0.07 || d > w + 0.22) continue
    if (slope(field, params, u, v) > 7) continue
    shrubs.push({
      u,
      v,
      yaw: hash(i) * Math.PI * 2,
      scale: (meadow ? 0.55 : 0.7) + hash(i + 2) * 0.4,
    })
  }

  for (let i = 0; i < 420 && reeds.length < 240; i += 1) {
    const u = 0.08 + hash(i * 13) * 0.84
    const side = i % 2 === 0 ? 1 : -1
    const v = riverCenter(u) + side * (w * 0.92 + hash(i) * 0.02)
    if (v < 0.06 || v > 0.94) continue
    if (riverMask(u, v, sea) > 0.62) continue
    if (floodplainMask(u, v, sea) < 0.2) continue
    reeds.push({ u, v, yaw: hash(i + 1) * Math.PI * 2, scale: 0.75 + hash(i + 3) * 0.5 })
  }

  for (let i = 0; i < 160 && rocks.length < 42; i += 1) {
    const u = hash(i * 17 + 4)
    const v = riverCenter(u) + (hash(i * 3) - 0.5) * (w * 2.2)
    if (v < 0.07 || v > 0.93) continue
    if (corridorMask(u, v, sea) < 0.12) continue
    rocks.push({ u, v, yaw: hash(i) * Math.PI * 2, scale: 0.55 + hash(i + 5) * 0.7 })
  }

  for (let i = 0; i < 28 && wood.length < 8; i += 1) {
    const u = 0.16 + hash(i * 19) * 0.68
    const v = riverCenter(u) + (hash(i * 5) - 0.5) * w * 0.55
    if (v < 0.08 || v > 0.92) continue
    if (riverMask(u, v, sea) < 0.55) continue
    if (wood.some((log) => Math.hypot(log.u - u, log.v - v) < 0.045)) continue
    wood.push({ u, v, yaw: hash(i + 8) * Math.PI * 2, scale: 0.4 + hash(i + 2) * 0.35 })
  }

  trees.push(...placeStand(field, params, w))
  const orchard = PLOTS.find((plot) => plot.orchard)
  if (orchard) {
    for (let i = 0; i < 6; i += 1) {
      const u = orchard.u0 + ((i % 3) + 0.5) * ((orchard.u1 - orchard.u0) / 3)
      const vOff = orchard.v0 + (i < 3 ? 0.35 : 0.7) * (orchard.v1 - orchard.v0)
      trees.push({
        id: `orchard-${i}`,
        u,
        v: townV(u, vOff),
        species: i % 2 === 0 ? 'maple' : 'birch',
        yaw: hash(i + 40) * Math.PI * 2,
        scale: 0.62,
      })
    }
  }
  for (const spot of [
    { u: 0.655, vOff: 0.4, species: 'birch' as const },
    { u: 0.8, vOff: 0.4, species: 'maple' as const },
    { u: 0.95, vOff: 0.4, species: 'birch' as const },
    { u: 0.64, vOff: -0.12, species: 'willow' as const },
    { u: 0.98, vOff: -0.12, species: 'aspen' as const },
  ]) {
    trees.push({
      id: `street-${spot.u}`,
      u: spot.u,
      v: townV(spot.u, spot.vOff),
      species: spot.species,
      yaw: hash(spot.u * 100) * Math.PI * 2,
      scale: 0.72,
    })
  }
  for (let i = 0; i < 4; i += 1) {
    const u = BACK_STREET.u0 + ((i + 0.5) / 4) * (BACK_STREET.u1 - BACK_STREET.u0)
    trees.push({
      id: `edge-${i}`,
      u,
      v: townV(u, BACK_STREET.vOff + 0.03),
      species: 'alder',
      yaw: hash(i + 90) * Math.PI * 2,
      scale: 0.85,
    })
  }

  for (const plot of PLOTS) {
    for (let i = 0; i < 8 && shrubs.length < 340; i += 1) {
      const u = plot.u0 + (i / 7) * (plot.u1 - plot.u0)
      const v = townV(u, plot.v0)
      if (riverMask(u, v, sea) > 0.4) continue
      shrubs.push({ u, v, yaw: 0.2, scale: 0.85 })
    }
  }

  for (let i = 0; i < trees.length && shrubs.length < 340; i += 1) {
    const tree = trees[i]
    if (tree.u > 0.58 && !tree.id.startsWith('edge') && !tree.id.startsWith('street')) continue
    const extra = 2 + (hash(i + 30) > 0.5 ? 1 : 0)
    for (let k = 0; k < extra && shrubs.length < 340; k += 1) {
      const ang = hash(i * 9 + k * 5) * Math.PI * 2
      const dist = 0.012 + hash(i * 3 + k) * 0.022
      const u = tree.u + Math.sin(ang) * dist
      const v = tree.v + Math.cos(ang) * dist
      if (riverMask(u, v, sea) > 0.3) continue
      shrubs.push({ u, v, yaw: ang, scale: 0.45 + hash(i + k + 2) * 0.35 })
    }
  }

  return { grass, shrubs, reeds, rocks, wood, trees }
}

function pickSpecies(d: number, w: number, i: number): RiparianSpecies {
  const near: RiparianSpecies[] = ['willow', 'aspen', 'poplar']
  const far: RiparianSpecies[] = ['alder', 'birch', 'maple']
  if (d < w + 0.18) return near[i % 3]
  return far[i % 3]
}

function treeFits(
  spots: TreeSpot[],
  u: number,
  v: number,
  species: RiparianSpecies,
  scale: number,
  worldSize: number,
  gap: number,
) {
  const r = canopyRadiusUv(species, scale, worldSize)
  return spots.every((spot) => {
    const pr = canopyRadiusUv(spot.species, spot.scale, worldSize)
    return Math.hypot(spot.u - u, spot.v - v) >= (r + pr) * gap
  })
}

function placeStand(field: HeightField, params: NoiseParams, w: number) {
  const sea = params.seaLevel
  const world = params.worldSize
  const spots: TreeSpot[] = []
  const maxTrees = 110

  const suitable = (u: number, v: number, i: number) => {
    if (u < 0.08 || u > 0.92 || v < 0.09 || v > 0.91) return false
    const n = heightAt(field, params, u, v)
    const center = riverCenter(u)
    const across = v - center
    const d = Math.abs(across)
    if (inTownFootprint(u, v)) return false
    if (u > 0.04 && u < 0.22 && d < 0.12) return false
    if (n < 0.038 || n > 0.48) return false
    if (riverMask(u, v, sea) > 0.32) return false
    if (d < w + 0.032) return false
    if (slope(field, params, u, v) > 6.8) return false
    const frontRight = u > 0.58 && across < -0.012
    const backLeft = u < 0.5 && across > 0.02
    if (u < 0.4) return true
    if (frontRight && hash(i + 3) > 0.1) return false
    if (backLeft && hash(i + 5) > 0.82) return false
    return true
  }

  const add = (u: number, v: number, i: number, scaleBias: number) => {
    if (spots.length >= maxTrees) return false
    const center = riverCenter(u)
    const d = Math.abs(v - center)
    const species = pickSpecies(d, w, i)
    const scale = Math.max(0.58, Math.min(1.2, 0.7 + hash(i + 14) * 0.5 + scaleBias))
    const gap = 0.72 + hash(i + 19) * 0.16
    if (!treeFits(spots, u, v, species, scale, world, gap)) return false
    spots.push({
      id: `T-${species}-${Math.round(u * 10000)}-${Math.round(v * 10000)}`,
      u,
      v,
      species,
      yaw: hash(i + 12) * Math.PI * 2,
      scale,
    })
    return true
  }

  const hubs: { u: number; v: number; i: number }[] = []
  for (let i = 0; i < 900 && hubs.length < 18; i += 1) {
    const u = hash(i * 41 + 3)
    const v = hash(i * 37 + 9)
    if (!suitable(u, v, i)) continue
    if (u > 0.55 && v < riverCenter(u)) continue
    if (hubs.some((hub) => Math.hypot(hub.u - u, hub.v - v) < 0.07)) continue
    hubs.push({ u, v, i })
  }

  hubs.forEach((hub, hi) => {
    add(hub.u, hub.v, hub.i, 0.06)
    const want = 3 + (hash(hi + 8) > 0.4 ? 1 : 0) + (hash(hi + 11) > 0.7 ? 1 : 0)
    let got = 0
    for (let k = 0; k < 22 && got < want; k += 1) {
      const salt = hub.i * 17 + k * 13
      const ang = hash(salt + 1) * Math.PI * 2
      const dist = 0.03 + hash(salt + 2) * 0.055
      const u = hub.u + Math.sin(ang) * dist
      const v = hub.v + Math.cos(ang) * dist
      if (!suitable(u, v, salt)) continue
      if (add(u, v, salt, hash(salt + 4) > 0.6 ? -0.12 : 0)) got += 1
    }
  })

  for (let i = 0; i < 1100 && spots.length < maxTrees; i += 1) {
    const u = hash(i * 23 + 6)
    const v = hash(i * 29 + 1)
    if (!suitable(u, v, i + 400)) continue
    if (hash(i + 21) > 0.55) continue
    add(u, v, i + 400, hash(i + 16) > 0.7 ? -0.16 : 0)
  }

  return spots
}
