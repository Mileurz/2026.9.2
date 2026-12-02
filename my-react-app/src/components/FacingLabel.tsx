import { Html } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useRef, type ReactNode } from 'react'
import { Group, Vector3 } from 'three'

const _p = new Vector3()
const _to = new Vector3()
const _dir = new Vector3()

/** Short world label. Hidden only when it is behind the camera, with a margin so the edge does not flicker. */
export function FacingLabel({
  children,
  position,
}: {
  children: ReactNode
  position?: [number, number, number]
}) {
  const group = useRef<Group>(null)
  const span = useRef<HTMLSpanElement>(null)
  const shown = useRef(true)
  const { camera } = useThree()
  useFrame(() => {
    const host = group.current
    const el = span.current
    if (!host || !el) return
    host.getWorldPosition(_p)
    camera.getWorldDirection(_dir)
    const ahead = _dir.dot(_to.copy(_p).sub(camera.position))
    const keep = shown.current ? ahead > -0.25 : ahead > 0.35
    if (keep === shown.current) return
    shown.current = keep
    el.style.visibility = keep ? 'visible' : 'hidden'
  })
  return (
    <group ref={group} position={position}>
      <Html center zIndexRange={[3, 0]} style={{ pointerEvents: 'none' }}>
        <span ref={span} className="scene-label">
          {children}
        </span>
      </Html>
    </group>
  )
}
