import { useFrame, useThree } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef, type MutableRefObject } from 'react'
import { Color, InstancedMesh, Object3D, Vector3 } from 'three'
import { CROWN, LIMB, SUPPORT_COUNT, TRUNK, crownWidthMetres, leafMat } from './crownShape'
import { getHeightField, sampleHeightField, type HeightField } from '../heightField'
import type { NoiseParams } from '../perlin'
import { cappedWaterN, carveRiver, defaultHydro } from '../simulation/Hydrology'
import type { ColonyState } from '../simulation/Colony'
import { fallenTrunkVisible, treeMetrics, type TreeResource, type TreeSpecies } from '../simulation/TreeResource'
import { commitGlobe } from '../globe'
import { metresToUnits } from '../simulation/Scale'
import { BRANCH_DRAW, TREE_DRAW, bindWorldCull, crownFade } from '../visual'

/** Temporary instanced stand-ins. Replace later with species GLB trees (willow, aspen, alder, birch, maple, poplar). */

const dummy = new Object3D()
const crownShown = new Map<string, number>()

function shownFade(id: string, target: number) {
  const prev = crownShown.get(id) ?? target
  const next = prev + (target - prev) * 0.16
  crownShown.set(id, Math.abs(next - target) < 0.01 ? target : next)
  return crownShown.get(id) ?? target
}
const tint = new Color()
const trunkColor = new Color('#7a5c48')
const paleBark = new Color('#d4cbb8')
const gnawColor = new Color('#7a5a3c')
const chipColor = new Color('#c4a06a')
const stumpColor = new Color('#5a4434')
const pithColor = new Color('#c8b08a')
const branchColor = new Color('#7a5840')
const stressedCanopy = new Color('#c4b06a')
const deadCanopy = new Color('#8a7a52')
const snagBark = new Color('#9a9488')
const deadBark = new Color('#4a4036')
const fallenDead = new Color('#6a6458')

const springLeaf = new Color('#7cb05a')
const autumnLeaf = new Color('#c47838')
const winterLeaf = new Color('#c8c2b0')

const canopyTint: Record<Exclude<TreeSpecies, 'other'>, string> = {
  willow: '#6e8c3c',
  aspen: '#789846',
  poplar: '#62843a',
  alder: '#5c7a36',
  birch: '#7a9848',
  maple: '#64843a',
}

type Habit = 'broad' | 'riparian' | 'slender'

function habitOf(kind: Exclude<TreeSpecies, 'other'>): Habit {
  if (kind === 'maple' || kind === 'alder') return 'broad'
  if (kind === 'poplar' || kind === 'birch') return 'slender'
  return 'riparian'
}

const KINDS: Exclude<TreeSpecies, 'other'>[] = ['willow', 'aspen', 'poplar', 'alder', 'birch', 'maple']
const STANDING_MAX = 140
const FALL_MAX = 64
const STUB_MAX = 220
const CHIP_MAX = 140
const camPos = new Vector3()

function hash01(id: string, salt: number) {
  let h = (2166136261 ^ salt) >>> 0
  for (let i = 0; i < id.length; i += 1) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return (h >>> 0) / 4294967296
}

const branchDir = new Vector3()
const yAxis = new Vector3(0, 1, 0)

