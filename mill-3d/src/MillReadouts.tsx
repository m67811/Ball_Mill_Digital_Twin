import { Html } from '@react-three/drei'
import { MEDIA, setupSummary } from './millPhysicsConfig'
import type { MillSetup, MillTelemetry } from './millPhysicsConfig'
import type { ReactNode } from 'react'
import { ChartTrigger } from './TelemetryCharts'
import type { ChartMetric, OpenChart, CloseChart } from './TelemetryCharts'
import { tags } from './signalTags'

const format = (value: number | undefined, digits = 1) => value === undefined ? '–'
  : value.toLocaleString('ru-RU', { minimumFractionDigits: digits, maximumFractionDigits: digits })

function Readout({ at, title, children, interactive = false }: { at: [number, number, number]; title: string; children: ReactNode; interactive?: boolean }) {
  return <Html position={at} center zIndexRange={[30, 0]} style={{ pointerEvents: interactive ? 'auto' : 'none' }}>
    <div className="mill-readout"><strong>{title}</strong>{children}<i>расчёт</i></div>
  </Html>
}

export function MillReadouts({ setup, telemetry, chartsEnabled, activeMetric, onChartOpen, onChartClose }: {
  setup: MillSetup; telemetry: MillTelemetry | null; chartsEnabled: boolean; activeMetric?: ChartMetric
  onChartOpen: OpenChart; onChartClose: CloseChart
}) {
  const mass = setupSummary(setup)
  const defaultBearing = (setup.rotatingMassKg + mass.mediaMassKg) * MEDIA.gravity / 2
  return <>
    <Readout at={[0.6, 3.65, 0]} title="Барабан · загрузка">
      <span>{tags.mediaConfiguration} · {setup.count} × Ø {setup.diameterMm} мм</span>
      <span>{tags.mediaMass} · Шары: {format(mass.mediaMassKg / 1000, 2)} т</span>
      <span>{tags.mediaVolume} · Объём шаров: {format(mass.solidPercent)} %</span>
      <span>{tags.rotatingMass} · Барабан с шарами: {format((setup.rotatingMassKg + mass.mediaMassKg) / 1000, 2)} т</span>
    </Readout>
    <Readout at={[-5.7, 2.1, 1.35]} title="Привод" interactive={chartsEnabled}>
      <ChartTrigger enabled={chartsEnabled} metric="motorPowerKw" activeMetric={activeMetric} onOpen={onChartOpen} onClose={onChartClose}>{tags.motorPowerKw} · P вала: {format(telemetry?.motorPowerKw)} кВт</ChartTrigger>
      <ChartTrigger enabled={chartsEnabled} metric="motorCurrentA" activeMetric={activeMetric} onOpen={onChartOpen} onClose={onChartClose}>{tags.motorCurrentA} · Ток: {format(telemetry?.motorCurrentA)} А</ChartTrigger>
      <span>{tags.motorTempC} · Двигатель: {format(telemetry?.motorTempC)} °C</span>
      <span>{tags.gearboxTempC} · Редуктор: {format(telemetry?.gearboxTempC)} °C</span>
      <ChartTrigger enabled={chartsEnabled} metric="motorTorqueNm" activeMetric={activeMetric} onOpen={onChartOpen} onClose={onChartClose}>{tags.motorTorqueNm} · M двигателя: {format(telemetry?.motorTorqueNm, 0)} Н·м</ChartTrigger>
      {(chartsEnabled || (telemetry?.brakePowerKw ?? 0) > 0.1) && <ChartTrigger enabled={chartsEnabled} metric="brakePowerKw" activeMetric={activeMetric} onOpen={onChartOpen} onClose={onChartClose}>{tags.brakePowerKw} · Торможение: {format(telemetry?.brakePowerKw)} кВт</ChartTrigger>}
    </Readout>
    <Readout at={[-1.94, 2.65, 1.6]} title="Зубчатый венец" interactive={chartsEnabled}>
      <ChartTrigger enabled={chartsEnabled} metric="torqueNm" activeMetric={activeMetric} onOpen={onChartOpen} onClose={onChartClose}>{tags.torqueNm} · M барабана: {format(telemetry ? telemetry.torqueNm / 1000 : undefined)} кН·м</ChartTrigger>
      <ChartTrigger enabled={chartsEnabled} metric="tangentialForceN" activeMetric={activeMetric} onOpen={onChartOpen} onClose={onChartClose}>{tags.tangentialForceN} · F окружная: {format(telemetry ? telemetry.tangentialForceN / 1000 : undefined)} кН</ChartTrigger>
      <ChartTrigger enabled={chartsEnabled} metric="loadTorqueNm" activeMetric={activeMetric} onOpen={onChartOpen} onClose={onChartClose}>{tags.loadTorqueNm} · Сопротивление: {format(telemetry ? telemetry.loadTorqueNm / 1000 : undefined)} кН·м</ChartTrigger>
    </Readout>
    <Readout at={[-3.1, 1.6, -0.8]} title="Левая опора · статика">
      <span>{tags.leftBearingN} · R: {format((telemetry?.leftBearingN ?? defaultBearing) / 1000)} кН</span>
      <span>{tags.vibrationMmS} · Вибрация*: {format(telemetry?.vibrationMmS)} мм/с</span>
    </Readout>
    <Readout at={[3.1, 1.15, 0.9]} title="Правая опора · статика">
      <span>{tags.rightBearingN} · R: {format((telemetry?.rightBearingN ?? defaultBearing) / 1000)} кН</span>
    </Readout>
    <Readout at={[0.3, 0.35, 1.2]} title="Вся установка">
      <span>{tags.totalMass} · Масса: {format(mass.totalMassKg / 1000, 2)} т</span>
      <span>{tags.totalWeight} · Вес: {format(mass.weightN / 1000)} кН</span>
    </Readout>
  </>
}
