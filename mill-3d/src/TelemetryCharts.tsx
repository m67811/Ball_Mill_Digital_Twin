import type { ReactNode } from 'react'
import { chartAreas, chartPath } from './telemetryHistory'
import type { TelemetrySample } from './telemetryHistory'
import type { MillTelemetry } from './millPhysicsConfig'

export type ChartMetric = 'rpm' | 'motorPowerKw' | 'motorElectricalKw' | 'motorCurrentA' | 'motorTempC' | 'gearboxTempC' | 'vibrationMmS' | 'oilPressureBar' | 'oilTempC' | 'motorTorqueNm' | 'brakePowerKw' | 'torqueNm' | 'tangentialForceN' | 'loadTorqueNm'
export type ChartSelection = { metric: ChartMetric; anchor: HTMLElement; left: number; top: number; width: number }
export type OpenChart = (metric: ChartMetric, anchor: HTMLElement) => void
export type CloseChart = (anchor: HTMLElement) => void

const metrics: Record<ChartMetric, { title: string; unit: string; field: keyof MillTelemetry; scale: number }> = {
  rpm: { title: 'Скорость барабана', unit: 'об/мин', field: 'rpm', scale: 1 },
  motorPowerKw: { title: 'Мощность на валу', unit: 'кВт', field: 'motorPowerKw', scale: 1 },
  motorElectricalKw: { title: 'Потребляемая мощность', unit: 'кВт', field: 'motorElectricalKw', scale: 1 },
  motorCurrentA: { title: 'Ток двигателя', unit: 'А', field: 'motorCurrentA', scale: 1 },
  motorTempC: { title: 'Температура двигателя', unit: '°C', field: 'motorTempC', scale: 1 },
  gearboxTempC: { title: 'Температура редуктора', unit: '°C', field: 'gearboxTempC', scale: 1 },
  vibrationMmS: { title: 'Учебная вибрация', unit: 'мм/с', field: 'vibrationMmS', scale: 1 },
  oilPressureBar: { title: 'Давление масла', unit: 'бар', field: 'oilPressureBar', scale: 1 },
  oilTempC: { title: 'Температура масла', unit: '°C', field: 'oilTempC', scale: 1 },
  motorTorqueNm: { title: 'Момент двигателя', unit: 'Н·м', field: 'motorTorqueNm', scale: 1 },
  brakePowerKw: { title: 'Мощность торможения', unit: 'кВт', field: 'brakePowerKw', scale: 1 },
  torqueNm: { title: 'Момент барабана', unit: 'кН·м', field: 'torqueNm', scale: 0.001 },
  tangentialForceN: { title: 'Окружная сила', unit: 'кН', field: 'tangentialForceN', scale: 0.001 },
  loadTorqueNm: { title: 'Момент сопротивления', unit: 'кН·м', field: 'loadTorqueNm', scale: 0.001 },
}

export function ChartTrigger({ enabled, metric, activeMetric, onOpen, onClose, className, children }: {
  enabled: boolean; metric: ChartMetric; activeMetric?: ChartMetric; onOpen: OpenChart; onClose: CloseChart; className?: string; children: ReactNode
}) {
  if (!enabled) return <span className={className}>{children}</span>
  return <button type="button" className={`chart-trigger ${className ?? ''}`}
    aria-label={`${metrics[metric].title}: показать график`}
    aria-describedby={activeMetric === metric ? 'telemetry-chart' : undefined}
    onPointerDown={event => event.stopPropagation()}
    onPointerEnter={event => onOpen(metric, event.currentTarget)}
    onPointerLeave={event => { if (event.pointerType !== 'touch' && document.activeElement !== event.currentTarget) onClose(event.currentTarget) }}
    onFocus={event => onOpen(metric, event.currentTarget)}
    onBlur={event => onClose(event.currentTarget)}
    onKeyDown={event => { if (event.key === 'Escape') { onClose(event.currentTarget); event.currentTarget.blur() } }}>
    {children}<span className="chart-trigger-icon" aria-hidden="true">↗</span>
  </button>
}

const fmt = (value: number, digits = 1) => value.toLocaleString('ru-RU', { maximumFractionDigits: digits })

