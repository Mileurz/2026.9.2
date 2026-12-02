import type { NoiseParams } from '../perlin'
import { canopyRadiusUv, TREE_DRAW } from '../visual'
import { DIM, branchLengthMetres, metresToUv, metresToUnits, treeHeightMetres } from './Scale'
import { valleyAxis } from './Valley'
import { cellOf, emptyBuckets, queryCells } from '../spatial'
import type { Uv } from './Beaver'
import type { RiparianSpecies } from './RiparianBiome'
import { riverCenter, riverDistance } from './Hydrology'
import { YEAR_RATE } from './SimulationEngine'

export type TreeState =
  | 'HEALTHY'
  | 'GNAWED'
  | 'HEAVILY_GNAWED'
  | 'FALLING'
  | 'FALLEN'
  | 'HARVESTED'
  | 'STUMP'

export type EcoState = 'living' | 'stressed' | 'dead' | 'snag' | 'fallen_dead'

export type TreeSpecies = RiparianSpecies | 'other'

export type TreeResource = {
  id: string
  species: TreeSpecies
  position: Uv
  height: number
  trunkDiameter: number
  health: number
  foodValue: number
  woodValue: number
  distanceToWater: number
  currentState: TreeState
  chewProgress: number
  availability: boolean
  yaw: number
  scale: number
  source: 'riparian' | 'planted'
  fallProgress: number
  fallHeading: number
  settleAge: number
  branched: boolean
  ecoState: EcoState
  floodStress: number
  floodAge: number
  snagAge: number
  canopy: number
  regenAge: number
  /** Years since this stem sprouted. Opening stand starts mature. */
  ageYears: number
  matureScale: number
  matureHeight: number
  matureDiameter: number
  cutCounted?: boolean
  /** Distinct branch ids successfully picked up from this felling. */
  pickedBranchIds: string[]
}

export type BranchResource = {
  id: string
  sourceTree: string
  position: Uv
  u: number
  v: number
  yaw: number
  length: number
  /** Metres. Shared by the ground stick, the carry pose, and the dam/lodge piece. */
  diameter?: number
  woodAmount: number
  foodAmount: number
  availability: boolean
  carriedBy: string | null
  stored: boolean
  inDam: boolean
  inLodge: boolean
  deadwood?: boolean
  unreachableTries?: number
  skipped?: boolean
}

export type ForestState = {
  trees: TreeResource[]
  branches: BranchResource[]
  /** Cumulative beaver cuts this run. Does not fall when stumps resprout. */
  treesCutEver?: number
  /** Felled tree the colony is currently collecting from. */
  harvestTreeId?: string | null
}

const treeIndex = new Map<string, TreeResource>()
const branchIndex = new Map<string, BranchResource>()
let treeBuckets: TreeResource[][] = emptyBuckets()
let branchBuckets: BranchResource[][] = emptyBuckets()
let indexedForest: ForestState | null = null
let indexedTreeN = -1
let indexedBranchN = -1

export function indexForest(forest: ForestState, force = false) {
  if (
    !force &&
    indexedForest === forest &&
    indexedTreeN === forest.trees.length &&
    indexedBranchN === forest.branches.length
  ) {
    return
  }
  indexedForest = forest
  indexedTreeN = forest.trees.length
  indexedBranchN = forest.branches.length
  treeIndex.clear()
  branchIndex.clear()
  treeBuckets = emptyBuckets()
  branchBuckets = emptyBuckets()
  for (const tree of forest.trees) {
    treeIndex.set(tree.id, tree)
    treeBuckets[cellOf(tree.position.u, tree.position.v)].push(tree)
  }
  for (const branch of forest.branches) {
    branchIndex.set(branch.id, branch)
    branchBuckets[cellOf(branch.u, branch.v)].push(branch)
  }
}

function nearbyTrees(u: number, v: number, radius: number, visit: (tree: TreeResource) => void) {
  queryCells(u, v, radius, (cell) => {
    for (const tree of treeBuckets[cell]) {
      if (Math.hypot(tree.position.u - u, tree.position.v - v) <= radius) visit(tree)
    }
  })
}

