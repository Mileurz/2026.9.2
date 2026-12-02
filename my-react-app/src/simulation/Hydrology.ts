/** Height-based river / pond hydrology, independent of Three.js objects. */

import { sampleHeightField, type HeightField } from '../heightField'
import type { NoiseParams } from '../perlin'
import { MAP_METRES, METRES_PER_UNIT } from './Scale'
import { DAM_SITE_U, MARKER, MEADOW_U, TOWN_U, TRIBUTARY_JOIN_U, atBridge, bedElevation, channelHalfUv, townV, valleyAxis } from './Valley'

export const BASE_WATER = 0.02
export const HYDRO_GRID = 48
const WET_EPS = 0.00115

export type HydroState = {
  damHeight: number
  damU: number
  damV: number
  effectiveness: number
  upstreamLevel: number
  downstreamLevel: number
  pondReach: number
  pondSpread: number
  pondArea: number
  floodedArea: number
  flow: number
  gridN?: number
  depth?: number[]
  elev?: number[]
  flowU?: number[]
  flowV?: number[]
  twinDepth?: number[]
  storage?: number
  twinStorage?: number
  twinPondArea?: number
  twinUpstream?: number
  inflowRate?: number
  outflowRate?: number
  bypassFlow?: number
  overtopping?: boolean
  pondConnected?: boolean
  gapOpen?: boolean
  viewTwin?: boolean
  baselineStorage?: number
  baselinePond?: number
  baselineUp?: number
  addedStorage?: number
  inundatedDelta?: number
  upstreamDelta?: number
  upstreamStorage?: number
  massResidual?: number
  rainFactor?: number
  /** Inclusive upstream edge of the rainfall footprint, in catchment u. */
  rainU0?: number
  rainU1?: number
  rainGain?: number
  /** Water that has left the catchment into the bay, in cubic metres. */
  exportedM3?: number
  townDepth?: number
  twinTownDepth?: number
  /** Hydraulic segments frozen for a rainfall comparison. */
  heldBarrier?: BarrierCell[] | null
}

export type BarrierCell = {
  u: number
  v: number
  bed: number
  crest: number
  foundation: number
  raised: number
  seal: number
  open?: boolean
}

export function emptyHydro(): HydroState {
  return {
    damHeight: 0,
    damU: 0.5,
    damV: 0.5,
    effectiveness: 0,
    upstreamLevel: BASE_WATER,
    downstreamLevel: BASE_WATER,
    pondReach: 0.05,
    pondSpread: 0.02,
    pondArea: 0,
    floodedArea: 0,
    flow: 1,
    gapOpen: false,
    viewTwin: false,
    storage: 0,
    bypassFlow: 0,
    overtopping: false,
    pondConnected: false,
    addedStorage: 0,
    inundatedDelta: 0,
    upstreamDelta: 0,
    massResidual: 0,
  }
}

export const defaultHydro: HydroState = emptyHydro()

