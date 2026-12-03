import { memo, useEffect, useMemo, useRef } from 'react'
import type { ComponentRef, RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { DoubleSide, Matrix4, Quaternion, Vector3 } from 'three'
import { plantViews } from './plantViews'
import type { PlantView } from './plantViews'
import type { PlantTelemetry } from './plantProcess'
import type { MillTelemetry } from './millPhysicsConfig'
import { tags } from './signalTags'

type Point = [number, number, number]
const teal = '#498b89'
const frame = '#51676d'
const gold = '#dfb35d'

function Box({ at, size, color = frame }: { at: Point; size: Point; color?: string }) {
  return <mesh position={at} castShadow receiveShadow>
    <boxGeometry args={size} /><meshStandardMaterial color={color} roughness={0.6} metalness={0.35} />
  </mesh>
}

function Tube({ from, to, radius = 0.07, color = frame }: { from: Point; to: Point; radius?: number; color?: string }) {
  const { center, rotation, length } = useMemo(() => {
    const start = new Vector3(...from), end = new Vector3(...to)
    const direction = end.clone().sub(start)
    return { center: start.add(end).multiplyScalar(0.5), length: direction.length(),
      rotation: new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize()) }
  }, [from, to])
  return <mesh position={center} quaternion={rotation} castShadow>
    <cylinderGeometry args={[radius, radius, length, 12]} />
    <meshStandardMaterial color={color} metalness={0.5} roughness={0.45} />
  </mesh>
}

const annotations: { at: Point; code: string; title: string; views: PlantView[] }[] = [
  { at: [10, 5.1, 0], code: '01 / ПОДАЧА', title: 'Бункер сырья', views: ['overview', 'feed'] },
  { at: [0, 4.3, 0], code: '02 / ИЗМЕЛЬЧЕНИЕ', title: 'Шаровая мельница', views: ['overview'] },
  { at: [-11, 5.2, -3], code: '03 / ПРОДУКТ', title: 'Приёмный бункер', views: ['overview', 'product'] },
  { at: [-8.75, 5.9, -3], code: 'EL-01', title: 'Ковшовый элеватор', views: ['product'] },
  { at: [6.5, 3.8, 0], code: 'ST-102 / IT-102', title: 'Подающий конвейер', views: ['feed'] },
  { at: [-5.7, 2.3, -1.2], code: 'ST-302 / IT-302', title: 'Отводящий конвейер', views: ['product'] },
  { at: [5, 2.5, -4.3], code: '04 / ВОДА', title: 'Бак и насос', views: ['overview'] },
  { at: [-4.8, 4.1, -4.7], code: '05 / АСПИРАЦИЯ', title: 'Фильтр и вентилятор', views: ['overview'] },
  { at: [-10, 6.1, -3], code: '06 / КЛАССИФИКАЦИЯ', title: 'Разделение и возврат', views: ['overview', 'product'] },
]

// Labels belong to the main React DOM tree; camera updates only their projection.
export function WorkshopLabels({ overlayRef, view, visible, value, available, millTelemetry, millAvailable, showReadings }: {
  overlayRef: RefObject<HTMLDivElement | null>; view: PlantView; visible: boolean; value: PlantTelemetry | null; available: boolean
  millTelemetry: MillTelemetry | null; millAvailable: boolean; showReadings: boolean
}) {
  const f = (x: number, digits = 1) => x.toLocaleString('ru-RU', { minimumFractionDigits: digits, maximumFractionDigits: digits })
  const readings = !available || !value ? [
    'LT-101 · – · FT-101 · –', '', 'LT-301 · – · FT-301 · –',
    'ST-303 · – · IT-303 · – · ZS-303 · –',
    'ST-102 · – · IT-102 · –', 'ST-302 · – · IT-302 · –',
  ] : [
    `LT-101 · ${f(value.feedLevelPct)} % · FT-101 · ${f(value.feedFlowTph)} т/ч`, '',
    `LT-301 · ${f(value.productLevelPct)} % · FT-301 · ${f(value.productFlowTph)} т/ч`,
    `ST-303 · ${f(value.elevatorSpeedMs, 2)} м/с · IT-303 · ${f(value.elevatorCurrentA)} А · ZS-303 · ${value.elevatorRotation ? 'Вращение' : 'Остановлен'}`,
    `ST-102 · ${f(value.feedSpeedMs, 2)} м/с · IT-102 · ${f(value.feedCurrentA)} А`,
    `ST-302 · ${f(value.productSpeedMs, 2)} м/с · IT-302 · ${f(value.productCurrentA)} А`,
  ]
  const millReading = millAvailable && millTelemetry
    ? `${tags.rpm} · ${f(millTelemetry.rpm)} об/мин · ${tags.motorPowerKw} · ${f(millTelemetry.motorPowerKw)} кВт`
    : `${tags.rpm} · – · ${tags.motorPowerKw} · –`
  return <div className="plant-labels" ref={overlayRef} hidden={!visible}>
    {annotations.map((label, i) => <div className="plant-label-anchor" key={label.code} hidden={!label.views.includes(view)}>
      <div className="plant-tag"><b>{label.code}</b><span>{label.title}</span>{i < readings.length && (showReadings || i > 2) && <small>{i === 1 ? millReading : readings[i]}</small>}</div>
    </div>)}
  </div>
}

