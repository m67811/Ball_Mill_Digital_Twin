import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Html, Instance, Instances, RoundedBox } from '@react-three/drei'
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Plane, Vector2, Vector3 } from 'three'
import type { Group } from 'three'
import { GrindingMedia } from './GrindingMedia'
import type { GrindingSimulation } from './grindingPhysics'
import { MEDIA } from './millPhysicsConfig'
import type { DriveProfile, PhysicsStatus, MillSetup, MillTelemetry } from './millPhysicsConfig'
import { MillReadouts } from './MillReadouts'
import type { RemoteModelState } from './modelRemote'
import type { ChartMetric, OpenChart, CloseChart } from './TelemetryCharts'

type Point = [number, number, number]
const steel = '#849c9c'
const painted = '#46636b'
const brass = '#cab17c'
const gearColor = '#a84c3f'
const cutPlanes = [new Plane(new Vector3(0, 0, -1), 0)]
const pitchRadius = 1.3
const pinionRadius = pitchRadius / 4
const driveY = 1.2
const driveZ = Math.sqrt((pitchRadius + pinionRadius) ** 2 - (2.1 - driveY) ** 2)
const toothCount = 64
const pinionPhase = 5 * Math.atan2(driveZ, driveY - 2.1) + Math.PI / 16
const angles = (count: number) => Array.from({ length: count }, (_, i) => i * Math.PI * 2 / count)

function Block({ at, size, color = painted }: { at: Point; size: Point; color?: string }) {
  return <RoundedBox position={at} args={size} radius={0.025} smoothness={2} castShadow receiveShadow>
    <meshStandardMaterial color={color} metalness={0.5} roughness={0.45} />
  </RoundedBox>
}

function Shaft({ at, radius, length, color = steel }: { at: Point; radius: number; length: number; color?: string }) {
  return <mesh position={at} rotation={[0, 0, -Math.PI / 2]} castShadow receiveShadow>
    <cylinderGeometry args={[radius, radius, length, 48]} />
    <meshStandardMaterial color={color} metalness={0.72} roughness={0.3} />
  </mesh>
}

// Closed radial profile creates a hollow annulus, not a solid disc.
function Ring({ at, inner, outer, width, color = steel, cut = false, arcStart = 0, arcLength = Math.PI * 2 }: {
  at: Point; inner: number; outer: number; width: number; color?: string; cut?: boolean; arcStart?: number; arcLength?: number
}) {
  const points = useMemo(() => [
    new Vector2(inner, -width / 2), new Vector2(outer, -width / 2),
    new Vector2(outer, width / 2), new Vector2(inner, width / 2),
    new Vector2(inner, -width / 2),
  ], [inner, outer, width])
  return <mesh position={at} rotation={[0, 0, -Math.PI / 2]} castShadow receiveShadow>
    <latheGeometry args={[points, 96, arcStart, arcLength]} />
    <meshStandardMaterial color={color} metalness={0.65} roughness={0.36}
      side={DoubleSide} clippingPlanes={cut ? cutPlanes : null} clipShadows />
  </mesh>
}

function FaceBolts({ x, radius, count = 16, cut = false }: { x: number; radius: number; count?: number; cut?: boolean }) {
  return <Instances limit={count} castShadow>
    <cylinderGeometry args={[0.042, 0.042, 0.065, 6]} />
    <meshStandardMaterial color={brass} metalness={0.72} roughness={0.32}
      clippingPlanes={cut ? cutPlanes : null} clipShadows />
    {angles(count).map((a, i) => <Instance key={i} position={[x, radius * Math.cos(a), radius * Math.sin(a)]} rotation={[0, 0, Math.PI / 2]} />)}
  </Instances>
}

function SpurGear({ radius, teeth, width, inner }: { radius: number; teeth: number; width: number; inner: number }) {
  return <>
    <Ring at={[0, 0, 0]} inner={inner} outer={radius - 0.04} width={width} color={gearColor} />
    <Instances limit={teeth} castShadow receiveShadow>
      <boxGeometry args={[width, 0.08, 2 * Math.PI * radius / teeth * 0.45]} />
      <meshStandardMaterial color="#b6c1b9" metalness={0.75} roughness={0.32} />
      {angles(teeth).map((a, i) => <Instance key={i} position={[0, radius * Math.cos(a), radius * Math.sin(a)]} rotation={[a, 0, 0]} />)}
    </Instances>
  </>
}

