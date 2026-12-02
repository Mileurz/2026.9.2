import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react'
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, MeshLambertMaterial, type Material } from 'three'
import { commitGlobe } from '../globe'
import { FacingLabel } from './FacingLabel'
import { getHeightField, sampleHeightField } from '../heightField'
import type { NoiseParams } from '../perlin'
import type { ColonyState } from '../simulation/Colony'
import { carveRiver } from '../simulation/Hydrology'
import type { TownPlaceId } from '../simulation/Town'
import { DIM, METRES_PER_UNIT, metresToUnits, metresToUv } from '../simulation/Scale'
import { modelDepthPhrase } from '../simulation/Town'
import { VILLAGER_FOOT_LOCAL, createPedestrians, ensurePedestrians, notePedestrian, type Pedestrian } from '../simulation/Pedestrians'

const gableGeo = new BufferGeometry()
gableGeo.setAttribute(
  'position',
  new Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0, 1, 0], 3),
)
gableGeo.setIndex([0, 2, 1])
gableGeo.computeVertexNormals()
import {
  BRIDGE,
  GARDEN_LOW,
  PLOTS,
  BACK_STREET,
  HIGH_PATH,
  HOUSES,
  MARKER,
  PATH,
  SQUARE,
  townV,
  valleyAxis,
} from '../simulation/Valley'

function groundY(params: NoiseParams, u: number, v: number, ox: number, oy: number) {
  const field = getHeightField(params, ox, oy)
  return carveRiver(sampleHeightField(field, u, v), u, v, params.seaLevel) * params.height
}

const ROAD_LIFT = metresToUnits(0.05)
const FIELD_LIFT = metresToUnits(0.02)
/** Matches the deck box: group lift, board center, and half the board thickness. */
const DECK_BOARD_Y = 0.02
const DECK_BOARD_H = metresToUnits(0.34)
const BRIDGE_DECK_LIFT = metresToUnits(0.55) + DECK_BOARD_Y + DECK_BOARD_H * 0.5
const VILLAGER_SCALE = metresToUnits(DIM.residentHeight) / 0.17

function bridgeBlend(v: number) {
  const axis = valleyAxis(BRIDGE.u)
  const half = metresToUv(DIM.bridgeSpan * 0.5)
  const ramp = metresToUv(3.2)
  const dist = Math.abs(v - axis)
  if (dist <= half) return 1
  if (dist >= half + ramp) return 0
  return 1 - (dist - half) / ramp
}

function supportY(params: NoiseParams, u: number, v: number, ox: number, oy: number, surface: Pedestrian['surface']) {
  const ground = groundY(params, u, v, ox, oy)
  if (surface === 'field') return ground + FIELD_LIFT
  const near = Math.abs(u - BRIDGE.u) < metresToUv(2.4)
  const blend = near ? bridgeBlend(v) : 0
  const bed = groundY(params, BRIDGE.u, valleyAxis(BRIDGE.u), ox, oy)
  const deckTop = bed + BRIDGE_DECK_LIFT
  const road = ground + ROAD_LIFT
  return road + (deckTop - road) * blend
}

function OnSurface({
  u,
  v,
  y,
  yaw = 0,
  worldSize,
  onClick,
  hoverLabel,
  onHover,
  children,
}: {
  u: number
  v: number
  y: number
  yaw?: number
  worldSize: number
  onClick?: (event: { stopPropagation: () => void }) => void
  hoverLabel?: string
  onHover?: (label: string | null, x: number, y: number) => void
  children: ReactNode
}) {
  const ref = useRef<Group>(null)
  useLayoutEffect(() => {
    const group = ref.current
    if (!group) return
    group.position.set((u - 0.5) * worldSize, y, (v - 0.5) * worldSize)
    group.rotation.set(0, yaw, 0)
    commitGlobe(group, worldSize)
  })
  return (
    <group
      ref={ref}
      onClick={onClick}
      onPointerOver={
        hoverLabel && onHover
          ? (event) => {
              event.stopPropagation()
              onHover(hoverLabel, event.nativeEvent.clientX, event.nativeEvent.clientY)
            }
          : undefined
      }
      onPointerOut={hoverLabel && onHover ? () => onHover(null, 0, 0) : undefined}
    >
      {children}
    </group>
  )
}

