/** Shared UV layout and valley surface for the demonstration river. */

import { DIM, metresToUv, uvToMetres } from './Scale'

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - edge0) / Math.max(1e-6, edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/** Gently winding thalweg. Amplitude is about ±7 m on the 120 m plot. */
export function valleyAxis(u: number) {
  return 0.5 + 0.046 * Math.sin(u * Math.PI * 1.2) + 0.014 * Math.sin(u * Math.PI * 2.6 + 0.5)
}

export const DAM_SITE_U = 0.46
export const TOWN_U = 0.82
export const BRIDGE_U = 0.64
export const MEADOW_U = 0.32
export const TRIBUTARY_JOIN_U = 0.18

/** Bed elevation along the thalweg, descending from the headwaters to the outlet. */
export function bedElevation(u: number) {
  const t = Math.min(1, Math.max(0, 1 - u))
  return 0.028 + 0.168 * Math.pow(t, 1.08)
}

/** Half-width of the wet channel in UV. Narrow at the dam outlet, wider through the meadow and town. */
export function channelHalfUv(u: number) {
  const outlet = Math.exp(-(((u - DAM_SITE_U) / 0.03) ** 2))
  const meadow = Math.exp(-(((u - MEADOW_U) / 0.07) ** 2))
  const town = smoothstep(0.6, 0.74, u)
  const half = 0.028 + meadow * 0.016 + town * 0.004 - outlet * 0.006
  return Math.max(0.02, half)
}

/**
 * Continuous valley surface in terrain-n.
 * The thalweg is the lowest line. Upstream of the dam the banks stay low so a
 * pond can spread. The outlet banks rise within a few metres. A saddle on the
 * terrace side overflows back into the channel downstream of the dam.
 */
export function valleyElevation(u: number, v: number) {
  const axis = valleyAxis(u)
  const across = v - axis
  const ad = Math.abs(across)
  const half = channelHalfUv(u)
  const bed = bedElevation(u)
  const meadow = Math.exp(-(((u - MEADOW_U) / 0.075) ** 2))
  const outlet = Math.exp(-(((u - DAM_SITE_U) / 0.028) ** 2))
  const shelf = half * (1.25 + meadow * 4.4) * (1 - outlet * 0.25)
  const lip = 0.014 + outlet * 0.012
  const wall = 0.05 + outlet * 0.045
  const wallEnd = shelf + 0.016 + outlet * 0.012
  let h = bed
  if (ad <= shelf) {
    const t = ad / Math.max(0.008, shelf)
    h += lip * t * t
  } else {
    h += lip + wall * smoothstep(shelf, wallEnd, ad)
  }
  h += (0.12 + outlet * 0.03) * smoothstep(shelf + 0.02, shelf + 0.14, ad)

  const terraceU = smoothstep(0.64, 0.72, u) * (1 - smoothstep(0.96, 0.995, u))
  const terraceShelf = terraceU * smoothstep(0.045, 0.08, across) * (1 - smoothstep(0.34, 0.42, across))
  if (terraceShelf > 0) {
    h += 0.055 * terraceShelf
  }

  const saddle = bedElevation(MEADOW_U) + 0.016
  const notchU = smoothstep(0.4, 0.45, u) * (1 - smoothstep(0.56, 0.64, u))
  const rejoin = smoothstep(0.54, 0.63, u)
  const notchAcross = Math.exp(-((across - 0.042) ** 2) / (2 * 0.011 * 0.011))
  const notch = notchU * notchAcross
  if (notch > 0.02) {
    const target = saddle * (1 - rejoin) + (bed + 0.008) * rejoin
    h = h * (1 - notch) + target * notch
  }

  const shelfUp = (1 - smoothstep(0.06, 0.22, u)) * smoothstep(0.02, 0.05, u)
  const inFalls = Math.exp(-(ad * ad) / (2 * 0.02 * 0.02))
  h += 0.032 * shelfUp * inFalls
  const lipRock = smoothstep(0.07, 0.1, u) * (1 - smoothstep(0.12, 0.16, u))
  const bankRock = smoothstep(0.034, 0.05, ad) * (1 - smoothstep(0.07, 0.1, ad))
  h += 0.012 * lipRock * bankRock

  for (const dip of [
    { u: 0.73, vOff: -0.054 },
    { u: 0.875, vOff: -0.056 },
  ]) {
    const pv = valleyAxis(dip.u) + dip.vOff
    const pd = Math.hypot((u - dip.u) / 0.02, (v - pv) / 0.012)
    if (pd < 1) h -= (1 - pd) * 0.004
  }

  if (Math.abs(u - BRIDGE_U) < 0.012 && ad > half * 1.35 && ad < half * 2.6) {
    h += 0.014 * (1 - Math.abs(u - BRIDGE_U) / 0.012)
  }

  const hill = Math.max(0, ad - 0.22) * 0.16
  h += hill * (1 - terraceShelf)
  return h
}

export function channelWidthMetres(u: number) {
  return uvToMetres(channelHalfUv(u) * 2)
}

export type HouseKind = 'cottage' | 'hall' | 'chapel'

export type HousePlan = {
  u: number
  vOff: number
  yaw: number
  widthM: number
  depthM: number
  wallM: number
  roofM: number
  roof: string
  kind?: HouseKind
}

const cottage = (u: number, vOff: number, yaw: number, roof: string, width = 7.2, depth = 6): HousePlan => ({
  u,
  vOff,
  yaw,
  widthM: width,
  depthM: depth,
  wallM: 3.1,
  roofM: 5.2,
  roof,
  kind: 'cottage',
})

/** Cottages face the main street. South row yaw 0 looks uphill. North row yaw π looks back toward the street. */
export const HOUSES: HousePlan[] = [
  cottage(0.685, 0.104, 0, '#c45c4a', 6.8, 5.8),
  cottage(0.765, 0.136, 0.04, '#6e7a86', 7.2, 6.0),
  cottage(0.855, 0.11, -0.05, '#8a6a4a', 7.6, 6.4),
  cottage(0.935, 0.13, 0.08, '#e7d3b0', 6.6, 5.6),
  cottage(0.70, 0.236, Math.PI, '#6e7a86', 6.8, 5.8),
  cottage(0.90, 0.214, Math.PI - 0.06, '#c45c4a', 7.0, 6.0),
  {
    u: 0.8,
    vOff: 0.232,
    yaw: Math.PI,
    widthM: 9.4,
    depthM: 7.2,
    wallM: 3.8,
    roofM: 6.2,
    roof: '#6e7a86',
    kind: 'hall',
  },
  {
    u: 0.965,
    vOff: 0.22,
    yaw: Math.PI + 0.08,
    widthM: 5.6,
    depthM: 7.4,
    wallM: 4.0,
    roofM: 6.8,
    roof: '#8a6a4a',
    kind: 'chapel',
  },
]

export const SQUARE = { u: 0.8, vOff: 0.17, halfU: metresToUv(6.5), halfV: metresToUv(5) }
export const BACK_STREET = { u0: 0.66, u1: 0.96, vOff: 0.36 }

export type FarmPlot = {
  id: string
  u0: number
  u1: number
  v0: number
  v1: number
  flood: boolean
  orchard?: boolean
}

/** Five plots: three on the terrace, two on the lower bank where the river can reach them. */
export const PLOTS: FarmPlot[] = [
  { id: 'orchard', u0: 0.7, u1: 0.88, v0: 0.275, v1: 0.345, flood: false, orchard: true },
  { id: 'upper-west', u0: 0.655, u1: 0.73, v0: 0.255, v1: 0.325, flood: false },
  { id: 'upper-east', u0: 0.9, u1: 0.97, v0: 0.255, v1: 0.33, flood: false },
  { id: 'low-west', u0: 0.68, u1: 0.78, v0: -0.072, v1: -0.04, flood: true },
  { id: 'low-east', u0: 0.82, u1: 0.93, v0: -0.074, v1: -0.04, flood: true },
]

export const GARDEN = { u: 0.73, vOff: -0.056, ru: metresToUv(5), rv: metresToUv(1.8) }
/** Lowest cultivated bed, used by the town flood check. */
export const GARDEN_LOW = { u: 0.73, vOff: -0.05 }
export const PATH = {
  u0: 0.62,
  u1: 0.96,
  vOff: -0.03,
}
export const HIGH_PATH = {
  u0: 0.66,
  u1: 0.96,
  vOff: 0.17,
}
export const MARKER = { u: 0.8, vOff: PATH.vOff }
export const BRIDGE = { u: BRIDGE_U, half: metresToUv(DIM.bridgeSpan * 0.5) }
export const MEADOW_SAMPLE = { u: MEADOW_U, vOff: -0.02 }

export function townV(u: number, vOff: number) {
  return valleyAxis(u) + vOff
}

function nearStreet(u: number, v: number, u0: number, u1: number, vOff: number, padM: number) {
  if (u < u0 - 0.008 || u > u1 + 0.008) return false
  return Math.abs(v - townV(u, vOff)) < metresToUv(padM)
}

export function inPlot(u: number, v: number, plot: FarmPlot) {
  if (u < plot.u0 || u > plot.u1) return false
  const lo = townV(u, plot.v0)
  const hi = townV(u, plot.v1)
  return v >= Math.min(lo, hi) && v <= Math.max(lo, hi)
}

/** Clearance around buildings, streets, fields, and the bridge. Open ground around the village can hold trees. */
export function inTownFootprint(u: number, v: number) {
  for (const house of HOUSES) {
    const hv = townV(house.u, house.vOff)
    if (
      Math.abs(u - house.u) < metresToUv(house.widthM * 0.5 + 1.6) &&
      Math.abs(v - hv) < metresToUv(house.depthM * 0.5 + 1.6)
    ) {
      return true
    }
  }
  if (nearStreet(u, v, HIGH_PATH.u0, HIGH_PATH.u1, HIGH_PATH.vOff, DIM.laneWidth * 0.5 + 0.8)) return true
  if (nearStreet(u, v, BACK_STREET.u0, BACK_STREET.u1, BACK_STREET.vOff, DIM.pathWidth * 0.5 + 0.6)) return true
  if (nearStreet(u, v, PATH.u0, PATH.u1, PATH.vOff, DIM.pathWidth * 0.5 + 0.5)) return true
  if (
    Math.abs(u - SQUARE.u) < SQUARE.halfU + metresToUv(1) &&
    Math.abs(v - townV(SQUARE.u, SQUARE.vOff)) < SQUARE.halfV + metresToUv(1)
  ) {
    return true
  }
  if (Math.abs(u - BRIDGE.u) < 0.016 && Math.abs(v - valleyAxis(u)) < BRIDGE.half + metresToUv(1.5)) return true
  if (Math.abs(u - BRIDGE.u) < 0.014 && v > townV(BRIDGE.u, PATH.vOff) && v < townV(BRIDGE.u, HIGH_PATH.vOff)) return true
  for (const plot of PLOTS) {
    if (inPlot(u, v, plot)) return true
  }
  return false
}

export function onRiversidePath(u: number, v: number) {
  if (u < PATH.u0 || u > PATH.u1) return false
  return Math.abs(v - townV(u, PATH.vOff)) < metresToUv(DIM.pathWidth * 0.65)
}

export function inGarden(u: number, v: number) {
  const du = (u - GARDEN.u) / GARDEN.ru
  const dv = (v - townV(GARDEN.u, GARDEN.vOff)) / GARDEN.rv
  return du * du + dv * dv < 1
}

export function inGardenLow(u: number, v: number) {
  return inGarden(u, v) && Math.hypot(u - GARDEN_LOW.u, v - townV(GARDEN_LOW.u, GARDEN_LOW.vOff)) < metresToUv(1.8)
}

export function atBridge(u: number, v: number) {
  return Math.abs(u - BRIDGE.u) < 0.012 && Math.abs(v - valleyAxis(u)) < BRIDGE.half
}

export function inMeadow(u: number, v: number) {
  const axis = valleyAxis(u)
  return u > 0.24 && u < DAM_SITE_U - 0.01 && Math.abs(v - axis) < channelHalfUv(u) * 3.2
}

export const PATH_SAMPLES: { u: number; v: number }[] = [0.68, 0.74, 0.8, 0.86, 0.92].map((u) => ({
  u,
  v: townV(u, PATH.vOff),
}))

export const HIGH_PATH_SAMPLES: { u: number; v: number }[] = [
  ...[0.67, 0.74, 0.8, 0.88, 0.95].map((u) => ({ u, v: townV(u, HIGH_PATH.vOff) })),
  { u: SQUARE.u, v: townV(SQUARE.u, SQUARE.vOff) },
  ...[0.92, 0.84, 0.76, 0.69].map((u) => ({ u, v: townV(u, BACK_STREET.vOff) })),
]

export function valleyProfile(samples = 24) {
  const rows = []
  for (let i = 0; i < samples; i += 1) {
    const u = i / (samples - 1)
    const axis = valleyAxis(u)
    const bed = valleyElevation(u, axis)
    const half = channelHalfUv(u)
    const left = valleyElevation(u, axis - half * 2)
    const right = valleyElevation(u, axis + half * 2)
    rows.push({
      u,
      bedM: bed,
      axis,
      halfM: half * 120,
      leftM: left,
      rightM: right,
    })
  }
  return rows
}
