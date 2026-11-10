import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const vite = await createServer({ configFile: false, server: { middlewareMode: true, watch: { ignored: ['**/*'] } }, appType: 'custom' })
const { PlcSignals } = await vite.ssrLoadModule('/src/PlcSignals.tsx')
test.after(async () => { await vite.close() })

const extendedValues = { motorCurrentA: 987.6, motorElectricalKw: 56, motorPowerKw: 51, motorTempC: 42,
  gearboxTempC: 38, vibrationMmS: 1.5, mediaMassKg: 9000, solidPercent: 12, runningSeconds: 75,
  updateCounter: 54321, oilPressureBar: 2.2, oilTempC: 30, lubricationPumpOn: true, lubricationReady: true }
const status = { connected: true, values: { bearingTempC: 25, motorReady: true, startCmd: false, stopCmd: false,
  millSpeedRpm: 12, millAngleDeg: 30, motorStart: true },
  extended: { enabled: true, fresh: true, error: null, values: extendedValues },
  control: { enabled: true, valid: true, pumpOn: true, speedEnabled: false, targetRpm: 17 } }
const html = value => renderToStaticMarkup(React.createElement(PlcSignals, { status: value }))

test('signal map shows actual PLC values and the last successful extended write', () => {
  const text = html(status)
  assert.match(text, /DB100\.DBX4\.1/)
  assert.match(text, /DB101\.DBX0\.0/)
  assert.match(text, /DB102\.DBD56/)
  assert.match(text, /DB103\.DBD8/)
  assert.match(text, /987,6 А/)
  assert.match(text, /54.321/)
  assert.match(text, /17 об\/мин/)
  assert.match(text, /последняя успешная запись моста/)
})

test('disconnected, disabled or failed optional blocks never show old values', () => {
  for (const next of [
    { ...status, connected: false },
    { ...status, extended: { ...status.extended, enabled: false } },
    { ...status, extended: { ...status.extended, error: 'write failed' } },
    { ...status, extended: { ...status.extended, fresh: false } },
  ]) {
    const text = html(next)
    assert.doesNotMatch(text, /987,6 А/)
    assert.doesNotMatch(text, /54.321/)
  }
  const oldBridge = html({ ...status, extended: { enabled: true, fresh: true, error: null } })
  assert.match(oldBridge, /нет данных/)
})