function clamp(value: number, a: number, b: number) {
  return Math.min(b, Math.max(a, value))
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

const WAY_SAMPLES = 56
let landCenters: Float32Array | null = null
let landWayKey = ''
let landWayVersion = 0
let landFlowSign = 1

export function riverWayVersion() {
  return landWayVersion
}

/**
 * The drawn valley is valleyElevation, whose lowest line is valleyAxis.
 * A lagged search through that surface walked off the bed and left the water
 * mask, the wet color, and the simulated channel on different curves.
 */
export function updateRiverFromLand(
  field: HeightField,
  params: Pick<NoiseParams, 'seaLevel'>,
) {
  let finger = 0
  const step = Math.max(1, (field.values.length / 64) | 0)
  for (let i = 0; i < field.values.length; i += step) finger += field.values[i]
  const key = `${field.width}|${params.seaLevel}|${finger.toFixed(5)}`
  if (landWayKey === key && landCenters) return
  landWayKey = key
  landWayVersion += 1
  const centers = new Float32Array(WAY_SAMPLES)
  for (let i = 0; i < WAY_SAMPLES; i += 1) {
    const u = WAY_SAMPLES <= 1 ? 0.5 : i / (WAY_SAMPLES - 1)
    centers[i] = valleyAxis(u)
  }
  landCenters = centers
  landFlowSign = bedElevation(0.82) < bedElevation(0.18) ? 1 : -1
}

export function riverCenter(u: number) {
  return valleyAxis(u)
}

export function riverDistance(u: number, v: number) {
  return Math.abs(v - riverCenter(u))
}

export function riverHalfWidth(_seaLevel = 0.1, u = 0.5) {
  return channelHalfUv(u)
}

export function riverMask(u: number, v: number, _seaLevel = 0.1) {
  const w = channelHalfUv(u)
  return 1 - smoothstep(w * 0.45, w, riverDistance(u, v))
}

export function floodplainMask(u: number, v: number, seaLevel = 0.1) {
  const w = riverHalfWidth(seaLevel)
  return 1 - smoothstep(w, w + 0.082, riverDistance(u, v))
}

/** Open belt beside the channel, reserved for future dam, pond, and lodge. */
export function corridorMask(u: number, v: number, seaLevel = 0.1) {
  const w = riverHalfWidth(seaLevel)
  return 1 - smoothstep(w, w + 0.16, riverDistance(u, v))
}

/** +1 if water flows toward increasing u, -1 toward decreasing u. */
export function riverDownstreamSign() {
  return landFlowSign
}

export function baseWaterLevelN() {
  return BASE_WATER
}

export function waterLevelN(hydro: HydroState = defaultHydro) {
  if (hydro.upstreamLevel === undefined) return BASE_WATER + (hydro.damHeight ?? 0) * 0.085
  return hydro.upstreamLevel
}

export function streamAlong(u: number, hydro: HydroState = defaultHydro) {
  return (u - (hydro.damU ?? 0.5)) * landFlowSign
}

function hasGrid(hydro: HydroState) {
  return Boolean(hydro.depth && hydro.elev && hydro.depth.length === (hydro.gridN ?? 0) ** 2)
}

function activeDepth(hydro: HydroState) {
  if (hydro.viewTwin && hydro.twinDepth && hydro.twinDepth.length === hydro.depth?.length) return hydro.twinDepth
  return hydro.depth
}

/** Cell i is stored at (i + 0.5) / n. Sampling that center returns the stored value. */
function bilinear(arr: number[], n: number, u: number, v: number) {
  const x = clamp(clamp(u, 0, 1) * n - 0.5, 0, Math.max(0, n - 1))
  const y = clamp(clamp(v, 0, 1) * n - 0.5, 0, Math.max(0, n - 1))
  const i0 = Math.floor(x)
  const j0 = Math.floor(y)
  const i1 = Math.min(n - 1, i0 + 1)
  const j1 = Math.min(n - 1, j0 + 1)
  const tx = i1 === i0 ? 0 : x - i0
  const ty = j1 === j0 ? 0 : y - j0
  const a = arr[j0 * n + i0] ?? 0
  const b = arr[j0 * n + i1] ?? 0
  const c = arr[j1 * n + i0] ?? 0
  const d = arr[j1 * n + i1] ?? 0
  return a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + d * tx * ty
}

export function sampleDepth(hydro: HydroState, u: number, v: number) {
  if (!hasGrid(hydro)) return 0
  const arr = activeDepth(hydro)
  if (!arr) return 0
  return Math.max(0, bilinear(arr, hydro.gridN ?? HYDRO_GRID, u, v))
}

export function sampleElev(hydro: HydroState, u: number, v: number) {
  if (!hasGrid(hydro) || !hydro.elev) return 0
  return bilinear(hydro.elev, hydro.gridN ?? HYDRO_GRID, u, v)
}

export function sampleFlow(hydro: HydroState, u: number, v: number) {
  if (!hasGrid(hydro) || !hydro.flowU || !hydro.flowV) return { u: 0, v: 0, speed: 0 }
  const fu = bilinear(hydro.flowU, hydro.gridN ?? HYDRO_GRID, u, v)
  const fv = bilinear(hydro.flowV, hydro.gridN ?? HYDRO_GRID, u, v)
  return { u: fu, v: fv, speed: Math.hypot(fu, fv) }
}

export function localWaterN(u: number, v: number, hydro: HydroState = defaultHydro, seaLevel = 0.1) {
  if (hasGrid(hydro)) return sampleElev(hydro, u, v) + sampleDepth(hydro, u, v)
  void seaLevel
  const along = streamAlong(u, hydro)
  const reach = Math.max(0.04, hydro.pondReach ?? 0.05)
  const up = hydro.upstreamLevel ?? BASE_WATER
  const down = hydro.downstreamLevel ?? BASE_WATER
  const tDown = smoothstep(-0.002, 0.005, along)
  const tFar = smoothstep(reach * 0.12, reach, -along)
  const upstream = up + (BASE_WATER - up) * tFar
  return Math.max(0, upstream + (down - upstream) * tDown)
}

/** Lowest uncarved bank beside the channel — used for crest estimates. */
export function bankCrestN(u: number, field: HeightField, seaLevel = 0.1) {
  const c = riverCenter(u)
  const hw = riverHalfWidth(seaLevel)
  let crest = 1
  for (const s of [hw * 1.65, hw * 2.15, hw * 2.7]) {
    const left = sampleHeightField(field, u, clamp(c - s, 0, 1))
    const right = sampleHeightField(field, u, clamp(c + s, 0, 1))
    crest = Math.min(crest, Math.max(left, right))
  }
  return crest
}

export function cappedWaterN(
  nCarved: number,
  rawLand: number,
  u: number,
  v: number,
  hydro: HydroState = defaultHydro,
  seaLevel = 0.1,
) {
  void rawLand
  if (hasGrid(hydro)) return Math.max(nCarved, localWaterN(u, v, hydro, seaLevel))
  const fill = riverMask(u, v, seaLevel)
  const ceiling = nCarved + Math.max(0, rawLand - nCarved) * fill
  return Math.min(localWaterN(u, v, hydro, seaLevel), ceiling)
}

export function waterSurfaceY(
  nCarved: number,
  rawLand: number,
  u: number,
  v: number,
  hydro: HydroState,
  seaLevel: number,
  height: number,
  riparian: boolean,
) {
  void rawLand
  if (!riparian) return BASE_WATER * height
  const surface = localWaterN(u, v, hydro, seaLevel)
  const depth = hasGrid(hydro) ? sampleDepth(hydro, u, v) : isInundated(nCarved, u, v, hydro, seaLevel) ? Math.max(0, surface - nCarved) : 0
  const mask = riverMask(u, v, seaLevel)
  const pond = Math.max(surface, nCarved + 0.0016)
  const head = 1 - smoothstep(0.2, 0.3, u)
  const channel = (nCarved + 0.0022) * head + pond * (1 - head)
  const shore = smoothstep(0.12, 0.7, Math.max(mask, depth > WET_EPS ? 1 : 0))
  if (shore <= 0.001 && depth <= WET_EPS) return (nCarved - 0.004) * height
  return (channel * shore + (nCarved + 0.0012) * (1 - shore)) * height
}

/** Discharge through the headwater ledge, in grid-depth times flow speed. Visual only. */
export function onFallsFace(u: number, v: number) {
  return u > 0.08 && u < 0.15 && Math.abs(v - valleyAxis(u)) < 0.028
}

export function fallsDischarge(hydro: HydroState, u = 0.1, v = valleyAxis(u)) {
  const depth = sampleDepth(hydro, u, v)
  const flow = sampleFlow(hydro, u, v)
  return depth * (0.35 + flow.speed)
}

export function waterWetMask(
  nCarved: number,
  u: number,
  v: number,
  hydro: HydroState,
  seaLevel: number,
  riparian: boolean,
) {
  if (!riparian) return nCarved < BASE_WATER ? 1 : 0
  const mask = riverMask(u, v, seaLevel)
  const depth = hasGrid(hydro) ? sampleDepth(hydro, u, v) : isInundated(nCarved, u, v, hydro, seaLevel) ? 0.02 : 0
  const flood = depth <= 0 ? 0 : smoothstep(WET_EPS * 0.35, WET_EPS * 2.4, depth)
  return Math.max(mask, flood)
}

export function damEffectiveness(dam: {
  height: number
  completion: number
  density: number
  pieces: unknown[]
}) {
  if (!dam.pieces?.length) return 0
  const crest = clamp(dam.height / 0.09, 0.12, 1)
  return clamp(dam.completion * (0.36 + 0.64 * dam.density) * crest, 0, 1)
}

export function setDamGap(hydro: HydroState, open: boolean) {
  hydro.gapOpen = open
}

function zeros(n: number) {
  return new Array<number>(n * n).fill(0)
}

function cellU(i: number, n: number) {
  return n <= 1 ? 0.5 : (i + 0.5) / n
}

function cellV(j: number, n: number) {
  return n <= 1 ? 0.5 : (j + 0.5) / n
}

function ensureGrid(
  hydro: HydroState,
  field: HeightField,
  params: Pick<NoiseParams, 'seaLevel' | 'worldSize'>,
) {
  const n = HYDRO_GRID
  const need = n * n
  if (!hydro.depth || hydro.depth.length !== need) hydro.depth = zeros(n)
  if (!hydro.elev || hydro.elev.length !== need) hydro.elev = zeros(n)
  if (!hydro.flowU || hydro.flowU.length !== need) hydro.flowU = zeros(n)
  if (!hydro.flowV || hydro.flowV.length !== need) hydro.flowV = zeros(n)
  if (!hydro.twinDepth || hydro.twinDepth.length !== need) hydro.twinDepth = zeros(n)
  hydro.gridN = n
  const sea = params.seaLevel
  const fresh = hydro.baselineStorage === undefined
  for (let j = 0; j < n; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const u = cellU(i, n)
      const v = cellV(j, n)
      const raw = sampleHeightField(field, u, v)
      const elev = carveRiver(raw, u, v, sea)
      const idx = j * n + i
      hydro.elev[idx] = elev
      if (fresh) {
        const inChannel = riverMask(u, v, sea) > 0.18
        hydro.depth[idx] = inChannel ? 0.0045 : 0
        hydro.twinDepth[idx] = hydro.depth[idx]
      }
    }
  }
}

