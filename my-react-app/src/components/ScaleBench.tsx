import { Html } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useRef, useState } from 'react'
import { Box3, Group, Mesh, Vector3 } from 'three'
import { BeaverModel, type BeaverVisual } from './BeaverModel'
import { DIM, metresToUnits, unitsToMetres } from '../simulation/Scale'
import { BEAVER_DRAW } from '../visual'

const visual: BeaverVisual = {
  pose: 'rest',
  wet: 0,
  moving: false,
  carrying: false,
  branchLength: 0.65,
}

function measuredMetres(root: Group | null, axis: 'x' | 'y' | 'z') {
  if (!root) return 0
  const box = new Box3()
  root.updateWorldMatrix(true, true)
  root.traverse((obj) => {
    const mesh = obj as Mesh
    if (!mesh.isMesh || mesh.userData.skipMeasure || mesh.visible === false) return
    const material = mesh.material
    const mat = Array.isArray(material) ? material[0] : material
    if (mat && 'transparent' in mat && mat.transparent) return
    const geometry = mesh.geometry
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    if (!geometry.boundingBox) return
    const world = geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld)
    box.union(world)
  })
  if (box.isEmpty()) return 0
  const size = new Vector3()
  box.getSize(size)
  return unitsToMetres(size[axis])
}

export function ScaleBench() {
  const resident = useRef<Group>(null)
  const beaver = useRef<Group>(null)
  const house = useRef<Group>(null)
  const tree = useRef<Group>(null)
  const branch = useRef<Group>(null)
  const bridge = useRef<Group>(null)
  const [readout, setReadout] = useState('')
  const measured = useRef(0)

  useFrame(() => {
    if (measured.current > 2) return
    measured.current += 1
    if (measured.current < 2) return
    const lines = [
      ['Resident', measuredMetres(resident.current, 'y'), DIM.residentHeight],
      ['Beaver', measuredMetres(beaver.current, 'z'), DIM.beaverLength],
      ['House', measuredMetres(house.current, 'x'), DIM.cottageWidth],
      ['Tree', measuredMetres(tree.current, 'y'), 9],
      ['Branch', measuredMetres(branch.current, 'x'), 0.65],
      ['Bridge', measuredMetres(bridge.current, 'x'), DIM.bridgeWidth],
    ] as const
    setReadout(
      lines
        .map(([name, got, want]) => `${name} ${got.toFixed(2)} m (target ${want})`)
        .join(' · '),
    )
  })

  const y = 0.02
  const z = -2.4
  const gap = 1.15
  return (
    <group>
      <mesh position={[0, 0, z]} rotation={[-Math.PI / 2, 0, 0]} userData={{ skipMeasure: true }}>
        <planeGeometry args={[8.2, 2.4]} />
        <meshLambertMaterial color="#d7d0c2" />
      </mesh>
      <group ref={resident} position={[-2.5 * gap, y, z]} scale={metresToUnits(DIM.residentHeight) / 0.167}>
        <mesh position={[0, 0.055, 0]}>
          <capsuleGeometry args={[0.018, 0.04, 4, 8]} />
          <meshLambertMaterial color="#6a5a48" />
        </mesh>
        <mesh position={[0, 0.1, 0]}>
          <capsuleGeometry args={[0.02, 0.03, 4, 8]} />
          <meshLambertMaterial color="#5b7aa3" />
        </mesh>
        <mesh position={[0, 0.145, 0]}>
          <sphereGeometry args={[0.022, 10, 8]} />
          <meshLambertMaterial color="#e2c8b0" />
        </mesh>
      </group>
      <group ref={beaver} position={[-1.5 * gap, y, z]} scale={BEAVER_DRAW}>
        <BeaverVisualHost />
      </group>
      <group ref={house} position={[-0.4 * gap, y, z]}>
        <mesh position={[0, metresToUnits(3.1) * 0.5, 0]}>
          <boxGeometry args={[metresToUnits(7.2), metresToUnits(3.1), metresToUnits(6)]} />
          <meshLambertMaterial color="#efe6d6" />
        </mesh>
        <mesh position={[0, metresToUnits(3.1) + metresToUnits(2.3) * 0.45, 0]} rotation={[0, Math.PI / 4, 0]}>
          <coneGeometry args={[metresToUnits(4.2), metresToUnits(2.3), 4]} />
          <meshLambertMaterial color="#c45c4a" />
        </mesh>
      </group>
      <group ref={tree} position={[0.7 * gap, y, z]}>
        <mesh position={[0, metresToUnits(9) * 0.5, 0]}>
          <cylinderGeometry args={[metresToUnits(0.17), metresToUnits(0.22), metresToUnits(9), 6]} />
          <meshLambertMaterial color="#6a5040" />
        </mesh>
      </group>
      <group ref={branch} position={[1.5 * gap, y + 0.04, z]} rotation={[0, 0, Math.PI / 2]}>
        <mesh>
          <cylinderGeometry args={[metresToUnits(0.045), metresToUnits(0.045), metresToUnits(0.65), 6]} />
          <meshLambertMaterial color="#7a5840" />
        </mesh>
      </group>
      <group ref={bridge} position={[2.4 * gap, y + 0.05, z]}>
        <mesh>
          <boxGeometry args={[metresToUnits(DIM.bridgeWidth), metresToUnits(0.16), metresToUnits(2.2)]} />
          <meshLambertMaterial color="#c4b49a" />
        </mesh>
      </group>
      <Html position={[0, 1.15, z]} center>
        <span className="scene-note">{readout || 'Measuring scale…'}</span>
      </Html>
    </group>
  )
}

function BeaverVisualHost() {
  const ref = useRef(visual)
  return <BeaverModel visual={ref} />
}