function Head({ side, cut }: { side: number; cut: boolean }) {
  const points = useMemo(() => [
    new Vector2(1.08, 0), new Vector2(0.38, 0.45),
    new Vector2(0.27, 0.45), new Vector2(0.98, 0), new Vector2(1.08, 0),
  ], [])
  return <group position={[side * 2.15, 0, 0]} rotation={[0, 0, side > 0 ? -Math.PI / 2 : Math.PI / 2]}>
    <mesh castShadow receiveShadow>
      <latheGeometry args={[points, 96]} />
      <meshStandardMaterial color="#65828a" side={DoubleSide} metalness={0.65} roughness={0.35}
        clippingPlanes={cut ? cutPlanes : null} clipShadows />
    </mesh>
  </group>
}

function Lining({ cut }: { cut: boolean }) {
  return <>
    {Array.from({ length: 8 }, (_, row) => angles(16).map((a, column) => (
      <mesh key={`${row}-${column}`} position={[-1.85 + row * 0.53, 0, 0]} rotation={[0, 0, -Math.PI / 2]} receiveShadow>
        <cylinderGeometry args={[MEDIA.innerRadius, MEDIA.innerRadius, 0.515, 6, 1, true, a + 0.015, Math.PI / 8 - 0.03]} />
        <meshStandardMaterial color={(row + column) % 2 ? '#394448' : '#455155'} side={DoubleSide}
          metalness={0.35} roughness={0.75} clippingPlanes={cut ? cutPlanes : null} clipShadows />
      </mesh>
    )))}
    <Instances limit={MEDIA.lifterCount} castShadow>
      <boxGeometry args={[MEDIA.lifterHalfLength * 2, MEDIA.lifterHalfSize * 2, MEDIA.lifterHalfSize * 2]} />
      <meshStandardMaterial color="#687374" metalness={0.5} roughness={0.6}
        clippingPlanes={cut ? cutPlanes : null} clipShadows />
      {angles(MEDIA.lifterCount).map((a, i) => <Instance key={i} position={[0, MEDIA.lifterRadius * Math.cos(a), MEDIA.lifterRadius * Math.sin(a)]} rotation={[a, 0, 0]} />)}
    </Instances>
    {[-1, 1].map(side => <group key={side}>
      <Ring at={[side * 2.10, 0, 0]} inner={0.27} outer={0.98} width={0.055} color="#555e5d" cut={cut} />
      <FaceBolts x={side * 2.06} radius={0.79} count={16} cut={cut} />
      {/* Retaining grate: the media stay in the chamber while feed may pass. */}
      {[-0.16, -0.08, 0, 0.08, 0.16].map(y => (
        <mesh key={y} position={[side * 2.10, y, 0]} castShadow>
          <boxGeometry args={[0.055, 0.025, 2 * Math.sqrt(0.27 ** 2 - y ** 2)]} />
          <meshStandardMaterial color="#6e7c7d" metalness={0.6} roughness={0.5}
            clippingPlanes={cut ? cutPlanes : null} clipShadows />
        </mesh>
      ))}
    </group>)}
  </>
}

function FeedScrew() {
  const geometry = useMemo(() => {
    const mesh = new BufferGeometry()
    const points: number[] = []
    const indices: number[] = []
    const segments = 192
    for (let i = 0; i <= segments; i++) {
      const t = i / segments
      const a = t * Math.PI * 2 * 3
      for (const radius of [0.075, 0.235]) points.push(2.38 + 1.5 * t, radius * Math.cos(a), radius * Math.sin(a))
      if (i < segments) {
        const j = i * 2
        indices.push(j, j + 1, j + 2, j + 1, j + 3, j + 2)
      }
    }
    mesh.setAttribute('position', new Float32BufferAttribute(points, 3))
    mesh.setIndex(indices)
    mesh.computeVertexNormals()
    return mesh
  }, [])
  return <>
    <Shaft at={[3.13, 0, 0]} radius={0.075} length={1.5} color="#a7b3b1" />
    <mesh geometry={geometry} castShadow>
      <meshStandardMaterial color="#c0aa76" side={DoubleSide} metalness={0.65} roughness={0.4} />
    </mesh>
  </>
}

