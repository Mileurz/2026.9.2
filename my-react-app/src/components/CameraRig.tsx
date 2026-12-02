import { OrbitControls } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useRef, type MutableRefObject } from 'react'
import { MathUtils, PerspectiveCamera, Vector3 } from 'three'
import { getHeightField, sampleHeightField } from '../heightField'
import type { NoiseParams } from '../perlin'
import type { ColonyState } from '../simulation/Colony'
import { carveRiver, riverCenter, riverDownstreamSign } from '../simulation/Hydrology'
import { HOUSES, PLOTS, townV, valleyAxis } from '../simulation/Valley'

export type CameraMode = 'free' | 'follow' | 'colony' | 'dam' | 'ecology' | 'compare' | 'town'

export type CameraLook = {
  id: string
  u: number
  v: number
  distance: number
  elevation: number
  azimuth: number
  fov?: number
  drift?: boolean
}

const wantTarget = new Vector3()
const wantPos = new Vector3()

function damp(dt: number, rate: number) {
  return 1 - Math.exp(-rate * Math.max(0, dt))
}

function clamp(n: number, a: number, b: number) {
  return Math.min(b, Math.max(a, n))
}

function uvY(
  params: NoiseParams,
  field: ReturnType<typeof getHeightField>,
  u: number,
  v: number,
) {
  const n = carveRiver(sampleHeightField(field, u, v), u, v, params.seaLevel)
  return n * params.height
}

function world(params: NoiseParams, u: number, v: number, y: number, out: Vector3) {
  return out.set((u - 0.5) * params.worldSize, y, (v - 0.5) * params.worldSize)
}

function placeShot(
  target: Vector3,
  distance: number,
  azimuth: number,
  elevation: number,
  out: Vector3,
  minLift: number,
  close = false,
) {
  const el = close ? elevation : clamp(elevation, 0.28, 1.22)
  const d = close ? distance : Math.max(2.2, distance)
  out.set(
    target.x + Math.sin(azimuth) * Math.cos(el) * d,
    target.y + Math.sin(el) * d,
    target.z + Math.cos(azimuth) * Math.cos(el) * d,
  )
  if (out.y < target.y + minLift) out.y = target.y + minLift
  return out
}

function frameHud(cam: PerspectiveCamera, width: number, height: number, on: boolean, rightWeight = 0, card = 0) {
  if (!on || width < 8 || height < 8 || (rightWeight <= 0 && card <= 0)) {
    cam.clearViewOffset()
    return
  }
  const left = Math.min(320, width * 0.36) * Math.max(0, rightWeight)
  const cardShift = Math.min(160, width * 0.14) * card
  const bottom = Math.min(64, height * 0.1)
  cam.setViewOffset(width, height, -left + cardShift, bottom * 0.2, width, height)
}

function crownBlocks(
  colony: ColonyState | null | undefined,
  camU: number,
  camV: number,
  bu: number,
  bv: number,
) {
  const trees = colony?.forest?.trees
  if (!trees) return false
  const dx = camU - bu
  const dz = camV - bv
  const len2 = dx * dx + dz * dz
  if (len2 < 0.0004) return false
  for (const tree of trees) {
    if (
      tree.currentState === 'FALLEN' ||
      tree.currentState === 'HARVESTED' ||
      tree.currentState === 'STUMP' ||
      tree.currentState === 'FALLING' ||
      tree.ecoState === 'fallen_dead' ||
      tree.fallProgress > 0.2
    ) {
      continue
    }
    const tu = tree.position.u
    const tv = tree.position.v
    const t = ((tu - bu) * dx + (tv - bv) * dz) / len2
    if (t < 0.2 || t > 0.9) continue
    const px = bu + dx * t
    const pz = bv + dz * t
    if (Math.hypot(tu - px, tv - pz) < 0.04) return true
  }
  return false
}

type Orbit = {
  target: Vector3
  update: () => void
  enableRotate: boolean
  enablePan: boolean
  enableZoom: boolean
  enableDamping: boolean
  dampingFactor: number
  minDistance: number
}

