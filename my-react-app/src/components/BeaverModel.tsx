import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { useMemo, useRef, type MutableRefObject } from 'react'
import { Color, Group, Mesh, MeshStandardMaterial } from 'three'
import { DIM, metresToUnits } from '../simulation/Scale'
import { BEAVER_DRAW } from '../visual'

/**
 * Drop a realistic beaver GLB or GLTF at this public path to replace the stand-in.
 * Simulation in `simulation/` does not read this file.
 */
export const BEAVER_GLTF_URL: string | null = null

export type BeaverPose = 'rest' | 'walk' | 'swim' | 'chew' | 'carry'

export type BeaverVisual = {
  pose: BeaverPose
  wet: number
  moving: boolean
  carrying: boolean
  branchLength: number
  /** When set, the walk cycle stays on the last pose. */
  hold?: boolean
}

const dryFur = new Color('#8a5a32')
const wetFur = new Color('#5c3c24')
const paleFur = new Color('#e2c49a')

function CarriedBranch({ visual }: { visual: MutableRefObject<BeaverVisual> }) {
  const stick = useRef<Group>(null)
  const wood = useMemo(
    () => new MeshStandardMaterial({ color: '#7a5840', roughness: 0.92, metalness: 0 }),
    [],
  )
  useFrame(() => {
    const v = visual.current
    if (!stick.current) return
    stick.current.visible = v.carrying
    const metres = v.branchLength > 2 ? 0.65 : Math.max(DIM.branchMin, v.branchLength || 0.65)
    const len = metresToUnits(metres) / Math.max(0.05, BEAVER_DRAW)
    const thick = metresToUnits(DIM.branchDiameter) / Math.max(0.05, BEAVER_DRAW * 0.013)
    stick.current.scale.set(thick, len, thick)
  })
  return (
    <group ref={stick} position={[0.01, -0.01, 0.07]} rotation={[1.15, 0.15, 0.12]} visible={false}>
      <mesh position={[0, 0.48, 0]} material={wood} castShadow>
        <cylinderGeometry args={[0.01, 0.016, 1, 8]} />
      </mesh>
    </group>
  )
}

function GltfBeaver({
  url,
  visual,
}: {
  url: string
  visual: MutableRefObject<BeaverVisual>
}) {
  const gltf = useGLTF(url)
  const root = useRef<Group>(null)
  const scene = useMemo(() => gltf.scene.clone(true), [gltf.scene])
  useFrame((_, dt) => {
    const v = visual.current
    const sit = v.pose === 'rest' ? 0.18 : v.pose === 'swim' ? 0.1 : 0
    if (root.current) {
      root.current.rotation.x += (sit - root.current.rotation.x) * (1 - Math.exp(-4 * dt))
    }
    scene.traverse((obj) => {
      const mesh = obj as Mesh
      if (!mesh.isMesh || !(mesh.material instanceof MeshStandardMaterial)) return
      mesh.material.color.copy(dryFur).lerp(wetFur, v.wet * 0.45)
    })
  })
  return (
    <group ref={root}>
      <primitive object={scene} />
      <CarriedBranch visual={visual} />
    </group>
  )
}

