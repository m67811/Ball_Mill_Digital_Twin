import { useEffect, useMemo, useRef } from 'react'
import type { RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, DynamicDrawUsage, Matrix4, Quaternion, Vector3 } from 'three'
import type { InstancedMesh } from 'three'
import type { GrindingSimulation } from './grindingPhysics'
import { DRIVE } from './millPhysicsConfig'
import type { RemoteModelState } from './modelRemote'

export function GrindingMedia({ simulation, remote, remoteMode }: {
  simulation: RefObject<GrindingSimulation | null>; remote: RemoteModelState | null; remoteMode: boolean
}) {
  const mesh = useRef<InstancedMesh>(null)
  const matrix = useMemo(() => new Matrix4(), [])
  const orientation = useMemo(() => new Quaternion(), [])
  const scale = useMemo(() => new Vector3(), [])
  const remotePositions = useRef<Float32Array | null>(null)
  useEffect(() => {
    if (!mesh.current) return
    mesh.current.instanceMatrix.setUsage(DynamicDrawUsage)
    for (let i = 0; i < DRIVE.maxBalls; i++) {
      mesh.current.setColorAt(i, new Color(i % 9 === 0 ? '#d3b87b' : i % 3 === 0 ? '#a3b6bf' : '#c6cdd1'))
    }
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true
  }, [])

  useFrame((_, delta) => {
    if (!mesh.current) return
    if (remoteMode) {
      mesh.current.count = remote ? remote.positions.length / 3 : 0
      if (!remote) return
      if (remotePositions.current?.length !== remote.positions.length) remotePositions.current = new Float32Array(remote.positions)
      const shown = remotePositions.current
      const blend = Math.min(1, delta * 12)
      for (let i = 0; i < remote.positions.length / 3; i++) {
        const j = i * 3
        shown[j] += (remote.positions[j] - shown[j]) * blend
        shown[j + 1] += (remote.positions[j + 1] - shown[j + 1]) * blend
        shown[j + 2] += (remote.positions[j + 2] - shown[j + 2]) * blend
        matrix.makeScale(remote.radius, remote.radius, remote.radius)
        matrix.setPosition(shown[j], shown[j + 1], shown[j + 2])
        mesh.current.setMatrixAt(i, matrix)
      }
      mesh.current.instanceMatrix.needsUpdate = true
      return
    }
    remotePositions.current = null
    const state = simulation.current
    mesh.current.count = state?.balls.length ?? 0
    if (!state) return
    const alpha = state.interpolation
    for (let i = 0; i < state.balls.length; i++) {
      const j = i * 3
      const q = state.balls[i].rotation()
      matrix.makeRotationFromQuaternion(orientation.set(q.x, q.y, q.z, q.w))
      matrix.scale(scale.setScalar(state.radius))
      matrix.setPosition(
        state.previousPositions[j] + (state.positions[j] - state.previousPositions[j]) * alpha,
        state.previousPositions[j + 1] + (state.positions[j + 1] - state.previousPositions[j + 1]) * alpha,
        state.previousPositions[j + 2] + (state.positions[j + 2] - state.previousPositions[j + 2]) * alpha,
      )
      mesh.current.setMatrixAt(i, matrix)
    }
    mesh.current.instanceMatrix.needsUpdate = true
  })

  // Spheres remain in an inertial frame, separate from the rotating drum group.
  return <instancedMesh ref={mesh} args={[undefined, undefined, DRIVE.maxBalls]}
    position={[0, 2.1, 0]} frustumCulled={false} castShadow receiveShadow>
    <sphereGeometry args={[1, 20, 14]} />
    <meshStandardMaterial metalness={0.55} roughness={0.32} />
  </instancedMesh>
}
