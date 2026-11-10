import assert from 'node:assert/strict'
import test from 'node:test'
import { createGrindingSimulation } from '../src/grindingPhysics.ts'
import { MEDIA, DEFAULT_SETUP, packingSites, setupSummary, validateSetup } from '../src/millPhysicsConfig.ts'

test('size and count determine mass; packing limits reject invalid charges', () => {
  const small = setupSummary({ ...DEFAULT_SETUP, diameterMm: 120, count: 100 })
  const large = setupSummary({ ...DEFAULT_SETUP, diameterMm: 240, count: 100 })
  assert.ok(Math.abs(large.mediaMassKg / small.mediaMassKg - 8) < 1e-10)
  assert.equal(setupSummary({ ...DEFAULT_SETUP, diameterMm: 120, count: 200 }).mediaMassKg, small.mediaMassKg * 2)
  assert.equal(small.weightN, small.totalMassKg * MEDIA.gravity)
  for (const diameterMm of [80, 220, 260]) {
    const sites = packingSites(diameterMm)
    assert.ok(sites.length > 0 && sites.length <= 500)
    assert.equal(validateSetup({ ...DEFAULT_SETUP, diameterMm, count: sites.length }), null)
    assert.ok(validateSetup({ ...DEFAULT_SETUP, diameterMm, count: sites.length + 1 }))
    for (let i = 0; i < sites.length; i++) for (let j = 0; j < i; j++) {
      assert.ok(Math.hypot(...sites[i].map((v, k) => v - sites[j][k])) >= diameterMm / 1000)
    }
  }
  assert.ok(validateSetup({ ...DEFAULT_SETUP, count: -1 }))
  assert.ok(validateSetup({ ...DEFAULT_SETUP, rotatingMassKg: 40000 }))
})

test('larger media increase measured drive load; bearing forces balance rotating weight', async t => {
  const means = []
  for (const diameterMm of [120, 240]) {
    const setup = { ...DEFAULT_SETUP, diameterMm, count: 100 }
    const state = await createGrindingSimulation(setup)
    try {
      run(state, 3, false, 12)
      assert.ok(Math.abs(state.rotor.mass() - setup.rotatingMassKg) < 0.1)
      assert.ok(Math.abs(state.balls[0].mass() - setupSummary(setup).ballMassKg) < 0.001)
      run(state, 12, true, 12, () => {})
      let sum = 0
      for (let i = 0; i < 180; i++) {
        state.advance(1 / 60, true, 12)
        sum += state.telemetry().torqueNm
      }
      means.push(sum / 180)
      const reading = state.telemetry()
      const expectedWeight = (setup.rotatingMassKg + setupSummary(setup).mediaMassKg) * MEDIA.gravity
      assert.ok(Math.abs(reading.leftBearingN + reading.rightBearingN - expectedWeight) < 0.01)
    } finally { state.dispose() }
  }
  assert.ok(means[1] > means[0] * 2, JSON.stringify(means))
  t.diagnostic('Mean drum torque Nm, 120 / 240 mm: ' + means.join(' / '))
})

test('limited drive cannot impose speed on a heavy charge', async () => {
  const state = await createGrindingSimulation({ ...DEFAULT_SETUP, maxDrumTorqueNm: 1000 })
  try {
    run(state, 3, false, 18)
    run(state, 12, true, 18, () => {})
    assert.ok(state.telemetry().limited)
    assert.ok(state.rpm < 9)
    assert.ok(Math.abs(state.telemetry().torqueNm) <= 1000.01)
    run(state, 12, false, 18)
    assert.ok(state.telemetry().brakeHeld)
    assert.equal(state.rpm, 0)
  } finally { state.dispose() }
})