function nearbyBranches(u: number, v: number, radius: number, visit: (branch: BranchResource) => void) {
  queryCells(u, v, radius, (cell) => {
    for (const branch of branchBuckets[cell]) {
      if (Math.hypot(branch.u - u, branch.v - v) <= radius) visit(branch)
    }
  })
}

export type TreeSeed = {
  id: string
  species: TreeSpecies
  u: number
  v: number
  yaw: number
  scale: number
  source: 'riparian' | 'planted'
}

const SPECIES_PREF: Record<TreeSpecies, number> = {
  willow: 1,
  aspen: 0.94,
  poplar: 0.9,
  alder: 0.74,
  birch: 0.66,
  maple: 0.2,
  other: 0.1,
}

function clamp(value: number, a: number, b: number) {
  return Math.min(b, Math.max(a, value))
}

function hash(id: string, salt: number) {
  let h = salt >>> 0
  for (let i = 0; i < id.length; i += 1) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return (h >>> 0) / 4294967296
}

export function emptyForest(): ForestState {
  return { trees: [], branches: [], treesCutEver: 0, harvestTreeId: null }
}

export function treeMetrics(species: TreeSpecies, scale: number, worldSize: number) {
  const fit = worldSize / 7.2
  const tall = species === 'poplar' ? 1.28 : species === 'willow' ? 0.92 : species === 'aspen' ? 1.08 : 1
  const metres = treeHeightMetres(scale, tall)
  const height = metresToUnits(metres) / TREE_DRAW
  const trunkDiameter = metresToUnits(DIM.trunkDiameter * (species === 'willow' ? 0.82 : 1)) / TREE_DRAW
  return { height, trunkDiameter, fit, tall, metres }
}

export function plantedKindToSpecies(kind: string): TreeSpecies | null {
  if (kind === 'rock') return null
  if (kind === 'willow') return 'willow'
  return 'other'
}

export function createTreeResource(seed: TreeSeed, params: NoiseParams): TreeResource {
  const { height, trunkDiameter } = treeMetrics(seed.species, seed.scale, params.worldSize)
  const distanceToWater = riverDistance(seed.u, seed.v)
  const food = (0.55 + seed.scale * 0.4) * (0.35 + SPECIES_PREF[seed.species])
  return {
    id: seed.id,
    species: seed.species,
    position: { u: seed.u, v: seed.v },
    height,
    trunkDiameter,
    health: 1,
    foodValue: food,
    woodValue: height * trunkDiameter * 14,
    distanceToWater,
    currentState: 'HEALTHY',
    chewProgress: 0,
    availability: true,
    yaw: seed.yaw,
    scale: seed.scale,
    source: seed.source,
    fallProgress: 0,
    fallHeading: Math.atan2(0, riverCenter(seed.u) - seed.v) + (hash(seed.id, 9) - 0.5) * 0.55,
    settleAge: 0,
    branched: false,
    ecoState: 'living',
    floodStress: 0,
    floodAge: 0,
    cutCounted: false,
    snagAge: 0,
    canopy: 1,
    regenAge: 0,
    ageYears: 22 + hash(seed.id, 21) * 40,
    matureScale: seed.scale,
    matureHeight: height,
    matureDiameter: trunkDiameter,
    pickedBranchIds: [],
  }
}

/** New shoots stay small for years. Full size takes about two decades. */
export function standGrown(ageYears: number) {
  const t = clamp(ageYears / 22, 0, 1)
  return 0.12 + 0.88 * (t * t * (3 - 2 * t))
}

function ensureMatureSize(tree: TreeResource) {
  if (tree.matureScale === undefined) tree.matureScale = Math.max(tree.scale, 1)
  if (tree.matureHeight === undefined) tree.matureHeight = tree.height / Math.max(0.12, standGrown(tree.ageYears ?? 22))
  if (tree.matureDiameter === undefined) {
    tree.matureDiameter = tree.trunkDiameter / Math.max(0.12, standGrown(tree.ageYears ?? 22))
  }
  if (tree.ageYears === undefined) tree.ageYears = 28
}

