import { METRES_PER_UNIT, MOTION, UV_METRES, metresToUv } from './Scale'
import { riverMask } from './Hydrology'
import {
  BACK_STREET,
  BRIDGE,
  GARDEN,
  HIGH_PATH,
  HOUSES,
  PATH,
  PLOTS,
  SQUARE,
  townV,
  valleyAxis,
  valleyElevation,
} from './Valley'

/** Half-width of a standing person, kept clear of the terrain edge and building walls. */
export const FOOTPRINT_M = 0.45
const MARGIN = metresToUv(FOOTPRINT_M)
const WET = 0.0065

/**
 * Lowest point of the villager mesh before the group scale.
 * The legs are capsules centered at local y=0.02, radius 0.012, length 0.03.
 */
export const VILLAGER_FOOT_LOCAL = 0.02 - (0.03 / 2 + 0.012)

export type WalkSurface = 'terrain' | 'road' | 'bridge' | 'field'

export type Pedestrian = {
  id: string
  name: string
  role: string
  tool: 'hoe' | 'basket' | 'none'
  hat: string
  coat: string
  u: number
  v: number
  yaw: number
  homeId: string
  jobId: string
  altJobId: string
  nodeId: string
  destId: string
  edgeTo: string | null
  along: number
  waiting: boolean
  activity: string
  surface: WalkSurface
  /** 0 on a road or field, 1 on the bridge deck. Blended along the ramp. */
  deck: number
  /** Lateral spacing in metres so neighbours at one door stay apart. */
  stance: number
  /** Seconds waited at a stop before turning back. */
  hold: number
}

export type PedestrianReport = {
  id: string
  kind: 'horizontal' | 'vertical'
  u: number
  v: number
  x?: number
  y?: number
  z?: number
  target: string
  surface: string
  footGapM?: number
}

type Node = {
  id: string
  u: number
  v: number
  surface: WalkSurface
  shelter: boolean
}

type Edge = { a: string; b: string }

const reports: PedestrianReport[] = []

export function pedestrianReports() {
  return reports
}

export function notePedestrian(report: PedestrianReport) {
  if (reports.some((item) => item.id === report.id && item.kind === report.kind && item.target === report.target)) return
  if (reports.length > 80) reports.shift()
  reports.push(report)
  const host = globalThis as { __pedestrians?: PedestrianReport[] }
  host.__pedestrians = reports
}

const CAST: {
  id: string
  name: string
  role: string
  tool: Pedestrian['tool']
  hat: string
  coat: string
  home: number
  job: string
  alt: string
  stance: number
}[] = [
  { id: 'resident', name: 'Resident', role: 'Neighbor', tool: 'none', hat: '#6e7a86', coat: '#5b7aa3', home: 0, job: 'garden', alt: 'square', stance: -0.35 },
  { id: 'ada', name: 'Ada', role: 'Gardener', tool: 'hoe', hat: '#c45c4a', coat: '#3f6a4a', home: 1, job: 'field-3', alt: 'field-1', stance: 0.2 },
  { id: 'ben', name: 'Ben', role: 'Porter', tool: 'basket', hat: '#6e5840', coat: '#8a5a32', home: 2, job: 'square', alt: 'back-2', stance: -0.45 },
  { id: 'cora', name: 'Cora', role: 'Walker', tool: 'none', hat: '#e7d3b0', coat: '#5c7384', home: 3, job: 'back-1', alt: 'square', stance: 0.15 },
  { id: 'drew', name: 'Drew', role: 'Neighbor', tool: 'none', hat: '#3f6a4a', coat: '#6e4a55', home: 4, job: 'square', alt: 'back-0', stance: 0.4 },
  { id: 'eve', name: 'Eve', role: 'Gardener', tool: 'hoe', hat: '#c45c4a', coat: '#4a6a3f', home: 5, job: 'field-4', alt: 'field-2', stance: -0.2 },
  { id: 'finn', name: 'Finn', role: 'Porter', tool: 'basket', hat: '#5c4032', coat: '#7a6248', home: 6, job: 'field-0', alt: 'square', stance: 0.55 },
  { id: 'greta', name: 'Greta', role: 'Neighbor', tool: 'none', hat: '#6e7a86', coat: '#8a6a4a', home: 2, job: 'back-2', alt: 'square', stance: 0.45 },
  { id: 'hal', name: 'Hal', role: 'Walker', tool: 'none', hat: '#c45c4a', coat: '#3f5a6a', home: 7, job: 'back-0', alt: 'square', stance: -0.5 },
]

