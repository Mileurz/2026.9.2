import { sampleHeightField, type HeightField } from '../heightField'
import type { NoiseParams } from '../perlin'
import type { BeaverAgent, BeaverTask, Sex } from './Beaver'
import { emptyHydro, riverWayVersion, type HydroState, riverCenter, riverHalfWidth } from './Hydrology'
import { damSiteFits, emptyDam, ensureDamSite, type DamState } from './Dam'
import { emptyLodge, ensureLodgeSite, lodgeHome, lodgeIsHome, type LodgeState } from './Lodge'
import { emptyReproduction, type ReproductionState } from './Population'
import { emptySeason, type SeasonState } from './Season'
import { emptySuccession, type SuccessionState } from './Succession'
import { emptyTerritory, type TerritoryState } from './Territory'
import { emptyForest, type ForestState } from './TreeResource'
import { emptyClock, type SimClock } from './SimulationEngine'
import { emptyWildlife, type WildlifeState } from './Wildlife'
import { seedTimeline, type ColonyHistory } from './Timeline'
import { emptyStorm, emptyTown, type StormState, type TownState } from './Town'

export type ColonyKnobs = {
  activity: number
  breed: number
  vegetation: number
  snow: number
  flow: number
  water: number
  flood: number
  regen: number
  wildlife: number
}

export function emptyKnobs(): ColonyKnobs {
  return {
    activity: 1,
    breed: 1,
    vegetation: 1,
    snow: 1,
    flow: 1,
    water: 0,
    flood: 1,
    regen: 1,
    wildlife: 1,
  }
}

export function ensureKnobs(space: ColonyKnobs | undefined): ColonyKnobs {
  const next = space ?? emptyKnobs()
  if (next.activity === undefined) next.activity = 1
  if (next.breed === undefined) next.breed = 1
  if (next.vegetation === undefined) next.vegetation = 1
  if (next.snow === undefined) next.snow = 1
  if (next.flow === undefined) next.flow = 1
  if (next.water === undefined) next.water = 0
  if (next.flood === undefined) next.flood = 1
  if (next.regen === undefined) next.regen = 1
  if (next.wildlife === undefined) next.wildlife = 1
  return next
}

export type ColonyState = {
  home: { u: number; v: number }
  /** Bank the visitor placed on. Dam search starts from here instead of an auto-picked reach. */
  placedHome?: { u: number; v: number }
  storage: { u: number; v: number }
  woodCollected: number
  beavers: BeaverAgent[]
  forest: ForestState
  dam: DamState
  hydro: HydroState
  lodge: LodgeState
  reproduction: ReproductionState
  territory: TerritoryState
  succession: SuccessionState
  wildlife: WildlifeState
  season: SeasonState
  clock: SimClock
  knobs: ColonyKnobs
  willDam: boolean
  willDamDecided: boolean
  landFitAt: number
  history?: ColonyHistory
  town: TownState
  storm: StormState
}

export function colonyStorage(home: { u: number; v: number }) {
  return {
    u: Math.min(0.92, Math.max(0.08, home.u - 0.014)),
    v: Math.min(0.92, Math.max(0.08, home.v + 0.02)),
  }
}

export function colonyHome(seaLevel = 0.1, field?: HeightField | null) {
  const w = riverHalfWidth(seaLevel)
  if (!field) {
    const u = 0.42
    const c = riverCenter(u)
    return { u, v: Math.min(0.92, Math.max(0.08, c + (w + 0.022))) }
  }
  let bestU = 0.42
  let bestV = 0.5
  let best = Number.NEGATIVE_INFINITY
  for (let i = 0; i < 20; i += 1) {
    const u = 0.22 + i * 0.028
    const c = riverCenter(u)
    for (const side of [-1, 1]) {
      const v = Math.min(0.92, Math.max(0.08, c + side * (w + 0.024)))
      const n = sampleHeightField(field, u, v)
      if (n < seaLevel + 0.004) continue
      const e = 0.01
      const steep =
        Math.hypot(
          sampleHeightField(field, u + e, v) - sampleHeightField(field, u - e, v),
          sampleHeightField(field, u, v + e) - sampleHeightField(field, u, v - e),
        ) /
        (e * 2)
      if (steep > 6.5) continue
      const score = (n - seaLevel) * 0.55 - Math.abs(u - 0.42) * 0.7 - steep * 0.08
      if (score > best) {
        best = score
        bestU = u
        bestV = v
      }
    }
  }
  return { u: bestU, v: bestV }
}