function applyStandSize(tree: TreeResource) {
  ensureMatureSize(tree)
  const grown = standGrown(tree.ageYears)
  tree.scale = tree.matureScale * grown
  tree.height = tree.matureHeight * grown
  tree.trunkDiameter = tree.matureDiameter * grown
  tree.woodValue = tree.height * tree.trunkDiameter * 14
  tree.canopy = clamp(grown, 0.12, 1)
  tree.foodValue = (0.18 + grown * 0.82) * (0.35 + SPECIES_PREF[tree.species])
}

export function isStanding(state: TreeState) {
  return state === 'HEALTHY' || state === 'GNAWED' || state === 'HEAVILY_GNAWED'
}

export function isTreeValidTarget(tree: TreeResource) {
  const eco = tree.ecoState ?? 'living'
  return tree.availability && isStanding(tree.currentState) && (eco === 'living' || eco === 'stressed')
}

export function treePreference(tree: TreeResource, from: Uv) {
  const species = SPECIES_PREF[tree.species]
  const water = 1 - clamp(tree.distanceToWater / 0.28, 0, 1)
  const d = tree.trunkDiameter
  const medium = Math.exp(-((d - 0.055) * (d - 0.055)) / (2 * 0.022 * 0.022))
  const largePen = d > 0.1 ? (d - 0.1) * 4 : 0
  const smallPen = d < 0.03 ? (0.03 - d) * 22 : 0
  const farPen = tree.distanceToWater > 0.2 ? (tree.distanceToWater - 0.2) * 2.4 : 0
  const dist = Math.hypot(from.u - tree.position.u, from.v - tree.position.v)
  const invest = tree.chewProgress > 0.04 ? 0.28 : 0
  return species * 1.5 + water * 0.55 + medium * 1.05 - largePen - smallPen - farPen - dist * 0.5 + invest
}

export function pickPreferredTree(
  forest: ForestState,
  from: Uv,
  allow?: (tree: TreeResource) => boolean,
): TreeResource | null {
  indexForest(forest)
  let best: TreeResource | null = null
  let score = -Infinity
  const consider = (tree: TreeResource) => {
    if (!isTreeValidTarget(tree)) return
    if (tree.distanceToWater > 0.42) return
    if (allow && !allow(tree)) return
    const s = treePreference(tree, from)
    if (s > score) {
      score = s
      best = tree
    }
  }
  nearbyTrees(from.u, from.v, 0.28, consider)
  if (best) return best
  nearbyTrees(from.u, from.v, 0.48, consider)
  if (best) return best
  for (const tree of forest.trees) consider(tree)
  return best
}

export function approachPoint(tree: TreeResource, from: Uv) {
  let du = from.u - tree.position.u
  let dv = from.v - tree.position.v
  const len = Math.hypot(du, dv) || 1
  const stand = 0.01 + tree.trunkDiameter * 0.12
  return {
    u: clamp(tree.position.u + (du / len) * stand, 0.06, 0.94),
    v: clamp(tree.position.v + (dv / len) * stand, 0.06, 0.94),
  }
}

function standingFromChew(tree: TreeResource) {
  if (tree.ecoState === 'dead' || tree.ecoState === 'snag' || tree.ecoState === 'fallen_dead') return
  if (tree.chewProgress < 0.2) tree.currentState = 'HEALTHY'
  else if (tree.chewProgress < 0.55) tree.currentState = 'GNAWED'
  else tree.currentState = 'HEAVILY_GNAWED'
}

export function chewTree(tree: TreeResource, dt: number, energy: number) {
  if (!isTreeValidTarget(tree)) return
  const hardness = 0.28 + tree.trunkDiameter * 3.4
  const rate = (1.35 * Math.max(0.25, energy)) / hardness
  tree.chewProgress = clamp(tree.chewProgress + dt * rate, 0, 1)
  tree.health = clamp(1 - tree.chewProgress, 0, 1)
  tree.foodValue = Math.max(0, tree.foodValue - dt * rate * 0.85)
  if (tree.chewProgress >= 1) {
    tree.currentState = 'FALLING'
    tree.availability = false
    return
  }
  standingFromChew(tree)
}