function finishMesh(mesh: InstancedMesh | null, n: number, worldSize: number, colors = false) {
  if (!mesh) return
  mesh.count = n
  mesh.instanceMatrix.needsUpdate = true
  if (colors && mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  bindWorldCull(mesh, worldSize)
}

function groundY(field: HeightField, params: NoiseParams, u: number, v: number) {
  return carveRiver(sampleHeightField(field, u, v), u, v, params.seaLevel) * params.height
}

function branchY(field: HeightField, params: NoiseParams, u: number, v: number, hydro = defaultHydro) {
  const raw = sampleHeightField(field, u, v)
  const n = carveRiver(raw, u, v, params.seaLevel)
  const water = cappedWaterN(n, raw, u, v, hydro, params.seaLevel)
  return Math.max(raw, water) * params.height
}

function fallEase(t: number) {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (1.15 - 0.15 * x)
}

function barkColor(tree: TreeResource, kind: TreeSpecies, out: Color) {
  if (tree.ecoState === 'snag') {
    out.copy(snagBark)
    return
  }
  if (tree.ecoState === 'dead' || tree.ecoState === 'fallen_dead') {
    out.copy(deadBark)
    return
  }
  out.copy(kind === 'birch' || kind === 'aspen' ? paleBark : trunkColor)
  const shade = (hash01(tree.id, 19) - 0.5) * 0.14
  out.offsetHSL((hash01(tree.id, 23) - 0.5) * 0.04, 0, shade)
}

function leafColor(
  tree: TreeResource,
  kind: Exclude<TreeSpecies, 'other'>,
  out: Color,
  green = 0.5,
  warmth = 0,
  winter = 0,
) {
  out.set(canopyTint[kind])
  if (tree.ecoState === 'stressed') out.lerp(stressedCanopy, Math.min(1, (tree.floodStress ?? 0) * 1.15))
  else if (tree.ecoState === 'dead' || tree.ecoState === 'fallen_dead') {
    out.copy(deadCanopy)
    return
  }
  out.lerp(springLeaf, Math.min(0.45, green * 0.4))
  out.lerp(autumnLeaf, Math.min(0.22, warmth * 0.28))
  out.lerp(winterLeaf, Math.min(0.55, winter * 0.7))
}

function poseBase(tree: TreeResource, field: HeightField, params: NoiseParams) {
  const x = (tree.position.u - 0.5) * params.worldSize
  const z = (tree.position.v - 0.5) * params.worldSize
  const y = groundY(field, params, tree.position.u, tree.position.v)
  dummy.position.set(x, y, z)
  dummy.rotation.set(0, tree.fallHeading, 0)
  dummy.rotateX(fallEase(tree.fallProgress) * Math.PI * 0.5)
  dummy.rotateY(tree.yaw - tree.fallHeading)
  dummy.scale.set(1, 1, 1)
}

export function ForestField({
  params,
  offsetRef,
  colonyRef,
}: {
  params: NoiseParams
  offsetRef: MutableRefObject<{ x: number; y: number }>
  colonyRef: MutableRefObject<ColonyState>
}) {
  const trunkRefs = useRef<Record<string, InstancedMesh | null>>({})
  const canopyRefs = useRef<Record<string, InstancedMesh | null>>({})
  const limbRefs = useRef<Record<string, InstancedMesh | null>>({})
  const stumpRef = useRef<InstancedMesh>(null)
  const pithRef = useRef<InstancedMesh>(null)
  const boleRef = useRef<InstancedMesh>(null)
  const stubRef = useRef<InstancedMesh>(null)
  const gnawRef = useRef<InstancedMesh>(null)
  const deepRef = useRef<InstancedMesh>(null)
  const chipRef = useRef<InstancedMesh>(null)
  const branchRef = useRef<InstancedMesh>(null)
  const species = useMemo(() => KINDS, [])
  const { camera } = useThree()
  const tick = useRef(0)
  const finger = useRef('')

  useLayoutEffect(() => {
    for (const kind of species) {
      const trunks = trunkRefs.current[kind]
      const limbs = limbRefs.current[kind]
      const fall = canopyRefs.current[`${kind}-fall`]
      if (trunks) trunks.count = 0
      if (limbs) limbs.count = 0
      if (fall) fall.count = 0
      for (let variant = 0; variant < 3; variant += 1) {
        const canopy = canopyRefs.current[`${kind}-${variant}`]
        if (canopy) canopy.count = 0
      }
    }
    if (stumpRef.current) stumpRef.current.count = 0
    if (pithRef.current) pithRef.current.count = 0
    if (boleRef.current) boleRef.current.count = 0
    if (stubRef.current) stubRef.current.count = 0
    if (gnawRef.current) gnawRef.current.count = 0
    if (deepRef.current) deepRef.current.count = 0
    if (chipRef.current) chipRef.current.count = 0
    if (branchRef.current) branchRef.current.count = 0
  }, [species])

  useFrame(() => {
    const field = getHeightField(params, offsetRef.current.x, offsetRef.current.y)
    const forest = colonyRef.current.forest
    if (!forest) return
    const season = colonyRef.current.season
    const green = season?.green ?? 0.5
    const warmth = season?.warmth ?? 0
    const winter = season?.winter ?? 0
    const veg = 0.55 + 0.45 * (season?.vegetation ?? 1)
    const fit = params.worldSize / 7.2
    const cut = 0.07 * fit
    camera.getWorldPosition(camPos)
    tick.current += 1
    let chewSum = 0
    let fallSum = 0
    let pickSum = 0
    let falling = false
    for (const tree of forest.trees) {
      chewSum += tree.chewProgress
      fallSum += tree.fallProgress
      pickSum += tree.pickedBranchIds?.length ?? 0
      if (tree.fallProgress > 0.01 && tree.fallProgress < 0.99) falling = true
    }
    const present = camera.userData.presentFade === true
    const camKey = present ? `${Math.round(camPos.x * 3)}|${Math.round(camPos.z * 3)}` : '0'
    const key = `${forest.trees.length}|${forest.branches.length}|${green.toFixed(2)}|${winter.toFixed(2)}|${veg.toFixed(2)}|${Math.round(chewSum * 16)}|${Math.round(fallSum * 40)}|${pickSum}|${camKey}`
    if (!falling && key === finger.current && tick.current % (present ? 2 : 8) !== 0) return
    finger.current = key

    const standing: Record<string, TreeResource[]> = {
      willow: [],
      aspen: [],
      poplar: [],
      alder: [],
      birch: [],
      maple: [],
    }
    const down: TreeResource[] = []
    for (const tree of forest.trees) {
      if (tree.source !== 'riparian') continue
      if (tree.fallProgress > 0.01) {
        if (down.length < FALL_MAX) down.push(tree)
        continue
      }
      const bucket = standing[tree.species]
      if (bucket && bucket.length < STANDING_MAX) bucket.push(tree)
    }

    for (const kind of species) {
      const list = standing[kind] ?? []
      const trunks = trunkRefs.current[kind]
      const habit = habitOf(kind)
      const assetList = CROWN[habit]
      const placed = [0, 0, 0]
      list.forEach((tree, i) => {
        const { height } = treeMetrics(tree.species, tree.scale, params.worldSize)
        const hMul = 0.96 + hash01(tree.id, 3) * 0.08
        const visH = height * TREE_DRAW * hMul
        const x = (tree.position.u - 0.5) * params.worldSize
        const z = (tree.position.v - 0.5) * params.worldSize
        const y = groundY(field, params, tree.position.u, tree.position.v)
        const trunkM = habit === 'slender' ? 0.34 : habit === 'riparian' ? 0.46 : 0.52
        const radius = (metresToUnits(trunkM) / 1.15) * (0.94 + hash01(tree.id, 4) * 0.1)
        const gnawed = tree.chewProgress > 0.18
        const variant = Math.floor(hash01(tree.id, 8) * 3) % 3
        const asset = assetList[variant]
        const leaf = (tree.ecoState === 'snag' ? 0.03 : 0.28 + 0.72 * (tree.canopy ?? 1)) * veg
        const size = (metresToUnits(crownWidthMetres(habit)) / (asset.radius * 2)) * tree.scale * fit * leaf
        const crownBottom = y + visH - size * (asset.yMax - asset.yMin) * (habit === 'slender' ? 0.7 : 0.58)
        const boleTop = gnawed ? y + Math.max(0.08, visH - cut) : Math.max(y + metresToUnits(1.5), crownBottom + metresToUnits(0.2))
        const boleH = gnawed ? Math.max(0.08, visH - cut) : boleTop - y
        const lean = habit === 'riparian' ? 0.05 : 0.03
        dummy.position.set(x, y + (gnawed ? cut : 0) + boleH * 0.5, z)
        dummy.quaternion.identity()
        dummy.rotation.set(
          (hash01(tree.id, 1) - 0.5) * lean,
          tree.yaw,
          (hash01(tree.id, 2) - 0.5) * lean,
        )
        const rx = radius * (0.86 + hash01(tree.id, 5) * 0.28)
        const rz = radius * (0.74 + hash01(tree.id, 6) * 0.4)
        dummy.scale.set(rx, boleH, rz)
        commitGlobe(dummy, params.worldSize)
        if (trunks) {
          trunks.setMatrixAt(i, dummy.matrix)
          barkColor(tree, kind, tint)
          trunks.setColorAt(i, tint)
        }
        const crownY = crownBottom - asset.yMin * size
        const look = camera.userData.presentLook as Vector3 | undefined
        const fadeTarget = camera.userData.presentFade === true && look ? crownFade(camPos, look, x, crownY, z) : 1
        const fade = shownFade(tree.id, fadeTarget)
        const s = size * (0.96 + hash01(tree.id, 9) * 0.08) * fade
        dummy.position.set(x, crownBottom - asset.yMin * s, z)
        dummy.rotation.set(0, tree.yaw + (hash01(tree.id, 6) - 0.5) * 0.4, 0)
        dummy.scale.set(s, s, s)
        commitGlobe(dummy, params.worldSize)
        const canopy = canopyRefs.current[`${kind}-${variant}`]
        if (canopy) {
          canopy.setMatrixAt(placed[variant], dummy.matrix)
          leafColor(tree, kind, tint, green, warmth, winter)
          canopy.setColorAt(placed[variant], tint)
          placed[variant] += 1
        }
      })
      const limbs = limbRefs.current[kind]
      list.forEach((tree, i) => {
        const { height } = treeMetrics(tree.species, tree.scale, params.worldSize)
        const visH = height * TREE_DRAW * (0.96 + hash01(tree.id, 3) * 0.08)
        const x = (tree.position.u - 0.5) * params.worldSize
        const z = (tree.position.v - 0.5) * params.worldSize
        const y = groundY(field, params, tree.position.u, tree.position.v)
        const variant = Math.floor(hash01(tree.id, 8) * 3) % 3
        const asset = assetList[variant]
        const leaf = (tree.ecoState === 'snag' ? 0.03 : 0.28 + 0.72 * (tree.canopy ?? 1)) * veg
        const fade = crownShown.get(tree.id) ?? 1
        const s = (metresToUnits(crownWidthMetres(habit)) / (asset.radius * 2)) * tree.scale * fit * leaf * fade
        const crownBottom = y + visH - s * (asset.yMax - asset.yMin) * (habit === 'slender' ? 0.7 : 0.58)
        for (let arm = 0; arm < asset.supports.length; arm += 1) {
          const support = asset.supports[arm]
          const twig = Boolean(support.twig)
          const br = metresToUnits(habit === 'slender' ? 0.08 : twig ? 0.09 : 0.16)
          const yaw = tree.yaw + support.yaw
          const baseY = crownBottom - metresToUnits(twig ? 0.12 : 0.28)
          const reach = s * asset.radius * support.along
          const tipY = crownBottom + s * (asset.yMax - asset.yMin) * support.lift
          branchDir.set(Math.sin(yaw) * reach, tipY - baseY, Math.cos(yaw) * reach)
          const len = Math.max(0.02, branchDir.length())
          dummy.position.set(x + branchDir.x * 0.5, baseY + branchDir.y * 0.5, z + branchDir.z * 0.5)
          branchDir.multiplyScalar(1 / len)
          dummy.quaternion.setFromUnitVectors(yAxis, branchDir)
          dummy.scale.set(br * (twig ? 0.72 : 1), len, br * (twig ? 0.72 : 1))
          commitGlobe(dummy, params.worldSize)
          limbs?.setMatrixAt(i * SUPPORT_COUNT + arm, dummy.matrix)
          if (limbs) {
            barkColor(tree, kind, tint)
            limbs.setColorAt(i * SUPPORT_COUNT + arm, tint)
          }
        }
      })
      finishMesh(trunks, list.length, params.worldSize, true)
      for (let variant = 0; variant < 3; variant += 1) {
        finishMesh(canopyRefs.current[`${kind}-${variant}`], placed[variant], params.worldSize, true)
      }
      finishMesh(limbs, list.length * SUPPORT_COUNT, params.worldSize, true)
    }

    const logs = down.filter((tree) => tree.fallProgress < 0.98 || fallenTrunkVisible(tree))
    logs.forEach((tree, i) => {
      const { height, trunkDiameter } = treeMetrics(tree.species, tree.scale, params.worldSize)
      const visH = height * TREE_DRAW * (0.88 + hash01(tree.id, 3) * 0.24)
      const landed = tree.fallProgress >= 0.98
      const h = hash01(tree.id, 3)
      const h2 = hash01(tree.id, 7)
      const h3 = hash01(tree.id, 11)
      const h4 = hash01(tree.id, 13)
      const fullLen = Math.max(0.08, visH - cut)
      const len = landed ? fullLen * (0.7 + h * 0.26) : fullLen
      const rStand = trunkDiameter * 0.48 * TREE_DRAW * 0.78
      const rX = landed ? trunkDiameter * TREE_DRAW * (0.78 + h2 * 0.42) : rStand
      const rZ = landed ? trunkDiameter * TREE_DRAW * (0.58 + h3 * 0.34) : rStand
      poseBase(tree, field, params)
      if (landed) {
        dummy.rotateZ((h4 - 0.5) * 0.2)
        dummy.rotateY((h - 0.5) * 0.22)
        const reach = len * 0.82
        const u1 = Math.min(0.98, Math.max(0.02, tree.position.u + Math.sin(tree.fallHeading) * (reach / params.worldSize)))
        const v1 = Math.min(0.98, Math.max(0.02, tree.position.v + Math.cos(tree.fallHeading) * (reach / params.worldSize)))
        const y0 = groundY(field, params, tree.position.u, tree.position.v)
        const y1 = groundY(field, params, u1, v1)
        dummy.rotateX(Math.atan2(y1 - y0, Math.max(0.08, reach)) * 0.9)
      }
      dummy.translateY(cut + len * 0.5)
      dummy.scale.set(rX, len, rZ)
      commitGlobe(dummy, params.worldSize)
      if (landed) dummy.position.y += Math.max(rX, rZ) * 0.78
      commitGlobe(dummy, params.worldSize)
      if (boleRef.current) {
        boleRef.current.setMatrixAt(i, dummy.matrix)
        barkColor(tree, tree.species, tint)
        if (tree.ecoState === 'fallen_dead') tint.lerp(fallenDead, 0.55)
        boleRef.current.setColorAt(i, tint)
      }
    })
    finishMesh(boleRef.current, logs.length, params.worldSize, true)

    let stubCount = 0
    for (const tree of logs) {
      if (tree.fallProgress < 0.98 || stubCount >= STUB_MAX) continue
      const { height, trunkDiameter } = treeMetrics(tree.species, tree.scale, params.worldSize)
      const visH = height * TREE_DRAW
      const h = hash01(tree.id, 3)
      const fullLen = Math.max(0.08, visH - cut)
      const len = fullLen * (0.7 + h * 0.26)
      const rX = trunkDiameter * TREE_DRAW * (0.78 + hash01(tree.id, 7) * 0.42)
      const nStubs = 2 + Math.floor(hash01(tree.id, 17) * 3)
      for (let k = 0; k < nStubs && stubCount < STUB_MAX; k += 1) {
        const along = 0.18 + hash01(tree.id, 21 + k) * 0.58
        poseBase(tree, field, params)
        dummy.rotateZ((hash01(tree.id, 13) - 0.5) * 0.2)
        dummy.rotateY((h - 0.5) * 0.22)
        dummy.translateY(cut + len * along)
        dummy.rotateZ(0.65 + hash01(tree.id, 31 + k) * 1.15)
        dummy.rotateY(k * 1.7 + hash01(tree.id, 41 + k) * 1.4)
        const stubLen = visH * (0.055 + hash01(tree.id, 51 + k) * 0.08)
        const stubR = rX * (0.2 + hash01(tree.id, 61 + k) * 0.18)
        dummy.scale.set(stubR, stubLen, stubR * (0.62 + hash01(tree.id, 71 + k) * 0.22))
        commitGlobe(dummy, params.worldSize)
        dummy.position.y += rX * 0.55
        commitGlobe(dummy, params.worldSize)
        stubRef.current?.setMatrixAt(stubCount, dummy.matrix)
        if (stubRef.current) {
          tint.copy(tree.ecoState === 'fallen_dead' ? fallenDead : trunkColor)
          stubRef.current.setColorAt(stubCount, tint)
        }
        stubCount += 1
      }
    }
    finishMesh(stubRef.current, stubCount, params.worldSize, true)

    for (const kind of species) {
      const subset = down.filter((t) => t.species === kind && t.fallProgress < 0.98)
      const canopies = canopyRefs.current[`${kind}-fall`]
      const habit = habitOf(kind)
      const asset = CROWN[habit][0]
      subset.forEach((tree, i) => {
        const { height } = treeMetrics(tree.species, tree.scale, params.worldSize)
        poseBase(tree, field, params)
        dummy.translateY(height * TREE_DRAW * 0.72)
        const drop = tree.fallProgress > 0.72 ? Math.max(0, 1 - (tree.fallProgress - 0.72) / 0.26) : 1
        const leaf =
          (tree.ecoState === 'fallen_dead' ? 0.38 : 0.28 + 0.72 * (tree.canopy ?? 1)) * veg * drop
        const s = (metresToUnits(crownWidthMetres(habit)) / (asset.radius * 2)) * tree.scale * fit * leaf
        dummy.scale.set(s, s, s)
        commitGlobe(dummy, params.worldSize)
        if (canopies) {
          canopies.setMatrixAt(i, dummy.matrix)
          leafColor(tree, kind, tint, green, warmth, winter)
          canopies.setColorAt(i, tint)
        }
      })
      finishMesh(canopies, subset.length, params.worldSize, true)
    }

    const stumps = forest.trees.filter(
      (t) => t.source === 'riparian' && (t.chewProgress > 0.18 || t.fallProgress > 0),
    )
    let pithCount = 0
    stumps.forEach((tree, i) => {
      const { trunkDiameter } = treeMetrics(tree.species, tree.scale, params.worldSize)
      const x = (tree.position.u - 0.5) * params.worldSize
      const z = (tree.position.v - 0.5) * params.worldSize
      const y = groundY(field, params, tree.position.u, tree.position.v)
      const r = trunkDiameter * 0.52 * TREE_DRAW * 0.78
      dummy.position.set(x, y + cut * 0.5, z)
      dummy.rotation.set(0, tree.yaw, 0)
      dummy.scale.set(r, cut, r)
      commitGlobe(dummy, params.worldSize)
      stumpRef.current?.setMatrixAt(i, dummy.matrix)
      dummy.position.set(x, y + cut + 0.004, z)
      dummy.scale.set(r * 0.92, 0.01, r * 0.92)
      commitGlobe(dummy, params.worldSize)
      pithRef.current?.setMatrixAt(pithCount, dummy.matrix)
      pithRef.current?.setColorAt(pithCount, pithColor)
      pithCount += 1
    })
    for (const tree of logs) {
      if (tree.fallProgress < 0.98 || pithCount >= 180) continue
      const { trunkDiameter } = treeMetrics(tree.species, tree.scale, params.worldSize)
      const rX = trunkDiameter * TREE_DRAW * (0.78 + hash01(tree.id, 7) * 0.42)
      const rZ = trunkDiameter * TREE_DRAW * (0.58 + hash01(tree.id, 11) * 0.34)
      poseBase(tree, field, params)
      dummy.rotateZ((hash01(tree.id, 13) - 0.5) * 0.2)
      dummy.rotateY((hash01(tree.id, 3) - 0.5) * 0.22)
      dummy.translateY(cut + 0.008)
      dummy.scale.set(rX * 0.9, 0.016, rZ * 0.9)
      commitGlobe(dummy, params.worldSize)
      dummy.position.y += Math.max(rX, rZ) * 0.78
      commitGlobe(dummy, params.worldSize)
      pithRef.current?.setMatrixAt(pithCount, dummy.matrix)
      pithRef.current?.setColorAt(pithCount, pithColor)
      pithCount += 1
    }
    finishMesh(stumpRef.current, stumps.length, params.worldSize)
    finishMesh(pithRef.current, pithCount, params.worldSize, true)

    const gnawed = forest.trees.filter(
      (t) => t.source === 'riparian' && t.fallProgress < 0.02 && t.chewProgress >= 0.2,
    )
    gnawed.forEach((tree, i) => {
      const { trunkDiameter } = treeMetrics(tree.species, tree.scale, params.worldSize)
      const x = (tree.position.u - 0.5) * params.worldSize
      const z = (tree.position.v - 0.5) * params.worldSize
      const y = groundY(field, params, tree.position.u, tree.position.v)
      const pinch = tree.chewProgress < 0.55 ? 0.82 : 0.48
      dummy.position.set(x, y + cut, z)
      dummy.rotation.set(0, tree.yaw, 0)
      dummy.scale.set(
        trunkDiameter * pinch * TREE_DRAW * 0.78,
        cut * 0.55,
        trunkDiameter * 1.05 * TREE_DRAW * 0.78,
      )
      commitGlobe(dummy, params.worldSize)
      gnawRef.current?.setMatrixAt(i, dummy.matrix)
    })
    finishMesh(gnawRef.current, gnawed.length, params.worldSize)

    const deep = gnawed.filter((t) => t.chewProgress >= 0.55)
    deep.forEach((tree, i) => {
      const { trunkDiameter } = treeMetrics(tree.species, tree.scale, params.worldSize)
      const x = (tree.position.u - 0.5) * params.worldSize
      const z = (tree.position.v - 0.5) * params.worldSize
      const y = groundY(field, params, tree.position.u, tree.position.v)
      dummy.position.set(x, y + cut * 0.85, z)
      dummy.rotation.set(0, tree.yaw, 0)
      dummy.scale.set(
        trunkDiameter * 1.15 * TREE_DRAW * 0.78,
        cut * 0.7,
        trunkDiameter * 0.38 * TREE_DRAW * 0.78,
      )
      commitGlobe(dummy, params.worldSize)
      deepRef.current?.setMatrixAt(i, dummy.matrix)
    })
    finishMesh(deepRef.current, deep.length, params.worldSize)

    let chipCount = 0
    for (const tree of forest.trees) {
      if (tree.source !== 'riparian' || tree.chewProgress < 0.12) continue
      const x = (tree.position.u - 0.5) * params.worldSize
      const z = (tree.position.v - 0.5) * params.worldSize
      if (Math.hypot(camPos.x - x, camPos.z - z) > 3.6) continue
      const n = Math.min(8, 2 + Math.floor(tree.chewProgress * 6))
      const y = groundY(field, params, tree.position.u, tree.position.v)
      for (let k = 0; k < n && chipCount < CHIP_MAX; k += 1) {
        const a = tree.yaw + k * 1.2 + tree.chewProgress
        const r = 0.03 + (k % 3) * 0.012
        dummy.position.set(x + Math.sin(a) * r, y + 0.008 * fit, z + Math.cos(a) * r)
        dummy.rotation.set(0.4, a, 0.2)
        dummy.scale.set(0.01 * fit * (0.7 + (k % 3) * 0.18), 0.004 * fit, 0.018 * fit * BRANCH_DRAW)
        commitGlobe(dummy, params.worldSize)
        chipRef.current?.setMatrixAt(chipCount, dummy.matrix)
        chipCount += 1
      }
    }
    finishMesh(chipRef.current, chipCount, params.worldSize)

    const loose = forest.branches.filter((br) => !br.carriedBy && !br.inDam && !br.inLodge)
    loose.forEach((br, i) => {
      const x = (br.u - 0.5) * params.worldSize
      const z = (br.v - 0.5) * params.worldSize
      const y = branchY(field, params, br.u, br.v, colonyRef.current.hydro ?? defaultHydro)
      const lift = br.stored ? 0.016 * fit + (i % 4) * 0.006 * fit : 0.01 * fit
      dummy.position.set(x, y + lift, z)
      dummy.rotation.set(Math.PI * 0.5 + (i % 5) * 0.04, br.yaw, br.stored ? 0.18 : 0.06 + (i % 3) * 0.03)
      const stickM = br.length > 2 ? 0.65 : br.length
      const stickD = br.diameter ?? 0.09
      dummy.scale.set(
        (metresToUnits(stickD) / 1.8) * fit,
        metresToUnits(stickM) * fit * BRANCH_DRAW,
        (metresToUnits(stickD) / 1.8) * 0.86 * fit,
      )
      commitGlobe(dummy, params.worldSize)
      branchRef.current?.setMatrixAt(i, dummy.matrix)
      tint.copy(branchColor)
      tint.offsetHSL((hash01(br.id, 1) - 0.5) * 0.06, 0, (hash01(br.id, 2) - 0.5) * 0.18)
      branchRef.current?.setColorAt(i, tint)
    })
    finishMesh(branchRef.current, loose.length, params.worldSize, true)
  })

  return (
    <group>
      {species.map((kind) => (
        <group key={kind}>
          <instancedMesh
            ref={(node) => {
              trunkRefs.current[kind] = node
            }}
            args={[TRUNK[habitOf(kind)], undefined, STANDING_MAX]}
            raycast={() => {}}
            castShadow
          >
            <meshLambertMaterial color={kind === 'birch' || kind === 'aspen' ? paleBark : trunkColor} />
          </instancedMesh>
          {[0, 1, 2].map((variant) => (
            <instancedMesh
              key={variant}
              ref={(node) => {
                canopyRefs.current[`${kind}-${variant}`] = node
              }}
              args={[CROWN[habitOf(kind)][variant].geo, undefined, STANDING_MAX]}
              material={leafMat}
              raycast={() => {}}
              castShadow
            />
          ))}
          <instancedMesh
            ref={(node) => {
              limbRefs.current[kind] = node
            }}
            args={[LIMB, undefined, STANDING_MAX * SUPPORT_COUNT]}
            raycast={() => {}}
            castShadow
          >
            <meshLambertMaterial color={trunkColor} />
          </instancedMesh>
          <instancedMesh
            ref={(node) => {
              canopyRefs.current[`${kind}-fall`] = node
            }}
            args={[CROWN[habitOf(kind)][0].geo, undefined, FALL_MAX]}
            material={leafMat}
            raycast={() => {}}
          />
        </group>
      ))}
      <instancedMesh ref={stumpRef} args={[undefined, undefined, 120]} raycast={() => {}}>
        <cylinderGeometry args={[0.92, 1.12, 1, 6]} />
        <meshStandardMaterial color={stumpColor} roughness={0.96} metalness={0} />
      </instancedMesh>
      <instancedMesh ref={pithRef} args={[undefined, undefined, 180]} raycast={() => {}}>
        <cylinderGeometry args={[1, 1, 1, 8]} />
        <meshStandardMaterial color={pithColor} roughness={0.88} metalness={0} />
      </instancedMesh>
      <instancedMesh ref={boleRef} args={[undefined, undefined, 120]} raycast={() => {}} castShadow>
        <cylinderGeometry args={[0.52, 1.22, 1, 5]} />
        <meshStandardMaterial color={trunkColor} roughness={0.94} metalness={0} />
      </instancedMesh>
      <instancedMesh ref={stubRef} args={[undefined, undefined, STUB_MAX]} raycast={() => {}} castShadow>
        <cylinderGeometry args={[0.72, 1.12, 1, 5]} />
        <meshStandardMaterial color={trunkColor} roughness={0.94} metalness={0} />
      </instancedMesh>
      <instancedMesh ref={gnawRef} args={[undefined, undefined, 80]} raycast={() => {}}>
        <cylinderGeometry args={[1, 1, 1, 8]} />
        <meshStandardMaterial color={gnawColor} roughness={0.86} />
      </instancedMesh>
      <instancedMesh ref={deepRef} args={[undefined, undefined, 80]} raycast={() => {}}>
        <coneGeometry args={[1, 1, 6]} />
        <meshStandardMaterial color="#3d2c1c" roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={chipRef} args={[undefined, undefined, CHIP_MAX]} raycast={() => {}}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={chipColor} roughness={0.9} metalness={0} />
      </instancedMesh>
      <instancedMesh ref={branchRef} args={[undefined, undefined, 240]} raycast={() => {}}>
        <cylinderGeometry args={[0.72, 1.08, 1, 5]} />
        <meshStandardMaterial color={branchColor} roughness={0.92} metalness={0} />
      </instancedMesh>
    </group>
  )
}