/** Fill the standing channel without advancing the water clock. Safe while paused. */
export function primeStandingWater(
  hydro: HydroState,
  field: HeightField,
  params: Pick<NoiseParams, 'seaLevel' | 'worldSize'>,
) {
  ensureGrid(hydro, field, params)
}

type DamLike = {
  siteU: number
  siteV: number
  height: number
  completion: number
  density: number
  length: number
  pieces: { u: number; v: number; kind: string; lift?: number }[]
  segments?: BarrierCell[]
}

function segmentBarrier(seg: BarrierCell, forcedOpen: boolean) {
  if (forcedOpen || seg.open || seg.foundation < 0.5) {
    return { block: forcedOpen || seg.open ? 0.02 : seg.foundation * 0.2, crest: seg.bed + 0.004 }
  }
  const porous = 1 - seg.seal
  const body = seg.foundation * (0.42 + 0.56 * seg.raised * (0.3 + 0.7 * seg.seal))
  const block = clamp(body * (1 - 0.72 * porous), 0, 0.985)
  const crest = seg.bed + Math.max(0.004, (seg.crest - seg.bed) * seg.raised)
  return { block, crest }
}

function rasterBlock(hydro: HydroState, dam: DamLike, block: number[], crest: number[]) {
  const n = hydro.gridN ?? HYDRO_GRID
  block.fill(0)
  crest.fill(0)
  const segs = hydro.heldBarrier?.length ? hydro.heldBarrier : dam.segments
  if (!segs?.length) return
  const mid = Math.floor(segs.length / 2)
  let pitch = 0.01
  if (segs.length > 1) pitch = Math.abs(segs[1].v - segs[0].v) || 0.01
  for (let j = 0; j < n; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const u = cellU(i, n)
      const v = cellV(j, n)
      if (Math.abs(u - dam.siteU) > 0.018) continue
      let nearest = 0
      let best = 1
      for (let s = 0; s < segs.length; s += 1) {
        const d = Math.abs(v - segs[s].v)
        if (d < best) {
          best = d
          nearest = s
        }
      }
      if (best > pitch * 0.72) continue
      const forced = Boolean(hydro.gapOpen) && nearest === mid
      const wall = segmentBarrier(segs[nearest], forced)
      const idx = j * n + i
      block[idx] = wall.block
      crest[idx] = wall.crest
    }
  }
  for (let j = 0; j < n; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const u = cellU(i, n)
      const v = cellV(j, n)
      if (atBridge(u, v)) {
        block[j * n + i] = 0
        crest[j * n + i] = 0
      }
    }
  }
}