function RoadRibbon({
  points,
  widthM,
  params,
  ox,
  oy,
  material,
  lift = 0.012,
  liftAt,
}: {
  points: { u: number; v: number }[]
  widthM: number
  params: NoiseParams
  ox: number
  oy: number
  material: Material
  lift?: number
  liftAt?: (u: number, v: number) => number
}) {
  const geo = useMemo(() => {
    const g = new BufferGeometry()
    const positions: number[] = []
    const half = metresToUnits(widthM) * 0.5
    const world = params.worldSize
    for (let i = 0; i < points.length; i += 1) {
      const prev = points[Math.max(0, i - 1)]
      const next = points[Math.min(points.length - 1, i + 1)]
      const dx = (next.u - prev.u) * world
      const dz = (next.v - prev.v) * world
      const len = Math.hypot(dx, dz) || 1
      const sx = (-dz / len) * half
      const sz = (dx / len) * half
      const p = points[i]
      const y = groundY(params, p.u, p.v, ox, oy) + (liftAt ? liftAt(p.u, p.v) : lift)
      const x = (p.u - 0.5) * world
      const z = (p.v - 0.5) * world
      positions.push(x + sx, y, z + sz, x - sx, y, z - sz)
    }
    const index: number[] = []
    for (let i = 0; i < points.length - 1; i += 1) {
      const a = i * 2
      index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
    g.setAttribute('position', new Float32BufferAttribute(positions, 3))
    g.setIndex(index)
    g.computeVertexNormals()
    return g
  }, [points, widthM, params, ox, oy, lift, liftAt])
  return <mesh geometry={geo} material={material} receiveShadow />
}

function uvX(params: NoiseParams, u: number) {
  return (u - 0.5) * params.worldSize
}
function uvZ(params: NoiseParams, v: number) {
  return (v - 0.5) * params.worldSize
}

const wall = new MeshLambertMaterial({ color: '#f3eadf', side: DoubleSide })
const wallAlt = new MeshLambertMaterial({ color: '#e7d7c6', side: DoubleSide })
const glass = new MeshLambertMaterial({ color: '#9eb8b2' })
const porch = new MeshLambertMaterial({ color: '#d7c4a8' })
const roofRed = new MeshLambertMaterial({ color: '#c45c4a', side: DoubleSide })
const roofSlate = new MeshLambertMaterial({ color: '#6e7a86', side: DoubleSide })
const roofBrown = new MeshLambertMaterial({ color: '#8a6a4a', side: DoubleSide })
const roofCream = new MeshLambertMaterial({ color: '#e6d3b0', side: DoubleSide })
const brick = new MeshLambertMaterial({ color: '#b55248' })
const wood = new MeshLambertMaterial({ color: '#c4b49a' })
const woodDark = new MeshLambertMaterial({ color: '#8a7358' })
const pathMat = new MeshLambertMaterial({ color: '#a68458', side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
const pathHigh = new MeshLambertMaterial({ color: '#b08a5c', side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
const curbMat = new MeshLambertMaterial({ color: '#7a6a52', side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
const hedgeMat = new MeshLambertMaterial({ color: '#6d8a52' })
const shutterMat = new MeshLambertMaterial({ color: '#6e5344' })
const soil = new MeshLambertMaterial({ color: '#7a6248' })
const leaf = new MeshLambertMaterial({ color: '#5d7a46' })
const leafBright = new MeshLambertMaterial({ color: '#7a9448' })
const stone = new MeshLambertMaterial({ color: '#c8c4ba' })
const waterMark = new MeshLambertMaterial({ color: '#5a8aa4' })
const skin = new MeshLambertMaterial({ color: '#e2c8b0' })
const vest = new MeshLambertMaterial({ color: '#5b7aa3' })
const pants = new MeshLambertMaterial({ color: '#6a5a48' })
const PEOPLE = createPedestrians()
const folkCoat = Object.fromEntries(PEOPLE.map((person) => [person.id, new MeshLambertMaterial({ color: person.coat })]))

function hatMaterial(hat: string) {
  if (hat === '#c45c4a') return roofRed
  if (hat === '#e7d3b0') return roofCream
  if (hat === '#6e7a86') return roofSlate
  if (hat === '#3f6a4a') return hedgeMat
  return woodDark
}

function Villager({ id, hat, tool }: { id: string; hat: string; tool: 'hoe' | 'basket' | 'none' }) {
  return (
    <group scale={VILLAGER_SCALE}>
      <mesh position={[0, 0.09, 0]} material={folkCoat[id]} castShadow>
        <capsuleGeometry args={[0.028, 0.04, 4, 8]} />
      </mesh>
      <mesh position={[0, 0.145, 0.01]} material={skin} castShadow>
        <sphereGeometry args={[0.026, 10, 8]} />
      </mesh>
      <mesh position={[0, 0.168, 0]} material={hatMaterial(hat)} castShadow>
        <cylinderGeometry args={[0.02, 0.024, 0.012, 8]} />
      </mesh>
      <mesh position={[-0.016, 0.02, 0]} material={pants} castShadow>
        <capsuleGeometry args={[0.012, 0.03, 3, 6]} />
      </mesh>
      <mesh position={[0.016, 0.02, 0]} material={pants} castShadow>
        <capsuleGeometry args={[0.012, 0.03, 3, 6]} />
      </mesh>
      {tool === 'hoe' ? (
        <mesh position={[0.04, 0.08, 0.02]} rotation={[0.3, 0, 0.4]} material={woodDark} castShadow>
          <cylinderGeometry args={[0.004, 0.004, 0.12, 5]} />
        </mesh>
      ) : null}
      {tool === 'basket' ? (
        <mesh position={[0.045, 0.07, 0.02]} material={crate} castShadow>
          <boxGeometry args={[0.03, 0.018, 0.03]} />
        </mesh>
      ) : null}
    </group>
  )
}
const crate = new MeshLambertMaterial({ color: '#c45a3a' })
const metal = new MeshLambertMaterial({ color: '#8a96a0' })
const wetPath = new MeshLambertMaterial({
  color: '#7aa4b8',
  transparent: true,
  opacity: 0.45,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -4,
  polygonOffsetUnits: -4,
})

function House({
  params,
  ox,
  oy,
  index,
  u,
  vOff,
  yaw,
  widthM,
  depthM,
  wallM,
  roofM,
  roof,
  kind = 'cottage',
}: {
  params: NoiseParams
  ox: number
  oy: number
  index: number
  u: number
  vOff: number
  yaw: number
  widthM: number
  depthM: number
  wallM: number
  roofM: number
  roof: string
  kind?: 'cottage' | 'hall' | 'chapel'
}) {
  const v = townV(u, vOff)
  const y = groundY(params, u, v, ox, oy)
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  let yMax = y
  let yMin = y
  for (const [lx, lz] of [
    [widthM * 0.5, depthM * 0.5],
    [widthM * 0.5, -depthM * 0.5],
    [-widthM * 0.5, depthM * 0.5],
    [-widthM * 0.5, -depthM * 0.5],
  ] as const) {
    const su = u + metresToUv(lx * cos + lz * sin)
    const sv = v + metresToUv(-lx * sin + lz * cos)
    const sy = groundY(params, su, sv, ox, oy)
    yMax = Math.max(yMax, sy)
    yMin = Math.min(yMin, sy)
  }
  const foundation = Math.max(metresToUnits(0.12), yMax - yMin + metresToUnits(0.06))
  const bw = metresToUnits(widthM)
  const bd = metresToUnits(depthM)
  const wallH = metresToUnits(wallM)
  const roofH = metresToUnits(Math.max(1.2, roofM - wallM))
  const doorH = metresToUnits(DIM.doorHeight)
  const roofMat = roof === '#6e7a86' ? roofSlate : roof === '#8a6a4a' ? roofBrown : roof === '#e7d3b0' ? roofCream : roofRed
  const body = kind === 'hall' ? wallAlt : kind === 'chapel' ? wall : index % 2 === 0 ? wall : wallAlt
  const hip = kind === 'cottage' && index % 3 === 2
  const eave = metresToUnits(0.45)
  const run = bw * 0.5 + eave
  const pitch = Math.atan2(roofH, run)
  const slopeLen = Math.hypot(roofH, run)
  const roofThick = metresToUnits(0.22)
  const porchY = metresToUnits(2.2)
  const wing = kind === 'cottage' && index % 4 === 1
  return (
    <OnSurface u={u} v={v} y={yMax} yaw={yaw} worldSize={params.worldSize}>
      <mesh position={[0, -foundation * 0.5, 0]} material={porch} receiveShadow>
        <boxGeometry args={[bw + metresToUnits(0.28), foundation, bd + metresToUnits(0.22)]} />
      </mesh>
      <mesh position={[0, metresToUnits(0.18), 0]} material={stone} receiveShadow>
        <boxGeometry args={[bw + metresToUnits(0.16), metresToUnits(0.36), bd + metresToUnits(0.12)]} />
      </mesh>
      <mesh position={[0, wallH * 0.5, 0]} material={body} castShadow receiveShadow>
        <boxGeometry args={[bw, wallH, bd]} />
      </mesh>
      {hip ? (
        <mesh position={[0, wallH + roofH * 0.42, 0]} rotation={[0, Math.PI / 4, 0]} material={roofMat} castShadow>
          <coneGeometry args={[Math.hypot(bw, bd) * 0.5 + eave, roofH * 0.92, 4]} />
        </mesh>
      ) : (
        <group>
          <mesh position={[run * 0.5, wallH + roofH * 0.5, 0]} rotation={[0, 0, -pitch]} material={roofMat} castShadow>
            <boxGeometry args={[slopeLen, roofThick, bd + eave * 2]} />
          </mesh>
          <mesh position={[-run * 0.5, wallH + roofH * 0.5, 0]} rotation={[0, 0, pitch]} material={roofMat} castShadow>
            <boxGeometry args={[slopeLen, roofThick, bd + eave * 2]} />
          </mesh>
          <mesh position={[0, wallH + roofH + metresToUnits(0.04), 0]} material={roofMat} castShadow>
            <boxGeometry args={[metresToUnits(0.16), metresToUnits(0.12), bd + eave * 2]} />
          </mesh>
          <mesh geometry={gableGeo} position={[0, wallH, bd * 0.5]} scale={[bw, roofH, 1]} material={body} castShadow />
          <mesh geometry={gableGeo} position={[0, wallH, -bd * 0.5]} scale={[bw, roofH, 1]} material={body} castShadow />
          <mesh position={[0, wallH - metresToUnits(0.02), bd * 0.5 + eave * 0.35]} material={woodDark}>
            <boxGeometry args={[bw + eave * 1.4, metresToUnits(0.1), metresToUnits(0.12)]} />
          </mesh>
          <mesh position={[0, wallH - metresToUnits(0.02), -(bd * 0.5 + eave * 0.35)]} material={woodDark}>
            <boxGeometry args={[bw + eave * 1.4, metresToUnits(0.1), metresToUnits(0.12)]} />
          </mesh>
        </group>
      )}
      {wing ? (
        <mesh position={[bw * 0.72, metresToUnits(1.15), -bd * 0.05]} material={body} castShadow receiveShadow>
          <boxGeometry args={[metresToUnits(2.4), metresToUnits(2.3), metresToUnits(3.2)]} />
        </mesh>
      ) : null}
      <mesh position={[bw * 0.28, wallH + roofH * 0.7, -bd * 0.16]} material={brick} castShadow>
        <boxGeometry args={[metresToUnits(0.48), metresToUnits(1.05), metresToUnits(0.48)]} />
      </mesh>
      <mesh position={[0, metresToUnits(0.08), bd * 0.58]} material={porch} receiveShadow>
        <boxGeometry args={[metresToUnits(2.2), metresToUnits(0.12), metresToUnits(1.3)]} />
      </mesh>
      <mesh position={[-metresToUnits(0.86), porchY * 0.5, bd * 0.5 + metresToUnits(0.7)]} material={woodDark} castShadow>
        <boxGeometry args={[metresToUnits(0.12), porchY, metresToUnits(0.12)]} />
      </mesh>
      <mesh position={[metresToUnits(0.86), porchY * 0.5, bd * 0.5 + metresToUnits(0.7)]} material={woodDark} castShadow>
        <boxGeometry args={[metresToUnits(0.12), porchY, metresToUnits(0.12)]} />
      </mesh>
      <mesh position={[0, porchY, bd * 0.5 + metresToUnits(0.45)]} material={roofMat} castShadow>
        <boxGeometry args={[metresToUnits(2.2), metresToUnits(0.1), metresToUnits(1.5)]} />
      </mesh>
      <mesh position={[0, metresToUnits(0.08), bd * 0.5 + metresToUnits(0.35)]} material={porch} receiveShadow>
        <boxGeometry args={[metresToUnits(1.1), metresToUnits(0.14), metresToUnits(0.7)]} />
      </mesh>
      <mesh position={[0, doorH * 0.48, bd * 0.5 - metresToUnits(0.02)]} material={wood}>
        <boxGeometry args={[metresToUnits(kind === 'hall' ? 1.7 : 1.12), doorH * 1.02, metresToUnits(0.08)]} />
      </mesh>
      <mesh position={[0, doorH * 0.46, bd * 0.5 - metresToUnits(0.08)]} material={woodDark} castShadow>
        <boxGeometry args={[metresToUnits(kind === 'hall' ? 1.4 : 0.86), doorH * 0.92, metresToUnits(0.08)]} />
      </mesh>
      <mesh position={[0, metresToUnits(0.06), bd * 0.5 + metresToUnits(0.08)]} material={stone}>
        <boxGeometry args={[metresToUnits(1.15), metresToUnits(0.1), metresToUnits(0.36)]} />
      </mesh>
      {[-bw * 0.28, bw * 0.28].map((wx) => {
        const frameD = metresToUnits(0.08)
        const paneD = metresToUnits(0.04)
        const stand = metresToUnits(0.04)
        const gap = metresToUnits(0.03)
        const frameZ = bd * 0.5 + stand + frameD * 0.5
        const paneZ = bd * 0.5 + stand + frameD + gap + paneD * 0.5
        const shutterZ = paneZ + paneD * 0.5 + metresToUnits(0.04)
        return (
          <group key={wx}>
            <mesh position={[wx, doorH * 0.62, frameZ]} material={woodDark}>
              <boxGeometry args={[metresToUnits(0.78), metresToUnits(0.78), frameD]} />
            </mesh>
            <mesh position={[wx, doorH * 0.62, paneZ]} material={glass}>
              <boxGeometry args={[metresToUnits(0.62), metresToUnits(0.62), paneD]} />
            </mesh>
            <mesh position={[wx - metresToUnits(0.46), doorH * 0.62, shutterZ]} material={shutterMat}>
              <boxGeometry args={[metresToUnits(0.18), metresToUnits(0.74), metresToUnits(0.05)]} />
            </mesh>
            <mesh position={[wx + metresToUnits(0.46), doorH * 0.62, shutterZ]} material={shutterMat}>
              <boxGeometry args={[metresToUnits(0.18), metresToUnits(0.74), metresToUnits(0.05)]} />
            </mesh>
          </group>
        )
      })}
      {kind === 'cottage' ? (
        <group>
          <mesh position={[-bw * 0.32, metresToUnits(0.42), bd * 0.92]} material={hedgeMat} castShadow>
            <boxGeometry args={[bw * 0.38, metresToUnits(0.7), metresToUnits(0.32)]} />
          </mesh>
          <mesh position={[bw * 0.34, metresToUnits(0.42), bd * 0.92]} material={hedgeMat} castShadow>
            <boxGeometry args={[bw * 0.34, metresToUnits(0.7), metresToUnits(0.32)]} />
          </mesh>
          <mesh position={[metresToUnits(0.55), metresToUnits(0.36), bd * 0.9]} rotation={[0, 0.55, 0]} material={woodDark} castShadow>
            <boxGeometry args={[metresToUnits(0.72), metresToUnits(0.64), metresToUnits(0.05)]} />
          </mesh>
        </group>
      ) : null}
      {kind === 'chapel' ? (
        <mesh position={[0, wallH + roofH * 0.85, -bd * 0.1]} material={brick} castShadow>
          <boxGeometry args={[metresToUnits(1.1), metresToUnits(2.4), metresToUnits(1.1)]} />
        </mesh>
      ) : null}
      <mesh position={[bw * 0.5 + metresToUnits(0.08), doorH * 0.7, 0]} material={woodDark}>
        <boxGeometry args={[metresToUnits(0.08), metresToUnits(0.92), metresToUnits(0.92)]} />
      </mesh>
      <mesh position={[bw * 0.5 + metresToUnits(0.165), doorH * 0.7, 0]} material={glass}>
        <boxGeometry args={[metresToUnits(0.04), metresToUnits(0.7), metresToUnits(0.7)]} />
      </mesh>
      <mesh position={[0, metresToUnits(0.03), bd * 0.58 + metresToUnits(0.95)]} material={stone} receiveShadow>
        <boxGeometry args={[metresToUnits(1.5), metresToUnits(0.08), metresToUnits(0.4)]} />
      </mesh>
      <mesh position={[-bw * 0.46, metresToUnits(0.42), -bd * 0.22]} material={wood}>
        <boxGeometry args={[metresToUnits(0.08), metresToUnits(0.84), metresToUnits(1.15)]} />
      </mesh>
      <mesh position={[-bw * 0.46, metresToUnits(0.42), bd * 0.32]} material={wood}>
        <boxGeometry args={[metresToUnits(0.08), metresToUnits(0.84), metresToUnits(0.7)]} />
      </mesh>
      <mesh position={[-bw * 0.46, metresToUnits(0.62), bd * 0.05]} material={woodDark} castShadow>
        <boxGeometry args={[metresToUnits(0.05), metresToUnits(0.7), metresToUnits(0.06)]} />
      </mesh>
    </OnSurface>
  )
}

export function TownField({
  params,
  offsetRef,
  colonyRef,
  selected,
  onSelect,
  onHover,
}: {
  params: NoiseParams
  offsetRef: MutableRefObject<{ x: number; y: number }>
  colonyRef: MutableRefObject<ColonyState>
  selected: TownPlaceId | null
  onSelect: (id: TownPlaceId) => void
  onHover?: (label: string | null, x: number, y: number) => void
}) {
  const ox = offsetRef.current.x
  const oy = offsetRef.current.y
  const resident = useRef<Group>(null)
  const folkRef = useRef<Group>(null)
  const folkPress = useRef({ x: 0, y: 0, id: '' })
  const [folkId, setFolkId] = useState<string | null>(null)
  const [folkLine, setFolkLine] = useState('')
  const legL = useRef<Group>(null)
  const legR = useRef<Group>(null)
  const armL = useRef<Group>(null)
  const armR = useRef<Group>(null)
  const markBoard = useRef<Group>(null)
  const noteRef = useRef<Group>(null)
  const floodVis = useRef<Group>(null)
  const roads = useMemo(() => {
    const along = (u0: number, u1: number, vOff: number, steps: number) => {
      const points: { u: number; v: number }[] = []
      for (let i = 0; i <= steps; i += 1) {
        const u = u0 + (u1 - u0) * (i / steps)
        points.push({ u, v: townV(u, vOff) })
      }
      return points
    }
    const cross = (u: number, v0: number, v1: number, steps: number) => {
      const points: { u: number; v: number }[] = []
      for (let i = 0; i <= steps; i += 1) {
        const vOff = v0 + (v1 - v0) * (i / steps)
        points.push({ u, v: townV(u, vOff) })
      }
      return points
    }
    return {
      path: along(PATH.u0, PATH.u1, PATH.vOff, 22),
      front: along(HIGH_PATH.u0, HIGH_PATH.u1, HIGH_PATH.vOff, 20),
      back: along(BACK_STREET.u0, BACK_STREET.u1, BACK_STREET.vOff, 20),
      square: along(SQUARE.u - 0.035, SQUARE.u + 0.035, SQUARE.vOff, 6),
      cross: cross(SQUARE.u, HIGH_PATH.vOff, BACK_STREET.vOff, 8),
      bridge: cross(BRIDGE.u, PATH.vOff, HIGH_PATH.vOff, 8),
      spurs: HOUSES.map((house) => {
        const door = Math.cos(house.yaw) >= 0 ? 1 : -1
        const start = house.vOff + door * metresToUv(house.depthM * 0.45)
        return cross(house.u, start, HIGH_PATH.vOff, 3)
      }),
      fields: PLOTS.map((plot) => {
        const u = (plot.u0 + plot.u1) * 0.5
        const edge = plot.flood ? PATH.vOff : plot.v0
        const near = plot.flood ? plot.v1 : HIGH_PATH.vOff
        return cross(u, edge, near, 4)
      }),
    }
  }, [])
  const bridgeApproach = useMemo(() => {
    return (u: number, v: number) => {
      const ground = groundY(params, u, v, ox, oy)
      const surface = supportY(params, u, v, ox, oy, 'road')
      return surface - ground
    }
  }, [params, ox, oy])

  useFrame((_, dt) => {
    const colony = colonyRef.current
    const town = colony.town
    if (!town) return
    ensurePedestrians(town)
    const people = town.pedestrians ?? []
    const folk = folkRef.current
    if (folk) {
      const byId = new Map(people.map((person) => [person.id, person]))
      folk.children.forEach((child) => {
        const person = byId.get(String(child.userData.pid ?? ''))
        if (!person) return
        if (person.u < 0 || person.u > 1 || person.v < 0 || person.v > 1) {
          notePedestrian({
            id: person.id,
            kind: 'horizontal',
            u: person.u,
            v: person.v,
            target: person.destId,
            surface: person.surface,
          })
          return
        }
        const idle = person.edgeTo ? Math.max(0, 1 - person.along / 0.7) : 1
        const standU = person.u + metresToUv((person.stance || 0) * idle)
        const surface = supportY(params, standU, person.v, ox, oy, person.surface)
        const foot = surface - VILLAGER_FOOT_LOCAL * VILLAGER_SCALE
        child.position.set((standU - 0.5) * params.worldSize, foot, (person.v - 0.5) * params.worldSize)
        child.rotation.set(0, person.yaw, 0)
        commitGlobe(child, params.worldSize)
        const gapM = (child.position.y + VILLAGER_FOOT_LOCAL * VILLAGER_SCALE - surface) * METRES_PER_UNIT
        if (Math.abs(gapM) > 0.03) {
          notePedestrian({
            id: person.id,
            kind: 'vertical',
            u: person.u,
            v: person.v,
            x: child.position.x,
            y: child.position.y,
            z: child.position.z,
            target: person.destId,
            surface: person.surface,
            footGapM: gapM,
          })
        }
        const line = `${person.name} · ${person.role} · ${person.activity}`
        child.userData.line = line
        if (folkId === person.id && folkLine !== line) setFolkLine(line)
      })
    }
    const mu = MARKER.u
    const mv = townV(mu, MARKER.vOff)
    if (markBoard.current) {
      const my = groundY(params, mu, mv, ox, oy)
      markBoard.current.position.set(uvX(params, mu), my, uvZ(params, mv))
      markBoard.current.rotation.set(0, 0, 0)
      commitGlobe(markBoard.current, params.worldSize)
    }
    if (noteRef.current && town.note) {
      const nu = town.pathFlooded ? 0.8 : town.meadowWet ? 0.36 : 0.74
      const nv = town.pathFlooded ? townV(0.8, PATH.vOff) : valleyAxis(nu) - 0.08
      noteRef.current.position.set(uvX(params, nu), groundY(params, nu, nv, ox, oy) + 0.22, uvZ(params, nv))
      noteRef.current.rotation.set(0, 0, 0)
      commitGlobe(noteRef.current, params.worldSize)
    }
    if (floodVis.current) floodVis.current.visible = town.pathFlooded || town.gardenFlooded
    void dt
  })

  const bu = BRIDGE.u
  const bv = valleyAxis(bu)
  const by = groundY(params, bu, bv, ox, oy)
  const dam = colonyRef.current.dam
  const damU = dam?.siteU ?? 0.42
  const damV = dam?.siteV ?? valleyAxis(damU)
  const town = colonyRef.current.town

  return (
    <group>
      {HOUSES.map((house, i) => (
        <House key={i} index={i} params={params} ox={ox} oy={oy} {...house} />
      ))}
      {[0.7, 0.9].map((u) => (
        <OnSurface key={`lamp${u}`} u={u} v={townV(u, HIGH_PATH.vOff + 0.02)} y={groundY(params, u, townV(u, HIGH_PATH.vOff + 0.02), ox, oy)} worldSize={params.worldSize}>
          <mesh position={[0, metresToUnits(1.1), 0]} material={woodDark} castShadow>
            <boxGeometry args={[metresToUnits(0.08), metresToUnits(2.2), metresToUnits(0.08)]} />
          </mesh>
          <mesh position={[0, metresToUnits(2.15), 0]} material={glass}>
            <boxGeometry args={[metresToUnits(0.28), metresToUnits(0.18), metresToUnits(0.28)]} />
          </mesh>
        </OnSurface>
      ))}
      <OnSurface u={SQUARE.u + 0.02} v={townV(SQUARE.u, SQUARE.vOff)} y={groundY(params, SQUARE.u, townV(SQUARE.u, SQUARE.vOff), ox, oy)} worldSize={params.worldSize}>
        <mesh position={[0, metresToUnits(0.42), 0]} material={woodDark} castShadow>
          <boxGeometry args={[metresToUnits(DIM.benchLength), metresToUnits(0.08), metresToUnits(0.42)]} />
        </mesh>
        <mesh position={[0, metresToUnits(0.22), 0]} material={wood} castShadow>
          <boxGeometry args={[metresToUnits(1.4), metresToUnits(0.36), metresToUnits(0.08)]} />
        </mesh>
      </OnSurface>

      <RoadRibbon points={roads.front} widthM={DIM.laneWidth + 0.7} params={params} ox={ox} oy={oy} material={curbMat} lift={ROAD_LIFT * 0.35} />
      <RoadRibbon points={roads.back} widthM={DIM.laneWidth + 0.7} params={params} ox={ox} oy={oy} material={curbMat} lift={ROAD_LIFT * 0.35} />
      <RoadRibbon points={roads.front} widthM={DIM.laneWidth} params={params} ox={ox} oy={oy} material={pathHigh} lift={ROAD_LIFT} />
      <RoadRibbon points={roads.back} widthM={DIM.laneWidth} params={params} ox={ox} oy={oy} material={pathHigh} lift={ROAD_LIFT} />
      <RoadRibbon points={roads.cross} widthM={DIM.laneWidth} params={params} ox={ox} oy={oy} material={pathHigh} lift={ROAD_LIFT} />
      <RoadRibbon points={roads.square} widthM={8} params={params} ox={ox} oy={oy} material={pathHigh} lift={ROAD_LIFT} />
      <RoadRibbon points={roads.bridge} widthM={DIM.bridgeWidth} params={params} ox={ox} oy={oy} material={pathMat} liftAt={bridgeApproach} />
      <RoadRibbon points={roads.path} widthM={DIM.pathWidth} params={params} ox={ox} oy={oy} material={pathMat} lift={ROAD_LIFT} />
      {roads.spurs.map((spur, i) => (
        <RoadRibbon key={`spur${i}`} points={spur} widthM={1.6} params={params} ox={ox} oy={oy} material={pathMat} lift={ROAD_LIFT} />
      ))}
      {roads.fields.map((field, i) => (
        <RoadRibbon key={`field${i}`} points={field} widthM={1.5} params={params} ox={ox} oy={oy} material={pathMat} lift={FIELD_LIFT} />
      ))}
      {roads.front.filter((_, i) => i % 3 === 1).map((paver, i) => (
        <OnSurface
          key={`stone${i}`}
          u={paver.u}
          v={paver.v + 0.012}
          y={groundY(params, paver.u, paver.v + 0.012, ox, oy) + 0.018}
          worldSize={params.worldSize}
        >
          <mesh rotation={[-Math.PI / 2, i * 0.4, 0]} material={stone} receiveShadow>
            <boxGeometry args={[metresToUnits(0.55), metresToUnits(0.42), metresToUnits(0.08)]} />
          </mesh>
        </OnSurface>
      ))}

      <OnSurface
        u={bu}
        v={bv}
        y={by + metresToUnits(0.55)}
        worldSize={params.worldSize}
        onClick={(e) => {
          e.stopPropagation()
          onSelect('bridge')
        }}
        hoverLabel="Bridge"
        onHover={onHover}
      >
        <mesh position={[0, 0.02, 0]} material={wood} castShadow receiveShadow>
          <boxGeometry args={[metresToUnits(DIM.bridgeWidth), metresToUnits(0.34), metresToUnits(DIM.bridgeSpan)]} />
        </mesh>
        <mesh position={[0, -metresToUnits(0.22), 0]} material={woodDark} castShadow>
          <boxGeometry args={[metresToUnits(DIM.bridgeWidth * 0.72), metresToUnits(0.16), metresToUnits(DIM.bridgeSpan * 0.92)]} />
        </mesh>
        <mesh position={[-metresToUnits(DIM.bridgeWidth * 0.42), metresToUnits(0.42), 0]} material={woodDark} castShadow>
          <boxGeometry args={[metresToUnits(0.08), metresToUnits(0.7), metresToUnits(DIM.bridgeSpan)]} />
        </mesh>
        <mesh position={[metresToUnits(DIM.bridgeWidth * 0.42), metresToUnits(0.42), 0]} material={woodDark} castShadow>
          <boxGeometry args={[metresToUnits(0.08), metresToUnits(0.7), metresToUnits(DIM.bridgeSpan)]} />
        </mesh>
        <mesh position={[0, -metresToUnits(0.35), metresToUnits(DIM.bridgeSpan * 0.42)]} material={stone}>
          <boxGeometry args={[metresToUnits(1.4), metresToUnits(0.7), metresToUnits(1.1)]} />
        </mesh>
        <mesh position={[0, -metresToUnits(0.35), -metresToUnits(DIM.bridgeSpan * 0.42)]} material={stone}>
          <boxGeometry args={[metresToUnits(1.4), metresToUnits(0.7), metresToUnits(1.1)]} />
        </mesh>
        {selected === 'bridge' ? (
          <FacingLabel>Bridge</FacingLabel>
        ) : null}
      </OnSurface>

      {PLOTS.map((plot) => {
        const u = (plot.u0 + plot.u1) * 0.5
        const vOff = (plot.v0 + plot.v1) * 0.5
        const pv = townV(u, vOff)
        const width = Math.abs(plot.u1 - plot.u0) * 120
        const depth = Math.abs(plot.v1 - plot.v0) * 120
        return (
          <OnSurface
            key={plot.id}
            u={u}
            v={pv}
            y={groundY(params, u, pv, ox, oy)}
            worldSize={params.worldSize}
            onClick={(e) => {
              e.stopPropagation()
              onSelect('garden')
            }}
            hoverLabel={plot.orchard ? 'Orchard' : 'Field'}
            onHover={onHover}
          >
            <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} material={soil} receiveShadow>
              <planeGeometry args={[metresToUnits(width), metresToUnits(depth)]} />
            </mesh>
            {plot.id === 'low-west'
              ? [0, 1, 2, 3, 4].map((row) => (
                  <mesh
                    key={row}
                    position={[0, metresToUnits(0.12), metresToUnits((row - 2) * depth * 0.14)]}
                    material={row % 2 === 0 ? leaf : leafBright}
                    castShadow
                  >
                    <boxGeometry args={[metresToUnits(width * 0.72), metresToUnits(0.18), metresToUnits(Math.max(0.35, depth * 0.08))]} />
                  </mesh>
                ))
              : plot.orchard
                ? null
                : (
                    <>
                      <mesh position={[metresToUnits(width * 0.38), 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]} material={pathHigh} receiveShadow>
                        <planeGeometry args={[metresToUnits(Math.max(0.6, width * 0.12)), metresToUnits(depth * 0.86)]} />
                      </mesh>
                      {[0, 1, 2, 3].map((row) => (
                        <mesh
                          key={row}
                          position={[metresToUnits(-width * 0.08), metresToUnits(0.1 + (row % 2) * 0.04), metresToUnits((row - 1.5) * depth * 0.16)]}
                          material={row % 2 === 0 ? leaf : leafBright}
                          castShadow
                        >
                          <boxGeometry args={[metresToUnits(width * 0.55), metresToUnits(0.16), metresToUnits(Math.max(0.28, depth * 0.07))]} />
                        </mesh>
                      ))}
                    </>
                  )}
            {plot.id === 'low-west' ? (
              <>
                <mesh position={[0, metresToUnits(0.04), metresToUnits(depth * 0.42)]} rotation={[-Math.PI / 2, 0, 0]} material={pathMat}>
                  <planeGeometry args={[metresToUnits(width * 0.92), metresToUnits(1.1)]} />
                </mesh>
                <mesh position={[0, metresToUnits(0.16), -metresToUnits(depth * 0.46)]} material={hedgeMat} castShadow>
                  <boxGeometry args={[metresToUnits(width * 0.94), metresToUnits(0.28), metresToUnits(0.4)]} />
                </mesh>
              </>
            ) : null}
            <mesh position={[0, metresToUnits(0.45), metresToUnits(depth * 0.5)]} material={woodDark} castShadow>
              <boxGeometry args={[metresToUnits(0.9), metresToUnits(0.7), metresToUnits(0.06)]} />
            </mesh>
            {selected === 'garden' && plot.id === 'low-west' ? (
              <FacingLabel position={[0, 0.2, 0]}>Fields</FacingLabel>
            ) : null}
          </OnSurface>
        )
      })}
      <OnSurface
        u={SQUARE.u + 0.045}
        v={townV(SQUARE.u, SQUARE.vOff + 0.012)}
        y={groundY(params, SQUARE.u + 0.045, townV(SQUARE.u, SQUARE.vOff + 0.012), ox, oy)}
        worldSize={params.worldSize}
      >
        <mesh position={[0, metresToUnits(0.28), 0]} material={crate} castShadow>
          <boxGeometry args={[metresToUnits(1.5), metresToUnits(0.4), metresToUnits(0.8)]} />
        </mesh>
        <mesh position={[metresToUnits(0.55), metresToUnits(0.16), metresToUnits(0.42)]} material={metal} castShadow>
          <cylinderGeometry args={[metresToUnits(0.16), metresToUnits(0.16), metresToUnits(0.08), 8]} />
        </mesh>
        <mesh position={[metresToUnits(-0.55), metresToUnits(0.16), metresToUnits(0.42)]} material={metal} castShadow>
          <cylinderGeometry args={[metresToUnits(0.16), metresToUnits(0.16), metresToUnits(0.08), 8]} />
        </mesh>
      </OnSurface>
      <OnSurface
        u={0.78}
        v={townV(0.78, 0.248)}
        y={groundY(params, 0.78, townV(0.78, 0.248), ox, oy)}
        worldSize={params.worldSize}
        yaw={Math.PI}
      >
        <mesh position={[0, metresToUnits(0.9), 0]} material={wallAlt} castShadow receiveShadow>
          <boxGeometry args={[metresToUnits(2.4), metresToUnits(1.8), metresToUnits(1.8)]} />
        </mesh>
        <mesh geometry={gableGeo} position={[0, metresToUnits(1.8), metresToUnits(0.9)]} scale={[metresToUnits(2.4), metresToUnits(0.9), 1]} material={wallAlt} castShadow />
        <mesh geometry={gableGeo} position={[0, metresToUnits(1.8), metresToUnits(-0.9)]} scale={[metresToUnits(2.4), metresToUnits(0.9), 1]} material={wallAlt} castShadow />
        <mesh position={[metresToUnits(0.7), metresToUnits(2.15), 0]} rotation={[0, 0, -0.55]} material={roofRed} castShadow>
          <boxGeometry args={[metresToUnits(1.7), metresToUnits(0.08), metresToUnits(2.2)]} />
        </mesh>
        <mesh position={[metresToUnits(-0.7), metresToUnits(2.15), 0]} rotation={[0, 0, 0.55]} material={roofRed} castShadow>
          <boxGeometry args={[metresToUnits(1.7), metresToUnits(0.08), metresToUnits(2.2)]} />
        </mesh>
      </OnSurface>
      <OnSurface
        u={0.72}
        v={townV(0.72, 0.2)}
        y={groundY(params, 0.72, townV(0.72, 0.2), ox, oy)}
        worldSize={params.worldSize}
      >
        {[0, 0.22, 0.44].map((x) => (
          <mesh key={x} position={[metresToUnits(x - 0.22), metresToUnits(0.16), 0]} rotation={[0, 0.4, Math.PI / 2]} material={woodDark} castShadow>
            <cylinderGeometry args={[metresToUnits(0.08), metresToUnits(0.08), metresToUnits(0.7), 6]} />
          </mesh>
        ))}
      </OnSurface>

      <group ref={markBoard}>
        <mesh position={[0, metresToUnits(DIM.markerHeight) * 0.5, 0]} material={woodDark} castShadow>
          <boxGeometry args={[metresToUnits(0.08), metresToUnits(DIM.markerHeight), metresToUnits(0.08)]} />
        </mesh>
        <mesh position={[metresToUnits(0.12), metresToUnits(1.15), 0]} material={waterMark} castShadow>
          <boxGeometry args={[metresToUnits(0.42), metresToUnits(0.28), metresToUnits(0.04)]} />
        </mesh>
        {selected === 'bridge' || (town?.pathFlooded ?? false) ? (
          <FacingLabel position={[metresToUnits(0.7), metresToUnits(1.35), 0]}>
            {modelDepthPhrase(town?.markerDepth ?? 0)}
          </FacingLabel>
        ) : null}
      </group>

      <group ref={folkRef}>
        {PEOPLE.map((person) => (
          <group
            key={person.id}
            userData={{ pid: person.id }}
            onPointerDown={(event) => {
              folkPress.current = { x: event.nativeEvent.clientX, y: event.nativeEvent.clientY, id: person.id }
            }}
            onPointerUp={(event) => {
              const dx = event.nativeEvent.clientX - folkPress.current.x
              const dy = event.nativeEvent.clientY - folkPress.current.y
              if (folkPress.current.id !== person.id || dx * dx + dy * dy > 36) return
              event.stopPropagation()
              setFolkId(person.id)
              const line = String(event.object.parent?.userData.line ?? `${person.name} · ${person.role}`)
              setFolkLine(line)
              onHover?.(line, event.nativeEvent.clientX, event.nativeEvent.clientY)
            }}
            onPointerOver={(event) => {
              event.stopPropagation()
              const line = String(event.object.parent?.userData.line ?? `${person.name} · ${person.role}`)
              onHover?.(line, event.nativeEvent.clientX, event.nativeEvent.clientY)
            }}
            onPointerOut={() => onHover?.(null, 0, 0)}
          >
            <mesh visible={false} position={[0, metresToUnits(0.9), 0]}>
              <sphereGeometry args={[0.16, 6, 6]} />
            </mesh>
            <Villager id={person.id} hat={person.hat} tool={person.tool} />
            {folkId === person.id ? (
              <group position={[0, metresToUnits(2.15), 0]}>
                <FacingLabel>{folkLine || `${person.name} · ${person.role}`}</FacingLabel>
              </group>
            ) : null}
          </group>
        ))}
      </group>

      <group ref={resident} visible={false} scale={VILLAGER_SCALE}>
        <mesh position={[0, 0.09, 0]} material={vest} castShadow>
          <capsuleGeometry args={[0.028, 0.04, 4, 8]} />
        </mesh>
        <mesh position={[0, 0.145, 0.01]} material={skin} castShadow>
          <sphereGeometry args={[0.026, 12, 10]} />
        </mesh>
        <group ref={armL} position={[-0.04, 0.1, 0]}>
          <mesh position={[0, -0.03, 0]} material={skin} castShadow>
            <capsuleGeometry args={[0.01, 0.03, 3, 6]} />
          </mesh>
        </group>
        <group ref={armR} position={[0.04, 0.1, 0]}>
          <mesh position={[0, -0.03, 0]} material={skin} castShadow>
            <capsuleGeometry args={[0.01, 0.03, 3, 6]} />
          </mesh>
        </group>
        <group ref={legL} position={[-0.016, 0.04, 0]}>
          <mesh position={[0, -0.03, 0]} material={pants} castShadow>
            <capsuleGeometry args={[0.012, 0.03, 3, 6]} />
          </mesh>
        </group>
        <group ref={legR} position={[0.016, 0.04, 0]}>
          <mesh position={[0, -0.03, 0]} material={pants} castShadow>
            <capsuleGeometry args={[0.012, 0.03, 3, 6]} />
          </mesh>
        </group>
      </group>

      <OnSurface
        u={GARDEN_LOW.u}
        v={townV(GARDEN_LOW.u, GARDEN_LOW.vOff)}
        y={groundY(params, GARDEN_LOW.u, townV(GARDEN_LOW.u, GARDEN_LOW.vOff), ox, oy) + 0.006}
        worldSize={params.worldSize}
      >
        <mesh rotation={[-Math.PI / 2, 0, 0]} material={soil}>
          <circleGeometry args={[0.05, 10]} />
        </mesh>
      </OnSurface>

      <group ref={floodVis} visible={false}>
        <RoadRibbon points={roads.path} widthM={DIM.pathWidth + 0.3} params={params} ox={ox} oy={oy} material={wetPath} lift={ROAD_LIFT + metresToUnits(0.03)} />
      </group>

      <OnSurface
        u={damU}
        v={damV}
        y={groundY(params, damU, damV, ox, oy) + 0.2}
        worldSize={params.worldSize}
        onClick={(e) => {
          e.stopPropagation()
          onSelect('dam')
        }}
        hoverLabel="Dam"
        onHover={onHover}
      >
        {selected === 'dam' ? (
          <FacingLabel>Dam</FacingLabel>
        ) : null}
        <mesh visible={false}>
          <boxGeometry args={[0.4, 0.3, 0.4]} />
        </mesh>
      </OnSurface>

      <OnSurface
        u={0.36}
        v={valleyAxis(0.36) - 0.08}
        y={groundY(params, 0.36, valleyAxis(0.36) - 0.08, ox, oy) + 0.12}
        worldSize={params.worldSize}
        onClick={(e) => {
          e.stopPropagation()
          onSelect('floodplain')
        }}
        hoverLabel="Meadow"
        onHover={onHover}
      >
        {selected === 'floodplain' ? (
          <FacingLabel>Meadow</FacingLabel>
        ) : null}
        <mesh visible={false}>
          <boxGeometry args={[0.5, 0.2, 0.4]} />
        </mesh>
      </OnSurface>

      <group ref={noteRef} />
      <mesh visible={false} material={wallAlt}>
        <boxGeometry args={[0.01, 0.01, 0.01]} />
      </mesh>
    </group>
  )
}
