import { sampleHeightField, type HeightField } from '../heightField'
import type { NoiseParams } from '../perlin'
import {
  carveRiver,
  riverCenter,
  riverDownstreamSign,
  riverWayVersion,
} from './Hydrology'
import type { BranchResource } from './TreeResource'
import { BRIDGE_U, DAM_SITE_U } from './Valley'
import { DIM, metresToUnits, metresToUv, uvToMetres } from './Scale'

export type DamPieceKind = 'branch' | 'log' | 'mud' | 'stone' | 'vegetation'

export type DamPiece = {
  id: string
  kind: DamPieceKind
  u: number
  v: number
  lift: number
  yaw: number
  pitch: number
  roll: number
  sx: number
  sy: number
  sz: number
  /** Set on the structural member that represents one construction segment. */
  segmentIndex?: number
  structural?: boolean
}

export type DamSegment = {
  index: number
  u: number
  v: number
  bed: number
  crest: number
  /** Metres of channel this segment is responsible for. */
  pitchM: number
  foundation: number
  raised: number
  seal: number
  open: boolean
}

export type DamState = {
  siteU: number
  siteV: number
  locked: boolean
  length: number
  height: number
  thickness: number
  materialAmount: number
  completion: number
  density: number
  pieces: DamPiece[]
  segments?: DamSegment[]
  /** Bank-to-bank span in metres, measured at the site. */
  spanM?: number
  wayVersion?: number
  /** Simulation days with wood on the dam. */
  buildDays: number
}

function clamp(value: number, a: number, b: number) {
  return Math.min(b, Math.max(a, value))
}

export function emptyDam(): DamState {
  return {
    siteU: 0.5,
    siteV: 0.5,
    locked: false,
    length: 0,
    height: 0,
    thickness: 0,
    materialAmount: 0,
    completion: 0,
    density: 0,
    pieces: [],
    buildDays: 0,
  }
}

export function damTimeCap(buildDays: number) {
  void buildDays
  return 1
}

export function stepDamClock(dam: DamState, simDays: number) {
  if (dam.buildDays === undefined) dam.buildDays = 0
  if (dam.pieces.length > 0) dam.buildDays += Math.max(0, simDays)
  scoreDam(dam)
}

export function damIncomplete(dam: DamState) {
  const segs = dam.segments
  if (!segs?.length) return (dam.pieces?.length ?? 0) > 0 && dam.completion < 0.995
  return segs.some((seg) => !seg.open && (seg.foundation < 1 || seg.raised < 1 || seg.seal < 1))
}

function scoreDam(dam: DamState) {
  const segs = dam.segments
  if (!segs?.length) return
  const n = segs.length
  let cover = 0
  let height = 0
  let seal = 0
  for (const seg of segs) {
    cover += seg.foundation
    height += seg.raised
    seal += seg.seal
  }
  dam.completion = (cover + height + seal) / (3 * n)
  dam.density = seal / n
  dam.height = segs.reduce((m, seg) => Math.max(m, (seg.crest - seg.bed) * seg.raised), 0.004)
  presentSegments(dam)
}

function bankDistance(field: HeightField, params: NoiseParams, u: number, center: number, bed: number, sign: number) {
  const sea = params.seaLevel
  let found = 0.03
  let hit = false
  for (let s = 0.004; s <= 0.1; s += 0.002) {
    const v = clamp(center + sign * s, 0.04, 0.96)
    const n = carveRiver(sampleHeightField(field, u, v), u, v, sea)
    found = s
    if (n >= bed + 0.016) {
      hit = true
      break
    }
  }
  return { dist: found, hit }
}

/** Bank-to-bank span from the thalweg elevation, not from a fixed maximum length. */
export function measureBanks(field: HeightField, params: NoiseParams, u: number) {
  const c = riverCenter(u)
  const sea = params.seaLevel
  const bed = carveRiver(sampleHeightField(field, u, c), u, c, sea)
  const left = bankDistance(field, params, u, c, bed, -1)
  const right = bankDistance(field, params, u, c, bed, 1)
  const spanUv = left.dist + right.dist + metresToUv(0.5)
  return {
    center: c,
    bed,
    left: left.dist,
    right: right.dist,
    leftHit: left.hit,
    rightHit: right.hit,
    spanUv,
    spanM: uvToMetres(spanUv),
  }
}

export function channelHalf(field: HeightField, params: NoiseParams, u: number) {
  const banks = measureBanks(field, params, u)
  return (banks.left + banks.right) * 0.5
}

function slopeAt(field: HeightField, u: number, v: number) {
  const e = 0.01
  return (
    Math.hypot(
      sampleHeightField(field, u + e, v) - sampleHeightField(field, u - e, v),
      sampleHeightField(field, u, v + e) - sampleHeightField(field, u, v - e),
    ) /
    (e * 2)
  )
}