function exchange(
  depth: number[],
  elev: number[],
  flowU: number[],
  flowV: number[],
  block: number[],
  crest: number[],
  n: number,
  dt: number,
) {
  const next = depth.slice()
  const avail = depth.slice()
  const fu = new Array(n * n).fill(0)
  const fv = new Array(n * n).fill(0)
  const k = 6.5
  const step = Math.min(0.08, dt)
  const move = (a: number, b: number, axis: 'u' | 'v') => {
    const sa = elev[a] + depth[a]
    const sb = elev[b] + depth[b]
    const dh = sa - sb
    if (Math.abs(dh) < 1e-6) return
    const from = dh > 0 ? a : b
    const to = dh > 0 ? b : a
    const head = Math.abs(dh)
    const blockMax = Math.max(block[a], block[b])
    const fromSurface = elev[from] + depth[from]
    const barrier = Math.max(crest[a] || 0, crest[b] || 0)
    const over = barrier > 0 && fromSurface > barrier + 0.0015
    let perm = Math.pow(Math.max(0, 1 - blockMax), 1.7)
    if (over) perm = Math.max(perm, 0.22 + Math.min(0.7, (fromSurface - barrier) * 10))
    if (perm < 0.01 && !over) return
    const wet = Math.max(avail[from], 0)
    const flux = Math.min(wet, k * perm * head * step)
    if (flux <= 1e-8) return
    avail[from] -= flux
    next[from] -= flux
    next[to] += flux
    const dir = dh > 0 ? -1 : 1
    const mag = flux / Math.max(1e-6, step)
    if (axis === 'u') {
      fu[a] += mag * (a < b ? 1 : -1) * (dir > 0 ? 1 : -1)
      fu[b] += mag * (a < b ? 1 : -1) * (dir > 0 ? 1 : -1)
    } else {
      fv[a] += mag * (a < b ? 1 : -1)
      fv[b] += mag * (a < b ? 1 : -1)
    }
  }
  for (let j = 0; j < n; j += 1) {
    for (let i = 0; i < n - 1; i += 1) move(j * n + i, j * n + i + 1, 'u')
  }
  for (let j = 0; j < n - 1; j += 1) {
    for (let i = 0; i < n; i += 1) move(j * n + i, (j + 1) * n + i, 'v')
  }
  for (let i = 0; i < next.length; i += 1) {
    depth[i] = Math.max(0, next[i])
    flowU[i] = fu[i]
    flowV[i] = fv[i]
  }
}