export const BRANCH_PICKUPS_TO_CLEAR = 5

function naturalBranchCount(tree: TreeResource) {
  return 4 + Math.floor(tree.scale * 3)
}

function branchLength(tree: TreeResource, i: number) {
  return branchLengthMetres(hash(tree.id, 40 + i))
}

function branchWoodShare(tree: TreeResource, i: number) {
  return tree.woodValue * (0.06 + branchLength(tree, i) * 0.12)
}

function branchFoodShare(tree: TreeResource, i: number) {
  return tree.foodValue * (0.04 + hash(tree.id, 50 + i) * 0.05)
}

function spawnBranches(forest: ForestState, tree: TreeResource) {
  const nNatural = Math.max(1, naturalBranchCount(tree))
  const n = Math.max(BRANCH_PICKUPS_TO_CLEAR, nNatural)
  tree.pickedBranchIds = []
  let totalWood = 0
  let totalFood = 0
  for (let i = 0; i < nNatural; i += 1) {
    totalWood += branchWoodShare(tree, i)
    totalFood += branchFoodShare(tree, i)
  }
  let woodWeight = 0
  let foodWeight = 0
  if (n !== nNatural) {
    for (let i = 0; i < n; i += 1) {
      woodWeight += 0.06 + branchLength(tree, i) * 0.12
      foodWeight += 0.04 + hash(tree.id, 50 + i) * 0.05
    }
  }
  for (let i = 0; i < n; i += 1) {
    const ang = tree.fallHeading + (i - (n - 1) * 0.5) * 0.28 + (hash(tree.id, 20 + i) - 0.5) * 0.4
    const dist = 0.01 + tree.height * 0.016 + i * 0.004
    const u = clamp(tree.position.u + Math.sin(ang) * dist, 0.04, 0.96)
    const v = clamp(tree.position.v + Math.cos(ang) * dist, 0.04, 0.96)
    const length = branchLength(tree, i)
    const woodAmount =
      n === nNatural
        ? branchWoodShare(tree, i)
        : totalWood * ((0.06 + length * 0.12) / Math.max(1e-6, woodWeight))
    const foodAmount =
      n === nNatural
        ? branchFoodShare(tree, i)
        : totalFood * ((0.04 + hash(tree.id, 50 + i) * 0.05) / Math.max(1e-6, foodWeight))
    forest.branches.push({
      id: `${tree.id}-br-${i}`,
      sourceTree: tree.id,
      position: { u, v },
      u,
      v,
      yaw: ang,
      length,
      diameter: DIM.branchDiameter,
      woodAmount,
      foodAmount,
      availability: true,
      carriedBy: null,
      stored: false,
      inDam: false,
      inLodge: false,
      unreachableTries: 0,
      skipped: false,
    })
  }
  tree.woodValue *= 0.45
  tree.branched = true
}

export function noteBranchPickup(forest: ForestState, branch: BranchResource) {
  if (!branch.id || !branch.sourceTree) return
  const tree = findTree(forest, branch.sourceTree)
  if (!tree) return
  if (!tree.pickedBranchIds) tree.pickedBranchIds = []
  if (tree.pickedBranchIds.includes(branch.id)) return
  tree.pickedBranchIds.push(branch.id)
}

export function fallenTrunkVisible(tree: TreeResource) {
  return (tree.pickedBranchIds?.length ?? 0) < BRANCH_PICKUPS_TO_CLEAR
}

export function isBranchFree(branch: BranchResource) {
  return (
    !branch.skipped &&
    branch.availability &&
    !branch.carriedBy &&
    !branch.stored &&
    !branch.inDam &&
    !branch.inLodge
  )
}

export function isBranchBuildable(branch: BranchResource) {
  return (
    !branch.skipped &&
    !branch.carriedBy &&
    !branch.inDam &&
    !branch.inLodge &&
    (branch.availability || branch.stored)
  )
}

export const BRANCH_UNREACHABLE_TRIES = 3

export function isAwaitingBranches(tree: TreeResource) {
  return tree.currentState === 'FALLING' || (tree.chewProgress >= 1 && !tree.branched)
}

