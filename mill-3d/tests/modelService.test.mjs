import assert from 'node:assert/strict'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import test from 'node:test'

test('background physics keeps updating the PLC without a browser and accepts a new load when stopped', { timeout: 45000 }, async () => {
  let running = true
  let last = { speedRpm: 12, angleDeg: 154 }
  let writes = 0
  const plc = http.createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json')
    if (req.url === '/api/plc/status') return res.end(JSON.stringify({ connected: true, values: { motorStart: running, millSpeedRpm: last.speedRpm, millAngleDeg: last.angleDeg } }))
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
  } finally {
    worker.kill()
    await new Promise(resolve => plc.close(resolve))
  }
})
