import { useEffect, useRef, useState } from 'react'
import { tags } from './signalTags'

export type PlcValues = {
  bearingTempC: number
  motorReady: boolean
  startCmd: boolean
  stopCmd: boolean
  millSpeedRpm: number
  millAngleDeg: number
  motorStart: boolean
}

export type ExtendedValues = {
  motorCurrentA: number; motorElectricalKw: number; motorPowerKw: number; motorTempC: number
  gearboxTempC: number; vibrationMmS: number; mediaMassKg: number; solidPercent: number
  runningSeconds: number; updateCounter: number; oilPressureBar: number; oilTempC: number
  lubricationPumpOn: boolean; lubricationReady: boolean
}

export type PlcStatus = {
  connected: boolean
  config: { host: string; rack: number; slot: number; port: number } | null
  values: PlcValues | null
  updatedAt: number | null
  error: string | null
  extended?: { enabled: boolean; updatedAt: number | null; fresh: boolean; error: string | null; values?: ExtendedValues | null }
  control?: { enabled: boolean; valid: boolean; error: string | null; speedEnabled?: boolean; pumpOn?: boolean; targetRpm?: number | null }
}

const API = 'http://127.0.0.1:8765/api/plc'
const fmt = (value: number, digits = 1) => value.toLocaleString('ru-RU', { maximumFractionDigits: digits })

async function readResponse(response: Response) {
  const data = await response.json() as PlcStatus & { error?: string }
  if (!response.ok) throw new Error(data.error || `Ошибка моста (${response.status})`)
  return data as PlcStatus
}

export function PlcConnection({ onStatus }: { onStatus: (status: PlcStatus) => void }) {
  const [host, setHost] = useState('127.0.0.1')
  const [rack, setRack] = useState('0')
  const [slot, setSlot] = useState('1')
  const [port, setPort] = useState('102')
  const [status, setStatus] = useState<PlcStatus | null>(null)
  const [bridgeAvailable, setBridgeAvailable] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const unavailable = useRef(false)

  useEffect(() => {
    let active = true
    let polling = false
    const poll = async () => {
      if (polling) return
      polling = true
      try {
        const next = await readResponse(await fetch(`${API}/status`, { cache: 'no-store', signal: AbortSignal.timeout(3000) }))
        if (active) {
          setStatus(next)
          setBridgeAvailable(true)
          unavailable.current = false
          onStatus(next)
        }
      } catch {
        if (active) {
          setBridgeAvailable(false)
          if (!unavailable.current) {
            const offline = { connected: false, config: null, values: null, updatedAt: null, error: 'Мост Snap7 недоступен.' }
            setStatus(offline)
            onStatus(offline)
          }
          unavailable.current = true
        }
      } finally { polling = false }
    }
    void poll()
    const timer = window.setInterval(() => void poll(), 750)
    return () => { active = false; window.clearInterval(timer) }
  }, [onStatus])

  async function connect() {
    setBusy(true)
    setActionError(null)
    try {
      const next = await readResponse(await fetch(`${API}/connect`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ host, rack: Number(rack), slot: Number(slot), port: Number(port) }),
      }))
      setStatus(next)
      setBridgeAvailable(true)
      onStatus(next)
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Не удалось подключиться к ПЛК.')
    } finally { setBusy(false) }
  }

  async function disconnect() {
    setBusy(true)
    setActionError(null)
    try {
      const next = await readResponse(await fetch(`${API}/disconnect`, { method: 'POST' }))
      setStatus(next)
      onStatus(next)
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Не удалось отключить ПЛК.')
    } finally { setBusy(false) }
  }

  async function toggleReady() {
    setBusy(true)
    setActionError(null)
    try {
      const next = await readResponse(await fetch(`${API}/ready`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ready: !values?.motorReady }),
      }))
      setStatus(next)
      onStatus(next)
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Не удалось изменить MotorReady.')
    } finally { setBusy(false) }
  }

  const values = status?.values
  const connected = Boolean(status?.connected) && bridgeAvailable !== false
  return <section className="plc-panel" aria-label="Подключение к ПЛК">
    <div className="plc-heading">
      <strong>ПЛК · S7-PLCSIM</strong>
      <span className={'plc-indicator' + (connected ? ' online' : bridgeAvailable === false ? ' unavailable' : '')} />
      <span>{connected ? 'Связь установлена' : bridgeAvailable === false ? 'Мост недоступен' : 'Отключено'}</span>
    </div>
    {!connected && <div className="plc-fields">
      <label>IP NetToPLCSim<input value={host} onChange={e => setHost(e.target.value)} /></label>
      <label>Rack<input inputMode="numeric" value={rack} onChange={e => setRack(e.target.value)} /></label>
      <label>Slot<input inputMode="numeric" value={slot} onChange={e => setSlot(e.target.value)} /></label>
      <label>Порт<input inputMode="numeric" value={port} onChange={e => setPort(e.target.value)} /></label>
    </div>}
    <button className="plc-action" type="button" disabled={busy || (bridgeAvailable === false && !connected)}
      onClick={() => void (connected ? disconnect() : connect())}>
      {busy ? 'Выполняется…' : connected ? 'Отключить ПЛК' : 'Подключить ПЛК'}
    </button>
    {bridgeAvailable === false && <p className="plc-note">Запустите start_plc_bridge.bat в папке проекта и оставьте его окно открытым.</p>}
    {(actionError || status?.error) && <p className="plc-error" role="alert">{actionError || status?.error}</p>}
    {connected && values && <>
      <button className="plc-action plc-ready-action" type="button" disabled={busy || values.motorStart}
        onClick={() => void toggleReady()}>
        {values.motorReady ? 'Снять MotorReady' : 'Подать MotorReady'}
      </button>
      <div className="plc-readings">
        <span>{tags.motorRun} · MotorStart <b>{values.motorStart ? 'ВКЛ' : 'ВЫКЛ'}</b></span>
        <span>{tags.motorReady} · MotorReady <b>{values.motorReady ? 'Да' : 'Нет'}</b></span>
        <span>{tags.rpm} · Скорость <b>{fmt(values.millSpeedRpm, 2)} об/мин</b></span>
        <span>{tags.angle} · Угол <b>{fmt(values.millAngleDeg)}°</b></span>
        <span>{tags.bearingTemp} · Температура <b>{fmt(values.bearingTempC)} °C</b></span>
        <span>{tags.startCommand} / {tags.stopCommand} <b>{values.startCmd ? '1' : '0'} / {values.stopCmd ? '1' : '0'}</b></span>
      </div>
      <small className="plc-note">DB100/DB101 · Rack {status?.config?.rack}, Slot {status?.config?.slot}. Кнопки управления передают команды в ПЛК; скорость и угол модели записываются в DBD6/DBD10.</small>
      <p className={status?.extended?.error ? 'plc-error' : 'plc-note'} role="status">
        {status?.extended?.enabled
          ? status.extended.error ? `DB102: ${status.extended.error}`
            : status.extended.fresh ? 'DB102: расширенные данные обновляются.'
              : 'DB102: ожидание данных модели.'
          : 'Расширенный обмен DB102 выключен. Инструкция – docs/plc-connection.md.'}
      </p>
      {status?.control?.enabled && <p className={status.control.valid ? 'plc-note' : 'plc-error'} role="status">
        {status.control.valid ? `DB103: управление насосом из ПЛК${status.control.speedEnabled ? ', задание скорости из ПЛК' : ''}.`
          : `DB103 недоступен: ${status.control.error || 'ожидание данных'}. Насос модели выключен.`}
      </p>}
    </>}
  </section>
}