export function forestAwaitingBranches(forest: ForestState) {
  return forest.trees.some(isAwaitingBranches)
}

function treeHasOpenHarvest(forest: ForestState, treeId: string, claimed: Set<string>) {
  const tree = findTree(forest, treeId)
  if (tree && isAwaitingBranches(tree)) return true
  return forest.branches.some(
    (branch) =>
      branch.sourceTree === treeId &&
      !branch.skipped &&
      !branch.inDam &&
      !branch.inLodge &&
      !branch.stored &&
      (isBranchFree(branch) || claimed.has(branch.id)),
  )
}

function harvestTreeScore(forest: ForestState, treeId: string, from: Uv, claimed: Set<string>) {
  const tree = findTree(forest, treeId)
  const started =
    (tree?.pickedBranchIds?.length ?? 0) > 0 ||
    forest.branches.some((branch) => branch.sourceTree === treeId && claimed.has(branch.id))
  let nearest = tree ? Math.hypot(from.u - tree.position.u, from.v - tree.position.v) : 1
  for (const branch of forest.branches) {
    if (branch.sourceTree !== treeId || !isBranchFree(branch)) continue
    const d = Math.hypot(from.u - branch.u, from.v - branch.v)
    if (d < nearest) nearest = d
  }
  return (started ? 8 : 0) + (tree && isAwaitingBranches(tree) ? 12 : 0) - nearest
}

export function updateHarvestFocus(forest: ForestState, claimed: Set<string>, from: Uv) {
  if (forest.harvestTreeId === undefined) forest.harvestTreeId = null
  const current = forest.harvestTreeId
  if (current && treeHasOpenHarvest(forest, current, claimed)) return current

  const ids = new Set<string>()
  for (const tree of forest.trees) {
    if (isAwaitingBranches(tree) || tree.chewProgress >= 1) ids.add(tree.id)
  }
  for (const branch of forest.branches) {
    if (branch.sourceTree && (isBranchFree(branch) || claimed.has(branch.id))) ids.add(branch.sourceTree)
  }

  let best: string | null = null
  let score = -Infinity
  for (const id of ids) {
    if (!treeHasOpenHarvest(forest, id, claimed)) continue
    const s = harvestTreeScore(forest, id, from, claimed)
    if (s > score) {
      score = s
      best = id
    }
  }
  forest.harvestTreeId = best
  return best
}

export function pickHarvestBranch(forest: ForestState, from: Uv, claimed: Set<string>) {
  const treeId = updateHarvestFocus(forest, claimed, from)
  if (!treeId) return null
  let best: BranchResource | null = null
  let bestD = Infinity
  for (const branch of forest.branches) {
    if (branch.sourceTree !== treeId || !isBranchFree(branch) || claimed.has(branch.id)) continue
    const d = Math.hypot(from.u - branch.u, from.v - branch.v)
    if (d < bestD) {
      bestD = d
      best = branch
    }
  }
  return best
}

export function harvestBlocksNewCut(forest: ForestState, claimed: Set<string>, from: Uv = { u: 0.5, v: 0.5 }) {
  if (forestAwaitingBranches(forest)) return true
  const focus = updateHarvestFocus(forest, claimed, from)
  return !!focus && treeHasOpenHarvest(forest, focus, claimed)
}

export function markBranchUnreachable(branch: BranchResource) {
  branch.unreachableTries = (branch.unreachableTries ?? 0) + 1
  if (branch.unreachableTries >= BRANCH_UNREACHABLE_TRIES) branch.skipped = true
}

export function findBranch(forest: ForestState, id: string | null | undefined) {
  if (!id) return undefined
  indexForest(forest)
  return branchIndex.get(id) ?? forest.branches.find((b) => b.id === id)
}

export function pickNearbyBranch(forest: ForestState, from: Uv, maxDist = 0.22) {
  indexForest(forest)
  let best: BranchResource | null = null
  let score = -Infinity
  nearbyBranches(from.u, from.v, maxDist, (branch) => {
    if (!isBranchFree(branch)) return
    const d = Math.hypot(from.u - branch.u, from.v - branch.v)
    if (d > maxDist) return
    const s = 1.2 - d * 4 + branch.woodAmount * 0.15 - branch.length * 0.35
    if (s > score) {
      score = s
      best = branch
    }
  })
  return best
}

