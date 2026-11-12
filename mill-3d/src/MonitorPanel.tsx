import { MOTOR, setupSummary } from './millPhysicsConfig'
import type { MillSetup, MillTelemetry } from './millPhysicsConfig'
import { ChartTrigger } from './TelemetryCharts'
import type { ChartMetric, OpenChart, CloseChart } from './TelemetryCharts'
import { modelAdvisories } from './advisories'
import { chartSignalTags } from './chartMetrics'
import { tags } from './signalTags'

const fmt = (value: number | undefined, digits = 1) => value === undefined ? '–'
  : value.toLocaleString('ru-RU', { minimumFractionDigits: digits, maximumFractionDigits: digits })

export function MonitorPanel({ telemetry, setup, available, chartsEnabled, activeMetric, onOpen, onClose, pumpOn, pumpBusy, pumpPlc, motorRunning, onPump }: {
  telemetry: MillTelemetry | null; setup: MillSetup; available: boolean; chartsEnabled: boolean
  activeMetric?: ChartMetric; onOpen: OpenChart; onClose: CloseChart
  pumpOn: boolean; pumpBusy: boolean; pumpPlc: boolean; motorRunning: boolean; onPump: () => void
}) {
  const v = available ? telemetry : null
  const media = setupSummary(setup)
  const advisories = v ? modelAdvisories(v, motorRunning) : []
  const metric = (name: string, key: ChartMetric, value: number | undefined, unit: string, digits = 1) =>
    <ChartTrigger enabled={chartsEnabled} metric={key} activeMetric={activeMetric} onOpen={onOpen} onClose={onClose}>
      {chartSignalTags[key]} · {name} <b>{fmt(value, digits)} {unit}</b>
    </ChartTrigger>
  return <div>
    <div className="section-heading"><h3>Состояние мельницы</h3><p>Учебные расчёты модели · {!available ? 'данные недоступны' : 'обновляются'}</p></div>
    {v && <div className={advisories.length ? 'plc-error' : 'model-status'} role="status">
      {advisories.length ? `Учебные предупреждения: ${advisories.join('; ')}.` : 'Учебные предупреждения отсутствуют.'}
    </div>}
    <div className="plc-readings">
      {metric('Ток двигателя', 'motorCurrentA', v?.motorCurrentA, 'А')}
      {metric('Электрическая мощность', 'motorElectricalKw', v?.motorElectricalKw, 'кВт')}
      {metric('Мощность вала', 'motorPowerKw', v?.motorPowerKw, 'кВт')}
      {metric('Двигатель', 'motorTempC', v?.motorTempC, '°C')}
      {metric('Редуктор', 'gearboxTempC', v?.gearboxTempC, '°C')}
      {metric('Вибрация опор', 'vibrationMmS', v?.vibrationMmS, 'мм/с')}
      <span>{tags.mediaMass} · Масса шаров <b>{fmt(media.mediaMassKg / 1000, 2)} т</b></span>
      <span>{tags.mediaVolume} · Объём шаров <b>{fmt(media.solidPercent)} %</b></span>
      <span>{tags.runningTime} · Наработка модели <b>{fmt(v ? v.runningSeconds / 60 : undefined)} мин</b></span>
    </div>
    <div className="section-heading"><h3>Учебная система смазки</h3><p>Модель насоса и давления; без автоматической блокировки привода.</p></div>
    <button className="plc-action" type="button" onClick={onPump} disabled={!available || pumpBusy || pumpPlc}>
      {pumpPlc ? 'Насосом управляет ПЛК · DB103' : pumpOn ? 'Выключить насос модели' : 'Включить насос модели'}
    </button>
    <div className="plc-readings">
      <span>{tags.pumpRun} · Насос <b>{v ? (v.lubricationPumpOn ? 'ВКЛ' : 'ВЫКЛ') : '–'}</b></span>
      {metric('Давление', 'oilPressureBar', v?.oilPressureBar, 'бар', 2)}
      {metric('Масло', 'oilTempC', v?.oilTempC, '°C')}
      <span>{tags.lubricationReady} · Давление ≥ 1,5 бар <b>{v ? (v.lubricationReady ? 'Да' : 'Нет') : '–'}</b></span>
    </div>
    <p className="plc-note">Порог условный. ПЛК не запрещает пуск при низком давлении; такую логику нужно отдельно реализовать в TIA Portal.</p>
    <p className="plc-note">Учебные пороги: ток 200 А, двигатель 80 °C, редуктор 70 °C, вибрация 4 мм/с, давление 1,5 бар при работе. Это только индикация; останов и запись аварий в ПЛК не выполняются.</p>
    <p className="plc-note">Ток: условный трёхфазный двигатель {MOTOR.voltageV} В; температура и вибрация – упрощённые учебные оценки. Объём шаров указан без промежутков между ними. Наработка и температуры сбрасываются при пересоздании модели.</p>
    <p className="plc-note">Состояние передачи в DB102 показано во вкладке «ПЛК». Графики доступны через верхнюю кнопку «Графики» или при включённом режиме «Графики при наведении».</p>
  </div>
}
