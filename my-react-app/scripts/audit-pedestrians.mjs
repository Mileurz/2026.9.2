import { canReach, createPedestrians, droppedEdges, edgeList, networkSummary, openEdges, pedestrianReports, pointAllowed, stepPedestrians } from '../src/simulation/Pedestrians.ts'
import { HOUSES, townV } from '../src/simulation/Valley.ts'
import { metresToUv, METRES_PER_UNIT } from '../src/simulation/Scale.ts'

const dry = () => 0
const floodedPath = (u, v) => {
  const lane = townV(u, -0.03)
  return Math.abs(v - lane) < 0.02 ? 0.02 : 0
}
const everywhere = () => 0.02

function run(label, depthAt, rain, seconds) {
  const town = { pedestrians: createPedestrians() }
  let worst = 0
  let escaped = 0
  for (let t = 0; t < seconds; t += 0.2) stepPedestrians(town, { rain, depthAt }, 0.2)
  for (const person of town.pedestrians) {
    const inside = person.u < 0 || person.u > 1 || person.v < 0 || person.v > 1
    if (inside) escaped += 1
    worst = Math.max(worst, Math.abs(person.u - 0.5), Math.abs(person.v - 0.5))
  }
  const parked = town.pedestrians.filter((person) => person.waiting).map((person) => person.id)
  console.log(label, {
    escaped,
    waiting: parked.join(',') || 'none',
    sample: town.pedestrians[1].activity,
    u: town.pedestrians[1].u.toFixed(3),
    v: town.pedestrians[1].v.toFixed(3),
    worstFromCenter: worst.toFixed(3),
  })
}

const summary = networkSummary(dry)
console.log('network', summary)
console.log(droppedEdges(dry).join('\n'))
console.log('doors', HOUSES.map((house, index) => {
  const person = createPedestrians()[0]
  void person
  return index
}))

const people = createPedestrians()
for (const person of people) {
  const ok = pointAllowed(person.u, person.v, person.surface, dry)
  console.log('spawn', person.id, person.homeId, ok ? 'on surface' : 'REJECTED', person.u.toFixed(3), person.v.toFixed(3))
}

run('dry', dry, false, 40)
run('rain', dry, true, 12)
console.log(edgeList().filter((edge) => edge.includes('field') || edge.includes('back') || edge.includes('square')).join('\n'))
console.log('closed by the wet path')
console.log(droppedEdges(floodedPath).join('\n'))
console.log('ada low field while path is wet', canReach('door-1', 'field-3', floodedPath))
console.log('ada upper field while path is wet', canReach('door-1', 'field-1', floodedPath))
console.log('ada upper field when dry', canReach('door-1', 'field-1', dry))
run('flooded path', floodedPath, false, 20)
const away = { pedestrians: createPedestrians() }
stepPedestrians(away, { rain: false, depthAt: dry }, 6)
stepPedestrians(away, { rain: true, depthAt: everywhere }, 8)
console.log('rain sends them home or they wait', away.pedestrians.map((person) => `${person.id}:${person.activity}`).join(' | '))
run('no shelter path', everywhere, true, 8)

const paused = { pedestrians: createPedestrians() }
stepPedestrians(paused, { rain: false, depthAt: dry }, 2)
const before = paused.pedestrians.map((person) => [person.u, person.v, person.destId])
stepPedestrians(paused, { rain: false, depthAt: dry }, 0)
const held = paused.pedestrians.every((person, index) => person.u === before[index][0] && person.v === before[index][1] && person.destId === before[index][2])
console.log('pause holds place and destination', held)

const restored = { pedestrians: JSON.parse(JSON.stringify(paused.pedestrians)) }
restored.pedestrians[0].u = 1.4
restored.pedestrians[0].v = -0.2
stepPedestrians(restored, { rain: false, depthAt: dry }, 0)
console.log('restored out of bounds snapped', restored.pedestrians[0].u.toFixed(3), restored.pedestrians[0].v.toFixed(3))

function maxStep(label, depthAt, rain, seconds, dt) {
  const town = { pedestrians: createPedestrians() }
  let worst = 0
  let finite = true
  for (let t = 0; t < seconds; t += dt) {
    const before = town.pedestrians.map((person) => ({ id: person.id, u: person.u, v: person.v }))
    stepPedestrians(town, { rain, depthAt }, dt)
    for (const person of town.pedestrians) {
      if (!Number.isFinite(person.u) || !Number.isFinite(person.v)) finite = false
      const prev = before.find((item) => item.id === person.id)
      const jump = Math.hypot(person.u - prev.u, person.v - prev.v) * (120)
      worst = Math.max(worst, jump)
    }
  }
  const limit = 1.6 * dt + 0.08
  console.log(label, { finite, worstM: worst.toFixed(3), limitM: limit.toFixed(3), ok: finite && worst <= limit })
}

stepPedestrians({ pedestrians: createPedestrians() }, { rain: false, depthAt: dry }, 3)
const mid = { pedestrians: createPedestrians() }
stepPedestrians(mid, { rain: false, depthAt: dry }, 4)
const beforeRain = mid.pedestrians.map((person) => ({ id: person.id, u: person.u, v: person.v }))
stepPedestrians(mid, { rain: true, depthAt: dry }, 0.2)
let rainJump = 0
for (const person of mid.pedestrians) {
  const prev = beforeRain.find((item) => item.id === person.id)
  rainJump = Math.max(rainJump, Math.hypot(person.u - prev.u, person.v - prev.v) * 120)
}
console.log('rain mid-route jump m', rainJump.toFixed(3))

const floodedMid = { pedestrians: createPedestrians() }
stepPedestrians(floodedMid, { rain: false, depthAt: dry }, 5)
const beforeFlood = floodedMid.pedestrians.map((person) => ({ id: person.id, u: person.u, v: person.v }))
stepPedestrians(floodedMid, { rain: false, depthAt: floodedPath }, 0.2)
let floodJump = 0
for (const person of floodedMid.pedestrians) {
  const prev = beforeFlood.find((item) => item.id === person.id)
  floodJump = Math.max(floodJump, Math.hypot(person.u - prev.u, person.v - prev.v) * 120)
}
console.log('flood mid-route jump m', floodJump.toFixed(3))

const doorMates = createPedestrians().filter((person) => person.homeId === 'door-2')
console.log('door-2 spacing m', Math.abs(doorMates[0].stance - doorMates[1].stance).toFixed(2))

const saved = JSON.parse(JSON.stringify(mid.pedestrians))
const reloaded = JSON.parse(JSON.stringify(saved))
const same = reloaded.every((person, index) => person.id === saved[index].id && person.u === saved[index].u && person.along === saved[index].along)
console.log('save round trip', same, reloaded.map((person) => person.id).join(','))

maxStep('continuity dry', dry, false, 6, 0.2)
maxStep('continuity fast', dry, false, 2, 0.05)

const footLocal = 0.02 - (0.03 / 2 + 0.012)
const scale = (1.7 / (120 / 7.2)) / 0.17
const oldGapM = (0.02 + footLocal * scale) * METRES_PER_UNIT
console.log('previous foot gap m', oldGapM.toFixed(3))
console.log('open edges dry', openEdges(dry).length, 'flooded', openEdges(floodedPath).length, 'all wet', openEdges(everywhere).length)
console.log('reports', pedestrianReports())
void metresToUv
