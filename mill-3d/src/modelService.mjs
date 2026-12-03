// The simulation runs outside the browser so PLC data continue in the background.
import http from 'node:http'
import { performance } from 'node:perf_hooks'
import { createGrindingSimulation } from './grindingPhysics.ts'
import { DEFAULT_DRIVE_PROFILE, DEFAULT_SETUP, setupSummary, validateDriveProfile, validateSetup } from './millPhysicsConfig.ts'
import { createPlantProcess } from './plantProcess.ts'

const api = process.env.MILL_PLC_API || 'http://127.0.0.1:8765/api/plc'
const port = Number(process.env.MILL_MODEL_PORT || 8766)
const allowedOrigins = new Set(['http://localhost:5173', 'http://127.0.0.1:5173'])
const parentPid = Number(process.argv[2])
let simulation = await createGrindingSimulation(DEFAULT_SETUP)
let plant = createPlantProcess()
let setup = { ...DEFAULT_SETUP }
let targetRpm = 12
let driveProfile = { ...DEFAULT_DRIVE_PROFILE }
let pumpOn = false
let plcControl = { enabled: false, valid: false }
let motorOn = false
let seeded = false
let connectionId = null
let connected = false
let lastWrite = null
let lastError = null
let changingSetup = false
let lastTick = performance.now()

const modelTimer = setInterval(() => {
  const now = performance.now()
  const elapsed = Math.max(0, (now - lastTick) / 1000)
  lastTick = now
  if (!changingSetup) {
    simulation.advance(elapsed, motorOn && connected, targetRpm, driveProfile, pumpOn)
    plant.advance(elapsed, simulation.telemetry().rpm, motorOn,
      Boolean(seeded && connected && lastWrite && Date.now() - lastWrite < 2500))
  }
}, 25)

let exchanging = false
const exchangeTimer = setInterval(async () => {
  if (exchanging || changingSetup) return
  exchanging = true
  try {
    const response = await fetch(`${api}/status`, { signal: AbortSignal.timeout(1500) })
    if (!response.ok) throw new Error(`Мост: HTTP ${response.status}`)
    const status = await response.json()
    connected = Boolean(status.connected && status.values)
    motorOn = connected && Boolean(status.values.motorStart)
    plcControl = status.control || { enabled: false, valid: false }
    if (plcControl.enabled) {
      pumpOn = connected && plcControl.valid && Boolean(plcControl.pumpOn)
      if (connected && plcControl.valid && plcControl.speedEnabled) targetRpm = plcControl.targetRpm
    }
    if (!connected) { lastWrite = null; lastError = 'ПЛК не подключён'; return }
    if (seeded && status.connectionId != null && connectionId !== status.connectionId) {
      // A new PLC connection must not inherit the previous CPU's physical state.
      changingSetup = true
      try {
        const previous = simulation
        simulation = await createGrindingSimulation(setup)
        previous.dispose()
        plant = createPlantProcess()
        lastWrite = null
        seeded = false
      } finally { changingSetup = false; lastTick = performance.now() }
    }
    if (!seeded) {
      const speed = status.values.millSpeedRpm, angle = status.values.millAngleDeg
      if (!Number.isFinite(speed) || speed < 0 || speed > 35 || !Number.isFinite(angle)) {
        throw new Error('Некорректные начальные скорость или угол DB100: проверьте значения ПЛК.')
      }
      simulation.initializeMotion(speed, angle)
      seeded = true
      connectionId = status.connectionId ?? null
    }
    const value = simulation.telemetry()
    const plantValue = plant.telemetry()
    const plantFresh = seeded && connected && lastWrite && Date.now() - lastWrite < 2500
    const written = await fetch(`${api}/telemetry`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Mill-Token': process.env.MILL_MODEL_TOKEN || '' },
      body: JSON.stringify({ connectionId: status.connectionId, speedRpm: Math.max(0, value.rpm), angleDeg: value.angleDeg,
        extended: { motorCurrentA: value.motorCurrentA, motorElectricalKw: value.motorElectricalKw,
          motorPowerKw: value.motorPowerKw, motorTempC: value.motorTempC, gearboxTempC: value.gearboxTempC,
          vibrationMmS: value.vibrationMmS, mediaMassKg: setupSummary(setup).mediaMassKg,
          solidPercent: setupSummary(setup).solidPercent, runningSeconds: value.runningSeconds,
          oilPressureBar: value.oilPressureBar, oilTempC: value.oilTempC,
          lubricationPumpOn: value.lubricationPumpOn, lubricationReady: value.lubricationReady },
        plant: plantFresh ? { feedMassKg: plantValue.feedMassKg, productMassKg: plantValue.productMassKg,
          feedFlowTph: plantValue.feedFlowTph, productFlowTph: plantValue.productFlowTph,
          waterLevelPct: plantValue.waterLevelPct, waterFlowM3h: plantValue.waterFlowM3h,
          airFlowM3h: plantValue.airFlowM3h, returnFlowTph: plantValue.returnFlowTph,
          returnPct: plantValue.settings.returnPct, waterRunning: plantValue.waterFlowM3h > 0,
          aspirationRunning: plantValue.aspirationRunning, productHigh: plantValue.productHigh } : null }),
      signal: AbortSignal.timeout(1500),
    })
    if (!written.ok) throw new Error(`Запись DB100: HTTP ${written.status}`)
    lastWrite = Date.now()
    lastError = null
  } catch (error) {
    connected = false
    lastWrite = null
    motorOn = false
    if (plcControl.enabled) pumpOn = false
    lastError = error instanceof Error ? error.message : String(error)
  } finally { exchanging = false }
}, 200)

