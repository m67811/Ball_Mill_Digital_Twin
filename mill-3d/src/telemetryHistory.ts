import type { MillTelemetry } from './millPhysicsConfig.ts'

export type TelemetrySample = { timeMs: number; values: MillTelemetry }

export const HISTORY_MS = 150_000
export const SAMPLE_INTERVAL_MS = 200
export const HISTORY_GAP_MS = 2_500
const chartFields = ['rpm', 'commandRpm', 'motorPowerKw', 'motorElectricalKw', 'motorCurrentA', 'motorTempC', 'gearboxTempC', 'vibrationMmS', 'oilPressureBar', 'oilTempC', 'motorTorqueNm', 'brakePowerKw', 'torqueNm', 'tangentialForceN', 'loadTorqueNm'] as const

// Samples use the browser's monotonic clock and are kept even while charts are hidden.
export function appendTelemetry(history: TelemetrySample[], timeMs: number, values: MillTelemetry): TelemetrySample[] {
  if (!Number.isFinite(timeMs) || !values || chartFields.some(field => !Number.isFinite(values[field]))
    || !Object.values(values).every(value => typeof value === 'boolean' || Number.isFinite(value))) return history
  const last = history.at(-1)
  if (last && timeMs - last.timeMs < SAMPLE_INTERVAL_MS) return history
  const cutoff = timeMs - HISTORY_MS
  return [...history.filter(sample => sample.timeMs >= cutoff), { timeMs, values: { ...values } }]
}

export function chartPath(samples: TelemetrySample[], value: (sample: TelemetrySample) => number,
  minValue: number, maxValue: number, width: number, height: number): string {
  if (samples.length === 0) return ''
  const first = samples[0].timeMs
  const duration = Math.max(1, samples[samples.length - 1].timeMs - first)
  const range = Math.max(1e-9, maxValue - minValue)
  return samples.map((sample, index) => {
    const x = (sample.timeMs - first) / duration * width
    const y = height - (value(sample) - minValue) / range * height
    const move = index === 0 || sample.timeMs - samples[index - 1].timeMs > HISTORY_GAP_MS
    return `${move ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`
  }).join(' ')
}

// Fill each continuous segment separately so a telemetry gap is never shaded as data.
export function chartAreas(samples: TelemetrySample[], value: (sample: TelemetrySample) => number,
  minValue: number, maxValue: number, width: number, height: number): string[] {
  if (samples.length < 2) return []
  const first = samples[0].timeMs
  const duration = Math.max(1, samples[samples.length - 1].timeMs - first)
  const range = Math.max(1e-9, maxValue - minValue)
  const x = (sample: TelemetrySample) => (sample.timeMs - first) / duration * width
  const y = (sample: TelemetrySample) => height - (value(sample) - minValue) / range * height
  const zeroY = Math.max(0, Math.min(height, height - (0 - minValue) / range * height))
  const areas: string[] = []
  let start = 0
  for (let end = 1; end <= samples.length; end++) {
    if (end < samples.length && samples[end].timeMs - samples[end - 1].timeMs <= HISTORY_GAP_MS) continue
    const segment = samples.slice(start, end)
    if (segment.length > 1) {
      const line = segment.map(sample => `L${x(sample).toFixed(2)},${y(sample).toFixed(2)}`).join(' ')
      areas.push(`M${x(segment[0]).toFixed(2)},${zeroY.toFixed(2)} ${line} L${x(segment[segment.length - 1]).toFixed(2)},${zeroY.toFixed(2)} Z`)
    }
    start = end
  }
  return areas
}