function doorPoint(index: number) {
  const house = HOUSES[index % HOUSES.length]
  const out = house.depthM * 0.5 + 0.9
  const hv = townV(house.u, house.vOff)
  return {
    u: house.u + metresToUv(out * Math.sin(house.yaw)),
    v: hv + metresToUv(out * Math.cos(house.yaw)),
  }
}

function insideHouse(u: number, v: number) {
  for (const house of HOUSES) {
    const hv = townV(house.u, house.vOff)
    const dx = (u - house.u) * UV_METRES
    const dz = (v - hv) * UV_METRES
    const lx = dx * Math.cos(house.yaw) - dz * Math.sin(house.yaw)
    const lz = dx * Math.sin(house.yaw) + dz * Math.cos(house.yaw)
    if (Math.abs(lx) < house.widthM * 0.5 - 0.2 && Math.abs(lz) < house.depthM * 0.5 - 0.2) return true
  }
  return false
}

function tooSteep(u: number, v: number) {
  const d = metresToUv(1.5)
  const rise = (a: number, b: number) => Math.abs(valleyElevation(a, b) - valleyElevation(u, v)) * 1.05 * METRES_PER_UNIT
  return rise(u + d, v) / 1.5 > 0.7 || rise(u, v + d) / 1.5 > 0.7
}

export function pointAllowed(u: number, v: number, surface: WalkSurface, depthAt: (u: number, v: number) => number) {
  return rejection(u, v, surface, depthAt) == null
}

export function rejection(u: number, v: number, surface: WalkSurface, depthAt: (u: number, v: number) => number) {
  if (u < MARGIN || u > 1 - MARGIN || v < MARGIN || v > 1 - MARGIN) return 'boundary'
  if (insideHouse(u, v)) return 'building'
  if (tooSteep(u, v)) return 'steep'
  if (surface === 'bridge') return null
  if (riverMask(u, v) > 0.55) return 'water'
  if (depthAt(u, v) > WET) return 'flood'
  return null
}

function segmentAllowed(
  a: Node,
  b: Node,
  depthAt: (u: number, v: number) => number,
) {
  return segmentRejection(a, b, depthAt) == null
}

function segmentRejection(a: Node, b: Node, depthAt: (u: number, v: number) => number) {
  for (let i = 0; i <= 6; i += 1) {
    const f = i / 6
    const u = a.u + (b.u - a.u) * f
    const v = a.v + (b.v - a.v) * f
    const surface = a.surface === 'bridge' || b.surface === 'bridge' ? 'bridge' : a.surface
    const why = rejection(u, v, surface, depthAt)
    if (why) return `${why} at ${u.toFixed(3)},${v.toFixed(3)}`
  }
  return null
}

export function edgeList() {
  return designed.map((edge) => `${edge.a}->${edge.b}`)
}

export function droppedEdges(depthAt: (u: number, v: number) => number = () => 0) {
  return designed
    .map((edge) => {
      const why = segmentRejection(nodeById.get(edge.a)!, nodeById.get(edge.b)!, depthAt)
      return why ? `${edge.a}->${edge.b}: ${why}` : null
    })
    .filter((line): line is string => line != null)
}

function buildNodes(): Node[] {
  const nodes: Node[] = []
  const pushLine = (id: string, u0: number, u1: number, vOff: number, count: number, surface: WalkSurface) => {
    for (let i = 0; i < count; i += 1) {
      const u = u0 + ((u1 - u0) * i) / (count - 1)
      nodes.push({ id: `${id}-${i}`, u, v: townV(u, vOff), surface, shelter: false })
    }
  }
  pushLine('path', PATH.u0, PATH.u1, PATH.vOff, 5, 'road')
  pushLine('high', HIGH_PATH.u0, HIGH_PATH.u1, HIGH_PATH.vOff, 5, 'road')
  pushLine('back', BACK_STREET.u0, BACK_STREET.u1, BACK_STREET.vOff, 4, 'road')
  nodes.push({ id: 'square', u: SQUARE.u, v: townV(SQUARE.u, SQUARE.vOff), surface: 'road', shelter: false })
  nodes.push({
    id: 'garden',
    u: GARDEN.u,
    v: townV(GARDEN.u, GARDEN.vOff),
    surface: 'field',
    shelter: false,
  })
  HOUSES.forEach((_, index) => {
    const door = doorPoint(index)
    nodes.push({ id: `door-${index}`, ...door, surface: 'terrain', shelter: true })
  })
  PLOTS.forEach((plot, index) => {
    const u = (plot.u0 + plot.u1) * 0.5
    const street = plot.flood ? PATH.vOff : BACK_STREET.vOff
    const edge = Math.abs(plot.v0 - street) < Math.abs(plot.v1 - street) ? plot.v0 : plot.v1
    nodes.push({ id: `field-${index}`, u, v: townV(u, edge), surface: 'field', shelter: false })
  })
  nodes.push(
    { id: 'bridge-low', u: BRIDGE.u, v: townV(BRIDGE.u, PATH.vOff), surface: 'road', shelter: false },
    { id: 'bridge-deck', u: BRIDGE.u, v: valleyAxis(BRIDGE.u), surface: 'bridge', shelter: false },
    { id: 'bridge-high', u: BRIDGE.u, v: townV(BRIDGE.u, HIGH_PATH.vOff), surface: 'road', shelter: false },
  )
  return nodes
}