export function WorkshopLabelTracking({ overlayRef }: { overlayRef: RefObject<HTMLDivElement | null> }) {
  const point = useMemo(() => new Vector3(), [])
  useFrame(({ camera, size }) => {
    const nodes = overlayRef.current?.children
    if (!nodes) return
    annotations.forEach((label, i) => {
      const node = nodes[i] as HTMLElement
      if (node.hidden) return
      point.set(...label.at).project(camera)
      node.style.visibility = Math.abs(point.z) > 1 || Math.abs(point.x) > 1.1 || Math.abs(point.y) > 1.1 ? 'hidden' : 'visible'
      node.style.transform = `translate(${(point.x + 1) * size.width / 2}px, ${(1 - point.y) * size.height / 2}px)`
    })
  })
  return null
}

function Legs({ x, z, height, width = 1.8 }: { x: number; z: number; height: number; width?: number }) {
  return <>{[-1, 1].flatMap(a => [-1, 1].map(b => {
    const px = x + a * width / 2, pz = z + b * width / 2
    return <group key={`${a}:${b}`}>
      <Box at={[px, height / 2, pz]} size={[0.13, height, 0.13]} />
      <Box at={[px, 0.08, pz]} size={[0.4, 0.16, 0.4]} color="#88938e" />
    </group>
  }))}
    <Tube from={[x - width / 2, 0.3, z - width / 2]} to={[x + width / 2, height - 0.15, z - width / 2]} radius={0.04} />
    <Tube from={[x + width / 2, 0.3, z - width / 2]} to={[x - width / 2, height - 0.15, z - width / 2]} radius={0.04} />
  </>
}

function Conveyor({ from, to, width = 0.8 }: { from: Point; to: Point; width?: number }) {
  const start = new Vector3(...from), end = new Vector3(...to)
  const length = start.distanceTo(end)
  const forward = end.clone().sub(start).normalize()
  const across = new Vector3().crossVectors(forward, new Vector3(0, 1, 0)).normalize()
  const up = new Vector3().crossVectors(across, forward).normalize()
  const rotation = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(forward, up, across))
  return <>
    <group position={start.add(end).multiplyScalar(0.5)} quaternion={rotation}>
      <Box at={[0, -0.13, 0]} size={[length, 0.16, width]} color="#1e2d32" />
      <Box at={[0, 0, 0]} size={[length, 0.065, width - 0.1]} color="#26393c" />
      {[-1, 1].map(side => <Box key={side} at={[0, 0.11, side * width / 2]} size={[length, 0.26, 0.065]} color={teal} />)}
      {Array.from({ length: Math.ceil(length / 0.45) }, (_, i) => {
        const x = -length / 2 + 0.18 + i * 0.45
        return <group key={i}>
          <Tube from={[x, -0.17, -width / 2 - 0.06]} to={[x, -0.17, width / 2 + 0.06]} radius={0.07} color="#81918c" />
        </group>
      })}
      <Box at={[length / 2 - 0.15, -0.13, width / 2 + 0.22]} size={[0.48, 0.32, 0.35]} color={gold} />
    </group>
    {[0.15, 0.55, 0.9].map(t => {
      const p = new Vector3(...from).lerp(new Vector3(...to), t)
      return <Legs key={t} x={p.x} z={p.z} height={p.y - 0.22} width={width + 0.3} />
    })}
  </>
}

