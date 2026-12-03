import { useCallback, useEffect, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import misisLogo from './assets/MISIS_logoblock_filials_almalyk_RGB.svg'
import { WorkshopCamera, WorkshopScene, WorkshopLabels, WorkshopLabelTracking } from './WorkshopScene'
import { tags } from './signalTags'
import { plantViews } from './plantViews'
import type { PlantView } from './plantViews'
import { WorkshopDynamics } from './WorkshopDynamics'
import { PlantPanel } from './PlantPanel'
import type { PlantHistorySample } from './PlantPanel'
import { createPlantProcess } from './plantProcess'
import type { PlantAction, PlantSettings } from './plantProcess'
import { MillAssembly } from './MillAssembly'
import { assemblyLegend } from './assemblyParts'
import { DEFAULT_DRIVE_PROFILE, DEFAULT_SETUP, validateDriveProfile } from './millPhysicsConfig'
import type { DriveProfile, MillSetup, MillTelemetry, PhysicsStatus } from './millPhysicsConfig'
import { MillSettings } from './MillSettings'
import { DriveSettings } from './DriveSettings'
import { MassDriveSettings } from './MassDriveSettings'
import { MonitorPanel } from './MonitorPanel'
import { PlcConnection } from './PlcConnection'
import type { PlcStatus } from './PlcConnection'
import { PlcSignals } from './PlcSignals'
import { ChartsPanel } from './ChartsPanel'
import { ReferencePanel } from './ReferencePanel'
import type { RemoteModelState } from './modelRemote'
import { ChartTrigger, TelemetryChart } from './TelemetryCharts'
import type { ChartMetric, ChartSelection } from './TelemetryCharts'
import { appendTelemetry } from './telemetryHistory'
import type { TelemetrySample } from './telemetryHistory'
const PLC_API = 'http://127.0.0.1:8765/api/plc'
const MODEL_API = 'http://127.0.0.1:8766/api/model'

export default function App() {
  const [localRunning, setLocalRunning] = useState(false)
  const [localPumpOn, setLocalPumpOn] = useState(false)
  const [pumpBusy, setPumpBusy] = useState(false)
  const [localStopPending, setLocalStopPending] = useState(false)
  const [plcStatus, setPlcStatus] = useState<PlcStatus | null>(null)
  const [commandMessage, setCommandMessage] = useState<string | null>(null)
  const [commandBusy, setCommandBusy] = useState(false)
  const targetTimer = useRef<number | null>(null)
  const targetChangedAt = useRef(0)
  const driveProfileChangedAt = useRef(0)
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
  const [driveProfile, setDriveProfile] = useState<DriveProfile>({ ...DEFAULT_DRIVE_PROFILE })
  const [driveProfileBusy, setDriveProfileBusy] = useState(false)
  const [driveProfileError, setDriveProfileError] = useState<string | null>(null)
  const [setup, setSetup] = useState<MillSetup>({ ...DEFAULT_SETUP })
  const [telemetry, setTelemetry] = useState<MillTelemetry | null>(null)
  const [readouts, setReadouts] = useState(false)
  const [chartsEnabled, setChartsEnabled] = useState(false)
  const [activeChart, setActiveChart] = useState<ChartSelection | null>(null)
  const [chartClockMs, setChartClockMs] = useState(0)
  const [history, setHistory] = useState<{ key: string; samples: TelemetrySample[] }>({ key: '', samples: [] })
  const actualRpm = telemetry?.rpm ?? 0
  const [cutaway, setCutaway] = useState(true)
  const [labels, setLabels] = useState(false)
  const [physicsStatus, setPhysicsStatus] = useState<PhysicsStatus>('loading')
  const [remoteModel, setRemoteModel] = useState<RemoteModelState | null>(null)
  const [modelError, setModelError] = useState<string | null>(null)
  const [activePanel, setActivePanel] = useState<'plc' | 'load' | 'drive' | 'monitor' | 'view'>('plc')
  const [panelOpen, setPanelOpen] = useState(false)
  const [signalsOpen, setSignalsOpen] = useState(false)
  const [graphsOpen, setGraphsOpen] = useState(false)
  const [plantOpen, setPlantOpen] = useState(false)
  const [referenceOpen, setReferenceOpen] = useState(false)
  const [plantSection, setPlantSection] = useState<'feed' | 'product'>('feed')
  const [localPlantProcess] = useState(createPlantProcess)
  const [localPlant, setLocalPlant] = useState(() => localPlantProcess.telemetry())
  const [plantBusy, setPlantBusy] = useState(false)
  const [plantError, setPlantError] = useState<string | null>(null)
  const [plantHistory, setPlantHistory] = useState<{ source: string; samples: PlantHistorySample[] }>({ source: '', samples: [] })
  const [plantView, setPlantView] = useState<PlantView>(() => window.innerWidth <= 700 ? 'mill' : 'overview')
  const [cameraRevision, setCameraRevision] = useState(0)
  const [workshopVisible, setWorkshopVisible] = useState(true)
  const workshopLabels = useRef<HTMLDivElement>(null)
  const [controlsExpanded, setControlsExpanded] = useState(false)
  function selectPlantView(view: PlantView) {
    setPlantView(view)
    setCameraRevision(value => value + 1)
    if (view !== 'mill') setWorkshopVisible(true)
    if (view === 'feed' || view === 'product') setPlantSection(view)
    setActiveChart(null)
  }
  const brakeHeld = plcMode ? Boolean(remoteModel?.telemetry.brakeHeld) : Boolean(telemetry?.brakeHeld && !localStopPending)
  const historyKey = `${plcMode ? 'plc' : 'local'}:${JSON.stringify(setup)}`
  const chartSamples = history.key === historyKey ? history.samples : []
  const sourceAvailable = plcMode
    ? Boolean(plcConnected && remoteModel?.ready && remoteModel.connected && !modelError)
    : physicsStatus === 'ready' && telemetry !== null
  const lastChartSample = chartSamples.at(-1)
  const chartDataAvailable = sourceAvailable && (!lastChartSample || chartClockMs - lastChartSample.timeMs < 2500)
  const plantValue = plcMode ? remoteModel?.plant ?? null : localPlant
  const plantAvailable = sourceAvailable && plantValue !== null
  const recordPlant = useCallback((value: PlantHistorySample, source: string) => {
    setPlantHistory(previous => {
      const last = previous.samples.at(-1)
      const reset = previous.source !== source || Boolean(last && value.timeS < last.timeS)
      if (!reset && last && value.timeS - last.timeS < 0.4) return previous
      return { source, samples: [...(reset ? [] : previous.samples).filter(sample => sample.timeS >= value.timeS - 150),
        { timeS: value.timeS, feedFlowTph: value.feedFlowTph, productFlowTph: value.productFlowTph }] }
    })
  }, [])

  function openPlantPanel() {
    setPlantOpen(open => !open); setPanelOpen(false); setSignalsOpen(false); setGraphsOpen(false); setReferenceOpen(false); setActiveChart(null)
  }
  function openMillReadings() {
    setPanelOpen(open => !(open && activePanel === 'monitor'))
    setActivePanel('monitor')
    setPlantOpen(false); setSignalsOpen(false); setGraphsOpen(false); setReferenceOpen(false); setActiveChart(null)
  }
  async function changePlant(command: { settings: PlantSettings } | { action: PlantAction }) {
    if (!plantAvailable || plantBusy) return
    setPlantBusy(true); setPlantError(null)
    try {
      if (plcMode) {
        const response = await fetch(`${MODEL_API}/plant`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command), signal: AbortSignal.timeout(3000) })
        const result = await response.json() as { error?: string }
        if (!response.ok) throw new Error(result.error || 'Команда цеха не принята.')
      } else {
        if ('settings' in command) localPlantProcess.configure(command.settings)
        else localPlantProcess.action(command.action)
        setLocalPlant(localPlantProcess.telemetry())
      }
    } catch (error) { setPlantError(error instanceof Error ? error.message : 'Ошибка управления цехом.') }
    finally { setPlantBusy(false) }
  }

  const recordTelemetry = useCallback((next: MillTelemetry, source: 'local' | 'plc', currentSetup: MillSetup) => {
    const timeMs = performance.now()
    const key = `${source}:${JSON.stringify(currentSetup)}`
    setHistory(previous => {
      const samples = appendTelemetry(previous.key === key ? previous.samples : [], timeMs, next)
      return previous.key === key && samples === previous.samples ? previous : { key, samples }
    })
  }, [])

  const openChart = useCallback((metric: ChartMetric, anchor: HTMLElement) => {
    const rect = anchor.getBoundingClientRect()
    const width = Math.min(330, Math.max(100, window.innerWidth - 16))
    const preferredLeft = rect.right + 10 + width <= window.innerWidth - 8 ? rect.right + 10 : rect.left - width - 10
    const left = Math.max(8, Math.min(preferredLeft, window.innerWidth - width - 8))
    const top = Math.max(8, Math.min(rect.top - 18, window.innerHeight - 300))
    setChartClockMs(performance.now())
    setActiveChart({ metric, anchor, left, top, width })
  }, [])

  const closeChart = useCallback((anchor: HTMLElement) => {
    setActiveChart(previous => previous?.anchor === anchor ? null : previous)
  }, [])

  useEffect(() => {
    if (!activeChart && !graphsOpen) return
    const timer = window.setInterval(() => setChartClockMs(performance.now()), 1000)
    return () => window.clearInterval(timer)
  }, [activeChart, graphsOpen])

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
        if (validateDriveProfile(value.driveProfile)) throw new Error('Перезапустите мост Snap7 для обновления фоновой модели.')
        if (!Number.isFinite(value.telemetry?.motorCurrentA) || !Number.isFinite(value.telemetry?.oilPressureBar)) throw new Error('Перезапустите мост Snap7 для обновления фоновой модели.')
        if (active) {
          if (value.ready && value.connected && value.lastWrite && Date.now() - value.lastWrite < 2500) {
            recordTelemetry(value.telemetry, 'plc', value.setup)
          }
          setRemoteModel(value)
          if (value.plant && value.ready && value.connected && value.lastWrite && Date.now() - value.lastWrite < 2500) recordPlant(value.plant, 'plc')
          setTelemetry(value.telemetry)
          setModelError(!value.ready ? (value.lastError || 'Запуск фоновой модели…')
            : !value.connected ? (value.lastError || 'Нет связи модели с ПЛК.')
              : !value.lastWrite || Date.now() - value.lastWrite > 2500 ? 'Данные модели в ПЛК не обновляются.' : null)
          setSetup(previous => JSON.stringify(previous) === JSON.stringify(value.setup) ? previous : value.setup)
          if (Date.now() - driveProfileChangedAt.current > 1000) {
            setDriveProfile(previous => JSON.stringify(previous) === JSON.stringify(value.driveProfile) ? previous : value.driveProfile)
          }
          if (Date.now() - targetChangedAt.current > 1000) setTargetRpm(value.targetRpm)
        }
      } catch (error) {
        if (active) {
          setRemoteModel(null)
          setModelError(error instanceof Error && error.message.startsWith('Перезапустите мост')
            ? error.message : 'Фоновая модель недоступна. Проверьте мост Snap7.')
        }
      } finally { polling = false }
    }
    void poll()
    const timer = window.setInterval(() => void poll(), 150)
    return () => { active = false; window.clearInterval(timer) }
  }, [plcMode, recordTelemetry, recordPlant])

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

  async function applyDriveProfile(next: DriveProfile) {
    setDriveProfileError(null)
    if (plcMode) {
      setDriveProfileBusy(true)
      try {
        const response = await fetch(`${MODEL_API}/drive-profile`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: next }),
        })
        const result = await response.json() as { error?: string }
        if (!response.ok) throw new Error(result.error || 'Не удалось применить настройки привода.')
        driveProfileChangedAt.current = Date.now()
        setDriveProfile({ ...next })
      } catch (error) { setDriveProfileError(error instanceof Error ? error.message : 'Ошибка настройки привода.') }
      finally { setDriveProfileBusy(false) }
      return
    }
    setDriveProfile({ ...next })
  }

  async function togglePump() {
    if (!plcMode) { setLocalPumpOn(value => !value); return }
    setPumpBusy(true)
    try {
      const response = await fetch(`${MODEL_API}/pump`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pumpOn: !remoteModel?.telemetry.lubricationPumpOn }),
      })
      const result = await response.json() as { error?: string }
      if (!response.ok) throw new Error(result.error || 'Не удалось изменить состояние насоса модели.')
    } catch (error) { setCommandMessage(error instanceof Error ? error.message : 'Ошибка управления насосом.') }
    finally { setPumpBusy(false) }
  }

  function publishTelemetry(next: MillTelemetry, elapsedSeconds: number) {
    if (!plcMode) {
      recordTelemetry(next, 'local', setup)
      setTelemetry(next)
      localPlantProcess.advance(elapsedSeconds, next.rpm, localRunning)
      const plant = localPlantProcess.telemetry()
      setLocalPlant(plant)
      recordPlant(plant, 'local')
      if (next.brakeHeld) setLocalStopPending(false)
    }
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
    <main className="app-shell workshop-shell">
      <div className="scene-viewport" data-view={plantView} aria-label="Трёхмерная модель цеха">
      <Canvas shadows camera={{ position: [17, 15, 25], fov: 40, far: 160 }}
        dpr={[1, 1.5]} gl={{ localClippingEnabled: true }}>
        <color attach="background" args={['#172a34']} />
        <fog attach="fog" args={['#172a34', 65, 130]} />
        <hemisphereLight args={['#d5e6ec', '#35443f', 1.1]} />
        <directionalLight position={[5, 16, 9]} intensity={2.6} castShadow
          shadow-mapSize-width={2048} shadow-mapSize-height={2048}
          shadow-camera-left={-19} shadow-camera-right={19}
          shadow-camera-top={15} shadow-camera-bottom={-15}
          shadow-camera-near={0.5} shadow-camera-far={50} shadow-normalBias={0.025} />
        <directionalLight position={[-5, 5, -6]} color="#7dc5c2" intensity={1.1} />
        <directionalLight position={[1, 3, -8]} color="#e1b477" intensity={0.45} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, 0]} receiveShadow>
          <planeGeometry args={[200, 200]} />
          <meshStandardMaterial color="#202c30" roughness={0.94} />
        </mesh>
        <gridHelper args={[60, 60, '#3b565f', '#293d45']} position={[0, -0.035, 0]} />
        {workshopVisible && <WorkshopScene />}
        {workshopVisible && <WorkshopDynamics value={plantValue} available={plantAvailable} />}
        <MillAssembly isRunning={isRunning} targetRpm={targetRpm} driveProfile={driveProfile} pumpOn={localPumpOn}
          cutaway={cutaway} labels={labels} setup={setup} telemetry={telemetry}
          onTelemetry={publishTelemetry} readouts={readouts} onPhysicsStatus={setPhysicsStatus}
          remote={remoteModel} remoteMode={plcMode} chartsEnabled={chartsEnabled} activeMetric={activeChart?.metric}
          onChartOpen={openChart} onChartClose={closeChart} />
        <WorkshopCamera view={plantView} revision={cameraRevision} />
        <WorkshopLabelTracking overlayRef={workshopLabels} />
      </Canvas>
      <WorkshopLabels overlayRef={workshopLabels} view={plantView} visible={workshopVisible} value={plantValue} available={plantAvailable}
        millTelemetry={telemetry} millAvailable={sourceAvailable} showReadings={readouts} />
      </div>

      <header className="scene-title">
        <div className="institution-logo"><img src={misisLogo} alt="Логотип Алмалыкского филиала НИТУ МИСИС" /></div>
        <div className="scene-title-content">
        <div className="eyebrow">MILL LAB <span>/</span> УЧЕБНЫЙ ЦИФРОВОЙ ДВОЙНИК</div>
        <h1>Цех измельчения<span className="title-line-id">ЛИНИЯ 01</span></h1>
        <p>Подача сырья <span>→</span> Шаровая мельница <span>→</span> Готовый продукт</p>
        <div className="institution-name">Кафедра ИТиАТПП АФ НИТУ МИСИС <span className="copyright-notice">© Все права защищены.</span></div>
        </div>
      </header>

      <section className="plant-context" aria-label="Выбранный участок">
        <div className="plant-context-top"><span>ОБЗОР УЧАСТКА / {plantViews[plantView].number}</span><span className="context-mode">3D</span></div>
        <h2>{plantViews[plantView].title}</h2>
        <p>{plantViews[plantView].description}</p>
        <small>{plantView === 'mill' ? 'Физическая модель · телеметрия' : 'Динамика материала · расчётные датчики'}</small>
        {(plantView === 'feed' || plantView === 'product') && <button type="button" className="plant-context-action" onClick={openPlantPanel}>Датчики и управление ↗</button>}
        {plantView === 'mill' && <button type="button" className="plant-context-action" aria-controls="mill-panel" aria-expanded={panelOpen && activePanel === 'monitor'} onClick={openMillReadings}>Датчики и управление ↗</button>}
      </section>

      <div className="scene-actions">
        <button id="plant-toggle" className="tools-toggle" type="button" aria-expanded={plantOpen} aria-controls="plant-panel" aria-label="Датчики и управление цехом" onClick={openPlantPanel}>
          <span aria-hidden="true">{plantOpen ? '×' : '◫'}</span>Цех
        </button>
        <button id="graphs-toggle" className="tools-toggle graphs-toggle" type="button" aria-expanded={graphsOpen} aria-controls="mill-charts-panel"
          onClick={() => { setGraphsOpen(open => !open); setPlantOpen(false); setPanelOpen(false); setSignalsOpen(false); setReferenceOpen(false); setActiveChart(null); setChartClockMs(performance.now()) }}>
          <span aria-hidden="true">{graphsOpen ? '×' : '⌁'}</span>{graphsOpen ? 'Скрыть графики' : 'Графики'}
        </button>
        <button id="signals-toggle" className="tools-toggle signals-toggle" type="button" aria-expanded={signalsOpen} aria-controls="plc-signals-panel"
          onClick={() => { setSignalsOpen(open => !open); setPlantOpen(false); setPanelOpen(false); setGraphsOpen(false); setReferenceOpen(false); setActiveChart(null) }}>
          <span aria-hidden="true">{signalsOpen ? '×' : '↔'}</span>{signalsOpen ? 'Скрыть сигналы' : 'Сигналы ПЛК'}
        </button>
        <button className="tools-toggle" type="button" aria-expanded={panelOpen} aria-controls="mill-panel"
          onClick={() => { setPanelOpen(open => !open); setPlantOpen(false); setSignalsOpen(false); setGraphsOpen(false); setReferenceOpen(false); setActiveChart(null) }}>
          <span aria-hidden="true">{panelOpen ? '×' : '☰'}</span>{panelOpen ? 'Скрыть панель' : 'Панель настроек'}
        </button>
        <button id="reference-toggle" className="tools-toggle" type="button" aria-expanded={referenceOpen} aria-controls="reference-panel"
          onClick={() => { setReferenceOpen(open => !open); setPlantOpen(false); setPanelOpen(false); setSignalsOpen(false); setGraphsOpen(false); setActiveChart(null) }}>
          <span aria-hidden="true">{referenceOpen ? '×' : '?'}</span>Справка
        </button>
      </div>
      <PlantPanel open={plantOpen} onClose={() => setPlantOpen(false)} value={plantValue} available={plantAvailable} plcMode={plcMode} busy={plantBusy} error={plantError}
        section={plantSection} onSection={section => selectPlantView(section)} onSettings={settings => void changePlant({ settings })} onAction={action => void changePlant({ action })}
        history={plantHistory.source === (plcMode ? 'plc' : 'local') ? plantHistory.samples : []} />
      <ChartsPanel open={graphsOpen} samples={chartSamples} available={chartDataAvailable} plcMode={plcMode} onClose={() => setGraphsOpen(false)} />
      <PlcSignals status={plcStatus} open={signalsOpen} onClose={() => setSignalsOpen(false)} />
      <ReferencePanel open={referenceOpen} onClose={() => setReferenceOpen(false)} />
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
          <button type="button" aria-pressed={activePanel === 'drive'} onClick={() => setActivePanel('drive')}>Привод</button>
          <button type="button" aria-pressed={activePanel === 'monitor'} onClick={() => setActivePanel('monitor')}>Показания</button>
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
            <MillSettings key={`${setup.diameterMm}:${setup.count}`} setup={setup} canApply={canApply} onApply={applySetup} />
            <div className="media-status" role="status">
              <strong>{physicsStatus === 'ready' ? setup.count + ' шаров · Ø ' + setup.diameterMm + ' мм'
                : physicsStatus === 'error' ? 'Не удалось запустить физику шаров' : 'Загрузка физики шаров…'}</strong>
              {physicsStatus === 'ready' && <p>Параметры нагрузки рассчитаны в учебной модели; реакции опор – статические.</p>}
            </div>
          </section>
          <section aria-label="Параметры привода" hidden={activePanel !== 'drive'}>
            <DriveSettings key={JSON.stringify(driveProfile)} profile={driveProfile} error={driveProfileError}
              disabled={driveProfileBusy || (plcMode && (!plcConnected || !remoteModel?.ready || !remoteModel.connected))}
              onApply={next => void applyDriveProfile(next)} />
            <MassDriveSettings key={`${setup.emptyMillMassKg}:${setup.rotatingMassKg}:${setup.maxDrumTorqueNm}`}
              setup={setup} canApply={canApply} onApply={applySetup} />
          </section>
          <section aria-label="Показания модели" hidden={activePanel !== 'monitor'}>
            <MonitorPanel telemetry={telemetry} setup={setup} available={sourceAvailable}
              chartsEnabled={chartsEnabled} activeMetric={activeChart?.metric} onOpen={openChart} onClose={closeChart}
              pumpOn={plcMode ? Boolean(remoteModel?.telemetry.lubricationPumpOn) : localPumpOn}
              pumpBusy={pumpBusy} pumpPlc={plcMode && Boolean(remoteModel?.plcControl?.enabled)}
              motorRunning={isRunning} onPump={() => void togglePump()} />
          </section>
          <section aria-label="Вид и конструкция" hidden={activePanel !== 'view'}>
            <div className="section-heading"><h3>Отображение модели</h3><p>Выберите, что показывать на сцене.</p></div>
            <div className="view-switches">
              <button type="button" aria-pressed={workshopVisible} onClick={() => { setWorkshopVisible(!workshopVisible); selectPlantView('mill') }}>Оборудование цеха</button>
              <button type="button" aria-pressed={cutaway} onClick={() => setCutaway(!cutaway)}>Разрез барабана</button>
              <button type="button" aria-pressed={labels} onClick={() => setLabels(!labels)}>Подписи узлов</button>
              <button type="button" aria-pressed={readouts} onClick={() => { setReadouts(!readouts); setActiveChart(null) }}>Показания оборудования</button>
            </div>
            <details className="parts-list">
              <summary>Элементы по схеме · 1–17</summary>
              <div className="parts-list-content" role="region" aria-label="Список элементов по схеме" tabIndex={0}>
                <ol>
                  {assemblyLegend.map(([number, name]) => <li key={number}><span>{number}</span>{name}</li>)}
                </ol>
                <p>Учебная компоновка. Размеры и передаточные числа условные. Футеровка и шнек видны в разрезе.
                  Массы и момент привода задаются в настройках; разрушение руды не рассчитывается.</p>
              </div>
            </details>
          </section>
        </div>
      </aside>

      <div className="scene-controls">
        <div className="control-heading">
          <span>МЕЛЬНИЦА / M-01</span><span className="local-badge">{plcMode ? (plcConnected ? 'ПЛК' : 'ПЛК · НЕТ СВЯЗИ') : 'ЛОКАЛЬНО'}</span>
        </div>
        <div className="control-summary">
          <div className="machine-status">
            <span className={'status-indicator' + (Math.abs(actualRpm) > 0.05 ? ' running' : '')} />
            {statusLabel}
          </div>
          <ChartTrigger enabled={chartsEnabled} metric="rpm" activeMetric={activeChart?.metric}
            onOpen={openChart} onClose={closeChart} className="rpm-reading">
            <span className="rpm-label">{tags.rpm} · ФАКТИЧЕСКАЯ СКОРОСТЬ</span>
            <strong>{actualRpm.toFixed(1).replace('.', ',')} <small>об/мин</small></strong>
          </ChartTrigger>
        </div>
        {telemetry?.limited && <p className="torque-warning" role="status">Достигнут предел момента. Привод может не выйти на заданную скорость.</p>}
        {plcMode && modelError && <p className="torque-warning" role="status">{modelError}</p>}
        <div id="quick-speed-setting" className="speed-setting" hidden={!controlsExpanded}>
          <label htmlFor="target-rpm"><span>{tags.targetRpm} · Скорость модели</span><strong>{targetRpm} об/мин</strong></label>
          <input id="target-rpm" type="range" min="1" max="30" step="1" value={targetRpm}
            disabled={plcMode && Boolean(remoteModel?.plcControl?.enabled && remoteModel.plcControl.valid && remoteModel.plcControl.speedEnabled)}
            onChange={event => changeTargetRpm(Number(event.target.value))} />
        </div>
        <div className="control-buttons">
          <button className="button-start" onClick={() => plcMode ? void plcCommand('start') : setLocalRunning(true)}
            disabled={isRunning || !brakeHeld || physicsStatus !== 'ready' || commandBusy || (plcMode && (!plcConnected || !plcStatus?.values?.motorReady || !remoteModel?.ready))}>Пуск</button>
          <button className="button-stop" onClick={() => {
            if (plcMode) void plcCommand('stop')
            else { setLocalStopPending(true); setLocalRunning(false) }
          }}
            disabled={!isRunning || commandBusy || (plcMode && !plcConnected)}>Стоп</button>
        </div>
        <button className="controls-expand" type="button" aria-expanded={controlsExpanded} aria-controls="quick-speed-setting quick-chart-setting"
          onClick={() => setControlsExpanded(value => !value)}>{controlsExpanded ? '− Свернуть настройки' : '+ Скорость и быстрые графики'}</button>
        <div id="quick-chart-setting" hidden={!controlsExpanded}>
        <button className="chart-toggle" type="button" aria-pressed={chartsEnabled}
          onClick={() => { setChartsEnabled(!chartsEnabled); setActiveChart(null) }}>
          {chartsEnabled ? 'Отключить графики при наведении' : 'Графики при наведении'}
        </button>
        {chartsEnabled && <p className="control-note">Наведите на скорость или показания привода и венца.</p>}
        </div>
        {plcMode && plcConnected && !plcStatus?.values?.motorReady && <p className="control-note">Для пуска подайте MotorReady во вкладке «ПЛК».</p>}
        {plcMode && !plcConnected && <div className="plc-disconnected">
          <span>Связь с ПЛК потеряна. Восстановите её для управления.</span>
          <button type="button" onClick={() => { setLocalStopPending(true); setPlcMode(false); setLocalRunning(false) }}>Локальный режим</button>
        </div>}
        {commandMessage && <p className="plc-command-message" role="status">{
          commandMessage === 'StartCmd передан; ожидается MotorStart.' && plcConnected && isRunning
            ? 'ПЛК подтвердил пуск: MotorStart включён.'
            : commandMessage === 'StopCmd передан; ожидается остановка.' && plcConnected && !isRunning
              ? 'ПЛК снял MotorStart; барабан останавливается.' : commandMessage
        }</p>}
      </div>
      {chartsEnabled && activeChart && <TelemetryChart selection={activeChart} samples={chartSamples} available={chartDataAvailable} />}
      <nav className="process-navigation" aria-label="Участки технологической линии">
        {(Object.keys(plantViews) as PlantView[]).map(view => <button type="button" key={view} aria-pressed={plantView === view}
          onClick={() => selectPlantView(view)} title="Перейти к участку; повторное нажатие восстанавливает ракурс">
          <span className="process-number">{plantViews[view].number}</span>
          <span className="process-copy"><strong>{plantViews[view].title}</strong><small>{plantViews[view].subtitle}</small></span>
          <span className="process-arrow" aria-hidden="true">{view === 'overview' ? '↗' : '→'}</span>
        </button>)}
      </nav>
      <div className="scene-hint">Мышь – обзор · колесо – масштаб · кнопка участка – вернуть ракурс</div>
    </main>
  )
}
