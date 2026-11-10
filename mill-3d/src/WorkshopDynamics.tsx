import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Matrix4, Object3D, Quaternion, Vector3 } from 'three'
import type { Group, InstancedMesh } from 'three'
import type { PlantTelemetry } from './plantProcess'

type Point = [number, number, number]
const wrap = (x: number, length: number) => ((x % length) + length) % length

function BeltMotion({ from, to, distance, speed, cells, available }: {
  from: Point; to: Point; distance: number; speed: number; cells: number[]; available: boolean
}) {
  const stripes = useRef<InstancedMesh>(null), stones = useRef<InstancedMesh>(null)
  const elapsed = useRef({ distance, extra: 0 })
  const dummy = useMemo(() => new Object3D(), [])
  const transform = useMemo(() => {
    const a = new Vector3(...from), b = new Vector3(...to), forward = b.clone().sub(a).normalize()
    const across = new Vector3().crossVectors(forward, new Vector3(0, 1, 0)).normalize()
    const up = new Vector3().crossVectors(across, forward)
    return { length: a.distanceTo(b), center: a.add(b).multiplyScalar(0.5),
      rotation: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(forward, up, across)) }
  }, [from, to])
  useFrame((_, delta) => {
    if (!stripes.current || !stones.current) return
    if (elapsed.current.distance !== distance) elapsed.current = { distance, extra: 0 }
    elapsed.current.extra = available ? Math.min(0.3, elapsed.current.extra + delta) : 0
    const traveled = distance + (available ? speed * elapsed.current.extra : 0)
    for (let i = 0; i < 14; i++) {
      dummy.position.set(-transform.length / 2 + wrap(traveled + i * transform.length / 14, transform.length), 0.043, 0)
      dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix()
      stripes.current.setMatrixAt(i, dummy.matrix)
    }
    for (let i = 0; i < 96; i++) {
      const x = wrap(traveled + Math.floor(i / 4) * transform.length / 24, transform.length)
      const mass = cells[Math.min(cells.length - 1, Math.floor(x / transform.length * cells.length))] ?? 0
      const visible = mass > 0.02 + (i % 4) * 0.15
      const scale = visible ? Math.min(0.11, 0.045 + Math.sqrt(mass) * 0.015) : 0
      dummy.position.set(x - transform.length / 2, 0.09 + (i % 3) * 0.025, ((i % 4) - 1.5) * 0.125)
      dummy.rotation.set(i * 1.2, i * 2.1, i * 0.7); dummy.scale.setScalar(scale); dummy.updateMatrix()
      stones.current.setMatrixAt(i, dummy.matrix)
    }
    stripes.current.instanceMatrix.needsUpdate = stones.current.instanceMatrix.needsUpdate = true
  })
  return <group position={transform.center} quaternion={transform.rotation}>
    <instancedMesh ref={stripes} args={[undefined, undefined, 14]} frustumCulled={false}>
      <boxGeometry args={[0.035, 0.012, 0.58]} /><meshStandardMaterial color="#7d918b" roughness={0.8} />
    </instancedMesh>
    <instancedMesh ref={stones} args={[undefined, undefined, 96]} frustumCulled={false} castShadow>
      <dodecahedronGeometry args={[1, 0]} /><meshStandardMaterial color="#bd9f6c" roughness={0.95} />
    </instancedMesh>
  </group>
}

function HopperFill({ level, at, bottomRadius, topRadius, coneHeight, upperHeight, square = false }: {
  level: number; at: Point; bottomRadius: number; topRadius: number; coneHeight: number; upperHeight: number; square?: boolean
}) {
  const slope = (topRadius - bottomRadius) / coneHeight
  const coneVolume = (h: number) => bottomRadius ** 2 * h + bottomRadius * slope * h ** 2 + slope ** 2 * h ** 3 / 3
  const volume = (h: number) => coneVolume(Math.min(h, coneHeight)) + Math.max(0, h - coneHeight) * topRadius ** 2
  const target = volume(coneHeight + upperHeight) * Math.max(0, Math.min(1, level / 100))
  let lo = 0, hi = coneHeight + upperHeight
  for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (volume(mid) < target) lo = mid; else hi = mid }
  const height = (lo + hi) / 2, conical = Math.min(height, coneHeight), upper = Math.max(0, height - coneHeight)
  return <group position={at} rotation={[0, square ? Math.PI / 4 : 0, 0]}>
    <mesh position={[0, conical / 2, 0]} visible={level > 0.001}>
      <cylinderGeometry args={[bottomRadius + slope * conical, bottomRadius, Math.max(0.001, conical), square ? 4 : 32]} />
      <meshStandardMaterial color="#bba16e" roughness={0.95} />
    </mesh>
    <mesh position={[0, coneHeight + upper / 2, 0]} visible={upper > 0.001}>
      <cylinderGeometry args={[topRadius, topRadius, Math.max(0.001, upper), square ? 4 : 32]} />
      <meshStandardMaterial color="#bba16e" roughness={0.95} />
    </mesh>
  </group>
}

