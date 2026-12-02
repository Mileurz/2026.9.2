import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useRef, type MutableRefObject } from 'react'
import { Color, InstancedMesh, Object3D } from 'three'
import { commitGlobe } from '../globe'
import { getHeightField, sampleHeightField } from '../heightField'
import type { NoiseParams } from '../perlin'
import {
  carveRiver,
  floodplainMask,
  riverCenter,
  riverHalfWidth,
  riverMask,
  riverWayVersion,
  updateRiverFromLand,
} from '../simulation/Hydrology'

const dummy = new Object3D()
const wood = new Color('#5a402c')
const rockColor = new Color('#8d8478')
const grassColor = new Color('#6d8a48')
const shrubColor = new Color('#3f6a45')
const soilColor = new Color('#8a6a48')

const WOOD = 26
const ROCKS = 70
const GRASS = 110
const SHRUBS = 48
const SOIL = 64

type Spot = { u: number; v: number; lie: boolean; r: number; sy: number }

function placeWood(params: NoiseParams, ox: number, oy: number): Spot[] {
  const field = getHeightField(params, ox, oy)
  updateRiverFromLand(field, params)
  const sea = params.seaLevel
  const w = riverHalfWidth(sea)
  const spots: Spot[] = []
  for (let i = 0; i < 80 && spots.length < WOOD; i += 1) {
    const u = 0.12 + ((i * 37) % 76) / 100
    const side = i % 2 === 0 ? 1 : -1
    const v = riverCenter(u) + side * (w + 0.018 + (i % 5) * 0.004)
    if (v < 0.08 || v > 0.92) continue
    if (riverMask(u, v, sea) > 0.55) continue
    if (floodplainMask(u, v, sea) < 0.18) continue
    spots.push({
      u,
      v,
      lie: i % 3 !== 0,
      r: 0.85 + (i % 4) * 0.12,
      sy: i % 3 === 0 ? 0.55 : 0.9,
    })
  }
  return spots
}

function placeBand(count: number, spread: number, lift: number): Spot[] {
  const spots: Spot[] = []
  for (let i = 0; i < count; i += 1) {
    const u = 0.08 + (i / count) * 0.78
    const side = i % 2 === 0 ? 1 : -1
    const jitter = ((i * 17) % 7) * 0.003
    const v = riverCenter(u) + side * (riverHalfWidth(0.08) + spread + jitter)
    spots.push({
      u,
      v,
      lie: i % 4 === 0,
      r: 0.7 + (i % 5) * 0.16,
      sy: lift + (i % 3) * 0.15,
    })
  }
  return spots
}

function writeWood(
  mesh: InstancedMesh | null,
  spots: Spot[],
  params: NoiseParams,
  ox: number,
  oy: number,
) {
  if (!mesh) return
  const field = getHeightField(params, ox, oy)
  const sea = params.seaLevel
  const fit = params.worldSize / 7.2
  spots.forEach((hit, i) => {
    const n = carveRiver(sampleHeightField(field, hit.u, hit.v), hit.u, hit.v, sea)
    dummy.position.set(
      (hit.u - 0.5) * params.worldSize,
      n * params.height + (hit.lie ? 0.035 * fit : 0.04 * fit),
      (hit.v - 0.5) * params.worldSize,
    )
    dummy.rotation.set(hit.lie ? Math.PI * 0.5 : 0, i * 0.7, hit.lie ? 0.08 : 0)
    dummy.scale.set(hit.r * fit, hit.sy * fit, hit.r * fit)
    commitGlobe(dummy, params.worldSize)
    mesh.setMatrixAt(i, dummy.matrix)
  })
  mesh.count = spots.length
  mesh.instanceMatrix.needsUpdate = true
}

export function RiparianVegetation({
  params,
  offsetRef,
}: {
  params: NoiseParams
  offsetRef: MutableRefObject<{ x: number; y: number }>
}) {
  const woodRef = useRef<InstancedMesh>(null)
  const rockRef = useRef<InstancedMesh>(null)
  const grassRef = useRef<InstancedMesh>(null)
  const shrubRef = useRef<InstancedMesh>(null)
  const soilRef = useRef<InstancedMesh>(null)
  const spots = useRef(placeWood(params, offsetRef.current.x, offsetRef.current.y))
  const rocks = useRef(placeBand(ROCKS, 0.045, 0.55))
  const grasses = useRef(placeBand(GRASS, 0.03, 0.85))
  const shrubs = useRef(placeBand(SHRUBS, 0.058, 1.1))
  const soil = useRef(placeBand(SOIL, 0.02, 0.35))
  const wayVer = useRef(-1)

  const writeAll = (ox: number, oy: number) => {
    writeWood(woodRef.current, spots.current, params, ox, oy)
    writeWood(rockRef.current, rocks.current, params, ox, oy)
    writeWood(grassRef.current, grasses.current, params, ox, oy)
    writeWood(shrubRef.current, shrubs.current, params, ox, oy)
    writeWood(soilRef.current, soil.current, params, ox, oy)
  }

  useLayoutEffect(() => {
    spots.current = placeWood(params, offsetRef.current.x, offsetRef.current.y)
    writeAll(offsetRef.current.x, offsetRef.current.y)
  }, [params, offsetRef])

  useFrame(() => {
    const ox = offsetRef.current.x
    const oy = offsetRef.current.y
    const field = getHeightField(params, ox, oy)
    updateRiverFromLand(field, params)
    if (wayVer.current !== riverWayVersion()) {
      wayVer.current = riverWayVersion()
      spots.current = placeWood(params, ox, oy)
    }
    writeAll(ox, oy)
  })

  return (
    <group>
      <instancedMesh ref={woodRef} args={[undefined, undefined, WOOD]} frustumCulled={false} raycast={() => {}}>
        <cylinderGeometry args={[0.045, 0.05, 0.22, 10]} />
        <meshLambertMaterial color={wood} />
      </instancedMesh>
      <instancedMesh ref={rockRef} args={[undefined, undefined, ROCKS]} frustumCulled={false} raycast={() => {}}>
        <dodecahedronGeometry args={[0.08, 0]} />
        <meshLambertMaterial color={rockColor} />
      </instancedMesh>
      <instancedMesh ref={grassRef} args={[undefined, undefined, GRASS]} frustumCulled={false} raycast={() => {}}>
        <coneGeometry args={[0.05, 0.16, 5]} />
        <meshLambertMaterial color={grassColor} />
      </instancedMesh>
      <instancedMesh ref={shrubRef} args={[undefined, undefined, SHRUBS]} frustumCulled={false} raycast={() => {}}>
        <sphereGeometry args={[0.09, 8, 6]} />
        <meshLambertMaterial color={shrubColor} />
      </instancedMesh>
      <instancedMesh ref={soilRef} args={[undefined, undefined, SOIL]} frustumCulled={false} raycast={() => {}}>
        <cylinderGeometry args={[0.07, 0.09, 0.04, 6]} />
        <meshLambertMaterial color={soilColor} />
      </instancedMesh>
    </group>
  )
}