const nodes = buildNodes()
const nodeById = new Map(nodes.map((node) => [node.id, node]))

function nearest(idPrefix: string, node: Node) {
  return nodes
    .filter((item) => item.id.startsWith(idPrefix))
    .sort((a, b) => Math.hypot(a.u - node.u, a.v - node.v) - Math.hypot(b.u - node.u, b.v - node.v))[0]
}

function chain(prefix: string, edges: Edge[]) {
  const line = nodes.filter((node) => node.id.startsWith(`${prefix}-`))
  for (let i = 0; i < line.length - 1; i += 1) edges.push({ a: line[i].id, b: line[i + 1].id })
}

const designed: Edge[] = []
chain('path', designed)
chain('high', designed)
chain('back', designed)
designed.push({ a: 'square', b: nearest('high-', nodeById.get('square')!).id })
nodes
  .filter((node) => node.shelter)
  .forEach((door) => {
    const street = nearest('high-', door) ?? nearest('back-', door)
    if (street) designed.push({ a: door.id, b: street.id })
  })
function connectClear(node: Node, prefixes: string[]) {
  const candidates = nodes
    .filter((item) => prefixes.some((prefix) => item.id.startsWith(prefix)))
    .sort((a, b) => Math.hypot(a.u - node.u, a.v - node.v) - Math.hypot(b.u - node.u, b.v - node.v))
  for (const street of candidates) {
    if (segmentAllowed(node, street, () => 0)) {
      designed.push({ a: node.id, b: street.id })
      return
    }
  }
}

connectClear(nodeById.get('square')!, ['back-'])
connectClear(nodeById.get('garden')!, ['path-', 'high-'])
nodes.filter((node) => node.id.startsWith('high-')).forEach((node) => connectClear(node, ['back-']))

PLOTS.forEach((plot, index) => {
  const field = nodeById.get(`field-${index}`)
  if (!field) return
  connectClear(field, plot.flood ? ['path-', 'high-'] : ['back-', 'high-', 'path-'])
})
designed.push({ a: 'bridge-low', b: 'bridge-deck' }, { a: 'bridge-deck', b: 'bridge-high' })
const low = nearest('path-', nodeById.get('bridge-low')!)
const high = nearest('high-', nodeById.get('bridge-high')!)
if (low) designed.push({ a: 'bridge-low', b: low.id })
if (high) designed.push({ a: 'bridge-high', b: high.id })

export function canReach(from: string, to: string, depthAt: (u: number, v: number) => number) {
  return route(from, to, openEdges(depthAt))
}

export function openEdges(depthAt: (u: number, v: number) => number) {
  return designed.filter((edge) => segmentAllowed(nodeById.get(edge.a)!, nodeById.get(edge.b)!, depthAt))
}

function route(from: string, to: string, edges: Edge[]) {
  if (from === to) return [from]
  const next = new Map<string, string[]>()
  for (const edge of edges) {
    if (!next.has(edge.a)) next.set(edge.a, [])
    if (!next.has(edge.b)) next.set(edge.b, [])
    next.get(edge.a)!.push(edge.b)
    next.get(edge.b)!.push(edge.a)
  }
  const prev = new Map<string, string | null>([[from, null]])
  const queue = [from]
  while (queue.length) {
    const id = queue.shift()!
    if (id === to) break
    for (const step of next.get(id) ?? []) {
      if (prev.has(step)) continue
      prev.set(step, id)
      queue.push(step)
    }
  }
  if (!prev.has(to)) return null
  const path = [to]
  while (path[0] !== from) {
    const before = prev.get(path[0])
    if (!before) return null
    path.unshift(before)
  }
  return path
}

