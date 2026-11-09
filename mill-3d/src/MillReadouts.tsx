import { Html } from '@react-three/drei'
import { MEDIA, setupSummary } from './millPhysicsConfig'
import type { MillSetup, MillTelemetry } from './millPhysicsConfig'
import type { ReactNode } from 'react'

const format = (value: number | undefined, digits = 1) => value === undefined ? '—'
  : value.toLocaleString('ru-RU', { minimumFractionDigits: digits, maximumFractionDigits: digits })

function Readout({ at, title, children }: { at: [number, number, number]; title: string; children: ReactNode }) {
  return <Html position={at} center zIndexRange={[30, 0]} style={{ pointerEvents: 'none' }}>
    <div className="mill-readout"><strong>{title}</strong>{children}<i>расчёт</i></div>
  </Html>
}

export function MillReadouts({ setup, telemetry }: { setup: MillSetup; telemetry: MillTelemetry | null }) {
  const mass = setupSummary(setup)
  const defaultBearing = (setup.rotatingMassKg + mass.mediaMassKg) * MEDIA.gravity / 2
  return <>
    <Readout at={[0.6, 3.65, 0]} title="Барабан · загрузка">
      <span>{setup.count} × Ø {setup.diameterMm} мм</span>
      <span>Шары: {format(mass.mediaMassKg / 1000, 2)} т</span>
      <span>Барабан с шарами: {format((setup.rotatingMassKg + mass.mediaMassKg) / 1000, 2)} т</span>
    </Readout>
    <Readout at={[-5.7, 2.1, 1.35]} title="Привод">
      <span>P вала: {format(telemetry?.motorPowerKw)} кВт</span>
      <span>M двигателя: {format(telemetry?.motorTorqueNm, 0)} Н·м</span>
      {(telemetry?.brakePowerKw ?? 0) > 0.1 && <span>Торможение: {format(telemetry?.brakePowerKw)} кВт</span>}
    </Readout>
    <Readout at={[-1.94, 2.65, 1.6]} title="Зубчатый венец">
      <span>M барабана: {format(telemetry ? telemetry.torqueNm / 1000 : undefined)} кН·м</span>
      <span>F окружная: {format(telemetry ? telemetry.tangentialForceN / 1000 : undefined)} кН</span>
      <span>Сопротивление: {format(telemetry ? telemetry.loadTorqueNm / 1000 : undefined)} кН·м</span>
    </Readout>
    <Readout at={[-3.1, 1.6, -0.8]} title="Левая опора · статика">
      <span>R: {format((telemetry?.leftBearingN ?? defaultBearing) / 1000)} кН</span>
    </Readout>
    <Readout at={[3.1, 1.15, 0.9]} title="Правая опора · статика">
      <span>R: {format((telemetry?.rightBearingN ?? defaultBearing) / 1000)} кН</span>
    </Readout>
    <Readout at={[0.3, 0.35, 1.2]} title="Вся установка">
      <span>Масса: {format(mass.totalMassKg / 1000, 2)} т</span>
      <span>Вес: {format(mass.weightN / 1000)} кН</span>
    </Readout>
  </>
}