function addInflow(
  depth: number[],
  elev: number[],
  n: number,
  dt: number,
  seasonFlow: number,
  waterBias: number,
  rain = 0,
) {
  void elev
  const sign = landFlowSign
  const edge = sign >= 0 ? 0 : n - 1
  let cells = 0
  const ids: number[] = []
  for (let j = 0; j < n; j += 1) {
    const idx = j * n + edge
    const u = cellU(edge, n)
    const v = cellV(j, n)
    if (riverMask(u, v) > 0.28) {
      ids.push(idx)
      cells += 1
    }
  }
  if (!cells) return 0
  const volume =
    (0.02 + clamp(waterBias, 0, 0.08) * 0.04) * Math.max(0.25, seasonFlow) * dt
  void rain
  const each = volume / cells
  for (const idx of ids) depth[idx] += each
  return volume
}

/** Rain falls on the selected upstream band, then the existing exchange carries it downhill. */
function addAreaRain(depth: number[], n: number, dt: number, rain: number, u0: number, u1: number, gain: number) {
  if (rain <= 0 || gain <= 0 || u1 <= u0) return 0
  const ids: number[] = []
  for (let j = 0; j < n; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const u = (i + 0.5) / n
      if (u < u0 || u > u1) continue
      ids.push(j * n + i)
    }
  }
  if (!ids.length) return 0
  const each = (0.42 * rain * gain * dt) / Math.max(8, n)
  for (const idx of ids) depth[idx] += each
  return each * ids.length
}

function drainOutflow(depth: number[], elev: number[], n: number, dt: number) {
  void elev
  const sign = landFlowSign
  const edges = sign >= 0 ? [n - 1, n - 2] : [0, 1]
  let out = 0
  for (const edge of edges) {
    for (let j = 0; j < n; j += 1) {
      const idx = j * n + edge
      const weir = Math.max(0, depth[idx] - 0.0035)
      if (weir <= 0 || depth[idx] <= 0) continue
      const q = Math.min(Math.max(0, depth[idx] - 0.0028), (1.15 * weir + 2.4 * weir * weir) * dt)
      depth[idx] -= q
      out += q
    }
  }
  for (let i = 0; i < depth.length; i += 1) {
    if (depth[i] > 0.22) {
      const leak = (depth[i] - 0.22) * 0.08 * dt
      depth[i] -= leak
      out += leak
    }
  }
  return out
}

function sumDepth(depth: number[]) {
  let s = 0
  for (let i = 0; i < depth.length; i += 1) s += depth[i]
  return s
}

function levelPonds(
  depth: number[],
  elev: number[],
  flowU: number[],
  flowV: number[],
  n: number,
  damU: number,
  block: number[],
) {
  const seen = new Uint8Array(n * n)
  const stack: number[] = []
  for (let s = 0; s < n * n; s += 1) {
    if (seen[s] || depth[s] < WET_EPS) continue
    if ((block[s] ?? 0) > 0.4) continue
    const speed = Math.hypot(flowU[s], flowV[s])
    if (speed > 0.022) continue
    const u0 = cellU(s % n, n)
    if ((u0 - damU) * landFlowSign > -0.008) continue
    stack.length = 0
    stack.push(s)
    seen[s] = 1
    const group: number[] = []
    let volume = 0
    while (stack.length) {
      const cur = stack.pop() as number
      group.push(cur)
      volume += depth[cur]
      const x = cur % n
      const y = (cur / n) | 0
      const neigh = [x > 0 ? cur - 1 : -1, x + 1 < n ? cur + 1 : -1, y > 0 ? cur - n : -1, y + 1 < n ? cur + n : -1]
      for (const nb of neigh) {
        if (nb < 0 || seen[nb] || depth[nb] < WET_EPS) continue
        if ((block[nb] ?? 0) > 0.4) continue
        if (Math.hypot(flowU[nb], flowV[nb]) > 0.024) continue
        const u = cellU(nb % n, n)
        if ((u - damU) * landFlowSign > -0.008) continue
        seen[nb] = 1
        stack.push(nb)
      }
    }
    if (group.length < 4) continue
    let lo = Infinity
    let hi = -Infinity
    for (const id of group) {
      lo = Math.min(lo, elev[id])
      hi = Math.max(hi, elev[id] + depth[id])
    }
    hi += volume
    for (let k = 0; k < 16; k += 1) {
      const mid = (lo + hi) * 0.5
      let hold = 0
      for (const id of group) hold += Math.max(0, mid - elev[id])
      if (hold > volume) hi = mid
      else lo = mid
    }
    const surface = (lo + hi) * 0.5
    for (const id of group) depth[id] = Math.max(0, surface - elev[id])
  }
}