/** True when this dam still sits in a narrow, wet channel on the current land. */
export function damSiteFits(
  dam: DamState,
  field: HeightField,
  params: NoiseParams,
  home: { u: number; v: number },
) {
  if (!dam.locked) return false
  const c = riverCenter(dam.siteU)
  if (Math.abs(dam.siteV - c) > 0.055) return false
  if (dam.siteU > BRIDGE_U - 0.08) return false
  if (Math.abs(dam.siteU - DAM_SITE_U) > 0.16 && Math.abs(dam.siteU - home.u) > 0.28) return false
  const banks = measureBanks(field, params, dam.siteU)
  if (!banks.leftHit || !banks.rightHit) return false
  const half = (banks.left + banks.right) * 0.5
  if (half > 0.08 || half < 0.008) return false
  if (slopeAt(field, dam.siteU, c) > 9.2) return false
  return true
}

/** Narrow wet channel near home — used to decide whether a dam is worth building. */
export function habitatDamScore(
  field: HeightField,
  params: NoiseParams,
  home: { u: number; v: number },
) {
  const flow = riverDownstreamSign()
  let best = 1
  for (let k = 0; k < 16; k += 1) {
    const u = clamp(home.u + flow * (0.018 + k * 0.007), 0.2, 0.8)
    best = Math.min(best, channelHalf(field, params, u))
  }
  return clamp(1 - (best - 0.016) / 0.14, 0, 1)
}

export function ensureDamSite(
  dam: DamState,
  field: HeightField,
  params: NoiseParams,
  home: { u: number; v: number },
) {
  if (!dam.pieces) dam.pieces = []
  const flow = riverDownstreamSign()
  const way = riverWayVersion()
  if (dam.locked) {
    const nextV = riverCenter(dam.siteU)
    const moved = Math.abs(dam.siteV - nextV) > 0.0035
    dam.siteV = nextV
    const fits = damSiteFits(dam, field, params, home)
    if (fits && (dam.pieces.length > 0 || dam.wayVersion === way)) {
      syncDamSegments(dam, field, params)
      if (moved && dam.pieces.length > 0) layoutDam(dam)
      dam.wayVersion = way
      return
    }
  }
  let bestU = DAM_SITE_U
  let best = Number.POSITIVE_INFINITY
  for (let k = 0; k < 24; k += 1) {
    const u = clamp(DAM_SITE_U + (k - 10) * 0.012, 0.22, BRIDGE_U - 0.12)
    const half = channelHalf(field, params, u)
    const cost = half * 5.2 + Math.abs(u - DAM_SITE_U) * 1.6 + Math.abs(u - home.u) * 0.28
    if (cost < best) {
      best = cost
      bestU = u
    }
  }
  void flow
  dam.siteU = bestU
  dam.siteV = riverCenter(bestU)
  dam.locked = true
  dam.wayVersion = way
  syncDamSegments(dam, field, params)
  layoutDam(dam)
}

function refreshMetrics(dam: DamState, field: HeightField, params: NoiseParams) {
  if (!dam.segments?.length) syncDamSegments(dam, field, params)
  if (dam.pieces.length === 0 && !dam.segments?.some((seg) => seg.foundation > 0)) {
    dam.height = 0
    dam.thickness = 0
    dam.completion = 0
    dam.density = 0
    return
  }
  if (dam.buildDays === undefined) dam.buildDays = 0
  scoreDam(dam)
  dam.thickness = metresToUv(0.7)
}

export function syncDamSegments(dam: DamState, field: HeightField, params: NoiseParams) {
  const banks = measureBanks(field, params, dam.siteU)
  const count = Math.max(6, Math.min(10, Math.round(banks.spanM / 0.85)))
  const pitchUv = banks.spanUv / count
  const pitchM = banks.spanM / count
  const left = banks.center - banks.left - metresToUv(0.25)
  const sea = params.seaLevel
  const previous = dam.segments ?? []
  const segments: DamSegment[] = []
  for (let i = 0; i < count; i += 1) {
    const v = clamp(left + pitchUv * (i + 0.5), 0.05, 0.95)
    const bed = carveRiver(sampleHeightField(field, dam.siteU, v), dam.siteU, v, sea)
    const prior = previous[i]
    segments.push({
      index: i,
      u: dam.siteU,
      v,
      bed,
      crest: bed + 0.052,
      pitchM,
      foundation: prior?.foundation ?? 0,
      raised: prior?.raised ?? 0,
      seal: prior?.seal ?? 0,
      open: prior?.open ?? false,
    })
  }
  dam.segments = segments
  dam.spanM = banks.spanM
  dam.length = banks.spanUv
  dam.siteV = banks.center
}

function neighborAhead(segments: DamSegment[], seg: DamSegment) {
  const left = segments[seg.index - 1]
  const right = segments[seg.index + 1]
  const ahead = (other?: DamSegment) => (other ? other.foundation + other.raised + other.seal : 0)
  return ahead(left) > seg.foundation + seg.raised + seg.seal + 0.4 || ahead(right) > seg.foundation + seg.raised + seg.seal + 0.4
}

