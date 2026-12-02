import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { Group, Vector3 } from 'three'
import { commitGlobe } from '../globe'
import { getHeightField } from '../heightField'
import type { NoiseParams } from '../perlin'
import type { TreeSpot } from '../TreeField'
import { poseForTask, taskLabel } from '../simulation/Beaver'
import { stageScale } from '../simulation/Population'
import type { ColonyState } from '../simulation/Colony'
import { sampleBeaverGround, stepColony } from '../simulation/BeaverMovement'
import { consumeSimTime, ensureClock, pauseSim, SIM_TICK } from '../simulation/SimulationEngine'
import { emptyHydro, primeStandingWater, riverWayVersion, updateRiverFromLand } from '../simulation/Hydrology'
import { buildRiparianLayout } from '../simulation/RiparianBiome'
import { emptyForest, plantedKindToSpecies, syncForest, type TreeSeed } from '../simulation/TreeResource'
import { BeaverModel, type BeaverVisual } from './BeaverModel'
import { BEAVER_DRAW } from '../visual'

const scratch = new Vector3()

function LiveBeaver({
  id,
  params,
  colonyRef,
  selected,
  pinned,
  onSelect,
  onHover,
  worldRef,
}: {
  id: string
  params: NoiseParams
  colonyRef: MutableRefObject<ColonyState>
  selected: boolean
  pinned?: boolean
  onSelect: (id: string) => void
  onHover?: (label: string | null, x: number, y: number) => void
  worldRef: MutableRefObject<{ field: ReturnType<typeof getHeightField> } | null>
}) {
  const ref = useRef<Group>(null)
  const visual = useRef<BeaverVisual>({
    pose: 'walk',
    wet: 0.1,
    moving: false,
    carrying: false,
    branchLength: 0.25,
  })
  const placed = useRef(false)
  const flat = useRef(new Vector3())
  const press = useRef({ x: 0, y: 0 })

  useFrame((_, dt) => {
    const group = ref.current
    const agent = colonyRef.current.beavers.find((b) => b.id === id)
    if (!group || !agent) {
      if (group) group.visible = false
      return
    }
    group.visible = true
    const field = worldRef.current?.field ?? getHeightField(params, 0, 0)
    const world = { params, field, seedTrees: [] as TreeSeed[], hydro: colonyRef.current.hydro }
    const clock = colonyRef.current.clock
    const frac = clock && !clock.paused ? Math.min(1, Math.max(0, (clock.acc ?? 0) / SIM_TICK)) : 0
    const du = agent.u - (agent.prevU ?? agent.u)
    const dv = agent.v - (agent.prevV ?? agent.v)
    const showU = agent.u + du * frac
    const showV = agent.v + dv * frac
    const g = sampleBeaverGround(world, showU, showV)
    const x = (showU - 0.5) * params.worldSize
    const z = (showV - 0.5) * params.worldSize
    const y = (g.inRiver ? g.water : g.n) * params.height + (g.inRiver ? 0.014 : 0.008)
    const moving = agent.speed > 0.004
    const e = 0.014
    const nL = moving ? sampleBeaverGround(world, agent.u - e, agent.v).n : g.n
    const nR = moving ? sampleBeaverGround(world, agent.u + e, agent.v).n : g.n
    const pitch = moving ? Math.atan2((nR - nL) * params.height, e * 2 * params.worldSize) * 0.22 : 0
    const hold = Boolean(colonyRef.current.clock?.paused || colonyRef.current.history?.viewingId)
    const motion = hold ? 0 : dt
    if (!placed.current) {
      flat.current.set(x, y, z)
      group.userData.yaw = agent.heading
      group.userData.pitch = pitch
      placed.current = true
    } else if (motion > 0) {
      flat.current.x = x
      flat.current.z = z
      flat.current.y += (y - flat.current.y) * (1 - Math.exp(-10 * motion))
      const yaw = agent.heading
      const prevYaw = Number(group.userData.yaw ?? yaw)
      const dyaw = Math.atan2(Math.sin(yaw - prevYaw), Math.cos(yaw - prevYaw))
      group.userData.yaw = prevYaw + dyaw * (1 - Math.exp(-5.2 * motion))
      const prevPitch = Number(group.userData.pitch ?? 0)
      group.userData.pitch = prevPitch + (pitch - prevPitch) * (1 - Math.exp(-3.2 * motion))
    } else {
      flat.current.set(x, y, z)
    }
    group.position.copy(flat.current)
    group.rotation.set(Number(group.userData.pitch ?? 0), Number(group.userData.yaw ?? agent.heading), 0)
    commitGlobe(group, params.worldSize)
    const sexScale = agent.sex === 'male' ? 1.04 : 0.98
    const hot = group.userData.hot ? 1.02 : 1
    group.scale.setScalar(sexScale * stageScale(agent.lifeStage ?? 'adult') * BEAVER_DRAW * hot)
    const held = colonyRef.current.forest?.branches.find((br) => br.id === agent.targetBranchId)
    visual.current.pose = poseForTask(agent.currentTask, g.inRiver, agent.carrying)
    visual.current.wet = agent.wet
    visual.current.moving = agent.speed > 0.006 && !hold
    visual.current.carrying = agent.carrying
    visual.current.branchLength = held?.length ?? 0.65
    visual.current.hold = hold
  })

  return (
    <group
      ref={ref}
      onPointerDown={(event) => {
        press.current = { x: event.nativeEvent.clientX, y: event.nativeEvent.clientY }
      }}
      onPointerUp={(event) => {
        const dx = event.nativeEvent.clientX - press.current.x
        const dy = event.nativeEvent.clientY - press.current.y
        if (dx * dx + dy * dy > 36) return
        event.stopPropagation()
        onSelect(id)
      }}
      onPointerOver={(event) => {
        event.stopPropagation()
        if (ref.current) ref.current.userData.hot = true
        const agent = colonyRef.current.beavers.find((beaver) => beaver.id === id)
        const label = agent ? `${agent.name?.trim() || 'Beaver'} · ${taskLabel(agent.currentTask)}` : 'Beaver'
        onHover?.(label, event.nativeEvent.clientX, event.nativeEvent.clientY)
      }}
      onPointerOut={() => {
        if (ref.current) ref.current.userData.hot = false
        onHover?.(null, 0, 0)
      }}
    >
      <mesh visible={false} position={[0, 0.08, 0]}>
        <sphereGeometry args={[0.72, 8, 8]} />
      </mesh>
      {selected || pinned ? (
        <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => {}}>
          <ringGeometry args={[0.46, 0.52, 32]} />
          <meshBasicMaterial color={pinned && !selected ? '#5c7384' : '#c45c4a'} transparent opacity={0.42} />
        </mesh>
      ) : null}
      <BeaverModel visual={visual} />
    </group>
  )
}