/** Re-seat home, dam, and lodge when the land or waterway actually changes. */
export function fitColonyToLand(
  colony: ColonyState,
  field: HeightField,
  params: NoiseParams,
  force = false,
) {
  const way = riverWayVersion()
  if (colony.willDam === undefined) colony.willDam = true
  if (colony.willDamDecided === undefined) colony.willDamDecided = false
  if (colony.landFitAt === undefined) colony.landFitAt = -1
  if (!force && colony.landFitAt === way && colony.willDamDecided) {
    if (colony.dam.pieces.length >= 1 && !colony.lodge.locked) {
      ensureLodgeSite(colony.lodge, colony.dam, colony.hydro, params, colony.home, field)
    }
    const home = lodgeIsHome(colony.lodge) ? lodgeHome(colony.lodge) : colony.home
    return { home, bank: colony.home, jump: 0 }
  }
  const bank = colony.placedHome ?? colonyHome(params.seaLevel, field)
  if (!colony.willDamDecided || !colony.willDam) {
    ensureDamSite(colony.dam, field, params, bank)
    colony.willDam = damSiteFits(colony.dam, field, params, bank)
    colony.willDamDecided = true
  } else {
    ensureDamSite(colony.dam, field, params, bank)
  }
  ensureLodgeSite(colony.lodge, colony.dam, colony.hydro, params, bank, field)
  const home = lodgeIsHome(colony.lodge) ? lodgeHome(colony.lodge) : bank
  const prev = colony.home
  const jump = Math.hypot(home.u - (prev?.u ?? home.u), home.v - (prev?.v ?? home.v))
  colony.landFitAt = way
  return { home, bank, jump }
}

export function colonyHeadline(colony: ColonyState) {
  if (colony.beavers.length === 0) {
    if ((colony.history?.events.length ?? 0) > 0) return 'The last beaver has died. Restart colony to begin again.'
    return 'Place a beaver on the land. They will look along the river for a dam site.'
  }
  const s = colony.season
  const dam = colony.dam
  const kits = colony.beavers.filter((b) => b.lifeStage === 'kit').length
  const winter = s?.winter ?? 0
  const build = s?.build ?? 0
  const cache = s?.cache ?? 0
  const disperse = s?.disperse ?? 0
  if (winter > 0.55) return 'Winter rest in the lodge. Adults mate.'
  if ((s?.mate ?? 0) > 0.4) return 'Winter mating. New kits about every year.'
  if (kits > 0) return `Kits in the colony (${kits}). Adults feed and maintain.`
  const elders = colony.beavers.filter((b) => b.age > 18).length
  if (elders > 0 && colony.beavers.length > 2) {
    return `Colony of ${colony.beavers.length}. Older beavers fade; young keep the lodge.`
  }
  if (disperse > 0.4) return 'Spring: older young may leave along the waterway.'
  if (colony.willDamDecided && !colony.willDam) return 'Bank living: forage along the shore — this reach is a poor dam site.'
  if ((dam?.completion ?? 0) < 0.12 && build > 0.3) return 'Autumn: cutting wood and starting a dam.'
  if ((dam?.completion ?? 0) > 0 && (dam?.completion ?? 0) < 0.75) return 'Dam rising. Pond water begins to back up.'
  if (colony.lodge && colony.lodge.stage !== 'MATURE_LODGE' && colony.lodge.pieces.length > 0) {
    return 'Lodge growing in the pond. Wetland plants follow the new shoreline.'
  }
  if (cache > 0.4) return 'Food cache for winter. Dam and lodge held.'
  return `Colony of ${colony.beavers.length}. Pond and wetland change with the years.`
}

