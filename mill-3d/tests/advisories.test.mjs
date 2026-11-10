import test from 'node:test'
import assert from 'node:assert/strict'
import { modelAdvisories } from '../src/advisories.ts'

test('warning thresholds and lubrication apply only to their intended conditions', () => {
  const normal = { lubricationReady: false, motorCurrentA: 100, motorTempC: 30, gearboxTempC: 30, vibrationMmS: 1 }
  assert.deepEqual(modelAdvisories(normal, false), [])
  assert.equal(modelAdvisories(normal, true).length, 1)
  assert.deepEqual(modelAdvisories({ ...normal, lubricationReady: true }, true), [])
  assert.equal(modelAdvisories({ ...normal, motorCurrentA: 200, motorTempC: 80, gearboxTempC: 70, vibrationMmS: 4 }, true).length, 5)
})
