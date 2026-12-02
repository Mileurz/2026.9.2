import { METRES_PER_UNIT, metresToUv } from './Scale'
import { ensurePedestrians, stepPedestrians, type Pedestrian } from './Pedestrians'
import { SECONDS_PER_SIM_DAY } from './SimulationEngine'
import type { BarrierCell, HydroState } from './Hydrology'
import { sampleDepth } from './Hydrology'
import {
  GARDEN,
  GARDEN_LOW,
  HIGH_PATH_SAMPLES,
  PLOTS,
  MARKER,
  MEADOW_SAMPLE,
  PATH_SAMPLES,
  townV,
} from './Valley'

/** Model water depth as a short phrase. One terrain-n is the shared height scale, about 17.5 m. */
export function modelDepthPhrase(n: number, height = 1.05) {
  const metres = Math.max(0, n) * height * METRES_PER_UNIT
  if (metres < 0.02) return 'dry'
  if (metres < 1) return `about ${Math.round(metres * 100)} cm deep`
  return `about ${metres.toFixed(1)} m deep`
}

export const PATH_WET = 0.0065
export const GARDEN_WET = 0.0055
export const MEADOW_WET = 0.007
export const RAIN_DAYS = 36
export const STORM_DAYS = 120

export type TownPlaceId = 'dam' | 'floodplain' | 'bridge' | 'garden'

export type TownState = {
  residentU: number
  residentV: number
  residentYaw: number
  usingHighPath: boolean
  gardenVisits: number
  pathFlooded: boolean
  gardenFlooded: boolean
  meadowWet: boolean
  markerDepth: number
  note: string
  noteAt: number
  routeT: number
  atGarden: boolean
  waiting: boolean
  highFlooded: boolean
  pedestrians?: Pedestrian[]
}

export type StormState = {
  active: boolean
  tDays: number
  duration: number
  equalized: boolean
  done: boolean
  /** Rain has finished. Measurement continues through the downstream recession. */
  rainEnded?: boolean
  intensity?: number
  rainDays?: number
  rainU0?: number
  rainU1?: number
  /** Segment state held for the with-dam side of this experiment. */
  barrier?: BarrierCell[]
  townPeak: number
  townPeakDay: number
  pathFloodDays: number
  twinTownPeak: number
  twinTownPeakDay: number
  twinPathFloodDays: number
  startStorage: number
  peakStorage: number
  twinStartStorage: number
  twinPeakStorage: number
  originDepth?: number[]
}

export function emptyTown(): TownState {
  return {
    residentU: PATH_SAMPLES[0].u,
    residentV: PATH_SAMPLES[0].v,
    residentYaw: 0,
    usingHighPath: false,
    gardenVisits: 0,
    pathFlooded: false,
    gardenFlooded: false,
    meadowWet: false,
    markerDepth: 0,
    note: '',
    noteAt: -1,
    routeT: 0,
    atGarden: false,
    waiting: false,
    highFlooded: false,
  }
}

export function emptyStorm(): StormState {
  return {
    active: false,
    tDays: 0,
    duration: STORM_DAYS,
    equalized: false,
    done: false,
    rainEnded: false,
    intensity: 1,
    rainDays: RAIN_DAYS,
    rainU0: 0.02,
    rainU1: 0.28,
    townPeak: 0,
    townPeakDay: 0,
    pathFloodDays: 0,
    twinTownPeak: 0,
    twinTownPeakDay: 0,
    twinPathFloodDays: 0,
    startStorage: 0,
    peakStorage: 0,
    twinStartStorage: 0,
    twinPeakStorage: 0,
  }
}

export function rainFactor(tDays: number, duration = RAIN_DAYS) {
  const x = tDays / Math.max(0.001, duration)
  if (x <= 0 || x >= 1) return 0
  if (x < 0.22) return x / 0.22
  if (x < 0.42) return 1
  return Math.max(0, 1 - (x - 0.42) / 0.58)
}