function TrunnionBearing({ x, cut }: { x: number; cut: boolean }) {
  return <group position={[x, 0, 0]}>
    <Block at={[0, 0.6, 0]} size={[1.12, 0.18, 1.4]} color="#8a9c99" />
    <Block at={[0, 1.13, 0]} size={[0.74, 0.9, 0.86]} />
    <Block at={[0, 1.69, 0]} size={[0.78, 0.3, 1.08]} color="#526b70" />
    <Ring at={[0, 2.1, 0]} inner={0.36} outer={0.51} width={0.64} color="#647c7d"
      cut={cut} arcStart={0} arcLength={Math.PI} />
    <Ring at={[0, 2.1, 0]} inner={0.36} outer={0.51} width={0.64} color="#9aaea5"
      cut={cut} arcStart={Math.PI} arcLength={Math.PI} />
    <group position={[0, 2.1, 0]}>
      <FaceBolts x={0.34} radius={0.44} count={8} cut={cut} />
      <FaceBolts x={-0.34} radius={0.44} count={8} cut={cut} />
    </group>
    <Block at={[0, 2.1, 0.48]} size={[0.82, 0.08, 0.15]} color={steel} />
    <Block at={[0, 2.1, -0.48]} size={[0.82, 0.08, 0.15]} color={steel} />
  </group>
}

function Coupling({ x }: { x: number }) {
  return <group position={[x, 0, 0]}>
    <Shaft at={[-0.08, 0, 0]} radius={0.22} length={0.1} color={brass} />
    <Shaft at={[0.08, 0, 0]} radius={0.22} length={0.1} color={brass} />
    <Shaft at={[0, 0, 0]} radius={0.19} length={0.08} color="#273237" />
    <FaceBolts x={0.145} radius={0.16} count={6} />
  </group>
}

function Callout({ at, text }: { at: Point; text: string }) {
  return <Html position={at} center zIndexRange={[30, 0]} style={{ pointerEvents: 'none' }}>
    <div className="assembly-callout">{text}</div>
  </Html>
}

