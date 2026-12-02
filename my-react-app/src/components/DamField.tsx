import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useRef, type MutableRefObject } from 'react'
import { Color, InstancedMesh, Object3D } from 'three'
import { getHeightField, sampleHeightField, type HeightField } from '../heightField'
import type { NoiseParams } from '../perlin'
import type { ColonyState } from '../simulation/Colony'
import type { DamPiece, DamPieceKind } from '../simulation/Dam'
import { carveRiver, cappedWaterN, defaultHydro } from '../simulation/Hydrology'
import { commitGlobe } from '../globe'
import { STEM_DRAW, bindWorldCull } from '../visual'

/** Temporary instanced wood/mud/stone. Replace later with scanned stick/log/mud GLB pieces. */

const dummy = new Object3D()
const tint = new Color()
const COLORS: Record<DamPieceKind, Color> = {
  branch: new Color('#8b623c'),
  log: new Color('#7a5340'),
  mud: new Color('#6e5a48'),
  stone: new Color('#8a8680'),
  vegetation: new Color('#5c6a46'),
}

const KINDS: DamPieceKind[] = ['branch', 'log', 'mud', 'stone', 'vegetation']
const MAX = 192

function damY(
  field: HeightField,
  params: NoiseParams,
  u: number,
  v: number,
  lift: number,
  hydro = defaultHydro,
) {
  const raw = sampleHeightField(field, u, v)
  const n = carveRiver(raw, u, v, params.seaLevel)
  const land = n * params.height
  const water = cappedWaterN(n, raw, u, v, hydro, params.seaLevel) * params.height
  return Math.max(land, water) + 0.008 + lift * params.height
}

function posePiece(
  piece: DamPiece,
  params: NoiseParams,
  field: HeightField,
  fit: number,
  hydro = defaultHydro,
  segmentCount = 0,
  raised = 1,
  foundation = 1,
) {
  const x = (piece.u - 0.5) * params.worldSize
  const z = (piece.v - 0.5) * params.worldSize
  const y = damY(field, params, piece.u, piece.v, piece.lift, hydro)
  dummy.position.set(x, y, z)
  if (piece.kind === 'branch' || piece.kind === 'log') {
    dummy.rotation.set(Math.PI * 0.5 + piece.pitch, piece.yaw, piece.roll)
  } else {
    dummy.rotation.set(piece.pitch * 0.4, piece.yaw, piece.roll)
  }
  const mid = segmentCount > 0 ? Math.floor(segmentCount / 2) : -1
  const opened = Boolean(hydro.gapOpen) && piece.structural && piece.segmentIndex === mid
  const built = piece.structural ? 0.32 + 0.68 * Math.min(1, foundation * (0.2 + 0.8 * raised)) : 1
  const along = opened ? 0.08 : built
  dummy.scale.set(piece.sx * fit * STEM_DRAW, piece.sy * fit * STEM_DRAW * along, piece.sz * fit * STEM_DRAW)
  commitGlobe(dummy, params.worldSize)
}

export function DamField({
  params,
  offsetRef,
  colonyRef,
}: {
  params: NoiseParams
  offsetRef: MutableRefObject<{ x: number; y: number }>
  colonyRef: MutableRefObject<ColonyState>
}) {
  const refs = useRef<Record<DamPieceKind, InstancedMesh | null>>({
    branch: null,
    log: null,
    mud: null,
    stone: null,
    vegetation: null,
  })
  const finger = useRef('')

  useLayoutEffect(() => {
    for (const kind of KINDS) {
      const mesh = refs.current[kind]
      if (mesh) mesh.count = 0
    }
  }, [])

  useFrame(() => {
    const dam = colonyRef.current.dam
    const gap = colonyRef.current.hydro?.gapOpen ? 1 : 0
    const built = dam?.segments?.map((seg) => `${seg.foundation}${seg.raised}${seg.seal}`).join('') ?? ''
    const key = `${dam?.pieces.length ?? 0}|${(dam?.completion ?? 0).toFixed(3)}|${gap}|${built}`
    if (key === finger.current) return
    finger.current = key
    if (!dam?.pieces?.length) {
      for (const kind of KINDS) {
        const mesh = refs.current[kind]
        if (mesh) {
          mesh.count = 0
          mesh.instanceMatrix.needsUpdate = true
        }
      }
      return
    }
    const field = getHeightField(params, offsetRef.current.x, offsetRef.current.y)
    const fit = params.worldSize / 7.2
    const hydro = colonyRef.current.hydro ?? defaultHydro
    for (const kind of KINDS) {
      const list = dam.pieces.filter((p) => p.kind === kind).slice(0, MAX)
      const mesh = refs.current[kind]
      list.forEach((piece, i) => {
        const seg = dam.segments?.find((item) => item.index === piece.segmentIndex)
        posePiece(
          piece,
          params,
          field,
          fit,
          hydro,
          dam.segments?.length ?? 0,
          seg?.raised ?? 1,
          seg?.foundation ?? 1,
        )
        mesh?.setMatrixAt(i, dummy.matrix)
        if (mesh) {
          tint.copy(COLORS[kind])
          const n = ((piece.yaw * 7.13 + piece.roll * 3.7 + piece.lift * 11) % 1 + 1) % 1
          tint.offsetHSL((n - 0.5) * 0.07, (n - 0.45) * 0.16, (((piece.pitch * 5.4) % 1) + 1) % 1 * 0.26 - 0.1)
          mesh.setColorAt(i, tint)
        }
      })
      if (mesh) {
        mesh.count = list.length
        mesh.instanceMatrix.needsUpdate = true
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
        bindWorldCull(mesh, params.worldSize)
      }
    }
  })

  return (
    <group>
      <instancedMesh
        ref={(node) => {
          refs.current.branch = node
        }}
        args={[undefined, undefined, MAX]}
        castShadow
      >
        <cylinderGeometry args={[0.55, 1.05, 1, 5]} />
        <meshStandardMaterial color={COLORS.branch} roughness={0.92} metalness={0} envMapIntensity={0.14} />
      </instancedMesh>
      <instancedMesh
        ref={(node) => {
          refs.current.log = node
        }}
        args={[undefined, undefined, MAX]}
        castShadow
      >
        <cylinderGeometry args={[0.62, 1.12, 1, 6]} />
        <meshStandardMaterial color={COLORS.log} roughness={0.9} metalness={0} envMapIntensity={0.16} />
      </instancedMesh>
      <instancedMesh
        ref={(node) => {
          refs.current.mud = node
        }}
        args={[undefined, undefined, MAX]}
        receiveShadow
      >
        <sphereGeometry args={[1, 7, 6]} />
        <meshStandardMaterial color={COLORS.mud} roughness={0.86} metalness={0} envMapIntensity={0.12} />
      </instancedMesh>
      <instancedMesh
        ref={(node) => {
          refs.current.stone = node
        }}
        args={[undefined, undefined, MAX]}
        castShadow
      >
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color={COLORS.stone} roughness={0.92} metalness={0.02} envMapIntensity={0.2} />
      </instancedMesh>
      <instancedMesh
        ref={(node) => {
          refs.current.vegetation = node
        }}
        args={[undefined, undefined, MAX]}
      >
        <sphereGeometry args={[1, 6, 5]} />
        <meshStandardMaterial color={COLORS.vegetation} roughness={0.96} metalness={0} />
      </instancedMesh>
    </group>
  )
}
