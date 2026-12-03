import assert from 'node:assert/strict'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import test from 'node:test'

test('background physics keeps updating the PLC without a browser and accepts a new load when stopped', { timeout: 45000 }, async () => {
  let running = true
  let control = { enabled: false, valid: false }
  let connectionId = 1
  let last = { speedRpm: 12, angleDeg: 154 }
  let writes = 0
  const plc = http.createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json')
    if (req.url === '/api/plc/status') return res.end(JSON.stringify({ connected: true, connectionId, control, values: { motorStart: running, millSpeedRpm: last.speedRpm, millAngleDeg: last.angleDeg } }))
    if (req.url === '/api/plc/telemetry') {
      let body = ''
      for await (const chunk of req) body += chunk
      last = JSON.parse(body)
      writes++
      return res.end('{}')
    }
    res.writeHead(404).end('{}')
  })
  plc.listen(0, '127.0.0.1')
  await once(plc, 'listening')
  const temp = http.createServer()
  temp.listen(0, '127.0.0.1')
  await once(temp, 'listening')
  const modelPort = temp.address().port
  await new Promise(resolve => temp.close(resolve))
  const env = { ...process.env, MILL_PLC_API: `http://127.0.0.1:${plc.address().port}/api/plc`, MILL_MODEL_PORT: String(modelPort) }
  const worker = spawn(process.execPath, ['src/modelService.mjs'], { cwd: process.cwd(), env, stdio: 'ignore' })
  const endpoint = `http://127.0.0.1:${modelPort}/api/model`
  const state = async () => (await fetch(`${endpoint}/state`)).json()
  try {
    let first
    for (let i = 0; i < 60; i++) {
      try { first = await state(); if (first.ready && first.lastWrite) break } catch { /* starting */ }
      await sleep(150)
    }
    assert.ok(first?.ready && first.lastWrite, 'model connected to mock PLC')
    const start = first.telemetry.angleDeg
    const previousWrites = writes
    await sleep(3500)
    const second = await state()
    const traveled = (second.telemetry.angleDeg - start + 360) % 360
    assert.ok(writes - previousWrites >= 8, 'PLC is updated repeatedly without a browser')
    assert.ok(traveled > 40 && traveled < 330, `angle advances: ${traveled}`)
    assert.ok(second.telemetry.rpm > 5, 'rotor continues to turn')
    assert.ok(second.plant.timeS > first.plant.timeS, 'bulk process advances without a browser')
    assert.ok(second.plant.feedMassKg < first.plant.feedMassKg)
    assert.ok(second.plant.feedDistanceM > first.plant.feedDistanceM)
    const plantSettings = { feedEnabled: false, productEnabled: true, feedRateTph: 18 }
    const plantResponse = await fetch(`${endpoint}/plant`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ settings: plantSettings }) })
    assert.equal(plantResponse.status, 200)
    const appliedSettings = (await state()).plant.settings
    for (const [key, value] of Object.entries(plantSettings)) assert.equal(appliedSettings[key], value)
    const badPlant = await fetch(`${endpoint}/plant`, { method: 'POST', body: JSON.stringify({ settings: { ...plantSettings, feedRateTph: 100 } }) })
    assert.equal(badPlant.status, 400)
    const beforeRefill = (await state()).plant.feedMassKg
    assert.equal((await fetch(`${endpoint}/plant`, { method: 'POST', body: JSON.stringify({ action: 'refill' }) })).status, 200)
    assert.ok((await state()).plant.feedMassKg > beforeRefill + 1900)
    const pumpResponse = await fetch(`${endpoint}/pump`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pumpOn: true }),
    })
    assert.equal(pumpResponse.status, 200)
    await sleep(500)
    const pumping = await state()
    assert.equal(pumping.telemetry.lubricationPumpOn, true)
    assert.ok(pumping.telemetry.oilPressureBar > 0)
    assert.equal(last.extended.lubricationPumpOn, true, 'pump state is offered for PLC exchange')
    const invalidPump = await fetch(`${endpoint}/pump`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pumpOn: 'false' }),
    })
    assert.equal(invalidPump.status, 400)
    control = { enabled: true, valid: true, pumpOn: false, speedEnabled: true, targetRpm: 9 }
    await sleep(500)
    const controlled = await state()
    assert.equal(controlled.telemetry.lubricationPumpOn, false)
    assert.equal(controlled.targetRpm, 9)
    const blockedPump = await fetch(`${endpoint}/pump`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pumpOn: true }),
    })
    assert.equal(blockedPump.status, 400)
    control = { enabled: true, valid: false, error: 'bad signature' }
    await sleep(500)
    assert.equal((await state()).telemetry.lubricationPumpOn, false, 'invalid PLC command never starts the pump')
    const profile = { startSeconds: 8, stopSeconds: 4 }
    const profileResponse = await fetch(`${endpoint}/drive-profile`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile }),
    })
    assert.equal(profileResponse.status, 200, 'profile can be changed while running')
    const withProfile = await state()
    assert.deepEqual(withProfile.driveProfile, profile)
    assert.ok(withProfile.telemetry.rpm > 5, 'changing the profile does not reset the running simulation')
    const invalidProfile = await fetch(`${endpoint}/drive-profile`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: { ...profile, stopSeconds: 0 } }),
    })
    assert.equal(invalidProfile.status, 400)
    assert.deepEqual((await state()).driveProfile, profile)
    running = false
    let stopped = false
    for (let i = 0; i < 70; i++) {
      await sleep(200)
      if ((await state()).telemetry.brakeHeld) { stopped = true; break }
    }
    assert.ok(stopped, 'PLC stop brakes the model')
    const setup = { ...second.setup, diameterMm: 120, count: 100 }
    const result = await fetch(`${endpoint}/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ setup }) })
    assert.equal(result.status, 200)
    const updated = await state()
    assert.equal(updated.positions.length, 300)
    assert.equal(updated.setup.diameterMm, 120)
    connectionId++
    last = { speedRpm: 0, angleDeg: 77 }
    let reconnected
    for (let i = 0; i < 30; i++) {
      await sleep(150)
      reconnected = await state()
      if (Math.abs(reconnected.telemetry.angleDeg - 77) < .1) break
    }
    assert.ok(Math.abs(reconnected.telemetry.angleDeg - 77) < .1, 'new PLC seeds a fresh model from its own state')
    assert.equal(reconnected.telemetry.rpm, 0)
    assert.equal(reconnected.plant.feedMassKg, 4800, 'new PLC connection resets the bulk process')
    connectionId++
    last = { speedRpm: 200, angleDeg: 45 }
    let invalidSeed
    for (let i = 0; i < 20; i++) {
      await sleep(150)
      invalidSeed = await state()
      if (invalidSeed.lastError?.includes('начальные скорость или угол')) break
    }
    assert.ok(invalidSeed.lastError?.includes('начальные скорость или угол'))
    const writesAtInvalidSeed = writes
    await sleep(500)
    assert.equal(writes, writesAtInvalidSeed, 'invalid PLC speed must never be written back')
    last = { speedRpm: 0, angleDeg: 45 }
    let recovered
    for (let i = 0; i < 20; i++) {
      await sleep(150)
      recovered = await state()
      if (recovered.connected && Math.abs(recovered.telemetry.angleDeg - 45) < .1) break
    }
    assert.ok(recovered.connected && Math.abs(recovered.telemetry.angleDeg - 45) < .1, 'corrected PLC state can recover')
  } finally {
    worker.kill()
    await new Promise(resolve => plc.close(resolve))
  }
})
