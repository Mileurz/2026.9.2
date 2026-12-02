import { Canvas, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Mesh, Vector3 } from 'three'
import { CROWN, LIMB, TRUNK, crownWidthMetres, type Habit } from './crownShape'

const yAxis = new Vector3(0, 1, 0)
const aim = new Vector3()

function shotFromHash() {
  const hash = window.location.hash
  if (hash.includes('play')) return 'play'
  if (hash.includes('stand')) return 'stand'
  return 'close'
}

function Frame({ shot }: { shot: string }) {
  const { camera } = useThree()
  useLayoutEffect(() => {
    if (shot === 'play') {
      camera.position.set(2, 7.2, 28)
      aim.set(0, 3.8, 0)
    } else if (shot === 'stand') {
      camera.position.set(7, 7.5, 24)
      aim.set(0, 4.2, 0)
    } else {
      camera.position.set(11, 6.2, 14)
      aim.set(0, 5.2, 0)
    }
    camera.lookAt(aim)
    camera.updateProjectionMatrix()
  }, [camera, shot])
  return null
}

function Branch({
  yaw,
  along,
  lift,
  twig,
  crownBottom,
  span,
  radius,
  scale,
}: {
  yaw: number
  along: number
  lift: number
  twig?: boolean
  crownBottom: number
  span: number
  radius: number
  scale: number
}) {
  const ref = useRef<Mesh>(null)
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const reach = scale * radius * along
    const baseY = crownBottom - (twig ? 0.18 : 0.35)
    const tipY = crownBottom + span * lift
    const dx = Math.sin(yaw) * reach
    const dy = tipY - baseY
    const dz = Math.cos(yaw) * reach
    const len = Math.max(0.2, Math.hypot(dx, dy, dz))
    const dir = new Vector3(dx, dy, dz).multiplyScalar(1 / len)
    mesh.position.set(dx * 0.5, baseY + dy * 0.5, dz * 0.5)
    mesh.quaternion.setFromUnitVectors(yAxis, dir)
    const girth = twig ? 0.05 : 0.09
    mesh.scale.set(girth, len, girth)
  }, [along, crownBottom, lift, radius, scale, span, twig, yaw])
  return (
    <mesh ref={ref} geometry={LIMB} castShadow>
      <meshLambertMaterial color="#7a5c48" />
    </mesh>
  )
}

function ReviewTree({ habit, variant, x }: { habit: Habit; variant: number; x: number }) {
  const asset = CROWN[habit][variant]
  const height = habit === 'slender' ? 11 : habit === 'riparian' ? 7.6 : 9
  const scale = crownWidthMetres(habit) / (asset.radius * 2)
  const span = scale * (asset.yMax - asset.yMin)
  const crownBottom = height - span * (habit === 'slender' ? 0.62 : 0.5)
  const boleH = Math.max(2.2, crownBottom + 0.25)
  const girth = habit === 'slender' ? 0.22 : 0.42
  return (
    <group position={[x, 0, 0]}>
      <mesh geometry={TRUNK[habit]} position={[0, boleH / 2, 0]} scale={[girth, boleH, girth * 0.86]} castShadow>
        <meshLambertMaterial color={habit === 'slender' ? '#8a6a4a' : '#7a5c48'} />
      </mesh>
      {asset.supports.map((support, index) => (
        <Branch
          key={index}
          yaw={support.yaw}
          along={support.along}
          lift={support.lift}
          twig={support.twig}
          crownBottom={crownBottom}
          span={span}
          radius={asset.radius}
          scale={scale}
        />
      ))}
      <mesh geometry={asset.geo} position={[0, crownBottom - asset.yMin * scale, 0]} scale={scale} castShadow>
        <meshLambertMaterial color="#9bb86e" vertexColors />
      </mesh>
    </group>
  )
}

export default function AssetReview() {
  const [shot, setShot] = useState(shotFromHash)
  useEffect(() => {
    const onHash = () => setShot(shotFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const trees = useMemo(() => {
    if (shot === 'close') return [{ habit: 'broad' as const, variant: 0, x: 0 }]
    return [
      { habit: 'broad' as const, variant: 0, x: -5.2 },
      { habit: 'riparian' as const, variant: 1, x: 0.4 },
      { habit: 'slender' as const, variant: 2, x: 5.4 },
    ]
  }, [shot])
  const label = shot === 'play' ? 'Gameplay distance' : shot === 'stand' ? 'Three growth forms' : 'Broadleaf, close'
  return (
    <div style={{ height: '100vh', background: '#d7cbb8' }}>
      <p style={{ position: 'absolute', zIndex: 2, margin: 12, fontFamily: '"Atkinson Hyperlegible", sans-serif', color: '#3a2c22' }}>
        Tree review · {label}
      </p>
      <Canvas camera={{ fov: shot === 'close' ? 28 : 32, near: 0.1, far: 80 }} shadows>
        <color attach="background" args={['#d7cbb8']} />
        <hemisphereLight args={['#f4eadc', '#8a9a62', 1.35]} />
        <directionalLight position={[8, 14, 6]} intensity={1.2} />
        <directionalLight position={[-6, 4, 8]} intensity={0.55} color="#f4eadc" />
        <Frame shot={shot} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <circleGeometry args={[18, 32]} />
          <meshLambertMaterial color="#8a9a62" />
        </mesh>
        {trees.map((tree) => (
          <ReviewTree key={tree.habit} habit={tree.habit} variant={tree.variant} x={tree.x} />
        ))}
        {shot === 'play' ? (
          <mesh position={[3.2, 0.85, 1.4]}>
            <capsuleGeometry args={[0.22, 1.26, 4, 8]} />
            <meshLambertMaterial color="#5b7aa3" />
          </mesh>
        ) : null}
      </Canvas>
    </div>
  )
}