function measure(
  hydro: HydroState,
  dam: DamLike,
  field: HeightField,
  params: Pick<NoiseParams, 'seaLevel' | 'worldSize' | 'height'>,
  inflow: number,
  outflow: number,
) {
  const n = hydro.gridN ?? HYDRO_GRID
  const depth = hydro.depth ?? []
  const twin = hydro.twinDepth ?? []
  const elev = hydro.elev ?? []
  const flowU = hydro.flowU ?? []
  const flowV = hydro.flowV ?? []
  const cell = (MAP_METRES * MAP_METRES) / (n * n)
  const metresPerN = (params.height ?? 1.05) * METRES_PER_UNIT
  const toM3 = (depthSum: number) => depthSum * metresPerN * cell
  const sea = params.seaLevel
  let pond = 0
  let flood = 0
  let twinPond = 0
  let upSum = 0
  let upN = 0
  let downSum = 0
  let downN = 0
  let twinUp = 0
  let twinUpN = 0
  let bypass = 0
  let over = false
  let pondFlood = 0
  let upStore = 0
  const crest = Math.max(0.02, dam.height || 0.028)
  for (let j = 0; j < n; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const idx = j * n + i
      const u = cellU(i, n)
      const v = cellV(j, n)
      const along = streamAlong(u, hydro)
      const wet = depth[idx] > WET_EPS
      const speed = Math.hypot(flowU[idx], flowV[idx])
      if (wet) {
        if (along <= 0.02 && speed < 0.05) pond += cell
        if (riverMask(u, v, sea) < 0.34) flood += cell
        if (along < 0) upStore += depth[idx]
        if (along <= 0.01) {
          upSum += elev[idx] + depth[idx]
          upN += 1
        } else if (along > 0.03) {
          downSum += elev[idx] + depth[idx]
          downN += 1
        }
        if (along > -0.02 && along < 0.08 && v < riverCenter(u) - 0.06) bypass += speed
        if (Math.abs(u - dam.siteU) < 0.03 && Math.abs(v - dam.siteV) < Math.max(0.03, dam.length * 0.5)) {
          if (elev[idx] + depth[idx] > elev[idx] + crest * 0.92) over = true
        }
        if (along < 0 && riverMask(u, v, sea) < 0.4) pondFlood += 1
      }
      if (twin[idx] > WET_EPS && along <= 0.02) {
        twinPond += cell
        twinUp += elev[idx] + twin[idx]
        twinUpN += 1
      }
    }
  }
  hydro.pondArea = pond
  hydro.floodedArea = flood
  hydro.storage = toM3(sumDepth(depth))
  hydro.upstreamStorage = toM3(upStore)
  hydro.twinStorage = toM3(sumDepth(twin))
  hydro.twinPondArea = twinPond
  hydro.upstreamLevel = upN ? upSum / upN : BASE_WATER
  hydro.downstreamLevel = downN ? downSum / downN : BASE_WATER
  hydro.twinUpstream = twinUpN ? twinUp / twinUpN : BASE_WATER
  hydro.pondReach = clamp(0.05 + (hydro.effectiveness ?? 0) * 0.22, 0.04, 0.4)
  hydro.pondSpread = clamp(0.03 + (hydro.effectiveness ?? 0) * 0.16, 0.02, 0.28)
  hydro.flow = clamp(1 - (hydro.effectiveness ?? 0) * 0.52, 0.18, 1.2)
  hydro.inflowRate = inflow
  hydro.outflowRate = outflow
  hydro.bypassFlow = bypass
  hydro.overtopping = over
  hydro.pondConnected = pondFlood > 4
  if (hydro.baselineStorage === undefined) {
    hydro.baselineStorage = hydro.storage
    hydro.baselinePond = hydro.pondArea
    hydro.baselineUp = hydro.upstreamLevel
  }
  hydro.addedStorage = (hydro.storage ?? 0) - (hydro.baselineStorage ?? 0)
  hydro.inundatedDelta = hydro.pondArea - (hydro.baselinePond ?? 0)
  hydro.upstreamDelta = hydro.upstreamLevel - (hydro.baselineUp ?? BASE_WATER)
  const keepTwin = hydro.viewTwin
  hydro.viewTwin = false
  hydro.townDepth = sampleDepth(hydro, MARKER.u, townV(MARKER.u, MARKER.vOff))
  hydro.viewTwin = true
  hydro.twinTownDepth = sampleDepth(hydro, MARKER.u, townV(MARKER.u, MARKER.vOff))
  hydro.viewTwin = keepTwin
  hydro.massResidual = 0
  void field
}

