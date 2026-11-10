// The simulation runs outside the browser so PLC data continue in the background.
import http from 'node:http'
import { performance } from 'node:perf_hooks'
import { createGrindingSimulation } from './grindingPhysics.ts'
import { DEFAULT_DRIVE_PROFILE, DEFAULT_SETUP, validateDriveProfile, validateSetup } from './millPhysicsConfig.ts'

const api = process.env.MILL_PLC_API || 'http://127.0.0.1:8765/api/plc'
const port = Number(process.env.MILL_MODEL_PORT || 8766)
const allowedOrigins = new Set(['http://localhost:5173', 'http://127.0.0.1:5173'])
const parentPid = Number(process.argv[2])
let simulation = await createGrindingSimulation(DEFAULT_SETUP)
let setup = { ...DEFAULT_SETUP }
let targetRpm = 12
let driveProfile = { ...DEFAULT_DRIVE_PROFILE }
let motorOn = false
let seeded = false
let connected = false
let lastWrite = null
let lastError = null
let changingSetup = false
let lastTick = performance.now()

const modelTimer = setInterval(() => {
  const now = performance.now()
  const elapsed = Math.max(0, (now - lastTick) / 1000)
  lastTick = now
  if (!changingSetup) simulation.advance(elapsed, motorOn && connected, targetRpm, driveProfile)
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
    if (!connected) { lastError = 'ПЛК не подключён'; return }
    if (!seeded) {
      simulation.initializeMotion(Math.max(0, status.values.millSpeedRpm), status.values.millAngleDeg)
      seeded = true
    }
    const value = simulation.telemetry()
    const written = await fetch(`${api}/telemetry`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Mill-Token': process.env.MILL_MODEL_TOKEN || '' },
      body: JSON.stringify({ speedRpm: Math.max(0, value.rpm), angleDeg: value.angleDeg }),
      signal: AbortSignal.timeout(1500),
    })
    if (!written.ok) throw new Error(`Запись DB100: HTTP ${written.status}`)
    lastWrite = Date.now()
    lastError = null
  } catch (error) {
    connected = false
    motorOn = false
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
        ready: seeded && !changingSetup, connected, lastWrite, lastError, targetRpm, driveProfile,
        setup, radius: simulation.radius, angleRad: simulation.angle,
        telemetry: simulation.telemetry(), positions: Array.from(simulation.positions),
      })
    }
    if (req.method === 'POST' && (req.url === '/api/model/target' || req.url === '/api/model/setup' || req.url === '/api/model/drive-profile')) {
      let body = ''
      for await (const chunk of req) {
        body += chunk
        if (body.length > 4096) throw new Error('Слишком большой запрос')
      }
      const data = JSON.parse(body)
      if (req.url === '/api/model/target') {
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