export function TelemetryChart({ selection, samples, available }: {
  selection: ChartSelection; samples: TelemetrySample[]; available: boolean
}) {
  const metric = metrics[selection.metric]
  const getValue = (sample: TelemetrySample) => Number(sample.values[metric.field]) * metric.scale
  const values = samples.map(getValue)
  const references = selection.metric === 'rpm' ? samples.map(sample => sample.values.commandRpm) : []
  const rawMin = Math.min(0, ...values, ...references)
  const rawMax = Math.max(0, ...values, ...references)
  const span = rawMax - rawMin
  const low = rawMin < 0 ? rawMin - Math.max(span * 0.08, 0.1) : 0
  const high = rawMax > 0 ? rawMax + Math.max(span * 0.08, 0.1) : (rawMin < 0 ? 0 : 1)
  const width = 244, height = 100
  const mainPath = chartPath(samples, getValue, low, high, width, height)
  const areas = chartAreas(samples, getValue, low, high, width, height)
  const referencePath = selection.metric === 'rpm'
    ? chartPath(samples, sample => sample.values.commandRpm, low, high, width, height) : ''
  const current = values.at(-1)
  const duration = samples.length > 1 ? (samples[samples.length - 1].timeMs - samples[0].timeMs) / 1000 : 0
  const zeroY = height - (0 - low) / (high - low) * height
  const status = !available ? 'Нет данных' : samples.length === 0 ? 'Ожидание' : 'Обновляется'
  const valueDigits = current !== undefined && Math.abs(current) > 0 && Math.abs(current) < 1 ? 2 : 1
  const axisDigits = high - low < 1 ? 2 : high - low < 10 ? 1 : 0
  const displayValue = available && current !== undefined ? fmt(current, valueDigits) : '—'
  const elapsed = (seconds: number) => seconds > 0 ? `−${fmt(seconds, seconds < 10 ? 1 : 0)} с` : '0 с'

  return <div id="telemetry-chart" className={`telemetry-chart${available ? '' : ' chart-stale'}`} role="tooltip" style={{ left: selection.left, top: selection.top, width: selection.width }}>
    <div className="chart-topline"><span>ПЕРЕХОДНЫЙ ПРОЦЕСС</span>
      <span className="chart-status"><i aria-hidden="true" />{status}</span></div>
    <div className="chart-header"><strong>{metric.title}</strong>
      <div className="chart-value" aria-label={`${displayValue} ${metric.unit}`}><b>{displayValue}</b><span>{metric.unit}</span></div></div>
    <div className="chart-plot">
      <div className="chart-axis"><span>{fmt(high, axisDigits)}</span><span>{fmt((high + low) / 2, axisDigits)}</span><span>{fmt(low, axisDigits)}</span></div>
      <div className="chart-canvas"><svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="chart-area-gradient" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#7fe0ba" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#7fe0ba" stopOpacity="0.015" />
        </linearGradient></defs>
        {[0, 0.25, 0.5, 0.75, 1].map(position => <line key={position} className="chart-grid" x1="0" x2={width} y1={height * position} y2={height * position} />)}
        <line className="chart-zero" x1="0" x2={width} y1={zeroY} y2={zeroY} />
        {areas.map((area, index) => <path key={index} className="chart-area" d={area} />)}
        {referencePath && <path className="chart-reference" d={referencePath} />}
        {mainPath && <path className="chart-line" d={mainPath} />}
        {current !== undefined && <circle className="chart-dot-halo" cx={samples.length === 1 ? 0 : width}
          cy={height - (current - low) / (high - low) * height} r="5" />}
        {current !== undefined && <circle className="chart-dot" cx={samples.length === 1 ? 0 : width}
          cy={height - (current - low) / (high - low) * height} r="2.5" />}
      </svg></div>
    </div>
    <div className="chart-time"><span>{elapsed(duration)}</span>{duration >= 1 && <span>{elapsed(duration / 2)}</span>}<span>{available ? 'сейчас' : 'последняя точка'}</span></div>
    {selection.metric === 'rpm' && <div className="chart-legend"><span>Фактическая</span><span>Задание привода</span></div>}
    <div className="chart-note">{!available ? 'Нет актуальной телеметрии' : samples.length < 2 ? 'Накапливаем данные…' : 'Последние данные модели'}</div>
  </div>
}