export function MillAssembly({ isRunning, targetRpm, driveProfile, pumpOn, cutaway, labels, onPhysicsStatus, setup, telemetry, onTelemetry, readouts, remote, remoteMode, chartsEnabled, activeMetric, onChartOpen, onChartClose }: {
  isRunning: boolean; targetRpm: number; cutaway: boolean; labels: boolean
  pumpOn: boolean
  driveProfile: DriveProfile
  onPhysicsStatus: (status: PhysicsStatus) => void
  setup: MillSetup; telemetry: MillTelemetry | null; onTelemetry: (value: MillTelemetry, elapsedSeconds: number) => void; readouts: boolean
  remote: RemoteModelState | null; remoteMode: boolean
  chartsEnabled: boolean; activeMetric?: ChartMetric; onChartOpen: OpenChart; onChartClose: CloseChart
}) {
  const drum = useRef<Group>(null)
  const pinion = useRef<Group>(null)
  const input = useRef<Group>(null)
  const simulation = useRef<GrindingSimulation | null>(null)
  const telemetryElapsed = useRef(0)
  const shownRemoteAngle = useRef<number | null>(null)

  useEffect(() => {
    let active = true
    let owned: GrindingSimulation | null = null
    import('./grindingPhysics').then(module => module.createGrindingSimulation(setup)).then(state => {
      if (!active) { state.dispose(); return }
      owned = state
      simulation.current = state
      onPhysicsStatus('ready')
    }).catch(error => {
      if (active) {
        console.error('Grinding media initialization failed:', error)
        onPhysicsStatus('error')
      }
    })
    return () => {
      active = false
      if (simulation.current === owned) simulation.current = null
      owned?.dispose()
    }
  }, [onPhysicsStatus, setup])

  useFrame((_, delta) => {
    if (remoteMode) {
      if (remote) {
        if (shownRemoteAngle.current === null) shownRemoteAngle.current = remote.angleRad
        shownRemoteAngle.current += (remote.angleRad - shownRemoteAngle.current) * Math.min(1, delta * 12)
        const angle = shownRemoteAngle.current
        if (drum.current) drum.current.rotation.x = angle
        if (pinion.current) pinion.current.rotation.x = -4 * angle + pinionPhase
        if (input.current) input.current.rotation.x = -24 * angle
      }
      return
    }
    shownRemoteAngle.current = null
    const state = simulation.current
    if (!state) return
    state.advance(delta, isRunning, targetRpm, driveProfile, pumpOn)
    const angle = state.renderAngle
    if (drum.current) drum.current.rotation.x = angle
    // Illustrative 64:16 tooth ratio. Input reduction is illustrative 6:1.
    if (pinion.current) pinion.current.rotation.x = -4 * angle + pinionPhase
    if (input.current) input.current.rotation.x = -24 * angle
    telemetryElapsed.current += Math.min(delta, 0.1)
    if (telemetryElapsed.current >= 0.1) {
      const elapsedSeconds = telemetryElapsed.current
      telemetryElapsed.current = 0
      onTelemetry(state.telemetry(), elapsedSeconds)
    }
  }, -1)

  return <>
    <GrindingMedia simulation={simulation} remote={remote} remoteMode={remoteMode} />
    {readouts && <MillReadouts setup={setup} telemetry={telemetry} chartsEnabled={chartsEnabled}
      activeMetric={activeMetric} onChartOpen={onChartOpen} onChartClose={onChartClose} />}
    {/* 8: mill foundation; 10: separate drive frame. */}
    <Block at={[0.25, 0.26, 0]} size={[8.1, 0.52, 2.05]} color="#495c5f" />
    <Block at={[-3.85, 0.35, driveZ]} size={[5.55, 0.7, 1.65]} color="#405557" />
    {[-0.87, 0.87].map(z => <Block key={z} at={[0.25, 0.49, z]} size={[7.8, 0.09, 0.15]} color={steel} />)}
    {[-3.1, 3.1].map(x => <TrunnionBearing key={x} x={x} cut={cutaway} />)}

    <group ref={drum} position={[0, 2.1, 0]}>
      <Ring at={[0, 0, 0]} inner={1.0} outer={1.08} width={4.3} color="#58717b" cut={cutaway} />
      <Lining cut={cutaway} />
      {[-1, 1].map(side => <group key={side}>
        <Head side={side} cut={cutaway} />
        <Ring at={[side * 2.15, 0, 0]} inner={0.98} outer={1.13} width={0.12} color={brass} cut={cutaway} />
        <FaceBolts x={side * 2.23} radius={1.045} count={24} cut={cutaway} />
        <Ring at={[side * 2.95, 0, 0]} inner={0.26} outer={0.35} width={0.7} cut={cutaway} />
      </group>)}
      <Instances limit={144} castShadow>
        <cylinderGeometry args={[0.052, 0.062, 0.11, 6]} />
        <meshStandardMaterial color={brass} metalness={0.72} roughness={0.35}
          clippingPlanes={cutaway ? cutPlanes : null} clipShadows />
        {Array.from({ length: 9 }, (_, row) => angles(16).map((a, column) =>
          <Instance key={`${row}-${column}`} position={[-1.8 + row * 0.45, 1.12 * Math.cos(a), 1.12 * Math.sin(a)]} rotation={[a, 0, 0]} />))}
      </Instances>
      <group position={[-1.94, 0, 0]}>
        <SpurGear radius={pitchRadius} teeth={toothCount} width={0.25} inner={1.06} />
        <FaceBolts x={0.15} radius={1.17} count={32} />
      </group>
      <group position={[0.68, 1.1, 0]}>
        <mesh position={[0, 0.05, 0]} castShadow>
          <boxGeometry args={[0.78, 0.11, 0.58]} />
          <meshStandardMaterial color="#354e55" metalness={0.65} roughness={0.4}
            clippingPlanes={cutaway ? cutPlanes : null} clipShadows />
        </mesh>
        <mesh position={[0, 0.13, 0]} castShadow>
          <boxGeometry args={[0.61, 0.065, 0.41]} />
          <meshStandardMaterial color="#879d98" metalness={0.65} roughness={0.4}
            clippingPlanes={cutaway ? cutPlanes : null} clipShadows />
        </mesh>
      </group>
      <FeedScrew />
    </group>

    {/* 3: stationary feeder casing with top hopper; 4: rotating helical flight inside. */}
    <group position={[0, 2.1, 0]}>
      <Ring at={[3.72, 0, 0]} inner={0.27} outer={0.32} width={0.95} color="#768d8b" cut={cutaway} />
      <Ring at={[4.18, 0, 0]} inner={0.27} outer={0.38} width={0.08} color={brass} cut={cutaway} />
      <mesh position={[3.83, 0.63, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <cylinderGeometry args={[0.5, 0.16, 0.7, 4, 1, true]} />
        <meshStandardMaterial color="#738d87" side={DoubleSide} metalness={0.5} roughness={0.5}
          clippingPlanes={cutaway ? cutPlanes : null} clipShadows />
      </mesh>
    </group>
    <Block at={[3.85, 1.05, -0.4]} size={[0.16, 1.1, 0.12]} />
    <Block at={[3.85, 1.05, 0.4]} size={[0.16, 1.1, 0.12]} />
    <Block at={[3.85, 1.58, 0]} size={[0.24, 0.12, 0.9]} />

    {/* Parallel shaft drive: motor → coupling → reducer → coupling → pinion → ring gear. */}
    <group position={[0, driveY, driveZ]}>
      <Shaft at={[-5.7, 0, 0]} radius={0.4} length={1.1} color="#398b89" />
      {Array.from({ length: 9 }, (_, i) => <Ring key={i} at={[-6.16 + i * 0.115, 0, 0]} inner={0.39} outer={0.44} width={0.035} color="#7bb3a8" />)}
      <Shaft at={[-6.29, 0, 0]} radius={0.43} length={0.12} color="#527b7a" />
      <Block at={[-5.7, 0.48, 0]} size={[0.44, 0.2, 0.38]} color="#427e78" />
      {[-6.05, -5.35].map(x => <Block key={x} at={[x, -0.38, 0]} size={[0.2, 0.22, 0.85]} color={steel} />)}
      <group ref={input}>
        <Shaft at={[-4.98, 0, 0]} radius={0.095} length={0.56} />
        <Coupling x={-4.99} />
      </group>
      <Block at={[-4.38, 0, 0]} size={[0.76, 0.75, 0.9]} color="#779152" />
      <Block at={[-4.38, -0.43, 0]} size={[0.98, 0.15, 1.1]} color="#566342" />
      <Block at={[-4.38, 0.4, 0]} size={[0.59, 0.09, 0.72]} color="#a1ac73" />
      <mesh position={[-4.38, 0, 0.48]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.27, 0.27, 0.08, 32]} />
        <meshStandardMaterial color="#afbc8d" metalness={0.6} roughness={0.4} />
      </mesh>
      <group ref={pinion} rotation={[pinionPhase, 0, 0]}>
        <Shaft at={[-2.625, 0, 0]} radius={0.11} length={2.8} />
        <Coupling x={-3.7} />
        <group position={[-1.94, 0, 0]}><SpurGear radius={pinionRadius} teeth={16} width={0.3} inner={0.1} /></group>
      </group>
      {[-3.15, -1.5].map(x => <group key={x} position={[x, 0, 0]}>
        <Block at={[0, -0.34, 0]} size={[0.43, 0.33, 0.56]} color="#637b6d" />
        <Ring at={[0, 0, 0]} inner={0.12} outer={0.24} width={0.32} color="#6e8577" />
        <Block at={[0, -0.48, 0]} size={[0.62, 0.08, 0.7]} color={steel} />
      </group>)}
    </group>

    {labels && <>
      <Callout at={[-5.7, 2.0, driveZ]} text="15 · Электродвигатель" />
      <Callout at={[-4.38, 2.0, driveZ]} text="13 · Редуктор" />
      <Callout at={[-1.94, 3.65, 0]} text="16–17 · Зубчатый венец" />
      <Callout at={[-1.94, 0.85, driveZ + 0.65]} text="12 · Ведущая шестерня" />
      <Callout at={[3.83, 3.4, 0]} text="3 · Загрузка" />
      <Callout at={[3.1, 1.35, 0.75]} text="5–6 · Подшипниковая опора" />
      {cutaway && <Callout at={[0, 2.4, 0]} text="2 · Футеровка / 9 · Торцевая броня" />}
    </>}
  </>
}