export function pickBuildingBranch(forest: ForestState, from: Uv, maxDist = 0.42): BranchResource | null {
  indexForest(forest)
  let best: BranchResource | null = null
  let score = -Infinity
  nearbyBranches(from.u, from.v, maxDist, (branch) => {
    if (!isBranchBuildable(branch)) return
    const d = Math.hypot(from.u - branch.u, from.v - branch.v)
    if (d > maxDist) return
    const s = 1.15 - d * 3.6 + branch.woodAmount * 0.2 - branch.length * 0.22 + (branch.stored ? 0.12 : 0)
    if (s > score) {
      score = s
      best = branch
    }
  })
  return best
}

export function approachBranch(branch: BranchResource, from: Uv) {
  let du = from.u - branch.u
  let dv = from.v - branch.v
  const len = Math.hypot(du, dv) || 1
  const stand = 0.01
  return {
    u: clamp(branch.u + (du / len) * stand, 0.06, 0.94),
    v: clamp(branch.v + (dv / len) * stand, 0.06, 0.94),
  }
}

export function forestStats(forest: ForestState) {
  const present = forest.trees.filter((t) => t.chewProgress >= 1).length
  const ever = Math.max(forest.treesCutEver ?? 0, present)
  return {
    availableBranches: forest.branches.filter(isBranchFree).length,
    treesCut: ever,
    treesCutPresent: present,
    treesCutEver: ever,
  }
}

export function isFloodKilled(tree: TreeResource) {
  return tree.ecoState === 'dead' || tree.ecoState === 'snag' || tree.ecoState === 'fallen_dead'
}

export function stepForest(
  forest: ForestState,
  visDt: number,
  ecoDt = visDt,
  season?: { vegetation: number; green: number },
) {
  const vis = Math.min(0.05, Math.max(0, visDt))
  const eco = Math.min(2, Math.max(0, ecoDt))
  for (const branch of forest.branches) {
    if (!branch.position) branch.position = { u: branch.u, v: branch.v }
    if (branch.woodAmount === undefined) branch.woodAmount = 0.08
    if (branch.sourceTree === undefined) branch.sourceTree = ''
    if (branch.availability === undefined) branch.availability = true
    if (branch.carriedBy === undefined) branch.carriedBy = null
    if (branch.stored === undefined) branch.stored = false
    if (branch.inDam === undefined) branch.inDam = false
    if (branch.inLodge === undefined) branch.inLodge = false
    if (branch.foodAmount === undefined) branch.foodAmount = 0.02
    if (branch.unreachableTries === undefined) branch.unreachableTries = 0
    if (branch.skipped === undefined) branch.skipped = false
  }
  if (forest.harvestTreeId === undefined) forest.harvestTreeId = null
  if (forest.treesCutEver === undefined) {
    forest.treesCutEver = 0
    for (const tree of forest.trees) {
      if (tree.chewProgress >= 1) {
        tree.cutCounted = true
        forest.treesCutEver += 1
      }
    }
  }
  for (const tree of forest.trees) {
    if (tree.chewProgress >= 1 && !tree.cutCounted) {
      tree.cutCounted = true
      forest.treesCutEver += 1
    }
    if (!tree.ecoState) tree.ecoState = 'living'
    if (tree.floodStress === undefined) tree.floodStress = 0
    if (tree.canopy === undefined) tree.canopy = 1
    if (tree.regenAge === undefined) tree.regenAge = 0
    if (!tree.pickedBranchIds) tree.pickedBranchIds = []
    ensureMatureSize(tree)
    tree.distanceToWater = riverDistance(tree.position.u, tree.position.v)
    if (tree.currentState === 'STUMP') {
      const growing = (season?.vegetation ?? 0) > 0.38 && (season?.green ?? 0) > 0.28
      if (growing && !isFloodKilled(tree)) {
        tree.regenAge += eco * YEAR_RATE
        if (tree.regenAge > 6) {
          tree.currentState = 'HEALTHY'
          tree.chewProgress = 0
          tree.availability = true
          tree.health = 0.78
          tree.ageYears = 0.2
          applyStandSize(tree)
          tree.ecoState = 'living'
          tree.floodStress = 0
          tree.floodAge = 0
          tree.fallProgress = 0
          tree.settleAge = 0
          tree.branched = false
          tree.regenAge = 0
          tree.pickedBranchIds = []
        }
      }
      continue
    }
    if (isStanding(tree.currentState) && !isFloodKilled(tree) && tree.chewProgress < 1) {
      tree.ageYears += eco * YEAR_RATE
      applyStandSize(tree)
    }
    if (isFloodKilled(tree) && tree.chewProgress < 1) continue
    if (tree.chewProgress < 1 && isStanding(tree.currentState)) continue

    if (tree.chewProgress >= 1 && tree.currentState !== 'FALLEN' && tree.currentState !== 'HARVESTED') {
      tree.currentState = 'FALLING'
      tree.availability = false
    }
    if (tree.currentState === 'FALLING') {
      const accel = 0.38 + tree.fallProgress * 1.25
      const fallDt = Math.min(0.8, vis + eco * 0.55)
      tree.fallProgress = clamp(tree.fallProgress + fallDt * accel, 0, 1)
      if (tree.fallProgress >= 1) {
        tree.currentState = 'FALLEN'
        if (!tree.branched) spawnBranches(forest, tree)
      }
    } else if (tree.currentState === 'FALLEN') {
      tree.settleAge += vis + eco * 0.35
      if (tree.settleAge > 0.28) tree.currentState = 'HARVESTED'
    } else if (tree.currentState === 'HARVESTED') {
      tree.settleAge += vis + eco * 0.35
      if (tree.settleAge > 0.75) tree.currentState = 'STUMP'
    }
  }
}