export function stepHydrology(
  hydro: HydroState,
  dam: DamLike,
  field: HeightField,
  params: Pick<NoiseParams, 'seaLevel' | 'worldSize' | 'height'>,
  dt: number,
  seasonFlow = 1,
  waterBias = 0,
  rain = 0,
) {
  if (hydro.upstreamLevel === undefined) Object.assign(hydro, emptyHydro())
  hydro.damU = dam.siteU
  hydro.damV = dam.siteV
  hydro.damHeight = dam.height
  hydro.effectiveness = damEffectiveness(dam)
  hydro.rainFactor = Math.max(0, rain)
  updateRiverFromLand(field, params)
  ensureGrid(hydro, field, params)
  const n = hydro.gridN ?? HYDRO_GRID
  const depth = hydro.depth as number[]
  const twin = hydro.twinDepth as number[]
  const elev = hydro.elev as number[]
  const flowU = hydro.flowU as number[]
  const flowV = hydro.flowV as number[]
  const block = zeros(n)
  const crest = zeros(n)
  const open = zeros(n)
  const openCrest = zeros(n)
  rasterBlock(hydro, dam, block, crest)
  const metresPerN = (params.height ?? 1.05) * METRES_PER_UNIT
  const cellM2 = (MAP_METRES * MAP_METRES) / (n * n)
  const toM3 = (depthSum: number) => depthSum * metresPerN * cellM2
  const storageBefore = toM3(sumDepth(hydro.depth ?? []))
  const steps = Math.min(12, Math.max(1, Math.ceil(Math.max(0, dt) / 0.05)))
  const slice = Math.max(0, dt) / steps
  let inflow = 0
  let outflow = 0
  for (let s = 0; s < steps; s += 1) {
    inflow += addInflow(depth, elev, n, slice, seasonFlow, waterBias, 0)
    addInflow(twin, elev, n, slice, seasonFlow, waterBias, 0)
    const u0 = hydro.rainU0 ?? 0.02
    const u1 = hydro.rainU1 ?? 0.28
    const gain = hydro.rainGain ?? 1
    inflow += addAreaRain(depth, n, slice, rain, u0, u1, gain)
    addAreaRain(twin, n, slice, rain, u0, u1, gain)
    exchange(depth, elev, flowU, flowV, block, crest, n, slice)
    const twinFlowU = flowU.slice()
    const twinFlowV = flowV.slice()
    exchange(twin, elev, twinFlowU, twinFlowV, open, openCrest, n, slice)
    outflow += drainOutflow(depth, elev, n, slice)
    drainOutflow(twin, elev, n, slice)
  }
  for (let i = 0; i < depth.length; i += 1) {
    depth[i] = Math.max(0, depth[i])
    twin[i] = Math.max(0, twin[i])
  }
  if (!hydro.gapOpen) levelPonds(depth, elev, flowU, flowV, n, dam.siteU, block)
  const inflowM3 = toM3(inflow)
  const outflowM3 = toM3(outflow)
  measure(hydro, dam, field, params, inflowM3 / Math.max(1e-6, dt || 1), outflowM3 / Math.max(1e-6, dt || 1))
  const storageAfter = hydro.storage ?? 0
  hydro.massResidual = storageAfter - storageBefore - (inflowM3 - outflowM3)
  hydro.exportedM3 = (hydro.exportedM3 ?? 0) + outflowM3
}

export function carveRiver(n: number, u: number, v: number, _seaLevel = 0.1) {
  const d = Math.abs(v - valleyAxis(u))
  const nick = Math.exp(-(d * d) / (2 * 0.007 * 0.007)) * 0.0025
  return n - nick
}