export function CameraRig({
  mode,
  params,
  offsetRef,
  colonyRef,
  followPos,
  selectedId,
  allowOrbit = false,
  hudShift = 0,
  bench = false,
  frameKey = 0,
  look = null,
  reduceMotion = false,
}: {
  mode: CameraMode
  params: NoiseParams
  offsetRef: MutableRefObject<{ x: number; y: number }>
  colonyRef?: MutableRefObject<ColonyState>
  followPos: MutableRefObject<Vector3>
  selectedId: string | null
  allowOrbit?: boolean
  hudShift?: number
  bench?: boolean
  frameKey?: number
  look?: CameraLook | null
  reduceMotion?: boolean
}) {
  const { camera, size: view } = useThree()
  const controlsRef = useRef<Orbit>(null)
  const azSmooth = useRef(0.42)
  const seededOrbit = useRef(false)
  const lookBroke = useRef(false)
  const framed = useRef('')
  const worldSize = params.worldSize

  useFrame((_, dt) => {
    const controls = controlsRef.current
    if (!controls) return
    const shot = typeof location !== 'undefined' ? location.hash.replace('#', '') : ''
    const frameId = `${mode}:${frameKey}:${shot}:${look?.id ?? ''}`
    if (framed.current !== frameId) {
      seededOrbit.current = false
      lookBroke.current = false
      framed.current = frameId
    }
    const cam = camera as PerspectiveCamera
    const colony = colonyRef?.current
    const field = getHeightField(params, offsetRef.current.x, offsetRef.current.y)
    const ground = (u: number, v: number) => uvY(params, field, u, v)
    const drivingLook = Boolean(look) && !lookBroke.current
    const released = allowOrbit && seededOrbit.current && !drivingLook
    const free = mode === 'free' || released
    controls.enableDamping = true
    controls.dampingFactor = free ? 0.048 : 0.07
    controls.enableRotate = Boolean(allowOrbit) || mode === 'free'
    controls.enablePan = Boolean(allowOrbit) || mode === 'free'
    controls.enableZoom = free || mode === 'colony' || mode === 'ecology' || mode === 'compare' || mode === 'dam' || mode === 'town' || drivingLook
    const assessment =
      shot.startsWith('crown-') ||
      shot === 'cottage' ||
      shot === 'tree' ||
      shot === 'trees' ||
      shot === 'shrub' ||
      shot === 'bank' ||
      shot === 'beaver' ||
      shot === 'falls' ||
      shot === 'fields'
    controls.minDistance = assessment ? 0.28 : mode === 'follow' || free ? 1.15 : 2.2

    if (released && !assessment) {
      cam.userData.presentFade = false
      frameHud(cam, view.width, view.height, hudShift > 0, hudShift)
      cam.updateProjectionMatrix()
      controls.update()
      return
    }

    if (mode === 'free' && !allowOrbit && !bench) {
      cam.userData.presentFade = false
      frameHud(cam, view.width, view.height, false)
      cam.updateProjectionMatrix()
      controls.update()
      return
    }

    const damU = colony?.dam?.siteU ?? colony?.hydro?.damU ?? colony?.home.u ?? 0.48
    const damV = colony?.dam?.siteV ?? colony?.hydro?.damV ?? riverCenter(damU)
    const down = riverDownstreamSign()
    const reach = colony?.hydro?.pondReach ?? 0.08
    const pondU = clamp(damU - down * Math.min(0.16, reach * 0.55), 0.12, 0.88)

    let azimuth = 0.42
    let elevation = 0.7
    let distance = worldSize * 1.05
    let fov = 42
    let minLift = worldSize * 0.32
    let lookRate = 0.62
    let moveRate = 0.55

    if (bench) {
      wantTarget.set(0, 0.35, -2.4)
      azimuth = 0.15
      elevation = 0.55
      distance = 6.4
      fov = 32
      minLift = 1.4
      lookRate = 0.8
      moveRate = 0.8
    } else if (mode === 'follow') {
      const beaver = selectedId ? colony?.beavers.find((b) => b.id === selectedId) : colony?.beavers[0]
      const bu = beaver?.u ?? 0.48
      const bv = beaver?.v ?? 0.5
      const tu = beaver?.targetU ?? bu
      const tv = beaver?.targetV ?? bv
      const span = Math.hypot(tu - bu, tv - bv)
      const mix = span > 0.012 ? 0.32 : 0.14
      const u = clamp(bu * (1 - mix) + tu * mix, 0.08, 0.92)
      const vMix = bv * (1 - mix) + tv * mix
      const v = clamp(vMix * 0.78 + riverCenter(u) * 0.22, 0.08, 0.92)
      if (followPos.current.lengthSq() > 0.0001) {
        wantTarget.copy(followPos.current)
      } else {
        world(params, u, v, ground(u, v) + 0.07, wantTarget)
      }
      const heading = beaver?.heading ?? azSmooth.current
      const riverV = riverCenter(bu)
      const fromOpen = bv >= riverV ? -0.38 : Math.PI + 0.38
      const behind = heading + Math.PI
      const desired = behind * 0.28 + fromOpen * 0.72
      azSmooth.current +=
        Math.atan2(Math.sin(desired - azSmooth.current), Math.cos(desired - azSmooth.current)) * damp(dt, 0.38)
      azimuth = azSmooth.current
      elevation = 0.38
      distance = clamp(1.28 + span * worldSize * 0.22, 1.22, 1.75)
      fov = 32
      minLift = 0.28
      lookRate = 0.78
      moveRate = 0.64
      const eye = (az: number, dist: number) => ({
        u: clamp(bu + Math.sin(az) * Math.cos(elevation) * (dist / worldSize), 0, 1),
        v: clamp(bv + Math.cos(az) * Math.cos(elevation) * (dist / worldSize), 0, 1),
      })
      let eyeUv = eye(azimuth, distance)
      if (crownBlocks(colony, eyeUv.u, eyeUv.v, bu, bv)) {
        let clear = false
        for (const off of [0.62, -0.62, 1.05, -1.05, 1.5, -1.5]) {
          const next = eye(azimuth + off, distance)
          if (!crownBlocks(colony, next.u, next.v, bu, bv)) {
            azimuth += off
            clear = true
            break
          }
        }
        if (!clear) {
          elevation = 0.64
          distance = clamp(1.55 + span * worldSize * 0.18, 1.45, 2.05)
        }
      }
    } else if (mode === 'dam' && colony) {
      const pinned = selectedId ? colony.beavers.find((b) => b.id === selectedId) : null
      const focusU = pinned ? damU * 0.42 + pinned.u * 0.58 : damU
      const focusV = pinned ? damV * 0.42 + pinned.v * 0.58 : damV
      world(params, focusU, focusV, ground(focusU, focusV) + 0.08, wantTarget)
      azimuth = down >= 0 ? Math.PI * 0.5 + 0.48 : -Math.PI * 0.5 - 0.48
      elevation = 0.42
      distance = clamp(3.15 + (colony.dam?.length ?? 0) * worldSize * 0.2, 3, 4.4)
      fov = 30
      minLift = 0.55
      lookRate = 0.68
      moveRate = 0.58
    } else if (mode === 'ecology') {
      const u = clamp(damU * 0.4 + pondU * 0.35 + 0.5 * 0.25, 0.28, 0.72)
      const v = clamp(riverCenter(u) * 0.62 + 0.5 * 0.38, 0.34, 0.66)
      world(params, u, v, ground(u, v) + 0.05, wantTarget)
      azimuth = down >= 0 ? Math.PI * 0.5 + 0.22 : -Math.PI * 0.5 - 0.22
      elevation = 0.9
      distance = worldSize * 1.42
      fov = 34
      minLift = worldSize * 0.4
      lookRate = 0.55
      moveRate = 0.5
    } else if (mode === 'town') {
      const u = 0.82
      const v = clamp(riverCenter(u) + 0.06, 0.28, 0.78)
      world(params, u, v, ground(u, v) + 0.06, wantTarget)
      azimuth = down >= 0 ? Math.PI * 0.5 + 0.2 : -Math.PI * 0.5 - 0.2
      elevation = 0.4
      distance = 6.6
      fov = 32
      minLift = 1.15
      lookRate = 0.62
      moveRate = 0.56
    } else if (mode === 'compare' || mode === 'colony') {
      const homeU = colony?.home.u ?? 0.42
      const homeV = colony?.home.v ?? riverCenter(homeU)
      const u = 0.48
      const v = clamp(riverCenter(u) * 0.72 + homeV * 0.14 + damV * 0.14, 0.32, 0.7)
      world(params, u, v, ground(u, v) + 0.05, wantTarget)
      azimuth = down >= 0 ? Math.PI * 0.5 + 0.12 : -Math.PI * 0.5 - 0.12
      elevation = 0.58
      distance = worldSize * (mode === 'compare' ? 1.42 : 1.38)
      fov = 34
      minLift = worldSize * 0.2
      lookRate = 0.55
      moveRate = 0.5
    }

    if (shot.startsWith('crown-')) {
      const parts = shot.split('-')
      const habit = parts[1]
      const view = parts[2]
      const trees = (colony?.forest?.trees ?? []).filter((tree) => {
        const species = tree.species
        const match =
          habit === 'slender'
            ? species === 'poplar' || species === 'birch'
            : habit === 'riparian'
              ? species === 'willow' || species === 'aspen'
              : species === 'maple' || species === 'alder'
        return match && tree.currentState === 'HEALTHY' && tree.fallProgress < 0.02
      })
      let standing = trees[0]
      let best = -1
      for (const tree of trees) {
        let near = 9
        for (const other of colony?.forest?.trees ?? []) {
          if (other.id === tree.id || other.fallProgress > 0.02) continue
          near = Math.min(near, Math.hypot(other.position.u - tree.position.u, other.position.v - tree.position.v))
        }
        const upstream = tree.position.u < 0.48 ? 0.05 : 0
        if (near + upstream > best) {
          best = near + upstream
          standing = tree
        }
      }
      const tu = standing?.position.u ?? 0.3
      const tv = standing?.position.v ?? riverCenter(0.3)
      world(params, tu, tv, ground(tu, tv) + 0.38, wantTarget)
      const yaw = standing?.yaw ?? 0.4
      const play = view === 'play'
      azimuth = yaw + (view === 'side' ? Math.PI / 2 : play ? 0.7 : 0)
      elevation = play ? 0.34 : 0.18
      distance = play ? 4.4 : 1.12
      fov = play ? 32 : 26
      minLift = play ? 0.4 : 0.18
    } else if (shot === 'cottage') {
      const house = HOUSES[1]
      const hu = house.u
      const hv = townV(hu, house.vOff)
      world(params, hu, hv, ground(hu, hv) + 0.16, wantTarget)
      azimuth = house.yaw
      elevation = 0.32
      distance = 2.15
      fov = 30
      minLift = 0.28
    } else if (shot === 'tree') {
      const trees = (colony?.forest?.trees ?? []).filter((tree) => tree.currentState === 'HEALTHY' && tree.position.u < 0.48)
      let standing = trees[0]
      let closest = 9
      for (const tree of trees) {
        let near = 9
        for (const other of trees) {
          if (other.id === tree.id) continue
          near = Math.min(near, Math.hypot(other.position.u - tree.position.u, other.position.v - tree.position.v))
        }
        if (near < closest) {
          closest = near
          standing = tree
        }
      }
      const tu = standing?.position.u ?? 0.24
      const tv = standing?.position.v ?? riverCenter(0.24) + 0.07
      world(params, tu, tv, ground(tu, tv) + 0.22, wantTarget)
      azimuth = (standing?.yaw ?? 0.4) + 1.1
      elevation = 0.28
      distance = 2.4
      fov = 32
      minLift = 0.35
    } else if (shot === 'falls') {
      const u = 0.1
      const v = valleyAxis(u)
      world(params, u, v, ground(u, v) + 0.1, wantTarget)
      azimuth = 0.2
      elevation = 0.72
      distance = 1.7
      fov = 30
      minLift = 0.3
    } else if (shot === 'trees') {
      const trees = (colony?.forest?.trees ?? []).filter((tree) => tree.currentState === 'HEALTHY')
      const groups = {
        riparian: trees.filter((tree) => tree.species === 'willow' || tree.species === 'aspen'),
        broad: trees.filter((tree) => tree.species === 'maple' || tree.species === 'alder'),
        slender: trees.filter((tree) => tree.species === 'poplar' || tree.species === 'birch'),
      }
      let pick = groups.riparian[0]
      let best = 9
      for (const a of groups.riparian) {
        for (const b of groups.broad) {
          for (const c of groups.slender) {
            const d =
              Math.hypot(a.position.u - b.position.u, a.position.v - b.position.v) +
              Math.hypot(a.position.u - c.position.u, a.position.v - c.position.v) +
              Math.hypot(b.position.u - c.position.u, b.position.v - c.position.v)
            if (d < best) {
              best = d
              pick = a
            }
          }
        }
      }
      const tu = pick?.position.u ?? 0.24
      const tv = pick?.position.v ?? riverCenter(0.24) + 0.08
      world(params, tu, tv, ground(tu, tv) + 0.28, wantTarget)
      azimuth = 0.9
      elevation = 0.32
      distance = 3.4
      fov = 34
      minLift = 0.4
    } else if (shot === 'shrub') {
      const plot = PLOTS.find((item) => !item.orchard) ?? PLOTS[0]
      const u = plot.u0 + (plot.u1 - plot.u0) * 0.5
      const v = townV(u, plot.v0)
      world(params, u, v, ground(u, v) + 0.04, wantTarget)
      azimuth = 0.4
      elevation = 0.42
      distance = 1.5
      fov = 28
      minLift = 0.25
    } else if (shot === 'bank') {
      const u = 0.4
      const v = valleyAxis(u) + 0.045
      world(params, u, v, ground(u, v) + 0.05, wantTarget)
      azimuth = 0.35
      elevation = 0.42
      distance = 2.1
      fov = 30
      minLift = 0.28
    } else if (shot === 'fields') {
      const plot = PLOTS.find((item) => !item.orchard) ?? PLOTS[0]
      const u = (plot.u0 + plot.u1) * 0.5
      const v = townV(u, (plot.v0 + plot.v1) * 0.5)
      world(params, u, v, ground(u, v) + 0.05, wantTarget)
      azimuth = 0.6
      elevation = 0.55
      distance = 2.8
      fov = 32
      minLift = 0.35
    } else if (shot === 'beaver' && colony?.beavers[0]) {
      const beaver = colony.beavers[0]
      world(params, beaver.u, beaver.v, ground(beaver.u, beaver.v) + 0.04, wantTarget)
      azimuth = beaver.heading + 2.4
      elevation = 0.38
      distance = 1.7
      fov = 28
      minLift = 0.2
    }

    if (look && !lookBroke.current && !assessment) {
      world(params, look.u, look.v, ground(look.u, look.v) + 0.08, wantTarget)
      azimuth = look.azimuth
      if (look.drift && !reduceMotion) azimuth += Math.sin(performance.now() * 0.00018) * 0.045
      elevation = look.elevation
      distance = look.distance
      fov = look.fov ?? 34
      minLift = 0.45
      lookRate = reduceMotion ? 8 : 0.85
      moveRate = reduceMotion ? 8 : 0.72
    }

    placeShot(wantTarget, distance, azimuth, elevation, wantPos, minLift, assessment || mode === 'follow')
    if (wantPos.y < wantTarget.y + minLift) wantPos.y = wantTarget.y + minLift
    if (assessment) {
      const cu = clamp(wantPos.x / worldSize + 0.5, 0, 1)
      const cv = clamp(wantPos.z / worldSize + 0.5, 0, 1)
      const floor = ground(cu, cv) + 0.35
      if (wantPos.y < floor) wantPos.y = floor
    }

    const snap = assessment || reduceMotion
    const lookK = snap ? 1 : damp(dt, lookRate)
    const moveK = snap ? 1 : damp(dt, moveRate)
    controls.target.lerp(wantTarget, lookK)
    cam.position.lerp(wantPos, moveK)
    cam.fov = snap ? fov : MathUtils.lerp(cam.fov, fov, damp(dt, 0.7))
    frameHud(
      cam,
      view.width,
      view.height,
      hudShift > 0 || !allowOrbit || mode === 'follow',
      hudShift,
      mode === 'follow' && selectedId ? 1 : 0,
    )
    cam.updateProjectionMatrix()
    if (!cam.userData.presentLook) cam.userData.presentLook = new Vector3()
    ;(cam.userData.presentLook as Vector3).copy(wantTarget)
    cam.userData.presentFade = mode === 'follow' || (!allowOrbit && mode !== 'free')
    controls.update()
    if (assessment) {
      controls.target.copy(wantTarget)
      cam.position.copy(wantPos)
      cam.lookAt(wantTarget)
      cam.fov = fov
      cam.updateProjectionMatrix()
    }
    if (!allowOrbit) seededOrbit.current = false
  })

  return (
    <OrbitControls
      ref={controlsRef as never}
      makeDefault
      enableDamping
      dampingFactor={0.048}
      rotateSpeed={0.42}
      panSpeed={0.38}
      zoomSpeed={0.48}
      minDistance={2.2}
      maxDistance={worldSize * 2.45}
      maxPolarAngle={1.08}
      minPolarAngle={0.48}
      onStart={() => {
        lookBroke.current = true
        seededOrbit.current = true
      }}
    />
  )
}
