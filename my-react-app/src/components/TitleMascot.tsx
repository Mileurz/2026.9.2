import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { Group, Vector3 } from 'three'
import { commitGlobe } from '../globe'
import { getHeightField, sampleHeightField } from '../heightField'
import type { NoiseParams } from '../perlin'
import { carveRiver } from '../simulation/Hydrology'
import { valleyAxis } from '../simulation/Valley'
import { BEAVER_DRAW } from '../visual'
import { BeaverModel, type BeaverVisual } from './BeaverModel'

export function TitleMascot({
  params,
  offsetRef,
  onGreet,
}: {
  params: NoiseParams
  offsetRef: { current: { x: number; y: number } }
  onGreet: () => void
}) {
  const ref = useRef<Group>(null)
  const hop = useRef(0)
  const visual = useRef<BeaverVisual>({
    pose: 'rest',
    wet: 0.05,
    moving: false,
    carrying: false,
    branchLength: 0,
    hold: true,
  })
  const base = useRef(new Vector3())

  useFrame((_, dt) => {
    const group = ref.current
    if (!group) return
    const u = 0.5
    const v = valleyAxis(u) + 0.055
    const field = getHeightField(params, offsetRef.current.x, offsetRef.current.y)
    const y = carveRiver(sampleHeightField(field, u, v), u, v, params.seaLevel) * params.height
    base.current.set((u - 0.5) * params.worldSize, y, (v - 0.5) * params.worldSize)
    hop.current = Math.max(0, hop.current - dt * 1.15)
    const lift = Math.sin(hop.current * Math.PI) * 0.16
    group.position.copy(base.current)
    group.position.y += lift
    group.rotation.set(0, 0.7, 0)
    group.scale.setScalar(BEAVER_DRAW * (1 + lift * 0.35))
    commitGlobe(group, params.worldSize)
  })

  return (
    <group
      ref={ref}
      onPointerDown={(event) => {
        event.stopPropagation()
        hop.current = 1
        onGreet()
      }}
      onPointerOver={(event) => {
        event.stopPropagation()
        document.body.style.cursor = 'pointer'
      }}
      onPointerOut={() => {
        document.body.style.cursor = ''
      }}
    >
      <mesh visible={false} position={[0, 0.12, 0]}>
        <sphereGeometry args={[0.22, 10, 8]} />
      </mesh>
      <BeaverModel visual={visual} />
    </group>
  )
}