export function isInundated(
  nCarved: number,
  u: number,
  v: number,
  hydro: HydroState = defaultHydro,
  seaLevel = 0.1,
) {
  if (hasGrid(hydro)) return sampleDepth(hydro, u, v) > WET_EPS
  const w = localWaterN(u, v, hydro, seaLevel)
  if (nCarved >= w) return false
  return riverMask(u, v, seaLevel) > 0.22
}

export function waterlineFoam(
  nCarved: number,
  u: number,
  v: number,
  hydro: HydroState = defaultHydro,
  seaLevel = 0.1,
) {
  if (!isInundated(nCarved, u, v, hydro, seaLevel)) return 0
  const w = localWaterN(u, v, hydro, seaLevel)
  const edge = 1 - smoothstep(0, 0.0052, Math.abs(nCarved - w))
  if (edge < 0.04) return 0
  return edge * 0.86
}

export function bankFoam(u: number, v: number, seaLevel = 0.1) {
  const d = riverDistance(u, v)
  const w = riverHalfWidth(seaLevel)
  return 1 - smoothstep(0, 0.0036, Math.abs(d - w * 0.92))
}

export function riparianColor(
  n: number,
  u: number,
  v: number,
  hydro: HydroState = defaultHydro,
  seaLevel = 0.1,
  tint?: { marsh: number; shore: number; green?: number; warmth?: number; winter?: number },
): [number, number, number] {
  const d = riverDistance(u, v)
  const w = riverHalfWidth(seaLevel)
  const marsh = tint?.marsh ?? 0
  const oldShore = tint?.shore ?? 0
  const wLevel = localWaterN(u, v, hydro, seaLevel)
  const wetWater = isInundated(n, u, v, hydro, seaLevel)
  const above = n - wLevel
  const mask = riverMask(u, v, seaLevel)
  const depth = hasGrid(hydro) ? sampleDepth(hydro, u, v) : wetWater ? 0.02 : 0
  const flood = depth <= 0 ? 0 : smoothstep(WET_EPS, WET_EPS * 3, depth)
  const cover = Math.max(mask, flood)
  let rgb: [number, number, number]
  const bank = d < w * 1.35 && above < 0.02 && cover < 0.72
  if (cover > 0.62) {
    rgb = [78, 112, 96]
  } else if (cover > 0.12) {
    rgb = mix([168, 146, 104], [78, 112, 96], (cover - 0.12) / 0.5)
  } else if (bank && above < 0.008) {
    rgb = [186, 164, 118]
  } else if (bank) {
    rgb = marsh > 0.18 ? [96, 124, 64] : [118, 142, 78]
  } else if (n > 0.22 || (u < 0.42 && d > w * 1.4)) {
    rgb = [68, 98, 48]
  } else if (d < w * 2.4) {
    rgb = [108, 138, 70]
  } else {
    rgb = [124, 154, 68]
  }
  if (cover < 0.2) {
    const head = smoothstep(0.28, 0.06, u)
    const meadow = Math.exp(-(((u - MEADOW_U) / 0.07) ** 2))
    const outlet = Math.exp(-(((u - DAM_SITE_U) / 0.04) ** 2))
    const terrace = smoothstep(0.7, TOWN_U + 0.06, u)
    const off = Math.abs(v - valleyAxis(u))
    if (head > 0.15 && above > 0.02 && !bank) rgb = mix(rgb, [58, 86, 42], head * 0.45)
    if (u < TRIBUTARY_JOIN_U + 0.04 && above < 0.03) rgb = mix(rgb, [132, 122, 78], 0.28)
    if (meadow > 0.25 && off > 0.02 && !bank) rgb = mix(rgb, [168, 186, 92], meadow * 0.42)
    if (outlet > 0.3 && above < 0.04) rgb = mix(rgb, [150, 132, 88], outlet * 0.35)
    if (terrace > 0.2 && off > 0.04 && !bank) rgb = mix(rgb, [138, 162, 78], terrace * 0.35)
  }
  if (oldShore > 0.22 && cover < 0.2) rgb = mix(rgb, [214, 196, 150], clamp(oldShore * 0.45, 0, 0.4))
  if (cover < 0.2) {
    if ((tint?.green ?? 0) > 0.08) rgb = mix(rgb, [120, 168, 82], clamp((tint?.green ?? 0) * 0.28, 0, 0.28))
    if ((tint?.warmth ?? 0) > 0.1) rgb = mix(rgb, [168, 138, 72], clamp((tint?.warmth ?? 0) * 0.22, 0, 0.22))
  }
  if ((tint?.winter ?? 0) > 0.12 && cover < 0.2) {
    rgb = mix(rgb, [210, 214, 204], clamp((tint?.winter ?? 0) * 0.22, 0, 0.28))
  }
  return rgb
}

function mix(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  const k = Math.min(1, Math.max(0, t))
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ]
}