function activityFor(person: Pedestrian, rain: boolean) {
  if (person.waiting) return rain ? 'Waiting. No dry way to shelter.' : 'Waiting. The way ahead is flooded.'
  if (rain) return person.nodeId === person.homeId && !person.edgeTo ? 'Sheltering from the rain' : 'Walking to shelter'
  if (!person.edgeTo && (person.nodeId.startsWith('field') || person.nodeId === 'garden')) return 'Tending the garden'
  if (!person.edgeTo && person.nodeId === 'square') return 'Resting in the square'
  if (person.tool === 'basket') return 'Carrying produce'
  return 'Walking between houses'
}

function makePerson(seed: (typeof CAST)[number]): Pedestrian {
  const home = nodeById.get(`door-${seed.home}`) ?? nodes[0]
  return {
    id: seed.id,
    name: seed.name,
    role: seed.role,
    tool: seed.tool,
    hat: seed.hat,
    coat: seed.coat,
    u: home.u,
    v: home.v,
    yaw: 0,
    homeId: home.id,
    jobId: seed.job,
    altJobId: seed.alt,
    nodeId: home.id,
    destId: seed.job,
    edgeTo: null,
    along: 0,
    waiting: false,
    activity: 'At home',
    surface: home.surface,
    deck: 0,
    stance: seed.stance,
    hold: 0,
  }
}

export function createPedestrians() {
  return CAST.map(makePerson)
}

function outsideTerrain(u: number, v: number) {
  return !Number.isFinite(u) || !Number.isFinite(v) || u < 0 || u > 1 || v < 0 || v > 1
}

export function ensurePedestrians(town: { pedestrians?: Pedestrian[] }) {
  if (!town.pedestrians || town.pedestrians.length !== CAST.length) {
    const kept = new Map((town.pedestrians ?? []).map((person) => [person.id, person]))
    town.pedestrians = CAST.map((seed) => {
      const existing = kept.get(seed.id)
      if (!existing || outsideTerrain(existing.u, existing.v)) return makePerson(seed)
      return {
        ...makePerson(seed),
        ...existing,
        id: seed.id,
        name: seed.name,
        stance: existing.stance ?? seed.stance,
        hold: existing.hold ?? 0,
        deck: existing.deck ?? (existing.surface === 'bridge' ? 1 : 0),
      }
    })
    return
  }
  for (const person of town.pedestrians) {
    const home = nodeById.get(person.homeId)
    if (!home) continue
    if (person.deck == null) person.deck = person.surface === 'bridge' ? 1 : 0
    if (person.hold == null) person.hold = 0
    if (person.stance == null) person.stance = CAST.find((seed) => seed.id === person.id)?.stance ?? 0
    if (!outsideTerrain(person.u, person.v)) continue
    notePedestrian({
      id: person.id,
      kind: 'horizontal',
      u: person.u,
      v: person.v,
      target: person.destId,
      surface: person.surface,
    })
    person.u = home.u
    person.v = home.v
    person.nodeId = home.id
    person.edgeTo = null
    person.along = 0
    person.surface = home.surface
    person.deck = 0
  }
}

function edgeLength(a: Node, b: Node) {
  return Math.max(0.2, Math.hypot(b.u - a.u, b.v - a.v) * UV_METRES)
}

function moveAlong(person: Pedestrian, from: Node, to: Node, delta: number) {
  const length = edgeLength(from, to)
  person.along = Math.min(length, Math.max(0, person.along + delta))
  const f = person.along / length
  person.u = from.u + (to.u - from.u) * f
  person.v = from.v + (to.v - from.v) * f
  if (Math.abs(delta) > 1e-6) person.yaw = Math.atan2((to.u - from.u) * Math.sign(delta), (to.v - from.v) * Math.sign(delta))
  const deckFrom = from.id === 'bridge-deck' ? 1 : 0
  const deckTo = to.id === 'bridge-deck' ? 1 : 0
  person.deck = deckFrom + (deckTo - deckFrom) * f
  person.surface = person.deck > 0.5 ? 'bridge' : to.surface === 'bridge' ? from.surface : to.surface
  if (delta > 0 && person.along >= length - 1e-3) {
    person.u = to.u
    person.v = to.v
    person.nodeId = to.id
    person.edgeTo = null
    person.along = 0
    person.surface = to.surface
    person.deck = deckTo
  }
  if (delta < 0 && person.along <= 1e-3) {
    person.u = from.u
    person.v = from.v
    person.nodeId = from.id
    person.edgeTo = null
    person.along = 0
    person.surface = from.surface
    person.deck = deckFrom
  }
}

function park(person: Pedestrian) {
  if (person.edgeTo) return
  const node = nodeById.get(person.nodeId)
  if (!node) return
  person.surface = node.surface
  person.deck = node.id === 'bridge-deck' ? 1 : 0
}