function reply(req, res, status, value) {
  const origin = req.headers.origin
  if (origin && allowedOrigins.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.writeHead(status)
  res.end(JSON.stringify(value))
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'OPTIONS') return reply(req, res, 200, {})
    if (req.method === 'GET' && req.url === '/api/model/state') {
      return reply(req, res, 200, {
        ready: seeded && !changingSetup, connected, lastWrite, lastError, targetRpm, driveProfile, plcControl,
        setup, radius: simulation.radius, angleRad: simulation.angle,
        telemetry: simulation.telemetry(), plant: plant.telemetry(), positions: Array.from(simulation.positions),
      })
    }
    if (req.method === 'POST' && (req.url === '/api/model/target' || req.url === '/api/model/setup' || req.url === '/api/model/drive-profile' || req.url === '/api/model/pump' || req.url === '/api/model/plant')) {
      let body = ''
      for await (const chunk of req) {
        body += chunk
        if (body.length > 4096) throw new Error('Слишком большой запрос')
      }
      const data = JSON.parse(body)
      if (req.url === '/api/model/plant') {
        if (!seeded || !connected || !lastWrite || Date.now() - lastWrite >= 2500) throw new Error('Нет свежей связи с мельницей.')
        if (data.settings && data.action) throw new Error('Выберите настройку или действие.')
        if (data.settings) plant.configure(data.settings)
        else if (data.action === 'refill' || data.action === 'ship' || data.action === 'refillWater') plant.action(data.action)
        else throw new Error('Неизвестная команда цеха.')
      } else if (req.url === '/api/model/pump') {
        if (plcControl.enabled) throw new Error('Насосом управляет DB103; измените команду в ПЛК.')
        if (typeof data.pumpOn !== 'boolean') throw new Error('Ожидается логическое состояние насоса.')
        pumpOn = data.pumpOn
      } else if (req.url === '/api/model/target') {
        if (plcControl.enabled && plcControl.valid && plcControl.speedEnabled) throw new Error('Скорость задаётся через DB103.')
        const value = Number(data.targetRpm)
        if (!Number.isFinite(value) || value < 1 || value > 30) throw new Error('Скорость: от 1 до 30 об/мин')
        targetRpm = value
      } else if (req.url === '/api/model/drive-profile') {
        const invalid = validateDriveProfile(data.profile)
        if (invalid) throw new Error(invalid)
        driveProfile = { startSeconds: data.profile.startSeconds, stopSeconds: data.profile.stopSeconds }
      } else {
        const invalid = validateSetup(data.setup)
        if (invalid) throw new Error(invalid)
        if (motorOn || !simulation.telemetry().brakeHeld) throw new Error('Остановите барабан перед изменением загрузки')
        changingSetup = true
        try {
          const old = simulation
          const next = await createGrindingSimulation(data.setup)
          next.initializeMotion(0, old.telemetry().angleDeg)
          simulation = next
          setup = { ...data.setup }
          old.dispose()
        } finally { changingSetup = false; lastTick = performance.now() }
      }
      return reply(req, res, 200, { ok: true })
    }
    reply(req, res, 404, { error: 'Маршрут не найден' })
  } catch (error) { reply(req, res, 400, { error: error instanceof Error ? error.message : String(error) }) }
})

server.listen(port, '127.0.0.1', () => console.log(`Фоновая модель запущена: 127.0.0.1:${port}`))
if (parentPid > 0) setInterval(() => {
  try { process.kill(parentPid, 0) } catch { server.close(); clearInterval(modelTimer); clearInterval(exchangeTimer); simulation.dispose(); process.exit(0) }
}, 2000).unref()