function ElevatorMotion({ value, available }: { value: PlantTelemetry; available: boolean }) {
  const buckets = useRef<Group>(null), wheel = useRef<Group>(null)
  const phase = useRef({ distance: value.elevatorDistanceM, extra: 0 })
  useFrame((_, delta) => {
    if (!buckets.current) return
    if (phase.current.distance !== value.elevatorDistanceM) phase.current = { distance: value.elevatorDistanceM, extra: 0 }
    phase.current.extra = available ? Math.min(0.3, phase.current.extra + delta) : 0
    const distance = value.elevatorDistanceM + (available ? value.elevatorSpeedMs * phase.current.extra : 0)
    buckets.current.children.forEach((bucket, i) => {
      const t = wrap(distance + i * 9.2 / 18, 9.2)
      const rising = t < 4.6, height = rising ? t : 9.2 - t
      bucket.position.set(rising ? -8.48 : -9.02, 0.45 + height, -2.61)
      bucket.rotation.z = rising ? 0 : Math.PI
      const cell = Math.min(15, Math.floor(height / 4.6 * 16))
      bucket.children[1].visible = rising && (value.elevatorKg[cell] ?? 0) > 0.03
    })
    if (wheel.current) wheel.current.rotation.z = -distance / 0.24
  })
  return <>
    <group ref={buckets}>{Array.from({ length: 18 }, (_, i) => <group key={i}>
      <mesh><boxGeometry args={[0.34, 0.14, 0.25]} /><meshStandardMaterial color="#d4b269" metalness={0.4} roughness={0.6} /></mesh>
      <mesh position={[0, 0.08, 0]}><dodecahedronGeometry args={[0.1]} /><meshStandardMaterial color="#ba9d69" roughness={1} /></mesh>
    </group>)}</group>
    <group position={[-8.75, 5.05, -2.07]}><group ref={wheel}>
      <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.25, 0.25, 0.06, 24]} /><meshStandardMaterial color="#d3ba7f" metalness={0.6} roughness={0.4} /></mesh>
      <mesh position={[0, 0, 0.04]}><boxGeometry args={[0.38, 0.045, 0.025]} /><meshStandardMaterial color="#263f49" /></mesh>
    </group></group>
  </>
}

function Instrument({ at, active = true }: { at: Point; active?: boolean }) {
  return <group position={at}>
    <mesh position={[0, -0.14, 0]}><cylinderGeometry args={[0.025, 0.025, 0.28, 8]} /><meshStandardMaterial color="#c0cfcb" metalness={0.7} roughness={0.3} /></mesh>
    <mesh><boxGeometry args={[0.18, 0.15, 0.13]} /><meshStandardMaterial color="#478cbe" metalness={0.4} roughness={0.4} /></mesh>
    <mesh position={[0, 0, 0.07]}><boxGeometry args={[0.11, 0.065, 0.015]} /><meshStandardMaterial color={active ? '#a4eccc' : '#e5a26c'} emissive={active ? '#51c59f' : '#b1723d'} emissiveIntensity={0.5} /></mesh>
  </group>
}

export function WorkshopDynamics({ value, available }: { value: PlantTelemetry | null; available: boolean }) {
  if (!value) return null
  return <>
    <HopperFill level={value.feedLevelPct} at={[10, 2.475, 0]} bottomRadius={0.34} topRadius={1.54} coneHeight={1.35} upperHeight={0.6} square />
    <HopperFill level={value.productLevelPct} at={[-11, 1.375, -3]} bottomRadius={0.18} topRadius={1.035} coneHeight={1.15} upperHeight={2.05} />
    <BeltMotion from={[10.35, 1.93, 0]} to={[3.83, 3.38, 0]} distance={value.feedDistanceM} speed={value.feedSpeedMs} cells={value.feedBeltKg} available={available} />
    <BeltMotion from={[-4.25, 1.16, -0.5]} to={[-8.5, 0.9, -3]} distance={value.productDistanceM} speed={value.productSpeedMs} cells={value.productBeltKg} available={available} />
    <ElevatorMotion value={value} available={available} />
    <Instrument at={[10, 4.55, 0.85]} active={available && !value.feedLow} />
    <Instrument at={[6.7, 2.98, 0.47]} active={available && value.feedSpeedMs > 0.05} />
    <Instrument at={[-5.8, 1.45, -0.92]} active={available && value.productSpeedMs > 0.05} />
    <Instrument at={[-8.75, 5.65, -2.8]} active={available && value.elevatorRotation} />
    <Instrument at={[-11, 4.7, -2.6]} active={available && !value.productHigh} />
  </>
}
