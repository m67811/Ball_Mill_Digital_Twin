import test from 'node:test'
import assert from 'node:assert/strict'
import { createGrindingSimulation } from '../src/grindingPhysics.ts'
import { DEFAULT_SETUP, MOTOR } from '../src/millPhysicsConfig.ts'

test('motor readings start safely, rise while running and cool after stop', async () => {
  const state = await createGrindingSimulation({ ...DEFAULT_SETUP, count: 0 })
  const step = (seconds, running) => {
    for (let i = 0; i < seconds * 30; i++) state.advance(1 / 30, running, 12)
  }
  try {
    let value = state.telemetry()
    assert.equal(value.motorCurrentA, 0)
    assert.equal(value.motorTempC, MOTOR.ambientC)
    step(25, true)
    value = state.telemetry()
    assert.ok(value.motorCurrentA >= MOTOR.idleCurrentA)
    assert.ok(value.motorElectricalKw > 0)
    assert.ok(value.motorTempC > MOTOR.ambientC)
    assert.ok(value.gearboxTempC > MOTOR.ambientC)
    assert.ok(value.vibrationMmS > 0)
    assert.ok(Math.abs(value.runningSeconds - 25) < 0.1)
    const hot = value.motorTempC
    step(45, false)
    value = state.telemetry()
    assert.equal(value.motorCurrentA, 0)
    assert.equal(value.motorElectricalKw, 0)
    assert.ok(value.motorTempC < hot)
    assert.ok(value.vibrationMmS < 0.1)
    assert.ok(Math.abs(value.runningSeconds - 25) < 0.1)
  } finally { state.dispose() }
})

test('lubrication pressure builds after pump start and drops after shutdown', async () => {
  const state = await createGrindingSimulation({ ...DEFAULT_SETUP, count: 0 })
  const step = (seconds, pump) => {
    for (let i = 0; i < seconds * 30; i++) state.advance(1 / 30, false, 12, undefined, pump)
  }
  try {
    assert.equal(state.telemetry().lubricationReady, false)
    step(1, true)
    assert.ok(state.telemetry().oilPressureBar > 0)
    assert.equal(state.telemetry().lubricationReady, false)
    step(5, true)
    assert.ok(state.telemetry().oilPressureBar > 1.5)
    assert.equal(state.telemetry().lubricationReady, true)
    assert.equal(state.telemetry().lubricationPumpOn, true)
    step(5, false)
    assert.equal(state.telemetry().lubricationPumpOn, false)
    assert.equal(state.telemetry().lubricationReady, false)
    assert.ok(state.telemetry().oilPressureBar > 0)
  } finally { state.dispose() }
})

test('heavier ball charge increases average power and motor current', async t => {
  const results = []
  for (const count of [50, 300]) {
    const state = await createGrindingSimulation({ ...DEFAULT_SETUP, count })
    try {
      for (let i = 0; i < 15 * 30; i++) state.advance(1 / 30, true, 12, undefined, true)
      let current = 0, power = 0
      for (let i = 0; i < 5 * 30; i++) {
        state.advance(1 / 30, true, 12, undefined, true)
        const telemetry = state.telemetry()
        current += telemetry.motorCurrentA / 150
        power += telemetry.motorElectricalKw / 150
      }
      results.push({ count, current, power })
    } finally { state.dispose() }
  }
  t.diagnostic(JSON.stringify(results))
  assert.ok(results[1].power > results[0].power, 'heavier charge draws more power')
  assert.ok(results[1].current > results[0].current, 'heavier charge draws more current')
})
