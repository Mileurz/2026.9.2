import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useRef, type MutableRefObject } from 'react'
import {
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
  InstancedMesh,
  Object3D,
} from 'three'
import { commitGlobe } from '../globe'
import { DIM, metresToUnits } from '../simulation/Scale'
import { bindWorldCull } from '../visual'
import { getHeightField, sampleHeightField, type HeightField } from '../heightField'
import type { NoiseParams } from '../perlin'
import type { ColonyState } from '../simulation/Colony'
import {
  cappedWaterN,
  carveRiver,
  defaultHydro,
  isInundated,
  riverWayVersion,
  type HydroState,
  updateRiverFromLand,
} from '../simulation/Hydrology'
import { buildRiparianLayout, type GroundSpot } from '../simulation/RiparianBiome'

const dummy = new Object3D()
const grassColor = new Color('#7d9a48')
const shrubColor = new Color('#648044')
const reedColor = new Color('#8a9a52')

function clusterGeometry(shifts: { x: number; y: number; z: number; s: number }[]) {
  const source = new IcosahedronGeometry(1, 0)
  const base = source.getAttribute('position')
  const srcIndex = source.getIndex()
  const count = base.count
  const out = new Float32Array(count * shifts.length * 3)
  const index: number[] = []
  shifts.forEach((shift, part) => {
    for (let i = 0; i < count; i += 1) {
      const o = (part * count + i) * 3
      out[o] = base.getX(i) * shift.s + shift.x
      out[o + 1] = base.getY(i) * shift.s + shift.y
      out[o + 2] = base.getZ(i) * shift.s + shift.z
    }
    if (srcIndex) {
      for (let i = 0; i < srcIndex.count; i += 1) index.push(srcIndex.getX(i) + part * count)
    }
  })
  source.dispose()
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(out, 3))
  if (index.length > 0) geo.setIndex(index)
  geo.computeVertexNormals()
  return geo
}

const shrubCluster = clusterGeometry([
  { x: 0, y: 0.03, z: 0, s: 0.09 },
  { x: 0.07, y: 0.01, z: 0.02, s: 0.06 },
  { x: -0.055, y: 0.015, z: -0.03, s: 0.05 },
  { x: 0.02, y: 0.06, z: -0.01, s: 0.04 },
  { x: -0.02, y: 0.0, z: 0.045, s: 0.035 },
])