export function startStorm(
  hydro: HydroState,
  storm: StormState,
  restore = false,
  segments?: BarrierCell[],
) {
  if (restore && storm.originDepth && hydro.depth && storm.originDepth.length === hydro.depth.length) {
    for (let i = 0; i < hydro.depth.length; i += 1) hydro.depth[i] = storm.originDepth[i]
  } else if (!storm.originDepth && hydro.depth) {
    storm.originDepth = hydro.depth.slice()
  }
  if (hydro.depth && hydro.twinDepth && hydro.depth.length === hydro.twinDepth.length) {
    for (let i = 0; i < hydro.depth.length; i += 1) hydro.twinDepth[i] = hydro.depth[i]
  }
  hydro.viewTwin = false
  hydro.twinStorage = hydro.storage
  storm.active = true
  storm.tDays = 0
  storm.duration = Math.max(STORM_DAYS, (storm.rainDays ?? RAIN_DAYS) + 48)
  hydro.exportedM3 = 0
  storm.equalized = true
  storm.done = false
  storm.rainEnded = false
  if (!restore || !storm.barrier) {
    storm.barrier = segments?.map((seg) => ({ ...seg, open: false }))
  }
  hydro.heldBarrier = storm.barrier ?? null
  storm.townPeak = 0
  storm.townPeakDay = 0
  storm.pathFloodDays = 0
  storm.twinTownPeak = 0
  storm.twinTownPeakDay = 0
  storm.twinPathFloodDays = 0
  storm.startStorage = hydro.storage ?? 0
  storm.peakStorage = storm.startStorage
  storm.twinStartStorage = hydro.twinStorage ?? 0
  storm.twinPeakStorage = storm.twinStartStorage
}

function meanDepth(hydro: HydroState, spots: { u: number; v: number }[], twin = false) {
  const prev = hydro.viewTwin
  hydro.viewTwin = twin
  let s = 0
  for (const p of spots) s += sampleDepth(hydro, p.u, p.v)
  hydro.viewTwin = prev
  return s / Math.max(1, spots.length)
}

function markerAt(hydro: HydroState, twin = false) {
  const prev = hydro.viewTwin
  hydro.viewTwin = twin
  const d = sampleDepth(hydro, MARKER.u, townV(MARKER.u, MARKER.vOff))
  hydro.viewTwin = prev
  return d
}

function meadowDepth(hydro: HydroState) {
  return sampleDepth(hydro, MEADOW_SAMPLE.u, townV(MEADOW_SAMPLE.u, MEADOW_SAMPLE.vOff))
}

export function stepTown(
  town: TownState,
  storm: StormState,
  hydro: HydroState,
  simDt: number,
) {
  if (town.routeT === undefined) town.routeT = 0
  if (town.atGarden === undefined) town.atGarden = false
  if (town.waiting === undefined) town.waiting = false
  if (town.highFlooded === undefined) town.highFlooded = false
  const days = Math.max(0, simDt) / SECONDS_PER_SIM_DAY
  const pathDepth = meanDepth(hydro, PATH_SAMPLES)
  const highDepth = meanDepth(hydro, HIGH_PATH_SAMPLES)
  const gardenDepth = Math.max(
    sampleDepth(hydro, GARDEN_LOW.u, townV(GARDEN_LOW.u, GARDEN_LOW.vOff)),
    ...PLOTS.filter((plot) => plot.flood).map((plot) => {
      const u = (plot.u0 + plot.u1) * 0.5
      return sampleDepth(hydro, u, townV(u, (plot.v0 + plot.v1) * 0.5))
    }),
  )
  const meadow = meadowDepth(hydro)
  const pathClose = PATH_WET
  const pathOpen = PATH_WET * 0.55
  const highClose = PATH_WET
  const highOpen = PATH_WET * 0.55
  town.pathFlooded = town.pathFlooded ? pathDepth > pathOpen : pathDepth > pathClose
  town.highFlooded = town.highFlooded ? highDepth > highOpen : highDepth > highClose
  const highFlooded = town.highFlooded
  town.gardenFlooded = town.gardenFlooded ? gardenDepth > GARDEN_WET * 0.55 : gardenDepth > GARDEN_WET
  town.meadowWet = meadow > MEADOW_WET
  town.usingHighPath = town.pathFlooded && !highFlooded
  town.waiting = town.pathFlooded && highFlooded
  town.markerDepth = markerAt(hydro)

  if (storm.active) {
    storm.tDays += days
    const rain = rainFactor(storm.tDays, storm.rainDays ?? RAIN_DAYS) * (storm.intensity ?? 1)
    const store = hydro.storage ?? 0
    const twinStore = hydro.twinStorage ?? 0
    if (store > storm.peakStorage) storm.peakStorage = store
    if (twinStore > storm.twinPeakStorage) storm.twinPeakStorage = twinStore
    const townD = town.markerDepth
    const twinD = markerAt(hydro, true)
    if (townD > storm.townPeak) {
      storm.townPeak = townD
      storm.townPeakDay = storm.tDays
    }
    if (twinD > storm.twinTownPeak) {
      storm.twinTownPeak = twinD
      storm.twinTownPeakDay = storm.tDays
    }
    if (town.pathFlooded) storm.pathFloodDays += days
    if (meanDepth(hydro, PATH_SAMPLES, true) > PATH_WET) storm.twinPathFloodDays += days
    if (rain <= 0 && storm.tDays >= (storm.rainDays ?? RAIN_DAYS)) storm.rainEnded = true
    const receded =
      storm.townPeak > 0.004 &&
      town.markerDepth < storm.townPeak * 0.62 &&
      markerAt(hydro, true) < Math.max(0.004, storm.twinTownPeak * 0.62)
    if (storm.rainEnded && (receded || storm.tDays >= storm.duration)) {
      storm.active = false
      storm.done = true
      hydro.heldBarrier = null
    }
  }

  const garden = { u: GARDEN.u, v: townV(GARDEN.u, GARDEN.vOff) }
  const nearGarden = Math.hypot(town.residentU - garden.u, town.residentV - garden.v) < metresToUv(1.4)
  if (nearGarden && !town.atGarden) town.gardenVisits += 1
  ensurePedestrians(town)
  stepPedestrians(
    town,
    {
      rain: Boolean(storm.active && !storm.rainEnded),
      depthAt: (u, v) => sampleDepth(hydro, u, v),
    },
    simDt,
  )
  const lead = town.pedestrians?.find((person) => person.id === 'resident')
  if (lead) {
    const prevU = town.residentU
    const prevV = town.residentV
    town.residentU = lead.u
    town.residentV = lead.v
    if (Math.hypot(lead.u - prevU, lead.v - prevV) > 1e-5) {
      town.residentYaw = Math.atan2(lead.u - prevU, lead.v - prevV)
    }
  }
  town.atGarden = nearGarden

  const age = storm.tDays
  let note = ''
  if (town.waiting) note = 'Both paths are flooded. The resident is waiting on high ground.'
  else if (storm.active && !storm.rainEnded && rainFactor(age) > 0.15) note = 'Rain is raising the river.'
  else if (storm.active && storm.rainEnded) note = 'Rain has passed. The river is still falling.'
  if (!town.waiting && town.meadowWet) note = 'Water is spreading into the meadow.'
  if (town.pathFlooded) note = 'The riverside path is flooded.'
  if (town.gardenFlooded) note = 'The garden’s low corner is underwater.'
  if (storm.done && storm.townPeak + 0.002 < storm.twinTownPeak) {
    note = 'The dam held back the peak. Replay the comparison to see the town without it.'
  } else if (storm.done) {
    note = 'Rainfall has passed. Compare the town with and without the dam.'
  }
  if (note && note !== town.note) {
    town.note = note
    town.noteAt = age
  }
}

