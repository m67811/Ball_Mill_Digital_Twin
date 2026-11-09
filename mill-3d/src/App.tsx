import { useCallback, useEffect, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { MillAssembly } from './MillAssembly'
import { assemblyLegend } from './assemblyParts'
import { DEFAULT_SETUP } from './millPhysicsConfig'
import type { MillSetup, MillTelemetry, PhysicsStatus } from './millPhysicsConfig'
import { MillSettings } from './MillSettings'
import { PlcConnection } from './PlcConnection'
import type { RemoteModelState } from './modelRemote'
type PlcStatus = {
  connected: boolean
  config: { host: string; rack: number; slot: number; port: number } | null
  values: { motorReady: boolean; motorStart: boolean } | null
  updatedAt: number | null
  error: string | null
}
const PLC_API = 'http://127.0.0.1:8765/api/plc'
const MODEL_API = 'http://127.0.0.1:8766/api/model'

export default function App() {
  const [localRunning, setLocalRunning] = useState(false)
  const [plcStatus, setPlcStatus] = useState<PlcStatus | null>(null)
  const [commandMessage, setCommandMessage] = useState<string | null>(null)
  const [commandBusy, setCommandBusy] = useState(false)
  const targetTimer = useRef<number | null>(null)
  const targetChangedAt = useRef(0)
  const [plcMode, setPlcMode] = useState(false)
  const plcConnected = Boolean(plcStatus?.connected)
  const isRunning = plcMode ? plcConnected && Boolean(plcStatus?.values?.motorStart) : localRunning
  const handlePlcStatus = useCallback((next: PlcStatus) => {
    setPlcStatus(next)
    if (next.connected) {
      setPlcMode(true)
      setLocalRunning(false)
    }
  }, [])
  const [targetRpm, setTargetRpm] = useState(12)
  const [setup, setSetup] = useState<MillSetup>({ ...DEFAULT_SETUP })
  const [telemetry, setTelemetry] = useState<MillTelemetry | null>(null)
  const [readouts, setReadouts] = useState(true)
  const actualRpm = telemetry?.rpm ?? 0
  const [cutaway, setCutaway] = useState(true)
  const [labels, setLabels] = useState(false)
  const [physicsStatus, setPhysicsStatus] = useState<PhysicsStatus>('loading')
  const [remoteModel, setRemoteModel] = useState<RemoteModelState | null>(null)
  const [modelError, setModelError] = useState<string | null>(null)
  const [activePanel, setActivePanel] = useState<'plc' | 'load' | 'view'>('plc')
  const [panelOpen, setPanelOpen] = useState(() => typeof window === 'undefined' || window.innerWidth > 700)

  const statusLabel = plcMode && !plcConnected ? 'Нет связи с ПЛК' : !isRunning
    ? Math.abs(actualRpm) > 0.05 ? 'Остановка' : 'Остановлена'
    : telemetry?.limited ? 'Предел момента'
      : actualRpm < targetRpm - 0.5 ? 'Разгон'
        : actualRpm > targetRpm + 0.5 ? 'Снижение скорости' : 'Работает'

  useEffect(() => {
    if (!plcMode) return
    let active = true
    let polling = false
    const poll = async () => {
      if (polling) return
      polling = true
      try {
        const response = await fetch(`${MODEL_API}/state`, { cache: 'no-store', signal: AbortSignal.timeout(2000) })
        if (!response.ok) throw new Error('Фоновая модель недоступна')
        const value = await response.json() as RemoteModelState
        if (active) {
          setRemoteModel(value)
          setTelemetry(value.telemetry)
          setModelError(!value.ready ? (value.lastError || 'Запуск фоновой модели…')
            : !value.connected ? (value.lastError || 'Нет связи модели с ПЛК.')
              : !value.lastWrite || Date.now() - value.lastWrite > 2500 ? 'Данные модели в ПЛК не обновляются.' : null)
          setSetup(previous => JSON.stringify(previous) === JSON.stringify(value.setup) ? previous : value.setup)
          if (Date.now() - targetChangedAt.current > 1000) setTargetRpm(value.targetRpm)
        }
      } catch {
        if (active) { setRemoteModel(null); setModelError('Фоновая модель недоступна. Проверьте мост Snap7.') }
      } finally { polling = false }
    }
    void poll()
    const timer = window.setInterval(() => void poll(), 150)
    return () => { active = false; window.clearInterval(timer) }
  }, [plcMode])

  useEffect(() => () => { if (targetTimer.current !== null) window.clearTimeout(targetTimer.current) }, [])

  function changeTargetRpm(value: number) {
    setTargetRpm(value)
    if (!plcMode) return
    targetChangedAt.current = Date.now()
    if (targetTimer.current !== null) window.clearTimeout(targetTimer.current)
    targetTimer.current = window.setTimeout(() => {
      void fetch(`${MODEL_API}/target`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetRpm: value }),
      }).then(response => { if (!response.ok) throw new Error('Не удалось задать скорость модели.') })
        .catch(error => setCommandMessage(error instanceof Error ? error.message : 'Ошибка задания скорости.'))
    }, 150)
  }

  const canApply = !isRunning && (plcMode
    ? Boolean(remoteModel?.ready && remoteModel.telemetry.brakeHeld)
    : physicsStatus === 'error' || (physicsStatus === 'ready' && Boolean(telemetry?.brakeHeld)))
  async function applySetup(next: MillSetup) {
    if (!canApply) return
    if (plcMode) {
      try {
        const response = await fetch(`${MODEL_API}/setup`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ setup: next }),
        })
        const result = await response.json() as { error?: string }
        if (!response.ok) throw new Error(result.error || 'Не удалось применить загрузку.')
        setSetup({ ...next })
      } catch (error) { setCommandMessage(error instanceof Error ? error.message : 'Ошибка настройки модели.') }
      return
    }
    setLocalRunning(false)
    setPhysicsStatus('loading')
    setTelemetry(null)
    setSetup({ ...next })
  }

  function publishTelemetry(next: MillTelemetry) {
    if (!plcMode) setTelemetry(next)
  }

  async function plcCommand(action: 'start' | 'stop') {
    setCommandBusy(true)
    setCommandMessage(null)
    try {
      const response = await fetch(`${PLC_API}/command`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      const result = await response.json() as { error?: string }
      if (!response.ok) throw new Error(result.error || 'ПЛК не принял команду.')
      setCommandMessage(action === 'start' ? 'StartCmd передан; ожидается MotorStart.' : 'StopCmd передан; ожидается остановка.')
    } catch (error) {
      setCommandMessage(error instanceof Error ? error.message : 'Ошибка связи с ПЛК.')
    } finally { setCommandBusy(false) }
  }

  return (
    <main className="app-shell">
      <Canvas shadows camera={{ position: [7.6, 5.6, 10.2], fov: 40 }}
        dpr={[1, 2]} gl={{ localClippingEnabled: true }}>
        <color attach="background" args={['#101c22']} />
        <fog attach="fog" args={['#101c22', 22, 40]} />
        <hemisphereLight args={['#d5e6ec', '#35443f', 1.1]} />
        <directionalLight position={[5, 10, 7]} intensity={2.4} castShadow
          shadow-mapSize-width={2048} shadow-mapSize-height={2048}
          shadow-camera-left={-11} shadow-camera-right={11}
          shadow-camera-top={10} shadow-camera-bottom={-10}
          shadow-camera-near={0.5} shadow-camera-far={35} shadow-normalBias={0.025} />
        <directionalLight position={[-5, 5, -6]} color="#7dc5c2" intensity={1.1} />
        <directionalLight position={[1, 3, -8]} color="#e1b477" intensity={0.45} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.03, 0]} receiveShadow>
          <planeGeometry args={[200, 200]} />
          <meshStandardMaterial color="#202c30" roughness={0.94} />
        </mesh>
        <gridHelper args={[28, 28, '#465c5e', '#2b3b3d']} />
        <MillAssembly isRunning={isRunning} targetRpm={targetRpm}
          cutaway={cutaway} labels={labels} setup={setup} telemetry={telemetry}
          onTelemetry={publishTelemetry} readouts={readouts} onPhysicsStatus={setPhysicsStatus}
          remote={remoteModel} remoteMode={plcMode} />
        <OrbitControls target={[-0.9, 1.55, 0.45]} minDistance={5} maxDistance={23}
          maxPolarAngle={Math.PI / 2 - 0.04} enableDamping />
      </Canvas>

      <header className="scene-title">
        <div className="eyebrow">УЧЕБНЫЙ ЦИФРОВОЙ ДВОЙНИК</div>
        <h1>Шаровая мельница</h1>
        <p>Венцовый привод · цапфовые опоры · загрузка</p>
      </header>

      <button className="tools-toggle" type="button" aria-expanded={panelOpen} aria-controls="mill-panel"
        onClick={() => setPanelOpen(open => !open)}>
        <span aria-hidden="true">{panelOpen ? '×' : '☰'}</span>{panelOpen ? 'Скрыть панель' : 'Панель настроек'}
      </button>
      <aside id="mill-panel" className="assembly-tools" aria-label="Настройки мельницы" hidden={!panelOpen}>
        <div className="panel-top">
          <div><span className="panel-kicker">МЕЛЬНИЦА</span><h2>Панель настроек</h2></div>
          <span className={'connection-chip' + (plcConnected ? ' connected' : '')}>
            <i aria-hidden="true" />{plcConnected ? 'ПЛК на связи' : 'ПЛК отключён'}
          </span>
        </div>
        <nav className="panel-tabs" aria-label="Разделы настроек">
          <button type="button" aria-pressed={activePanel === 'plc'} onClick={() => setActivePanel('plc')}>ПЛК</button>
          <button type="button" aria-pressed={activePanel === 'load'} onClick={() => setActivePanel('load')}>Загрузка</button>
          <button type="button" aria-pressed={activePanel === 'view'} onClick={() => setActivePanel('view')}>Вид и узлы</button>
        </nav>
        <div className="panel-content">
          <section aria-label="Подключение ПЛК" hidden={activePanel !== 'plc'}>
            <PlcConnection onStatus={handlePlcStatus} />
            {plcMode && <p className={'model-status' + (modelError ? ' problem' : '')} role="status">
              {modelError || (remoteModel?.ready ? 'Фоновый расчёт активен · данные передаются в DB100' : 'Запуск фонового расчёта…')}
            </p>}
          </section>
          <section aria-label="Параметры загрузки" hidden={activePanel !== 'load'}>
            <MillSettings key={JSON.stringify(setup)} setup={setup} canApply={canApply} onApply={applySetup} />
            <div className="media-status" role="status">
              <strong>{physicsStatus === 'ready' ? setup.count + ' шаров · Ø ' + setup.diameterMm + ' мм'
                : physicsStatus === 'error' ? 'Не удалось запустить физику шаров' : 'Загрузка физики шаров…'}</strong>
              {physicsStatus === 'ready' && <p>Параметры нагрузки рассчитаны в учебной модели; реакции опор — статические.</p>}
            </div>
          </section>
          <section aria-label="Вид и конструкция" hidden={activePanel !== 'view'}>
            <div className="section-heading"><h3>Отображение модели</h3><p>Выберите, что показывать на сцене.</p></div>
            <div className="view-switches">
              <button type="button" aria-pressed={cutaway} onClick={() => setCutaway(!cutaway)}>Разрез барабана</button>
              <button type="button" aria-pressed={labels} onClick={() => setLabels(!labels)}>Подписи узлов</button>
              <button type="button" aria-pressed={readouts} onClick={() => setReadouts(!readouts)}>Параметры на узлах</button>
            </div>
            <details className="parts-list">
              <summary>Элементы по схеме · 1–17</summary>
              <ol>
                {assemblyLegend.map(([number, name]) => <li key={number}><span>{number}</span>{name}</li>)}
              </ol>
              <p>Учебная компоновка. Размеры и передаточные числа условные. Футеровка и шнек видны в разрезе.
                Массы и момент привода задаются в настройках; разрушение руды не рассчитывается.</p>
            </details>
          </section>
        </div>
      </aside>

      <div className="scene-controls">
        <div className="control-heading">
          <span>ПАНЕЛЬ УПРАВЛЕНИЯ</span><span className="local-badge">{plcMode ? (plcConnected ? 'ПЛК' : 'ПЛК · НЕТ СВЯЗИ') : 'ЛОКАЛЬНО'}</span>
        </div>
        <div className="control-summary">
          <div className="machine-status">
            <span className={'status-indicator' + (Math.abs(actualRpm) > 0.05 ? ' running' : '')} />
            {statusLabel}
          </div>
          <div className="rpm-reading">
            <span className="rpm-label">ФАКТИЧЕСКАЯ СКОРОСТЬ</span>
            <strong>{actualRpm.toFixed(1).replace('.', ',')} <small>об/мин</small></strong>
          </div>
        </div>
        {telemetry?.limited && <p className="torque-warning" role="status">Достигнут предел момента. Привод может не выйти на заданную скорость.</p>}
        {plcMode && modelError && <p className="torque-warning" role="status">{modelError}</p>}
        <div className="speed-setting">
          <label htmlFor="target-rpm"><span>Скорость модели</span><strong>{targetRpm} об/мин</strong></label>
          <input id="target-rpm" type="range" min="1" max="30" step="1" value={targetRpm}
            onChange={event => changeTargetRpm(Number(event.target.value))} />
        </div>
        <div className="control-buttons">
          <button className="button-start" onClick={() => plcMode ? void plcCommand('start') : setLocalRunning(true)}
            disabled={isRunning || physicsStatus !== 'ready' || commandBusy || (plcMode && (!plcConnected || !plcStatus?.values?.motorReady || !remoteModel?.ready))}>Пуск</button>
          <button className="button-stop" onClick={() => plcMode ? void plcCommand('stop') : setLocalRunning(false)}
            disabled={!isRunning || commandBusy || (plcMode && !plcConnected)}>Стоп</button>
        </div>
        {plcMode && plcConnected && !plcStatus?.values?.motorReady && <p className="control-note">Для пуска подайте MotorReady во вкладке «ПЛК».</p>}
        {plcMode && !plcConnected && <div className="plc-disconnected">
          <span>Связь с ПЛК потеряна. Восстановите её для управления.</span>
          <button type="button" onClick={() => { setPlcMode(false); setLocalRunning(false) }}>Локальный режим</button>
        </div>}
        {commandMessage && <p className="plc-command-message" role="status">{
          commandMessage === 'StartCmd передан; ожидается MotorStart.' && plcConnected && isRunning
            ? 'ПЛК подтвердил пуск: MotorStart включён.'
            : commandMessage === 'StopCmd передан; ожидается остановка.' && plcConnected && !isRunning
              ? 'ПЛК снял MotorStart; барабан останавливается.' : commandMessage
        }</p>}
      </div>
      <div className="scene-hint">Мышь — обзор · колесо — масштаб</div>
    </main>
  )
}