function stemClump(stems: { x: number; z: number; h: number; r: number }[]) {
  const parts = stems.map((stem) => new CylinderGeometry(stem.r, stem.r * 1.15, stem.h, 5))
  let count = 0
  parts.forEach((geo) => {
    count += geo.getAttribute('position').count
  })
  const out = new Float32Array(count * 3)
  const index: number[] = []
  let base = 0
  stems.forEach((stem, part) => {
    const geo = parts[part]
    const pos = geo.getAttribute('position')
    const src = geo.getIndex()
    for (let i = 0; i < pos.count; i += 1) {
      const o = (base + i) * 3
      out[o] = pos.getX(i) + stem.x
      out[o + 1] = pos.getY(i) + stem.h * 0.5
      out[o + 2] = pos.getZ(i) + stem.z
    }
    if (src) {
      for (let i = 0; i < src.count; i += 1) index.push(src.getX(i) + base)
    }
    base += pos.count
    geo.dispose()
  })
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(out, 3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return geo
}

const grassTuft = stemClump([
  { x: 0, z: 0, h: 0.16, r: 0.018 },
  { x: 0.03, z: 0.01, h: 0.11, r: 0.014 },
  { x: -0.025, z: -0.015, h: 0.14, r: 0.015 },
])

const reedClump = stemClump([
  { x: 0, z: 0, h: 0.42, r: 0.012 },
  { x: 0.04, z: 0.015, h: 0.28, r: 0.01 },
  { x: -0.03, z: -0.02, h: 0.55, r: 0.011 },
  { x: 0.02, z: -0.04, h: 0.36, r: 0.009 },
])
const rockColor = new Color('#6a6660')
const woodColor = new Color('#6e5238')

function surfaceY(field: HeightField, params: NoiseParams, u: number, v: number) {
  return carveRiver(sampleHeightField(field, u, v), u, v, params.seaLevel) * params.height
}

function writeGround(
  mesh: InstancedMesh | null,
  spots: GroundSpot[],
  field: HeightField,
  params: NoiseParams,
  opts: { lie?: boolean; float?: boolean; yLift: number; sx: number; sy: number; sz: number; drown?: number },
  hydro: HydroState = defaultHydro,
) {
  if (!mesh) return
  const fit = params.worldSize / 7.2
  const drown = opts.drown ?? 0
  spots.forEach((spot, i) => {
    const wet = isInundated(
      carveRiver(sampleHeightField(field, spot.u, spot.v), spot.u, spot.v, params.seaLevel),
      spot.u,
      spot.v,
      hydro,
      params.seaLevel,
    )
    const sink = wet ? drown : 0
    const n = carveRiver(sampleHeightField(field, spot.u, spot.v), spot.u, spot.v, params.seaLevel)
    const raw = sampleHeightField(field, spot.u, spot.v)
    const bed = surfaceY(field, params, spot.u, spot.v)
    const water = opts.float ? Math.max(n, cappedWaterN(n, raw, spot.u, spot.v, hydro, params.seaLevel)) * params.height : bed
    const bob = opts.float ? Math.sin(spot.u * 40 + performance.now() * 0.0012) * 0.004 : 0
    dummy.position.set(
      (spot.u - 0.5) * params.worldSize,
      (opts.float ? water : bed) + opts.yLift * fit * (1 - sink * 0.4) + bob,
      (spot.v - 0.5) * params.worldSize,
    )
    dummy.rotation.set(opts.lie ? Math.PI * 0.5 : 0, spot.yaw, opts.lie ? 0.06 : 0)
    dummy.scale.set(
      spot.scale * opts.sx * fit,
      spot.scale * opts.sy * fit * (1 - sink * (opts.lie ? 0.15 : 0.7)),
      spot.scale * opts.sz * fit,
    )
    commitGlobe(dummy, params.worldSize)
    mesh.setMatrixAt(i, dummy.matrix)
  })
  mesh.count = spots.length
  mesh.instanceMatrix.needsUpdate = true
  bindWorldCull(mesh, params.worldSize)
}

export function RiparianEnvironment({
  params,
  offsetRef,
  colonyRef,
}: {
  params: NoiseParams
  offsetRef: MutableRefObject<{ x: number; y: number }>
  colonyRef?: MutableRefObject<ColonyState>
}) {
  const grassRef = useRef<InstancedMesh>(null)
  const shrubRef = useRef<InstancedMesh>(null)
  const reedRef = useRef<InstancedMesh>(null)
  const rockRef = useRef<InstancedMesh>(null)
  const woodRef = useRef<InstancedMesh>(null)
  const wayVer = useRef(-1)
  const lastPaint = useRef('')
  const layout = useRef(buildRiparianLayout(getHeightField(params, 0, 0), params))

  const paint = (field: HeightField) => {
    const L = layout.current
    const hydro = colonyRef?.current.hydro ?? defaultHydro
    const drown = Math.min(0.72, (colonyRef?.current.succession?.marshAge ?? 0) * 0.08)
    const veg = 0.35 + 0.65 * (colonyRef?.current.season?.vegetation ?? 1)
    const grassH = metresToUnits(DIM.grassHeight) / 0.16
    const shrub = metresToUnits(DIM.shrubHeight) / 0.16
    const reed = metresToUnits(DIM.reedHeight) / 0.55
    const rock = metresToUnits(DIM.rockSize) / 0.14
    if (import.meta.env.DEV) {
      const host = window as Window & { __veg?: { grass: number; shrubs: number; trees: number; reeds: number } }
      host.__veg = { grass: L.grass.length, shrubs: L.shrubs.length, trees: L.trees.length, reeds: L.reeds.length }
    }
    writeGround(grassRef.current, L.grass, field, params, { yLift: 0.01, sx: grassH, sy: grassH * veg, sz: grassH, drown }, hydro)
    writeGround(shrubRef.current, L.shrubs, field, params, { yLift: 0.02, sx: shrub, sy: shrub * veg, sz: shrub, drown: drown * 0.55 }, hydro)
    writeGround(reedRef.current, L.reeds, field, params, { yLift: 0.02, sx: reed, sy: reed * veg, sz: reed, drown: drown * 0.25 }, hydro)
    writeGround(rockRef.current, L.rocks, field, params, { yLift: 0.01, sx: rock, sy: rock * 0.7, sz: rock, drown: 0 }, hydro)
    writeGround(woodRef.current, L.wood, field, params, {
      lie: true,
      float: true,
      yLift: 0.012,
      sx: 1,
      sy: 1,
      sz: 1,
      drown: 0,
    }, hydro)
  }

  useLayoutEffect(() => {
    const field = getHeightField(params, offsetRef.current.x, offsetRef.current.y)
    updateRiverFromLand(field, params)
    layout.current = buildRiparianLayout(field, params)
    paint(field)
  }, [params, offsetRef])

  useFrame(() => {
    const field = getHeightField(params, offsetRef.current.x, offsetRef.current.y)
    if (wayVer.current !== riverWayVersion()) {
      wayVer.current = riverWayVersion()
      layout.current = buildRiparianLayout(field, params)
      lastPaint.current = ''
    }
    const hydro = colonyRef?.current.hydro ?? defaultHydro
    const drown = Math.min(0.72, (colonyRef?.current.succession?.marshAge ?? 0) * 0.08)
    const veg = 0.35 + 0.65 * (colonyRef?.current.season?.vegetation ?? 1)
    const key = `${wayVer.current}|${hydro.pondArea.toFixed(2)}|${drown.toFixed(2)}|${veg.toFixed(2)}`
    if (key === lastPaint.current) return
    lastPaint.current = key
    paint(field)
  })

  return (
    <group>
      <instancedMesh ref={grassRef} args={[grassTuft, undefined, 780]} raycast={() => {}}>
        <meshLambertMaterial color={grassColor} />
      </instancedMesh>
      <instancedMesh
        ref={shrubRef}
        args={[shrubCluster, undefined, 340]}
        raycast={() => {}}
        castShadow
      >
        <meshLambertMaterial color={shrubColor} />
      </instancedMesh>
      <instancedMesh ref={reedRef} args={[reedClump, undefined, 240]} raycast={() => {}}>
        <meshLambertMaterial color={reedColor} />
      </instancedMesh>
      <instancedMesh
        ref={rockRef}
        args={[undefined, undefined, 42]}
        raycast={() => {}}
        castShadow
      >
        <dodecahedronGeometry args={[0.07, 0]} />
        <meshStandardMaterial color={rockColor} roughness={0.94} metalness={0.03} envMapIntensity={0.18} />
      </instancedMesh>
      <instancedMesh
        ref={woodRef}
        args={[undefined, undefined, 22]}
        raycast={() => {}}
        castShadow
      >
        <cylinderGeometry args={[0.016, 0.022, 0.46, 6]} />
        <meshStandardMaterial color={woodColor} roughness={0.94} metalness={0} />
      </instancedMesh>
    </group>
  )
}