export function placeCopy(id: TownPlaceId, hydro: HydroState, town: TownState, storm: StormState) {
  if (id === 'dam') {
    return {
      title: 'Beaver dam',
      text: 'Wood in the channel slows water and raises the surface upstream. Completeness, height, and gaps change how much can pass.',
      value: `${((hydro.effectiveness ?? 0) * 100).toFixed(0)}% effective`,
    }
  }
  if (id === 'floodplain') {
    return {
      title: 'Floodplain meadow',
      text: 'Connected low ground stores water when the dam raises the surface. Isolated hollows stay dry until they join the pond.',
      value: `${Math.round(hydro.addedStorage ?? 0)} m³ more water than at the start`,
    }
  }
  if (id === 'bridge') {
    return {
      title: 'Town bridge',
      text: 'The channel stays open under the deck. Water here is the town’s river stage, not a second dam.',
      value: `River stage at the path: ${modelDepthPhrase(markerAt(hydro))}`,
    }
  }
  return {
    title: 'Community garden',
    text: 'Beds sit on a slight rise. The riverward corner is lower, so it floods first. The resident uses the high path when the riverside walk is wet.',
    value: town.gardenFlooded ? 'Low corner inundated' : 'Garden dry',
    extra: storm.done
      ? `Path wet ${storm.pathFloodDays.toFixed(1)} days with the dam, ${storm.twinPathFloodDays.toFixed(1)} days without.`
      : undefined,
  }
}

export function stormSummary(storm: StormState) {
  const held = storm.peakStorage - storm.startStorage
  const twinHeld = storm.twinPeakStorage - storm.twinStartStorage
  return {
    withPeak: storm.townPeak,
    withoutPeak: storm.twinTownPeak,
    withPeakDay: storm.townPeakDay,
    withoutPeakDay: storm.twinTownPeakDay,
    withPath: storm.pathFloodDays,
    withoutPath: storm.twinPathFloodDays,
    withStorage: held,
    withoutStorage: twinHeld,
    peakDrop: storm.twinTownPeak - storm.townPeak,
  }
}
