import assert from 'node:assert/strict'
import test from 'node:test'
import { appendTelemetry, chartAreas, chartPath, HISTORY_MS, SAMPLE_INTERVAL_MS } from '../src/telemetryHistory.ts'

const reading = {
  rpm: 12, commandRpm: 12, angleDeg: 0, torqueNm: 2000, loadTorqueNm: 1000,
  tangentialForceN: 500, motorTorqueNm: 100, motorPowerKw: 10, brakePowerKw: 0,
  motorElectricalKw: 12, motorCurrentA: 25, motorTempC: 30, gearboxTempC: 29, vibrationMmS: 1, runningSeconds: 100,
  oilPressureBar: 2, oilTempC: 30,
  leftBearingN: 1000, rightBearingN: 1000, inertiaKgM2: 2000, limited: false, brakeHeld: false,
}

test('history is sampled, bounded in time and rejects invalid telemetry', () => {
  let history = appendTelemetry([], 0, reading)
  assert.equal(appendTelemetry(history, 100, reading), history, 'samples closer than 200 ms are ignored')
  reading.rpm = 11
  assert.equal(history[0].values.rpm, 12, 'recorded samples are independent of later changes')
  assert.equal(appendTelemetry(history, 200, { ...reading, rpm: NaN }), history)
  const incomplete = { ...reading }
  delete incomplete.torqueNm
  assert.equal(appendTelemetry(history, 200, incomplete), history, 'missing readings do not create graph values')
  for (let t = SAMPLE_INTERVAL_MS; t <= HISTORY_MS + SAMPLE_INTERVAL_MS; t += SAMPLE_INTERVAL_MS) {
    history = appendTelemetry(history, t, reading)
  }
  assert.equal(history[0].timeMs, SAMPLE_INTERVAL_MS)
  assert.equal(history.at(-1).timeMs, HISTORY_MS + SAMPLE_INTERVAL_MS)
  assert.equal(history.length, HISTORY_MS / SAMPLE_INTERVAL_MS + 1)
})

test('chart path uses elapsed time and breaks the line across missing samples', () => {
  const samples = [0, 1000, 5000].map((timeMs, i) => ({ timeMs, values: { ...reading, rpm: i * 5 } }))
  assert.equal(chartPath([], sample => sample.values.rpm, 0, 10, 240, 90), '')
  assert.equal(chartPath(samples, sample => sample.values.rpm, 0, 10, 240, 90),
    'M0.00,90.00 L48.00,45.00 M240.00,0.00')
})

test('gradient areas end at the zero line and never fill telemetry gaps', () => {
  const samples = [0, 1000, 5000, 6000].map((timeMs, i) => ({ timeMs, values: { ...reading, rpm: i - 1 } }))
  const areas = chartAreas(samples, sample => sample.values.rpm, -2, 2, 240, 100)
  assert.deepEqual(areas, [
    'M0.00,50.00 L0.00,75.00 L40.00,50.00 L40.00,50.00 Z',
    'M200.00,50.00 L200.00,25.00 L240.00,0.00 L240.00,50.00 Z',
  ])
  assert.deepEqual(chartAreas(samples.slice(0, 1), sample => sample.values.rpm, -2, 2, 240, 100), [])
})