function ProceduralBeaver({ visual }: { visual: MutableRefObject<BeaverVisual> }) {
  const gait = useRef(0)
  const body = useRef<Group>(null)
  const tail = useRef<Group>(null)
  const head = useRef<Group>(null)
  const fl = useRef<Group>(null)
  const fr = useRef<Group>(null)
  const hl = useRef<Group>(null)
  const hr = useRef<Group>(null)
  const furMat = useMemo(
    () =>
      new MeshStandardMaterial({
        color: dryFur.clone(),
        roughness: 0.94,
        metalness: 0,
        envMapIntensity: 0.08,
      }),
    [],
  )
  const muzzleMat = useMemo(
    () => new MeshStandardMaterial({ color: paleFur.clone(), roughness: 0.96, metalness: 0 }),
    [],
  )
  const tailMat = useMemo(
    () => new MeshStandardMaterial({ color: '#4a3428', roughness: 0.88, metalness: 0, envMapIntensity: 0.06 }),
    [],
  )
  const eyeMat = useMemo(
    () => new MeshStandardMaterial({ color: '#1a1410', roughness: 0.32, metalness: 0.04 }),
    [],
  )
  const noseMat = useMemo(
    () => new MeshStandardMaterial({ color: '#2a221c', roughness: 0.5, metalness: 0 }),
    [],
  )
  const pawMat = useMemo(
    () => new MeshStandardMaterial({ color: '#5a4030', roughness: 0.9, metalness: 0 }),
    [],
  )
  const bellyMat = useMemo(
    () => new MeshStandardMaterial({ color: paleFur.clone(), roughness: 0.98, metalness: 0, envMapIntensity: 0.08 }),
    [],
  )

  const wake = useRef<Mesh>(null)
  const toothMat = useMemo(
    () => new MeshStandardMaterial({ color: '#f4efe4', roughness: 0.55, metalness: 0 }),
    [],
  )

  useFrame((_, dt) => {
    const v = visual.current
    const swim = v.pose === 'swim'
    const walk = v.pose === 'walk' || v.pose === 'carry'
    const chew = v.pose === 'chew'
    const carry = v.pose === 'carry' || v.carrying
    const moving = v.moving && walk
    const step = v.hold ? 0 : dt
    gait.current += step * (swim ? 6.2 : moving ? 6.4 : chew ? 7.2 : 0.8)
    const g = gait.current
    const k = 1 - Math.exp(-7 * step)
    furMat.color.copy(dryFur).lerp(wetFur, v.wet * 0.5)
    bellyMat.color.set(v.wet > 0.4 ? '#8a6248' : '#c49a6e')
    muzzleMat.color.copy(paleFur).lerp(wetFur, v.wet * 0.18)
    if (body.current) {
      const sit = v.pose === 'rest' ? 0.48 : swim ? 0.04 : carry ? 0.16 : 0
      body.current.rotation.x += (sit - body.current.rotation.x) * k
      body.current.rotation.z += ((moving ? Math.sin(g) * 0.12 : 0) - body.current.rotation.z) * k
      body.current.rotation.y += ((moving ? Math.sin(g) * 0.08 : 0) - body.current.rotation.y) * k
      const bounce = moving ? Math.abs(Math.sin(g)) * 0.012 : swim ? Math.sin(g * 2) * 0.008 : v.pose === 'rest' ? 0.01 : 0
      body.current.position.y += (bounce - body.current.position.y) * k
    }
    if (head.current) {
      const nod = chew ? 0.28 + Math.sin(g) * 0.16 : carry ? 0.22 : swim ? -0.08 : v.pose === 'rest' ? -0.16 : -0.02
      head.current.rotation.x += (nod - head.current.rotation.x) * k
      head.current.rotation.z = chew ? Math.sin(g * 0.5) * 0.08 : 0
    }
    if (tail.current) {
      tail.current.rotation.y = Math.sin(g * (swim ? 2.2 : 1)) * (swim ? 0.55 : moving ? 0.1 : 0.03)
      tail.current.rotation.x = swim ? -0.08 : v.pose === 'rest' ? 0.42 : 0.06
    }
    const stride = Math.sin(g) * (moving ? 0.55 : 0)
    const lift = carry ? -0.95 : 0
    if (fl.current) fl.current.rotation.x = stride + lift
    if (fr.current) fr.current.rotation.x = -stride + lift
    if (hl.current) hl.current.rotation.x = -stride * 0.7 + (swim ? 0.35 + Math.sin(g) * 0.85 : v.pose === 'rest' ? 0.7 : 0)
    if (hr.current) hr.current.rotation.x = stride * 0.7 + (swim ? 0.35 + Math.sin(g + 1) * 0.85 : v.pose === 'rest' ? 0.7 : 0)
    if (wake.current) {
      wake.current.visible = swim
      const pulse = 0.85 + Math.sin(g * 1.8) * 0.18
      wake.current.scale.set(pulse, 1, pulse * 1.25)
      const mat = wake.current.material as MeshStandardMaterial
      mat.opacity = 0.28 + Math.sin(g * 1.8) * 0.08
    }
  })

  return (
    <group ref={body}>
      <mesh position={[0, 0.002, 0.01]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => {}} receiveShadow>
        <circleGeometry args={[0.092, 18]} />
        <meshBasicMaterial color="#3a3228" transparent opacity={0.34} depthWrite={false} />
      </mesh>
      <mesh ref={wake} position={[0, 0.006, -0.02]} rotation={[-Math.PI / 2, 0, 0]} visible={false} raycast={() => {}}>
        <ringGeometry args={[0.05, 0.09, 20]} />
        <meshStandardMaterial color="#dce8e6" transparent opacity={0.28} depthWrite={false} />
      </mesh>
      <mesh position={[0, 0.046, 0.002]} scale={[1.28, 0.86, 1.72]} castShadow receiveShadow material={furMat}>
        <sphereGeometry args={[0.055, 18, 14]} />
      </mesh>
      <mesh position={[0, 0.028, 0.006]} scale={[1.02, 0.42, 1.4]} material={bellyMat}>
        <sphereGeometry args={[0.055, 14, 10]} />
      </mesh>
      <mesh position={[0, 0.052, 0.055]} scale={[0.62, 0.5, 0.7]} material={furMat} castShadow>
        <sphereGeometry args={[0.028, 12, 8]} />
      </mesh>
      <group ref={head} position={[0, 0.058, 0.098]}>
        <mesh scale={[1.05, 0.92, 0.96]} castShadow material={furMat}>
          <sphereGeometry args={[0.03, 16, 12]} />
        </mesh>
        <mesh position={[0, -0.006, 0.026]} scale={[0.78, 0.52, 1.05]} castShadow material={muzzleMat}>
          <sphereGeometry args={[0.02, 12, 8]} />
        </mesh>
        <mesh position={[-0.004, -0.012, 0.042]} material={toothMat}>
          <boxGeometry args={[0.006, 0.01, 0.004]} />
        </mesh>
        <mesh position={[0.004, -0.012, 0.042]} material={toothMat}>
          <boxGeometry args={[0.006, 0.01, 0.004]} />
        </mesh>
        <mesh position={[0, 0.001, 0.04]} material={noseMat}>
          <sphereGeometry args={[0.0055, 8, 6]} />
        </mesh>
        <mesh position={[-0.016, 0.01, 0.018]} material={eyeMat}>
          <sphereGeometry args={[0.0052, 8, 6]} />
        </mesh>
        <mesh position={[0.016, 0.01, 0.018]} material={eyeMat}>
          <sphereGeometry args={[0.0052, 8, 6]} />
        </mesh>
        <mesh position={[-0.02, 0.02, -0.004]} rotation={[0.2, 0.15, -0.4]} scale={[0.55, 0.7, 0.28]} material={furMat}>
          <sphereGeometry args={[0.01, 8, 6]} />
        </mesh>
        <mesh position={[0.02, 0.02, -0.004]} rotation={[0.2, -0.15, 0.4]} scale={[0.55, 0.7, 0.28]} material={furMat}>
          <sphereGeometry args={[0.01, 8, 6]} />
        </mesh>
        <CarriedBranch visual={visual} />
      </group>
      <group ref={fl} position={[-0.03, 0.012, 0.05]}>
        <mesh material={pawMat} position={[0, -0.004, 0]}>
          <capsuleGeometry args={[0.008, 0.012, 3, 6]} />
        </mesh>
        <mesh position={[0, -0.012, 0.006]} rotation={[0.5, 0, 0]} scale={[1.15, 0.32, 1.35]} material={pawMat}>
          <sphereGeometry args={[0.01, 8, 6]} />
        </mesh>
      </group>
      <group ref={fr} position={[0.03, 0.012, 0.05]}>
        <mesh material={pawMat} position={[0, -0.004, 0]}>
          <capsuleGeometry args={[0.008, 0.012, 3, 6]} />
        </mesh>
        <mesh position={[0, -0.012, 0.006]} rotation={[0.5, 0, 0]} scale={[1.15, 0.32, 1.35]} material={pawMat}>
          <sphereGeometry args={[0.01, 8, 6]} />
        </mesh>
      </group>
      <group ref={hl} position={[-0.03, 0.014, -0.042]}>
        <mesh material={pawMat}>
          <capsuleGeometry args={[0.012, 0.012, 3, 6]} />
        </mesh>
        <mesh position={[0, -0.014, 0.014]} rotation={[0.35, 0, 0]} scale={[1.25, 0.22, 1.55]} material={pawMat}>
          <sphereGeometry args={[0.014, 10, 8]} />
        </mesh>
      </group>
      <group ref={hr} position={[0.03, 0.014, -0.042]}>
        <mesh material={pawMat}>
          <capsuleGeometry args={[0.012, 0.012, 3, 6]} />
        </mesh>
        <mesh position={[0, -0.014, 0.014]} rotation={[0.35, 0, 0]} scale={[1.25, 0.22, 1.55]} material={pawMat}>
          <sphereGeometry args={[0.014, 10, 8]} />
        </mesh>
      </group>
      <group ref={tail} position={[0, 0.034, -0.09]} rotation={[0.12, 0, 0]}>
        <mesh position={[0, 0, -0.008]} scale={[0.55, 0.32, 0.4]} material={tailMat}>
          <sphereGeometry args={[0.04, 10, 8]} />
        </mesh>
        <mesh position={[0, -0.002, -0.042]} scale={[1.15, 0.12, 1.2]} castShadow material={tailMat}>
          <sphereGeometry args={[0.05, 16, 8]} />
        </mesh>
      </group>
    </group>
  )
}

export function BeaverModel({ visual }: { visual: MutableRefObject<BeaverVisual> }) {
  if (BEAVER_GLTF_URL) return <GltfBeaver url={BEAVER_GLTF_URL} visual={visual} />
  return <ProceduralBeaver visual={visual} />
}

if (BEAVER_GLTF_URL) useGLTF.preload(BEAVER_GLTF_URL)