/** Shore sticks are finite branches, not a second decorative mesh. */
function ensureShoreWood(forest: ForestState) {
  for (let i = 0; i < 8; i += 1) {
    const id = `shore-${i}`
    if (forest.branches.some((branch) => branch.id === id)) continue
    const u = 0.22 + (i / 7) * 0.36
    const side = i % 2 === 0 ? 1 : -1
    const v = Math.min(0.92, Math.max(0.08, valleyAxis(u) + side * metresToUv(4.5)))
    const length = branchLengthMetres((i * 0.17) % 1)
    forest.branches.push({
      id,
      sourceTree: 'shore',
      position: { u, v },
      u,
      v,
      yaw: i * 0.7,
      length,
      diameter: DIM.branchDiameter,
      woodAmount: 0.08 + length * 0.12,
      foodAmount: 0.02,
      availability: true,
      carriedBy: null,
      stored: false,
      inDam: false,
      inLodge: false,
      deadwood: true,
    })
  }
}

export function syncForest(forest: ForestState, seeds: TreeSeed[], params: NoiseParams) {
  const have = new Set(forest.trees.map((t) => t.id))
  for (const seed of seeds) {
    if (forest.trees.length >= 240) break
    if (have.has(seed.id)) continue
    const near = forest.trees.some((t) => {
      const min =
        canopyRadiusUv(t.species, t.scale, params.worldSize) +
        canopyRadiusUv(seed.species, seed.scale, params.worldSize)
      return Math.hypot(t.position.u - seed.u, t.position.v - seed.v) < Math.max(0.016, min)
    })
    if (near) continue
    forest.trees.push(createTreeResource(seed, params))
    have.add(seed.id)
  }
  ensureShoreWood(forest)
  if (forest.branches.length > 160) {
    forest.branches = forest.branches.filter(
      (b) => b.carriedBy || b.inDam || b.inLodge || b.availability || !b.stored,
    )
    if (forest.branches.length > 160) forest.branches = forest.branches.slice(-140)
  }
}

export function findTree(forest: ForestState, id: string | null | undefined) {
  if (!id) return undefined
  indexForest(forest)
  return treeIndex.get(id) ?? forest.trees.find((t) => t.id === id)
}