function FeedStation() {
  return <>
    <Legs x={10} z={0} height={3.6} width={2.1} />
    <mesh position={[10, 3.15, 0]} rotation={[0, Math.PI / 4, 0]} castShadow receiveShadow>
      <cylinderGeometry args={[1.56, 0.35, 1.35, 4, 1, true]} />
      <meshStandardMaterial color={teal} side={DoubleSide} metalness={0.4} roughness={0.6} transparent opacity={0.4} depthWrite={false} />
    </mesh>
    <mesh position={[10, 4.12, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
      <cylinderGeometry args={[1.56, 1.56, 0.6, 4, 1, true]} />
      <meshStandardMaterial color={teal} side={DoubleSide} metalness={0.4} roughness={0.6} transparent opacity={0.4} depthWrite={false} />
    </mesh>
    {[-1.12, 1.12].map(z => <Box key={z} at={[10, 4.44, z]} size={[2.35, 0.09, 0.09]} color={gold} />)}
    <Box at={[10, 2.42, 0]} size={[0.65, 0.2, 0.65]} color={gold} />
    <Box at={[10, 2.22, 0]} size={[1, 0.24, 0.68]} color={frame} />
    <Box at={[10, 2.22, 0.55]} size={[0.44, 0.3, 0.4]} color={teal} />
    <Conveyor from={[10.35, 1.93, 0]} to={[3.83, 3.38, 0]} />
    <Tube from={[3.83, 3.35, 0]} to={[3.83, 2.99, 0]} radius={0.19} color={gold} />
  </>
}

function ProductStation() {
  return <>
    {/* Outlet sits behind the parallel shaft drive, leaving its service area clear. */}
    <Tube from={[-3.35, 2.1, 0]} to={[-3.85, 2.1, 0]} radius={0.27} />
    <Tube from={[-3.85, 2.1, 0]} to={[-4.25, 1.4, -0.5]} radius={0.24} color={gold} />
    <Conveyor from={[-4.25, 1.16, -0.5]} to={[-8.5, 0.9, -3]} />
    <Box at={[-8.75, 0.18, -3]} size={[1.6, 0.36, 1.4]} color="#677a7b" />
    {[-0.27, 0.27].map(x => <group key={x}>
      <Box at={[-8.75 + x, 2.65, -3.15]} size={[0.44, 4.8, 0.34]} color={teal} />
      <mesh position={[-8.75 + x, 2.65, -2.79]}><boxGeometry args={[0.44, 4.8, 0.32]} />
        <meshStandardMaterial color={teal} transparent opacity={0.18} depthWrite={false} /></mesh>
    </group>)}
    <Box at={[-8.75, 5.05, -3]} size={[1.1, 0.8, 0.85]} color={teal} />
    <Tube from={[-8.75, 5.05, -2.5]} to={[-8.75, 5.05, -2.1]} radius={0.24} color={gold} />
    <Tube from={[-9.12, 5.2, -3]} to={[-11, 4.6, -3]} radius={0.2} />
    <Legs x={-11} z={-3} height={2.65} width={1.65} />
    <mesh position={[-11, 3.55, -3]} castShadow receiveShadow>
      <cylinderGeometry args={[1.05, 1.05, 2.05, 32, 1, true, Math.PI / 4, Math.PI * 1.5]} />
      <meshStandardMaterial color="#adb9b5" metalness={0.5} roughness={0.5} side={DoubleSide} />
    </mesh>
    <mesh position={[-11, 1.95, -3]} castShadow>
      <cylinderGeometry args={[1.05, 0.19, 1.15, 32, 1, true, Math.PI / 4, Math.PI * 1.5]} />
      <meshStandardMaterial color={teal} metalness={0.4} roughness={0.55} side={DoubleSide} />
    </mesh>
    {[2.55, 4.55].map(y => <mesh key={y} position={[-11, y, -3]} rotation={[Math.PI / 2, 0, 0]}>
      <torusGeometry args={[1.06, 0.045, 6, 32]} /><meshStandardMaterial color={gold} />
    </mesh>)}
    <Box at={[-11, 1.27, -3]} size={[0.5, 0.2, 0.5]} color={gold} />
    <Box at={[-11, 0.45, -3]} size={[1.25, 0.8, 1.2]} color="#687d83" />
    {/* Access ladder on the elevator casing. */}
    {[-0.23, 0.23].map(x => <Tube key={x} from={[-8.75 + x, 0.3, -2.47]} to={[-8.75 + x, 5.55, -2.47]} radius={0.025} color={gold} />)}
    {Array.from({ length: 17 }, (_, i) => <Tube key={i} from={[-8.98, 0.45 + i * 0.3, -2.47]} to={[-8.52, 0.45 + i * 0.3, -2.47]} radius={0.025} color={gold} />)}
  </>
}

function Building() {
  return <>
    <Box at={[0, -0.16, -0.8]} size={[28, 0.3, 13]} color="#34474d" />
    {/* Open front and roof keep the equipment visible from every preset. */}
    {[-13, -6.5, 0, 6.5, 13].map(x => <group key={x}>
      <Box at={[x, 3.7, -6.3]} size={[0.22, 7.4, 0.35]} />
      <Box at={[x, 0.14, -6.3]} size={[0.7, 0.28, 0.7]} color="#7b8b89" />
      <Tube from={[x, 6.6, -6.3]} to={[x + (x === 13 ? -1.2 : 1.2), 7.3, -6.3]} />
    </group>)}
    {[2.2, 5.5, 7.3].map(y => <Box key={y} at={[0, y, -6.3]} size={[26.3, 0.16, 0.18]} />)}
    <Box at={[0, 0.8, -6.4]} size={[26, 1.6, 0.15]} color="#3d5258" />
    {[-9.75, -3.25, 3.25, 9.75].map(x => <group key={x}>
      <Box at={[x, 6.95, -6]} size={[2.3, 0.12, 0.35]} color="#d2e8e0" />
      <Box at={[x, 0.01, 4.1]} size={[5.6, 0.02, 0.06]} color={gold} />
    </group>)}
    {/* Pedestrian route and service exclusion lines. */}
    {[-1, 1].map(side => <Box key={side} at={[side * 13.1, 0.01, -0.3]} size={[0.06, 0.02, 8.8]} color={gold} />)}
    {Array.from({ length: 22 }, (_, i) => <Box key={i} at={[-12.6 + i * 1.2, 0.015, 5.2]} size={[0.55, 0.02, 0.07]} color="#8ca9a4" />)}
    <Box at={[1, 0.7, -5.4]} size={[2.5, 1.4, 0.65]} color="#9aaead" />
    {[-0.8, 0, 0.8].map(x => <group key={x}>
      <Box at={[1 + x, 1.1, -5.06]} size={[0.45, 0.25, 0.025]} color="#173e48" />
      <Box at={[1.22 + x, 0.65, -5.05]} size={[0.035, 0.16, 0.03]} color={gold} />
    </group>)}
  </>
}

// Additional equipment is schematic; the return path is represented symbolically.
function Utilities() {
  return <>
    <mesh position={[5, 1.1, -4.3]} castShadow><cylinderGeometry args={[0.8, 0.8, 2.2, 24]} /><meshStandardMaterial color="#5b9cac" metalness={0.4} roughness={0.5} /></mesh>
    <Tube from={[5, 0.3, -4.3]} to={[3.7, 0.3, -4.3]} radius={0.09} color="#68b9d1" />
    <Box at={[3.5, 0.3, -4.3]} size={[0.5, 0.5, 0.5]} color="#498b89" />
    <Tube from={[3.5, 0.3, -4.3]} to={[3.5, 3.4, -4.3]} radius={0.09} color="#68b9d1" />
    <Tube from={[3.5, 3.4, -4.3]} to={[2.6, 3.4, -1.2]} radius={0.09} color="#68b9d1" />
    <Box at={[-4.8, 2.1, -4.7]} size={[1.2, 3.3, 1.2]} color="#8d9c9a" />
    <Box at={[-3.3, 0.55, -4.7]} size={[1, 1.1, 1]} color="#dfb35d" />
    <Tube from={[-3.3, 1.1, -4.7]} to={[-4.8, 3.8, -4.7]} radius={0.2} />
    <Tube from={[-4.8, 3.3, -4.7]} to={[-1, 4.7, -1.3]} radius={0.16} />
    <mesh position={[-10, 5.05, -3]} castShadow><cylinderGeometry args={[0.45, 0.24, 0.8, 16]} /><meshStandardMaterial color="#dfb35d" metalness={0.4} roughness={0.5} /></mesh>
    <Tube from={[-10, 4.75, -3]} to={[-3.2, 3.4, -3]} radius={0.08} color="#c4a978" />
  </>
}

export const WorkshopScene = memo(function WorkshopScene() {
  return <group>
    <Building /><FeedStation /><ProductStation /><Utilities />
  </group>
})

export function WorkshopCamera({ view, revision }: { view: PlantView; revision: number }) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null)
  const { camera, size } = useThree()
  const transition = useRef<{ position: Vector3; target: Vector3; remaining: number } | null>(null)
  useEffect(() => {
    const preset = plantViews[view]
    const target = new Vector3(...preset.target)
    const scale = Math.max(1, Math.min(2.5, 1.45 / (size.width / size.height)))
    const position = new Vector3(...preset.position).sub(target).multiplyScalar(scale).add(target)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      camera.position.copy(position)
      controls.current?.target.copy(target)
      controls.current?.update()
      transition.current = null
    } else transition.current = { position, target, remaining: 1.5 }
  }, [camera, view, revision, size.width, size.height])
  useFrame((_, delta) => {
    const next = transition.current
    if (!next || !controls.current) return
    const alpha = 1 - Math.exp(-6 * delta)
    camera.position.lerp(next.position, alpha)
    controls.current.target.lerp(next.target, alpha)
    next.remaining -= delta
    if (next.remaining <= 0) {
      camera.position.copy(next.position)
      controls.current.target.copy(next.target)
      transition.current = null
    }
    controls.current.update()
  })
  return <OrbitControls ref={controls} target={[-0.9, 1.55, 0.45]} minDistance={4} maxDistance={95}
    maxPolarAngle={Math.PI / 2 - 0.04} enableDamping onStart={() => { transition.current = null }} />
}
