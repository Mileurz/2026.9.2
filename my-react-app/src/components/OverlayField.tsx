import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, type MutableRefObject } from 'react'
import {
  BufferAttribute,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
} from 'three'
import { commitGlobe } from '../globe'
import { FacingLabel } from './FacingLabel'
import { getHeightField, sampleHeightField } from '../heightField'
import type { NoiseParams } from '../perlin'
import type { ColonyState } from '../simulation/Colony'
import {
  carveRiver,
  defaultHydro,
  isInundated,
  riverCenter,
  riverDownstreamSign,
  sampleDepth,
  sampleFlow,
  waterSurfaceY,
} from '../simulation/Hydrology'
import { marshCoverAt, shoreMemoryAt } from '../simulation/Succession'
import { findTree } from '../simulation/TreeResource'

const dummy = new Object3D()
const markColor = new Color('#2a2a28')
const woodColor = new Color('#5c4a38')
const guideColor = new Color('#2a2a28')
const SEG = 28
const MAX_MARK = 72
const GUIDE_MARKS = 6
const MAX_FLOW = 80

const VERT = /* glsl */ `
attribute float intensity;
varying float vI;
void main() {
  vI = intensity;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const WATER_FRAG = /* glsl */ `
varying float vI;
void main() {
  if (vI < 0.08) discard;
  vec3 down = vec3(0.48, 0.50, 0.50);
  vec3 up = vec3(0.36, 0.44, 0.48);
  vec3 col = mix(down, up, smoothstep(0.42, 0.72, vI));
  float a = smoothstep(0.08, 0.7, vI) * 0.22;
  gl_FragColor = vec4(col, a);
}
`

const ZONE_FRAG = /* glsl */ `
varying float vI;
void main() {
  if (vI < 0.08) discard;
  vec3 shore = vec3(0.52, 0.48, 0.40);
  vec3 marsh = vec3(0.40, 0.46, 0.36);
  vec3 col = mix(shore, marsh, smoothstep(0.34, 0.72, vI));
  float a = smoothstep(0.08, 0.65, vI) * 0.18;
  gl_FragColor = vec4(col, a);
}
`

function groundY(params: NoiseParams, u: number, v: number, ox: number, oy: number) {
  const field = getHeightField(params, ox, oy)
  return carveRiver(sampleHeightField(field, u, v), u, v, params.seaLevel) * params.height
}

function DamGuideLabels({
  params,
  offsetRef,
  colonyRef,
}: {
  params: NoiseParams
  offsetRef: MutableRefObject<{ x: number; y: number }>
  colonyRef: MutableRefObject<ColonyState>
}) {
  const labels = useRef<[Group | null, Group | null, Group | null, Group | null]>([null, null, null, null])

  useFrame(() => {
    const colony = colonyRef.current
    const dam = colony.dam
    const hydro = colony.hydro ?? defaultHydro
    const u = dam?.siteU ?? hydro.damU ?? colony.home.u
    const v = dam?.siteV ?? hydro.damV ?? riverCenter(u)
    const ox = offsetRef.current.x
    const oy = offsetRef.current.y
    const size = params.worldSize
    const spots = [
      { u: 0.16, v: riverCenter(0.16), lift: 0.2 },
      { u: 0.36, v: riverCenter(0.36) - 0.08, lift: 0.16 },
      { u, v, lift: 0.16 },
      { u: 0.82, v: riverCenter(0.82) + 0.1, lift: 0.22 },
    ]
    spots.forEach((spot, i) => {
      const node = labels.current[i]
      if (!node) return
      const y = groundY(params, spot.u, spot.v, ox, oy)
      node.position.set((spot.u - 0.5) * size, y + spot.lift, (spot.v - 0.5) * size)
    })
  })

  return (
    <group>
      {['Headwaters', 'Meadow', 'Habitat', 'Town'].map((text, i) => (
        <group
          key={text + i}
          ref={(node) => {
            labels.current[i] = node
          }}
        >
          <FacingLabel>{text}</FacingLabel>
        </group>
      ))}
    </group>
  )
}

export function OverlayField({
  params,
  offsetRef,
  colonyRef,
  showTreeTargets,
  showResourceNodes,
  showWaterChange,
  showEcologicalZones,
  showDamGuide,
  showFlow,
}: {
  params: NoiseParams
  offsetRef: MutableRefObject<{ x: number; y: number }>
  colonyRef: MutableRefObject<ColonyState>
  showTreeTargets: boolean
  showResourceNodes: boolean
  showWaterChange: boolean
  showEcologicalZones: boolean
  showDamGuide: boolean
  showFlow: boolean
}) {
  const targetRef = useRef<InstancedMesh>(null)
  const nodeRef = useRef<InstancedMesh>(null)
  const guideRef = useRef<InstancedMesh>(null)
  const flowRef = useRef<InstancedMesh>(null)
  const waterGeo = useMemo(() => {
    const g = new PlaneGeometry(params.worldSize, params.worldSize, SEG, SEG)
    g.rotateX(-Math.PI / 2)
    g.setAttribute('intensity', new BufferAttribute(new Float32Array((SEG + 1) * (SEG + 1)), 1))
    return g
  }, [params.worldSize])
  const zoneGeo = useMemo(() => {
    const g = new PlaneGeometry(params.worldSize, params.worldSize, SEG, SEG)
    g.rotateX(-Math.PI / 2)
    g.setAttribute('intensity', new BufferAttribute(new Float32Array((SEG + 1) * (SEG + 1)), 1))
    return g
  }, [params.worldSize])
  const waterMat = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: WATER_FRAG,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    [],
  )
  const zoneMat = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: ZONE_FRAG,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    [],
  )
  const tick = useRef(0)

  useFrame(() => {
    tick.current += 1
    if (tick.current % 3 !== 0) return
    const colony = colonyRef.current
    const ox = offsetRef.current.x
    const oy = offsetRef.current.y
    const field = getHeightField(params, ox, oy)
    const size = params.worldSize
    const sea = params.seaLevel
    const hydro = colony.hydro ?? defaultHydro
    const fit = size / 7.2

    const targets = targetRef.current
    if (targets) {
      let n = 0
      if (showTreeTargets && colony.forest) {
        for (const b of colony.beavers) {
          if (!b.targetTreeId || n >= MAX_MARK) continue
          const tree = findTree(colony.forest, b.targetTreeId)
          if (!tree) continue
          const y = groundY(params, tree.position.u, tree.position.v, ox, oy)
          dummy.position.set((tree.position.u - 0.5) * size, y + 0.02, (tree.position.v - 0.5) * size)
          dummy.rotation.set(-Math.PI / 2, 0, 0)
          dummy.scale.set(fit, fit, 1)
          commitGlobe(dummy, size)
          targets.setMatrixAt(n, dummy.matrix)
          n += 1
        }
      }
      targets.count = n
      targets.instanceMatrix.needsUpdate = true
    }

    const nodes = nodeRef.current
    if (nodes) {
      let n = 0
      if (showResourceNodes && colony.forest) {
        for (const br of colony.forest.branches) {
          if (!br.availability || br.inDam || br.inLodge || n >= MAX_MARK) continue
          const y = groundY(params, br.u, br.v, ox, oy)
          dummy.position.set((br.u - 0.5) * size, y + 0.018, (br.v - 0.5) * size)
          dummy.rotation.set(0, br.yaw, 0)
          dummy.scale.set(0.045 * fit, 0.012 * fit, 0.045 * fit)
          commitGlobe(dummy, size)
          nodes.setMatrixAt(n, dummy.matrix)
          n += 1
        }
        if (colony.storage && n < MAX_MARK) {
          const y = groundY(params, colony.storage.u, colony.storage.v, ox, oy)
          dummy.position.set((colony.storage.u - 0.5) * size, y + 0.02, (colony.storage.v - 0.5) * size)
          dummy.scale.set(0.07 * fit, 0.016 * fit, 0.07 * fit)
          commitGlobe(dummy, size)
          nodes.setMatrixAt(n, dummy.matrix)
          n += 1
        }
      }
      nodes.count = n
      nodes.instanceMatrix.needsUpdate = true
    }

    const guide = guideRef.current
    if (guide) {
      let n = 0
      if (showDamGuide) {
        const dam = colony.dam
        const u = dam?.siteU ?? hydro.damU ?? colony.home.u
        const v = dam?.siteV ?? hydro.damV ?? riverCenter(u)
        const half = Math.max(0.018, dam?.length ? dam.length * 0.5 : 0.028)
        const down = riverDownstreamSign()
        const y = groundY(params, u, v, ox, oy) + 0.04
        dummy.position.set((u - 0.5) * size, y, (v - 0.5) * size)
        dummy.rotation.set(0, 0, 0)
        dummy.scale.set(0.012 * fit, 0.01 * fit, Math.max(0.16, half * 2 * size))
        commitGlobe(dummy, size)
        guide.setMatrixAt(n, dummy.matrix)
        n += 1
        const ends = [v + half, v - half]
        for (const ev of ends) {
          if (n >= GUIDE_MARKS) break
          const ey = groundY(params, u, ev, ox, oy) + 0.05
          dummy.position.set((u - 0.5) * size, ey, (ev - 0.5) * size)
          dummy.scale.set(0.055 * fit, 0.012 * fit, 0.055 * fit)
          commitGlobe(dummy, size)
          guide.setMatrixAt(n, dummy.matrix)
          n += 1
        }
        const arrows = [
          { u: Math.min(0.9, Math.max(0.1, u - down * 0.08)), along: true },
          { u: Math.min(0.9, Math.max(0.1, u + down * 0.08)), along: true },
        ]
        for (const arrow of arrows) {
          if (n >= GUIDE_MARKS) break
          const av = riverCenter(arrow.u)
          const ay = groundY(params, arrow.u, av, ox, oy) + 0.045
          dummy.position.set((arrow.u - 0.5) * size, ay, (av - 0.5) * size)
          dummy.scale.set(0.07 * fit, 0.01 * fit, 0.028 * fit)
          commitGlobe(dummy, size)
          guide.setMatrixAt(n, dummy.matrix)
          n += 1
        }
      }
      guide.count = n
      guide.instanceMatrix.needsUpdate = true
    }

    if (tick.current % 9 !== 0) return
    const fillGrid = (geo: PlaneGeometry, kind: 'water' | 'zone') => {
      const pos = geo.attributes.position
      const intens = geo.attributes.intensity as BufferAttribute
      for (let i = 0; i < pos.count; i += 1) {
        const pu = pos.getX(i) / size + 0.5
        const pv = pos.getZ(i) / size + 0.5
        const h = carveRiver(sampleHeightField(field, pu, pv), pu, pv, sea)
        const y = h * params.height + 0.03
        pos.setY(i, y)
        let value = 0
        if (kind === 'water' && showWaterChange) {
          if (isInundated(h, pu, pv, hydro, sea)) {
            value = Math.min(1, 0.28 + sampleDepth(hydro, pu, pv) * 9)
          }
        }
        if (kind === 'zone' && showEcologicalZones) {
          const marsh = colony.succession ? marshCoverAt(colony.succession, pu, pv) : 0
          const shore = colony.succession ? shoreMemoryAt(colony.succession, pu, pv) : 0
          if (marsh > 0.08) value = 0.45 + marsh * 0.55
          else if (shore > 0.12) value = 0.18 + shore * 0.22
        }
        intens.setX(i, value)
      }
      pos.needsUpdate = true
      intens.needsUpdate = true
      geo.computeVertexNormals()
    }
    if (showWaterChange) fillGrid(waterGeo, 'water')
    else (waterGeo.attributes.intensity as BufferAttribute).array.fill(0)
    if (showEcologicalZones) fillGrid(zoneGeo, 'zone')
    else (zoneGeo.attributes.intensity as BufferAttribute).array.fill(0)
    waterGeo.attributes.intensity.needsUpdate = true
    zoneGeo.attributes.intensity.needsUpdate = true

    const arrows = flowRef.current
    if (arrows) {
      let n = 0
      if (showFlow) {
        const raw = field
        for (let j = 1; j < 9 && n < MAX_FLOW; j += 1) {
          for (let i = 1; i < 9 && n < MAX_FLOW; i += 1) {
            const u = i / 9
            const v = j / 9
            const flow = sampleFlow(hydro, u, v)
            if (flow.speed < 0.012 || sampleDepth(hydro, u, v) < 0.0012) continue
            const land = carveRiver(sampleHeightField(raw, u, v), u, v, sea)
            const y = waterSurfaceY(land, land, u, v, hydro, sea, params.height, true) + 0.02
            dummy.position.set((u - 0.5) * size, y, (v - 0.5) * size)
            dummy.rotation.set(Math.PI / 2, Math.atan2(flow.u, flow.v), 0)
            const s = Math.min(1.8, 0.55 + flow.speed * 6) * fit
            dummy.scale.set(s, s * 1.6, s)
            commitGlobe(dummy, size)
            arrows.setMatrixAt(n, dummy.matrix)
            n += 1
          }
        }
      }
      arrows.count = n
      arrows.instanceMatrix.needsUpdate = true
    }
  })

  return (
    <group>
      <instancedMesh ref={targetRef} args={[undefined, undefined, MAX_MARK]} frustumCulled={false} raycast={() => {}}>
        <ringGeometry args={[0.055, 0.078, 28]} />
        <meshBasicMaterial color={markColor} transparent opacity={0.55} depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={nodeRef} args={[undefined, undefined, MAX_MARK]} frustumCulled={false} raycast={() => {}}>
        <cylinderGeometry args={[1, 1, 1, 6]} />
        <meshBasicMaterial color={woodColor} transparent opacity={0.55} depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={guideRef} args={[undefined, undefined, GUIDE_MARKS]} frustumCulled={false} raycast={() => {}}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color={guideColor} transparent opacity={0.55} depthWrite={false} />
      </instancedMesh>
      {showWaterChange ? <mesh geometry={waterGeo} material={waterMat} raycast={() => {}} /> : null}
      {showEcologicalZones ? <mesh geometry={zoneGeo} material={zoneMat} raycast={() => {}} /> : null}
      <instancedMesh ref={flowRef} args={[undefined, undefined, MAX_FLOW]} frustumCulled={false} raycast={() => {}}>
        <coneGeometry args={[0.014, 0.042, 5]} />
        <meshBasicMaterial color={guideColor} transparent opacity={0.55} depthWrite={false} />
      </instancedMesh>
      {showDamGuide || showFlow ? <DamGuideLabels params={params} offsetRef={offsetRef} colonyRef={colonyRef} /> : null}
    </group>
  )
}