export function nextSegment(dam: DamState) {
  const segs = dam.segments
  if (!segs?.length) return null
  const needFoundation = segs.some((seg) => seg.foundation < 1)
  let best: DamSegment | null = null
  let bestScore = 99
  for (const seg of segs) {
    if (needFoundation && seg.foundation >= 1) continue
    if (!needFoundation && seg.raised >= 1 && seg.seal >= 1) continue
    const gap = neighborAhead(segs, seg) ? -0.4 : 0
    const score = (needFoundation ? seg.foundation : seg.raised + seg.seal) + gap
    if (score < bestScore) {
      best = seg
      bestScore = score
    }
  }
  return best
}

export function gapSegment(dam: DamState) {
  return nextSegment(dam)
}

function presentSegments(dam: DamState) {
  if (!dam.segments) return
  for (const seg of dam.segments) {
    if (seg.foundation <= 0) continue
    let piece = dam.pieces.find((item) => item.structural && item.segmentIndex === seg.index)
    if (!piece) {
      piece = {
        id: `seg-${seg.index}`,
        kind: 'log',
        u: seg.u,
        v: seg.v,
        lift: 0,
        yaw: 0,
        pitch: 0,
        roll: 0,
        sx: metresToUnits(0.2),
        sy: metresToUnits(seg.pitchM),
        sz: metresToUnits(0.16),
        segmentIndex: seg.index,
        structural: true,
      }
      dam.pieces.push(piece)
    }
    piece.u = seg.u
    piece.v = seg.v
    piece.sy = metresToUnits(Math.max(0.45, seg.pitchM))
    piece.sx = metresToUnits(0.16 + 0.1 * seg.seal)
    piece.sz = metresToUnits(0.14 + 0.08 * seg.raised)
    piece.lift = 0.001 + (seg.crest - seg.bed) * seg.raised * 0.82
    piece.yaw = 0
  }
}

function advanceSegment(dam: DamState, seg: DamSegment) {
  if (seg.foundation < 1) seg.foundation = 1
  else if (seg.raised < 1) seg.raised = 1
  else seg.seal = 1
  scoreDam(dam)
}

/** Anchor structural members to the segments. Delivered branches keep their own size. */
export function layoutDam(dam: DamState) {
  presentSegments(dam)
}

export function placeBranchOnDam(
  dam: DamState,
  branch: BranchResource,
  field: HeightField,
  params: NoiseParams,
  _at?: { u: number; v: number },
) {
  if (!dam.segments?.length) syncDamSegments(dam, field, params)
  const seg = nextSegment(dam)
  if (!seg) return
  const metres = branch.length > 2 ? 0.65 : branch.length
  const stick = metresToUnits(metres)
  const girth = metresToUnits(branch.diameter ?? DIM.branchDiameter)
  dam.pieces.push({
    id: `${branch.id}-wood`,
    kind: metres > 0.72 ? 'log' : 'branch',
    u: seg.u,
    v: seg.v,
    lift: 0.004 + (seg.crest - seg.bed) * Math.max(seg.raised, 0.15),
    yaw: 0.15,
    pitch: 0,
    roll: 0,
    sx: girth,
    sy: stick,
    sz: girth,
    segmentIndex: seg.index,
  })
  dam.materialAmount += Math.max(0.16, branch.woodAmount * 3.2)
  branch.inDam = true
  branch.carriedBy = null
  branch.availability = false
  branch.stored = false
  advanceSegment(dam, seg)
  refreshMetrics(dam, field, params)
}

export function maintainDam(
  dam: DamState,
  field: HeightField,
  params: NoiseParams,
  _beaverId: string,
  _at?: { u: number; v: number },
) {
  if (!dam.segments?.length) syncDamSegments(dam, field, params)
  const seg = nextSegment(dam)
  if (!seg) return
  advanceSegment(dam, seg)
  dam.materialAmount += 0.04
  refreshMetrics(dam, field, params)
}

/** Work position just upstream of the next unfinished segment. */
export function damWorkSlot(dam: DamState, _beaverId: string, _salt = 1) {
  const seg = nextSegment(dam) ?? dam.segments?.[0]
  const upstream = -riverDownstreamSign() * metresToUv(1.2)
  return {
    u: clamp((seg?.u ?? dam.siteU) + upstream, 0.08, 0.92),
    v: clamp(seg?.v ?? dam.siteV, 0.08, 0.92),
  }
}

export function damApproach(dam: DamState, beaverId = 'approach') {
  return damWorkSlot(dam, beaverId, 3)
}

export function damStats(dam: DamState) {
  return {
    length: dam.length * 7.2,
    height: dam.height,
    material: dam.materialAmount,
    progress: dam.completion,
  }
}