test('minimum and maximum sizes stay contained at maximum allowable count', async () => {
  for (const diameterMm of [80, 260]) {
    const state = await createGrindingSimulation({ ...DEFAULT_SETUP, diameterMm, count: packingSites(diameterMm).length })
    try {
      run(state, 3, false, 30)
      run(state, 17, true, 30, () => {})
    } finally { state.dispose() }
  }
  const empty = await createGrindingSimulation({ ...DEFAULT_SETUP, count: 0 })
  try {
    run(empty, 10, true, 12)
    assert.ok(Math.abs(empty.rpm - 12) < 0.5)
  } finally { empty.dispose() }
})

function stats(state) {
  assert.ok(Math.abs(state.rotor.angvel().x - state.rpm * Math.PI * 2 / 60) < 0.002,
    'actual rotor speed matches telemetry')
  const q = state.rotor.rotation()
  assert.ok(Math.abs(q.x * Math.sin(state.angle / 2) + q.w * Math.cos(state.angle / 2)) > 0.9999,
    'visible lifters stay synchronized with the physical rotor')
  let meanSpeed = 0
  let highest = -Infinity
  let meanY = 0
  let falling = 0
  for (const ball of state.balls) {
    const p = ball.translation()
    const v = ball.linvel()
    assert.ok([p.x, p.y, p.z, v.x, v.y, v.z].every(Number.isFinite), 'finite state')
    assert.ok(Math.abs(p.x) + state.radius <= MEDIA.halfLength + 0.015, 'end containment')
    assert.ok(Math.hypot(p.y, p.z) + state.radius <= MEDIA.innerRadius + 0.015,
      'radial containment: ' + (Math.hypot(p.y, p.z) + state.radius))
    assert.ok(Math.hypot(v.x, v.y, v.z) < 15, 'no spurious high-energy contact impulse')
    highest = Math.max(highest, p.y)
    meanY += p.y / state.balls.length
    meanSpeed += Math.hypot(v.x, v.y, v.z) / state.balls.length
    if (p.y > -0.45 && v.y < -0.35) falling++
  }
  return { meanSpeed, highest, meanY, falling }
}

function run(state, seconds, running, rpm, inspect) {
  for (let frame = 0; frame < Math.round(seconds * 60); frame++) {
    state.advance(1 / 60, running, rpm)
    if (frame % 6 === 0) inspect?.(stats(state))
  }
  return stats(state)
}

test('charge settles, is lifted and cascades, stays contained and settles after Stop', async t => {
  const state = await createGrindingSimulation()
  try {
    assert.equal(state.balls.length, MEDIA.count)
    // Verify a clean initial charge instead of relying on the solver to separate overlaps.
    for (let i = 0; i < state.balls.length; i++) {
      const a = state.balls[i].translation()
      for (let j = i + 1; j < state.balls.length; j++) {
        const b = state.balls[j].translation()
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) >= 2 * MEDIA.radius - 1e-5)
      }
    }
    const resting = run(state, 6, false, 12)
    assert.ok(resting.meanSpeed < 0.03, 'charge rests under gravity')
    assert.ok(resting.highest < 0, 'charge settles in the bottom half')
    const at12 = run(state, 10, true, 12)
    assert.ok(Math.abs(state.rpm - 12) < 1, 'drive tracks 12 rpm under load')
    assert.ok(at12.meanSpeed > 0.08, 'moving liner transfers motion to media')

    let fallingObserved = false
    let highestObserved = -Infinity
    const at24 = run(state, 12, true, 24, sample => {
      fallingObserved ||= sample.falling > 0
      highestObserved = Math.max(highestObserved, sample.highest)
    })
    assert.ok(Math.abs(state.rpm - 24) < 1, 'drive tracks 24 rpm under load')
    assert.ok(highestObserved > resting.highest + 0.3, 'lifters raise media above the resting bed')
    assert.ok(fallingObserved, 'lifted media detach and fall under gravity')

    // Exercise the top of the UI speed range and then a full deceleration.
    const at30 = run(state, 6, true, 30, () => {})
    run(state, 10, false, 30, () => {})
    assert.ok(state.rpm > 0, 'default braking is gradual')
    const stopped = run(state, 30, false, 30, () => {})
    assert.equal(state.rpm, 0)
    assert.ok(stopped.meanSpeed < 0.04, 'charge dissipates energy and rests after Stop')
    t.diagnostic(JSON.stringify({ resting, at12, at24, at30, highestObserved, stopped }))
  } finally { state.dispose() }
})