export function stepPedestrians(
  town: { pedestrians?: Pedestrian[] },
  ctx: { rain: boolean; depthAt: (u: number, v: number) => number },
  simDt: number,
) {
  ensurePedestrians(town)
  const people = town.pedestrians!
  const edges = openEdges(ctx.depthAt)
  if (simDt <= 0) {
    for (const person of people) person.activity = activityFor(person, ctx.rain)
    return
  }
  const stepM = MOTION.resident * simDt
  for (const person of people) {
    const home = nodeById.get(person.homeId)!
    if (outsideTerrain(person.u, person.v)) {
      notePedestrian({
        id: person.id,
        kind: 'horizontal',
        u: person.u,
        v: person.v,
        target: person.destId,
        surface: person.surface,
      })
      person.u = home.u
      person.v = home.v
      person.nodeId = home.id
      person.edgeTo = null
      person.along = 0
      person.surface = home.surface
      person.deck = 0
      continue
    }
    let goal = ctx.rain ? person.homeId : person.jobId
    let path = route(person.nodeId, goal, edges)
    if (!path && !ctx.rain) {
      goal = person.altJobId
      path = route(person.nodeId, goal, edges)
    }
    if (!path) {
      person.waiting = true
      person.destId = goal
      if (outsideTerrain(person.u, person.v)) {
        notePedestrian({
          id: person.id,
          kind: 'horizontal',
          u: person.u,
          v: person.v,
          target: goal,
          surface: person.surface,
        })
        person.u = home.u
        person.v = home.v
        person.nodeId = home.id
        person.edgeTo = null
        person.along = 0
        person.surface = home.surface
        person.deck = 0
      } else if (person.edgeTo && person.along > 0.02) {
        const from = nodeById.get(person.nodeId)
        const to = nodeById.get(person.edgeTo)
        if (from && to) moveAlong(person, from, to, -stepM)
      } else if (person.along <= 0.02) {
        person.edgeTo = null
        person.along = 0
      }
      person.activity = activityFor(person, ctx.rain)
      continue
    }
    person.waiting = false
    person.destId = goal
    if (person.nodeId === goal && !person.edgeTo && !ctx.rain) {
      person.hold += simDt
      park(person)
      if (person.hold < 0.45 + Math.abs(person.stance) * 0.4) {
        person.activity = activityFor(person, ctx.rain)
        continue
      }
      person.hold = 0
      person.destId = goal === person.jobId ? person.homeId : person.jobId
      path = route(person.nodeId, person.destId, edges) ?? [person.nodeId]
    } else {
      person.hold = 0
    }
    if (person.edgeTo && person.along > 0.05 && !path.includes(person.edgeTo)) {
      const from = nodeById.get(person.nodeId)
      const to = nodeById.get(person.edgeTo)
      if (from && to) {
        moveAlong(person, from, to, -stepM)
        person.activity = ctx.rain ? 'Walking to shelter' : activityFor(person, ctx.rain)
        continue
      }
    }
    if (!person.edgeTo || !path.includes(person.edgeTo)) {
      person.edgeTo = path.length > 1 ? path[1] : null
      person.along = 0
    }
    if (!person.edgeTo) {
      park(person)
      person.activity = activityFor(person, ctx.rain)
      continue
    }
    const from = nodeById.get(person.nodeId)
    const to = nodeById.get(person.edgeTo)
    if (!from || !to) {
      person.edgeTo = null
      park(person)
      continue
    }
    moveAlong(person, from, to, stepM)
    if (outsideTerrain(person.u, person.v)) {
      notePedestrian({
        id: person.id,
        kind: 'horizontal',
        u: person.u,
        v: person.v,
        target: person.destId,
        surface: person.surface,
      })
      person.u = home.u
      person.v = home.v
      person.nodeId = home.id
      person.edgeTo = null
      person.along = 0
      person.surface = home.surface
      person.deck = 0
    }
    person.activity = activityFor(person, ctx.rain)
  }
}

export function networkSummary(depthAt: (u: number, v: number) => number = () => 0) {
  const open = openEdges(depthAt)
  const dropped = designed.filter((edge) => !open.includes(edge))
  const shelters = nodes.filter((node) => node.shelter)
  const shelterOk = shelters.filter((node) => pointAllowed(node.u, node.v, node.surface, depthAt))
  return {
    nodes: nodes.length,
    designed: designed.length,
    open: open.length,
    dropped: dropped.map((edge) => `${edge.a}->${edge.b}`),
    shelters: shelterOk.length,
    footprintM: FOOTPRINT_M,
    speed: MOTION.resident,
  }
}
