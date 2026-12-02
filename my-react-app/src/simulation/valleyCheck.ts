import { createHeightField, fillHeightField } from '../heightField'
import { defaultNoiseParams } from '../perlin'
import { emptyDam, measureBanks, syncDamSegments } from './Dam'
import { emptyHydro, sampleDepth, stepHydrology, updateRiverFromLand } from './Hydrology'
import { MARKER, PATH, PATH_SAMPLES, townV, valleyAxis, valleyElevation, DAM_SITE_U, bedElevation } from './Valley'
import { STORM_DAYS, rainFactor, PATH_WET } from './Town'

const params = { ...defaultNoiseParams, sampleSize: 96 }
const field = createHeightField(params.sampleSize)
fillHeightField(field, params, 0, 0)
updateRiverFromLand(field, params)

const profile = [0, 0.18, 0.32, 0.46, 0.64, 0.82, 1].map((u) => {
  const axis = valleyAxis(u)
  const bed = valleyElevation(u, axis)
  return { u: u.toFixed(2), bed: bed.toFixed(3), drop: (bedElevation(0) - bedElevation(u)).toFixed(3) }
})
console.log('profile', profile)
const pathU = MARKER.u
const pathV = townV(pathU, PATH.vOff)
console.log('path lip', {
  bed: valleyElevation(pathU, valleyAxis(pathU)).toFixed(3),
  path: valleyElevation(pathU, pathV).toFixed(3),
  rise: (valleyElevation(pathU, pathV) - valleyElevation(pathU, valleyAxis(pathU))).toFixed(3),
})

const banks = measureBanks(field, params, DAM_SITE_U)
console.log('dam banks', {
  spanM: banks.spanM.toFixed(2),
  leftM: (banks.left * 120).toFixed(2),
  rightM: (banks.right * 120).toFixed(2),
  bed: banks.bed.toFixed(3),
})

const dam = emptyDam()
dam.siteU = DAM_SITE_U
dam.siteV = banks.center
dam.locked = true
syncDamSegments(dam, field, params)
console.log('segments', dam.segments?.length, 'span', dam.spanM?.toFixed(2))

function seal(openMiddle = false) {
  for (const seg of dam.segments ?? []) {
    seg.foundation = 1
    seg.raised = 1
    seg.seal = 1
    seg.open = false
  }
  if (openMiddle && dam.segments) {
    const mid = dam.segments[Math.floor(dam.segments.length / 2)]
    mid.seal = 0
    mid.raised = 0.2
    mid.foundation = 0.4
  }
}

function run(label: string, useDam: boolean, openMiddle = false) {
  const hydro = emptyHydro()
  if (useDam) {
    seal(openMiddle)
    hydro.heldBarrier = dam.segments?.map((seg) => ({ ...seg }))
    hydro.gapOpen = openMiddle
  } else {
    hydro.heldBarrier = null
    dam.segments = dam.segments?.map((seg) => ({ ...seg, foundation: 0, raised: 0, seal: 0 }))
  }
  let peak = 0
  let peakDay = 0
  let pathDays = 0
  let residual = 0
  let meadow = 0
  let below = 0
  const startStore = 0
  const belowU = DAM_SITE_U + 0.06
  const belowV = valleyAxis(belowU)
  for (let day = 0; day < STORM_DAYS; day += 1) {
    const rain = rainFactor(day)
    stepHydrology(hydro, dam, field, params, 0.4, 1, 0.04, rain)
    const depth = sampleDepth(hydro, MARKER.u, townV(MARKER.u, MARKER.vOff))
    if (depth > peak) {
      peak = depth
      peakDay = day
    }
    const wet = PATH_SAMPLES.some((p) => sampleDepth(hydro, p.u, p.v) > PATH_WET)
    if (wet) pathDays += 1
    residual = Math.max(residual, Math.abs(hydro.massResidual ?? 0))
    meadow = Math.max(meadow, hydro.upstreamStorage ?? 0)
    below = Math.max(below, sampleDepth(hydro, belowU, belowV))
  }
  console.log(label, {
    peak: peak.toFixed(4),
    peakDay,
    pathDays,
    storage: (hydro.storage ?? 0).toFixed(1),
    added: ((hydro.storage ?? 0) - startStore).toFixed(1),
    meadow: meadow.toFixed(1),
    residual: residual.toFixed(4),
    channel: sampleDepth(hydro, 0.8, valleyAxis(0.8)).toFixed(4),
    path: sampleDepth(hydro, MARKER.u, townV(MARKER.u, MARKER.vOff)).toFixed(4),
    below: below.toFixed(4),
  })
  return { peak, pathDays, storage: hydro.storage ?? 0 }
}

const withDam = run('with dam', true, false)
syncDamSegments(dam, field, params)
const open = run('open segment', true, true)
syncDamSegments(dam, field, params)
for (const seg of dam.segments ?? []) {
  seg.foundation = 0
  seg.raised = 0
  seg.seal = 0
}
const none = run('no dam', false, false)
console.log('compare', {
  peakDrop: (none.peak - withDam.peak).toFixed(4),
  pathDrop: none.pathDays - withDam.pathDays,
  openVsSealed: (open.peak - withDam.peak).toFixed(4),
})