test('fixed stepping gives the same charge state at 30 and 60 display frames per second', async () => {
  const a = await createGrindingSimulation()
  const b = await createGrindingSimulation()
  try {
    for (let i = 0; i < 90; i++) a.advance(1 / 30, true, 18)
    for (let i = 0; i < 180; i++) b.advance(1 / 60, true, 18)
    assert.ok(Math.abs(a.rpm - b.rpm) < 1e-9)
    assert.ok(Math.abs(a.angle - b.angle) < 1e-9)
    for (let i = 0; i < a.positions.length; i++) assert.ok(Math.abs(a.positions[i] - b.positions[i]) < 1e-5)
    assert.ok(a.interpolation >= 0 && a.interpolation < 1)
    assert.ok(b.interpolation >= 0 && b.interpolation < 1)
  } finally { a.dispose(); b.dispose() }
})

test('drive profiles change startup and braking without resetting the charge', async () => {
  const fast = await createGrindingSimulation({ ...DEFAULT_SETUP, count: 100 })
  const slow = await createGrindingSimulation({ ...DEFAULT_SETUP, count: 100 })
  const fastProfile = { startSeconds: 4, stopSeconds: 3 }
  const slowProfile = { startSeconds: 12, stopSeconds: 25 }
  const step = (state, seconds, running, profile) => {
    for (let i = 0; i < seconds * 60; i++) state.advance(1 / 60, running, 12, profile)
  }
  try {
    step(fast, 4, true, fastProfile)
    step(slow, 4, true, slowProfile)
    assert.ok(fast.rpm > slow.rpm + 3, `start: fast=${fast.rpm}, slow=${slow.rpm}`)
    step(fast, 16, true, fastProfile)
    step(slow, 16, true, slowProfile)
    assert.ok(Math.abs(fast.rpm - slow.rpm) < 1, 'both drives reach the same target before stopping')
    step(fast, 4, false, fastProfile)
    step(slow, 4, false, slowProfile)
    assert.ok(fast.telemetry().brakeHeld, `fast stop: ${fast.rpm} rpm`)
    assert.ok(!slow.telemetry().brakeHeld && slow.rpm > fast.rpm + 1, `slow stop: ${slow.rpm} rpm`)
    let stopSeconds = 4
    while (!slow.telemetry().brakeHeld && stopSeconds < 40) {
      step(slow, 1, false, slowProfile)
      stopSeconds++
    }
    assert.ok(slow.telemetry().brakeHeld && slow.rpm === 0, 'slow stop eventually locks the drum')
    assert.ok(stopSeconds >= 15 && stopSeconds <= 35, `25-second profile stopped in ${stopSeconds}s`)
    assert.equal(slow.balls.length, 100)
  } finally { fast.dispose(); slow.dispose() }
})

test('a moving PLC state follows the stopping profile after initialization', async () => {
  const state = await createGrindingSimulation({ ...DEFAULT_SETUP, count: 0 })
  const profile = { startSeconds: 10, stopSeconds: 25 }
  try {
    state.initializeMotion(12, 45)
    for (let i = 0; i < 6 * 60; i++) state.advance(1 / 60, false, 12, profile)
    assert.ok(!state.telemetry().brakeHeld && state.rpm > 6, `speed after 6 seconds: ${state.rpm}`)
    for (let i = 0; i < 35 * 60; i++) state.advance(1 / 60, false, 12, profile)
    assert.equal(state.rpm, 0)
    assert.ok(state.telemetry().brakeHeld)
  } finally { state.dispose() }
})
