import { useFrame } from '@react-three/fiber'
import { useRef, type MutableRefObject } from 'react'
import { Group, Mesh, MeshLambertMaterial } from 'three'
import { commitGlobe } from '../globe'
import { getHeightField, sampleHeightField } from '../heightField'
import type { NoiseParams } from '../perlin'
import type { ColonyState } from '../simulation/Colony'
import { carveRiver, fallsDischarge } from '../simulation/Hydrology'
import { metresToUnits } from '../simulation/Scale'
import { valleyAxis } from '../simulation/Valley'

const foamMat = new MeshLambertMaterial({
  color: '#e4e0d2',
  transparent: true,
  opacity: 0.45,
  depthWrite: false,
})
const rockMat = new MeshLambertMaterial({ color: '#8d8982' })

const LIP_U = 0.08
const POOL_U = 0.15

function landY(params: NoiseParams, field: ReturnType<typeof getHeightField>, u: number, v: number) {
  return carveRiver(sampleHeightField(field, u, v), u, v, params.seaLevel) * params.height
}

export function WaterfallField({
  params,
  offsetRef,
  colonyRef,
}: {
  params: NoiseParams
  offsetRef: MutableRefObject<{ x: number; y: number }>
  colonyRef: MutableRefObject<ColonyState>
}) {
  const foam = useRef<Mesh>(null)
  const rocks = useRef<Group>(null)

  useFrame(() => {
    const colony = colonyRef.current
    const field = getHeightField(params, offsetRef.current.x, offsetRef.current.y)
    const yPool = landY(params, field, POOL_U, valleyAxis(POOL_U))
    const q = fallsDischarge(colony.hydro, LIP_U, valleyAxis(LIP_U))
    const world = params.worldSize
    if (foam.current) {
      const poolV = valleyAxis(POOL_U)
      foam.current.position.set((POOL_U - 0.5) * world, yPool + 0.03, (poolV - 0.5) * world)
      const foamW = metresToUnits(1.1 + Math.min(2.2, q * 120))
      foam.current.scale.set(foamW, 1, foamW * 0.72)
      foamMat.opacity = 0.22 + Math.min(0.5, q * 22)
      commitGlobe(foam.current, world)
    }
    if (rocks.current) {
      const banks = [0.034, -0.032, 0.058]
      rocks.current.children.forEach((child, i) => {
        const rv = valleyAxis(LIP_U) + banks[i]
        const y = landY(params, field, LIP_U, rv)
        child.position.set((LIP_U - 0.5) * world, y + metresToUnits(0.25), (rv - 0.5) * world)
        commitGlobe(child, world)
      })
    }
  })

  return (
    <group>
      <mesh ref={foam} rotation={[-Math.PI / 2, 0, 0]} material={foamMat} renderOrder={2}>
        <circleGeometry args={[1, 12]} />
      </mesh>
      <group ref={rocks}>
        {[
          { z: 0.055, s: 0.9 },
          { z: -0.05, s: 0.7 },
          { z: 0.09, s: 0.55 },
        ].map((rock) => (
          <mesh
            key={rock.z}
            position={[0, 0, 0]}
            material={rockMat}
            castShadow
          >
            <dodecahedronGeometry args={[metresToUnits(0.55 * rock.s), 0]} />
          </mesh>
        ))}
      </group>
    </group>
  )
}
