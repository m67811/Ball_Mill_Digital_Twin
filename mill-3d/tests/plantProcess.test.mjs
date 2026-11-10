import assert from 'node:assert/strict'
import test from 'node:test'
import { createPlantProcess, PLANT, DEFAULT_PLANT_SETTINGS } from '../src/plantProcess.ts'

const step = (model, seconds, rpm = 12, on = true) => {
  for (let i = 0; i < seconds * 10; i++) model.advance(0.1, rpm, on)
  return model.telemetry()
}
const balance = value => assert.ok(Math.abs(value.totalMassKg + value.shippedKg - value.addedKg - PLANT.initialFeedKg - PLANT.initialProductKg) < 1e-6, 'all transfers conserve bulk mass')

test('feed waits for the mill, material traverses the line with a delay and sensors follow the inventories', () => {
  const model = createPlantProcess()
  let value = step(model, 10, 0, false)
  assert.equal(value.feedFlowTph, 0)
  assert.equal(value.productMassKg, PLANT.initialProductKg)
  assert.equal(value.feedSpeedMs, 0)
  value = step(model, 4)
  assert.ok(value.feedMassKg < PLANT.initialFeedKg)
  assert.ok(value.feedFlowTph > 30)
  assert.ok(value.feedCurrentA > 0 && value.elevatorRotation)
  assert.ok(value.productMassKg - PLANT.initialProductKg < 0.05, 'product cannot instantly jump through transport and residence stages')
  value = step(model, 80)
  assert.ok(value.productMassKg > PLANT.initialProductKg + 300)
  assert.ok(value.productFlowTph > 30)
  assert.ok(value.millMassKg > 20)
  assert.ok(value.feedTempC > 25 && value.elevatorTempC > 25)
  assert.equal(value.feedLevelPct, value.feedMassKg / PLANT.feedCapacityKg * 100)
  balance(value)
})

test('feed setpoint changes flow and electrical load; stopped drives retain material', () => {
  const model = createPlantProcess()
  const full = step(model, 80)
  model.configure({ ...DEFAULT_PLANT_SETTINGS, feedRateTph: 9 })
  const low = step(model, 40)
  assert.ok(low.feedFlowTph < 10 && low.feedFlowTph > 8)
  assert.ok(low.feedCurrentA < full.feedCurrentA)
  model.configure({ ...DEFAULT_PLANT_SETTINGS, feedEnabled: false })
  const stopped = step(model, 20)
  assert.equal(stopped.feedSpeedMs, 0)
  assert.equal(stopped.feedCurrentA, 0)
  assert.ok(stopped.feedReason.includes('отключена'))
  assert.ok(stopped.feedBeltKg.reduce((a, b) => a + b, 0) > 0)
  balance(stopped)
})

test('disabling product transport blocks feeding, and restarting releases the process', () => {
  const model = createPlantProcess()
  step(model, 50)
  model.configure({ ...DEFAULT_PLANT_SETTINGS, productEnabled: false })
  const stopped = step(model, 20)
  assert.equal(stopped.productSpeedMs, 0)
  assert.equal(stopped.elevatorSpeedMs, 0)
  assert.equal(stopped.elevatorRotation, false)
  assert.ok(stopped.feedFlowTph < 0.001)
  assert.ok(stopped.feedReason.includes('разгрузка отключена'))
  balance(stopped)
  model.configure(DEFAULT_PLANT_SETTINGS)
  const restarted = step(model, 15)
  assert.ok(restarted.feedFlowTph > 30 && restarted.productFlowTph > 0)
  balance(restarted)
})

test('full product hopper trips upstream feed, cannot overflow and shipping permits recovery', () => {
  const model = createPlantProcess()
  let value
  for (let i = 0; i < 1200; i++) {
    if (model.telemetry().feedMassKg < 500) model.action('refill')
    value = step(model, 1)
    assert.ok(value.productMassKg <= PLANT.productCapacityKg + 1e-8)
    assert.ok(value.feedMassKg >= 0 && value.millMassKg <= PLANT.millCapacityKg + 1e-8)
    balance(value)
  }
  assert.ok(value.highLevelTrip)
  assert.ok(value.feedFlowTph < 0.001)
  assert.ok(value.feedReason.includes('высокий уровень'))
  model.action('ship')
  const recovered = step(model, 10)
  assert.equal(recovered.highLevelTrip, false)
  assert.ok(recovered.feedFlowTph > 30)
  balance(recovered)
})

test('empty feed hopper has no negative mass and refilling restores flow', () => {
  const model = createPlantProcess()
  for (let i = 0; i < 900; i++) {
    if (model.telemetry().productMassKg > 3000) model.action('ship')
    step(model, 1)
  }
  const empty = model.telemetry()
  assert.ok(empty.feedMassKg < 0.001)
  assert.ok(empty.feedLow && empty.feedFlowTph < 0.001)
  model.action('refill')
  const filled = step(model, 5)
  assert.ok(filled.feedMassKg > 1900 && filled.feedFlowTph > 30)
  balance(filled)
})

test('loss of source freezes transport and mass; recovery resumes, and invalid commands are rejected', () => {
  const model = createPlantProcess()
  const before = step(model, 50)
  model.advance(20, 12, true, false)
  const lost = model.telemetry()
  assert.equal(lost.totalMassKg, before.totalMassKg)
  assert.equal(lost.timeS, before.timeS)
  assert.equal(lost.productMassKg, before.productMassKg)
  assert.equal(lost.feedSpeedMs, 0)
  assert.equal(lost.elevatorRotation, false)
  assert.ok(lost.feedReason.includes('Нет свежих данных'))
  assert.throws(() => model.configure({ ...DEFAULT_PLANT_SETTINGS, feedRateTph: NaN }))
  assert.throws(() => model.configure({ ...DEFAULT_PLANT_SETTINGS, feedRateTph: 100 }))
  assert.throws(() => model.configure({ ...DEFAULT_PLANT_SETTINGS, feedEnabled: 'yes' }))
  assert.throws(() => model.action('unknown'))
  const resumed = step(model, 5)
  assert.ok(resumed.feedMassKg < lost.feedMassKg)
  balance(resumed)
})