export type FounderChoice = {
  name: string
  sex: Sex
  u: number
  v: number
}

function clampUv(n: number) {
  return Math.min(0.94, Math.max(0.06, n))
}

function foundingAdult(
  id: string,
  sex: Sex,
  home: { u: number; v: number },
  pos: { u: number; v: number },
  partner: string,
  task: BeaverTask,
  extra: {
    name?: string
    heading: number
    age: number
    energy: number
    hunger: number
    health: number
    targetU: number
    targetV: number
    wet: number
  },
): BeaverAgent {
  return {
    id,
    name: extra.name,
    age: extra.age,
    sex,
    lifeStage: 'adult',
    energy: extra.energy,
    hunger: extra.hunger,
    health: extra.health,
    mother: null,
    father: null,
    offspring: [],
    homeLodge: 'L-01',
    currentTask: task,
    targetTreeId: null,
    targetBranchId: null,
    position: { ...pos },
    u: pos.u,
    v: pos.v,
    heading: extra.heading,
    speed: 0,
    homeLocation: { ...home },
    partner,
    targetU: extra.targetU,
    targetV: extra.targetV,
    taskAge: 0,
    carrying: false,
    carryGoal: null,
    status: 'resident',
    dispersalSign: 1,
    wet: extra.wet,
  }
}

function emptyColonyAt(home: { u: number; v: number }): ColonyState {
  return {
    home,
    storage: colonyStorage(home),
    woodCollected: 0,
    beavers: [],
    forest: emptyForest(),
    dam: emptyDam(),
    hydro: emptyHydro(),
    lodge: emptyLodge(),
    reproduction: emptyReproduction(),
    territory: emptyTerritory(),
    succession: emptySuccession(),
    wildlife: emptyWildlife(),
    season: emptySeason(),
    clock: emptyClock(),
    knobs: emptyKnobs(),
    willDam: true,
    willDamDecided: false,
    landFitAt: -1,
    town: emptyTown(),
    storm: emptyStorm(),
  }
}

/** Landscape with no beavers and a paused clock, used until the visitor places a founder. */
export function createWaitingColony(): ColonyState {
  const colony = emptyColonyAt(colonyHome())
  colony.clock = { ...emptyClock(), paused: true }
  return colony
}

export function createFoundingColony(founder?: FounderChoice): ColonyState {
  const home = founder
    ? { u: clampUv(founder.u), v: clampUv(founder.v) }
    : colonyHome()
  const founderSex: Sex = founder?.sex ?? 'male'
  const partnerSex: Sex = founderSex === 'male' ? 'female' : 'male'
  const founderName = founder?.name.trim() || undefined
  const riverV = riverCenter(home.u)
  const founderPos = founder
    ? { u: home.u, v: home.v }
    : { u: home.u - 0.018, v: home.v }
  const partnerPos = {
    u: clampUv(home.u + (founderSex === 'male' ? 0.012 : -0.012)),
    v: clampUv(home.v + 0.006),
  }
  const first = foundingAdult('B-01', founderSex, home, founderPos, 'B-02', 'EXPLORE_SHORE', {
    name: founderName,
    heading: 0.4,
    age: founderSex === 'male' ? 4.6 : 4.2,
    energy: 0.82,
    hunger: 0.58,
    health: 0.92,
    targetU: home.u,
    targetV: riverV,
    wet: 0.15,
  })
  const partner = foundingAdult('B-02', partnerSex, home, partnerPos, 'B-01', 'REST', {
    heading: 3.4,
    age: partnerSex === 'female' ? 4.2 : 4.6,
    energy: 0.78,
    hunger: 0.64,
    health: 0.9,
    targetU: home.u,
    targetV: home.v,
    wet: 0.1,
  })
  const colony = emptyColonyAt(home)
  colony.beavers = [first, partner]
  if (founder) colony.placedHome = { ...home }
  seedTimeline(colony)
  return colony
}