export function BeaverField({
  params,
  trees,
  colonyRef,
  selectedId,
  pinId = null,
  onSelect,
  onHover,
  followId,
  followPos,
  offsetRef,
}: {
  params: NoiseParams
  trees: TreeSpot[]
  colonyRef: MutableRefObject<ColonyState>
  selectedId: string | null
  pinId?: string | null
  onSelect: (id: string) => void
  onHover?: (label: string | null, x: number, y: number) => void
  followId: string | null
  followPos: MutableRefObject<Vector3>
  offsetRef: MutableRefObject<{ x: number; y: number }>
}) {
  const [roster, setRoster] = useState(() => colonyRef.current.beavers.map((b) => b.id))
  const rosterKey = useRef(roster.join('|'))
  const worldRef = useRef<{ field: ReturnType<typeof getHeightField> } | null>(null)
  const layoutKey = useRef('')
  const seedTreesRef = useRef<TreeSeed[]>([])
  const plantedSeeds = useMemo(
    () =>
      trees.flatMap((t) => {
        const species = plantedKindToSpecies(t.kind)
        if (!species) return []
        return [
          {
            id: t.id,
            species,
            u: t.u,
            v: t.v,
            yaw: t.yaw,
            scale: t.scale,
            source: 'planted' as const,
          },
        ]
      }),
    [trees],
  )

  useLayoutEffect(() => {
    const field = getHeightField(params, offsetRef.current.x, offsetRef.current.y)
    updateRiverFromLand(field, params)
    const layout = buildRiparianLayout(field, params)
    const seeds: TreeSeed[] = [
      ...layout.trees.map((t) => ({
        id: t.id,
        species: t.species,
        u: t.u,
        v: t.v,
        yaw: t.yaw,
        scale: t.scale,
        source: 'riparian' as const,
      })),
      ...plantedSeeds,
    ]
    if (!colonyRef.current.forest) colonyRef.current.forest = emptyForest()
    if (!colonyRef.current.hydro) colonyRef.current.hydro = emptyHydro()
    syncForest(colonyRef.current.forest, seeds, params)
    primeStandingWater(colonyRef.current.hydro, field, params)
    seedTreesRef.current = seeds
    layoutKey.current = `${riverWayVersion()}|${plantedSeeds.length}|${params.seaLevel.toFixed(3)}`
  }, [params, plantedSeeds, colonyRef, offsetRef])

  useFrame((_, dt) => {
    const field = getHeightField(params, offsetRef.current.x, offsetRef.current.y)
    worldRef.current = { field }
    updateRiverFromLand(field, params)
    const landKey = `${riverWayVersion()}|${plantedSeeds.length}|${params.seaLevel.toFixed(3)}`
    if (landKey !== layoutKey.current) {
      layoutKey.current = landKey
      const layout = buildRiparianLayout(field, params)
      seedTreesRef.current = [
        ...layout.trees.map((t) => ({
          id: t.id,
          species: t.species,
          u: t.u,
          v: t.v,
          yaw: t.yaw,
          scale: t.scale,
          source: 'riparian' as const,
        })),
        ...plantedSeeds,
      ]
    }
    const seedTrees = seedTreesRef.current
    const clock = ensureClock(colonyRef.current.clock)
    colonyRef.current.clock = clock
    if (!colonyRef.current.forest) colonyRef.current.forest = emptyForest()
    if (!colonyRef.current.hydro) colonyRef.current.hydro = emptyHydro()
    if (colonyRef.current.history?.viewingId) pauseSim(clock)
    const { simDt } = consumeSimTime(clock, dt)
    if (simDt <= 1e-6) {
      syncForest(colonyRef.current.forest, seedTrees, params)
      primeStandingWater(colonyRef.current.hydro, field, params)
    }
    let left = simDt
    while (left > 1e-6) {
      const slice = Math.min(SIM_TICK, left)
      stepColony(
        colonyRef.current,
        { params, field, seedTrees, hydro: colonyRef.current.hydro },
        slice,
        slice,
      )
      left -= slice
    }
    if (import.meta.env.DEV) {
      const beaver = colonyRef.current.beavers[0]
      const host = window as Window & {
        __sim?: {
          paused: boolean
          storage: number
          days: number
          u: number
          dam: number
          rainEnded: boolean
          stormDone: boolean
          townPeak: number
          townPeakDay: number
          pathFloodDays: number
          peakStorage: number
          exported: number
          gap: boolean
        }
      }
      const storm = colonyRef.current.storm
      host.__sim = {
        paused: Boolean(clock.paused),
        storage: colonyRef.current.hydro?.storage ?? 0,
        days: clock.days,
        u: beaver?.u ?? 0,
        dam: colonyRef.current.dam?.completion ?? 0,
        rainEnded: Boolean(storm?.rainEnded),
        stormDone: Boolean(storm?.done),
        townPeak: storm?.townPeak ?? 0,
        townPeakDay: storm?.townPeakDay ?? 0,
        pathFloodDays: storm?.pathFloodDays ?? 0,
        peakStorage: storm?.peakStorage ?? 0,
        exported: colonyRef.current.hydro?.exportedM3 ?? 0,
        gap: Boolean(colonyRef.current.hydro?.gapOpen),
      }
    }
    const ids = colonyRef.current.beavers.map((b) => b.id)
    const key = ids.join('|')
    if (key !== rosterKey.current) {
      rosterKey.current = key
      setRoster(ids)
    }
    const follow = followId
      ? colonyRef.current.beavers.find((b) => b.id === followId)
      : null
    if (follow) {
      const g = sampleBeaverGround({ params, field, seedTrees }, follow.u, follow.v)
      scratch.set(
        (follow.u - 0.5) * params.worldSize,
        (g.inRiver ? g.water : g.n) * params.height + 0.14,
        (follow.v - 0.5) * params.worldSize,
      )
      followPos.current.lerp(scratch, 0.35)
    }
  })

  return (
    <group>
      {roster.map((id) => (
        <LiveBeaver
          key={id}
          id={id}
          params={params}
          colonyRef={colonyRef}
          selected={selectedId === id}
          pinned={pinId === id}
          onSelect={onSelect}
          onHover={onHover}
          worldRef={worldRef}
        />
      ))}
    </group>
  )
}
