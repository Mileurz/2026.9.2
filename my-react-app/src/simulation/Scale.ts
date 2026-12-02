/**
 * Shared dimensions for the 120 m study plot.
 *
 * The terrain stays 7.2 scene units on a side (`worldSize`). That square is
 * 120 metres of valley, so 1 scene unit = 16.666… m and 1 UV = 120 m.
 * An adult resident 1.7 m tall is the visual reference. Beaver length, cottage
 * width, path, bridge, trees, and carryable wood are set from that same metre.
 *
 * Simulation time is separate from these metres. Agent speeds below are metres
 * per simulation-second (the clock in SimulationEngine), not field measurements.
 */

export const WORLD_UNITS = 7.2
export const MAP_METRES = 120
export const METRES_PER_UNIT = MAP_METRES / WORLD_UNITS
export const UV_METRES = MAP_METRES

/** Unscaled procedural beaver, nose to tail tip, in local mesh units. */
export const PROCEDURAL_BEAVER_LENGTH = 0.329

export const DIM = {
  residentHeight: 1.7,
  beaverLength: 1.05,
  beaverHeight: 0.38,
  cottageWidth: 7.2,
  cottageDepth: 6.0,
  cottageWall: 3.1,
  cottageRoof: 5.4,
  doorHeight: 2.0,
  pathWidth: 1.8,
  laneWidth: 3.6,
  bridgeWidth: 2.6,
  bridgeSpan: 8.0,
  treeMin: 6,
  treeMax: 12,
  saplingMin: 2.8,
  saplingMax: 4.4,
  shrubHeight: 1.4,
  reedHeight: 1.1,
  rockSize: 0.45,
  grassHeight: 0.35,
  branchMin: 0.42,
  branchMax: 0.88,
  branchDiameter: 0.09,
  lodgeDiameter: 2.6,
  channelWidth: 6,
  fenceHeight: 1.1,
  benchLength: 1.6,
  bedWidth: 1.15,
  canHeight: 0.32,
  markerHeight: 1.6,
  trunkDiameter: 0.34,
  arriveMetres: 1.15,
  selectRadius: 0.7,
} as const

/** Stylized metres per simulation-second. Same clock as hydrology and work. */
export const MOTION = {
  resident: 1.6,
  beaverLand: 3.2,
  beaverHaul: 2.6,
  beaverSwim: 4.4,
} as const

export function metresToUnits(metres: number) {
  return metres / METRES_PER_UNIT
}

export function unitsToMetres(units: number) {
  return units * METRES_PER_UNIT
}

export function metresToUv(metres: number) {
  return metres / UV_METRES
}

export function uvToMetres(uv: number) {
  return uv * UV_METRES
}

export function uvToUnits(uv: number, worldSize = WORLD_UNITS) {
  return uv * worldSize
}

/** Terrain height n, times the mesh height scale, in metres. */
export function heightToMetres(n: number, heightScale: number) {
  return n * heightScale * METRES_PER_UNIT
}

export const BEAVER_DRAW = metresToUnits(DIM.beaverLength) / PROCEDURAL_BEAVER_LENGTH

export function treeHeightMetres(scale: number, tall = 1) {
  if (scale < 0.75) {
    const t = (scale - 0.55) / 0.2
    return DIM.saplingMin + Math.min(1, Math.max(0, t)) * (DIM.saplingMax - DIM.saplingMin)
  }
  const raw = 6.4 * tall * Math.min(1.25, Math.max(0.78, scale))
  return Math.min(DIM.treeMax, Math.max(DIM.treeMin, raw))
}

export function branchLengthMetres(hash01: number) {
  return DIM.branchMin + Math.min(1, Math.max(0, hash01)) * (DIM.branchMax - DIM.branchMin)
}

export type ScaleCheck = { name: string; metres: number; ok: boolean; note: string }

export function scaleChecks(): ScaleCheck[] {
  const beaver = DIM.beaverLength
  const resident = DIM.residentHeight
  const cottage = DIM.cottageWidth
  const rows: [string, number, number, number][] = [
    ['Resident height', resident, 1.6, 1.85],
    ['Beaver length', beaver, 0.9, 1.2],
    ['Beaver height', DIM.beaverHeight, 0.3, 0.45],
    ['Cottage width', cottage, 6, 9],
    ['Roof height', DIM.cottageRoof, 4.5, 6.5],
    ['Door height', DIM.doorHeight, 1.85, 2.2],
    ['Path width', DIM.pathWidth, 1.5, 2],
    ['Village lane', DIM.laneWidth, 3, 4],
    ['Bridge width', DIM.bridgeWidth, 2, 3],
    ['Branch length', (DIM.branchMin + DIM.branchMax) / 2, 0.4, 0.9],
    ['Lodge diameter', DIM.lodgeDiameter, 2, 3],
    ['Channel width', DIM.channelWidth, 4, 8],
    ['Mature tree', treeHeightMetres(1, 1), 6, 12],
    ['Sapling', treeHeightMetres(0.62, 1), 2.5, 5],
  ]
  return rows.map(([name, metres, lo, hi]) => ({
    name,
    metres,
    ok: metres >= lo && metres <= hi,
    note: `${lo}–${hi} m`,
  }))
}

export function scaleSummary() {
  return `120 m study plot on ${WORLD_UNITS} scene units (${METRES_PER_UNIT.toFixed(2)} m per unit). Resident ${DIM.residentHeight} m, beaver ${DIM.beaverLength} m, cottage ${DIM.cottageWidth} m wide.`
}
