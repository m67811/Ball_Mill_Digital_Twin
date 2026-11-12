import { useState } from 'react'
import type { ReactNode } from 'react'
import type { PlcStatus } from './PlcConnection'
import { plcSignalTags } from './signalTags'

type Signal = { name: string; address: string; description: string; value: ReactNode }
const number = (value: number | undefined | null, unit = '', digits = 1) =>
  value == null || !Number.isFinite(value) ? '–' : `${value.toLocaleString('ru-RU', { maximumFractionDigits: digits })}${unit ? ' ' + unit : ''}`
const bit = (value: boolean | undefined) => value === undefined ? '–' : value ? '1' : '0'

type SignalFilter = 'all' | 'to-plc' | 'from-plc' | 'db100' | 'db101' | 'db102' | 'db103'

function SignalGroup({ title, caption, status, signals, filter, query }: {
  title: string; caption: string; status: string; signals: Signal[]; filter: SignalFilter; query: string
}) {
  const shown = signals.filter(signal => {
    const search = `${signal.name} ${signal.address} ${signal.description} ${plcSignalTags[signal.address] ?? ''}`.toLocaleLowerCase('ru-RU')
    const isMetadata = signal.name.startsWith('SchemaId')
    const toPlc = !isMetadata && (signal.name.includes('→ ПЛК') || signal.address.startsWith('DB102.'))
    const fromPlc = !isMetadata && (signal.name.includes('ПЛК →') || signal.address.startsWith('DB103.'))
    const matchesFilter = filter === 'all' || (filter === 'to-plc' && toPlc) || (filter === 'from-plc' && fromPlc)
      || (filter === 'db100' && signal.address.startsWith('DB100.'))
      || (filter === 'db101' && signal.address.startsWith('DB101.'))
      || (filter === 'db102' && signal.address.startsWith('DB102.')) || (filter === 'db103' && signal.address.startsWith('DB103.'))
    return matchesFilter && search.includes(query.trim().toLocaleLowerCase('ru-RU'))
  })
  if (!shown.length) return null
  return <section className="signal-group">
    <header><span><strong>{title}</strong><small>{caption} · {shown.length}</small></span><em>{status}</em></header>
    <div className="signal-rows">
      {shown.map(signal => <div className="signal-row" key={signal.address}>
        <div className="signal-name"><strong>{plcSignalTags[signal.address]} · {signal.description}</strong><span>{signal.name}</span></div>
        <div className="signal-reading"><b>{signal.value}</b><code>{signal.address}</code></div>
      </div>)}
    </div>
  </section>
}

export function PlcSignalsContent({ status, filter = 'all', query = '' }: { status: PlcStatus | null; filter?: SignalFilter; query?: string }) {
  const connected = Boolean(status?.connected && status.values)
  const v = connected ? status?.values : null
  const ext = status?.extended
  const extendedOk = Boolean(connected && ext?.enabled && ext.fresh && !ext.error && ext.values)
  const x = extendedOk ? ext?.values : null
  const command = status?.control
  const commandOk = Boolean(connected && command?.enabled && command.valid)
  const c = commandOk ? command : null
  const extState = !connected ? 'нет связи' : !ext?.enabled ? 'выключен' : ext.error ? 'ошибка' : extendedOk ? 'записывается' : 'нет данных'
  const commandState = !connected ? 'нет связи' : !command?.enabled ? 'выключен' : commandOk ? 'читается' : 'ошибка'

  return <div className="signal-map-content">
    <SignalGroup title="Основной обмен" caption="DB100 · DB101" status={connected ? 'на связи' : 'нет связи'} filter={filter} query={query} signals={[
      { name: 'BearingTemp · REAL · ПЛК → интерфейс', address: 'DB100.DBD0', description: 'Температура подшипника', value: number(v?.bearingTempC, '°C') },
      { name: 'MotorReady · BOOL · интерфейс → ПЛК', address: 'DB100.DBX4.0', description: 'Готовность двигателя', value: bit(v?.motorReady) },
      { name: 'StartCmd · BOOL · интерфейс → ПЛК', address: 'DB100.DBX4.1', description: 'Команда пуска', value: bit(v?.startCmd) },
      { name: 'StopCmd · BOOL · интерфейс → ПЛК', address: 'DB100.DBX4.2', description: 'Команда остановки', value: bit(v?.stopCmd) },
      { name: 'MillSpeedRPM · REAL · модель → ПЛК', address: 'DB100.DBD6', description: 'Скорость барабана', value: number(v?.millSpeedRpm, 'об/мин', 2) },
      { name: 'MillAngleDeg · REAL · модель → ПЛК', address: 'DB100.DBD10', description: 'Угол барабана', value: number(v?.millAngleDeg, '°') },
      { name: 'MotorStart · BOOL · ПЛК → модель', address: 'DB101.DBX0.0', description: 'Двигатель включён', value: bit(v?.motorStart) },
    ]} />
    <SignalGroup title="Показания модели → ПЛК" caption="DB102 · дополнительный блок" status={extState} filter={filter} query={query} signals={[
      { name: 'SchemaId · DINT', address: 'DB102.DBD0', description: 'Сигнатура схемы', value: extendedOk ? 'проверена' : '–' },
      { name: 'MotorCurrentA · REAL', address: 'DB102.DBD4', description: 'Ток двигателя', value: number(x?.motorCurrentA, 'А') },
      { name: 'MotorElectricalKw · REAL', address: 'DB102.DBD8', description: 'Электрическая мощность', value: number(x?.motorElectricalKw, 'кВт') },
      { name: 'MotorShaftKw · REAL', address: 'DB102.DBD12', description: 'Мощность на валу', value: number(x?.motorPowerKw, 'кВт') },
      { name: 'MotorTempC · REAL', address: 'DB102.DBD16', description: 'Температура двигателя', value: number(x?.motorTempC, '°C') },
      { name: 'GearboxTempC · REAL', address: 'DB102.DBD20', description: 'Температура редуктора', value: number(x?.gearboxTempC, '°C') },
      { name: 'VibrationMmS · REAL', address: 'DB102.DBD24', description: 'Вибрация опор', value: number(x?.vibrationMmS, 'мм/с') },
      { name: 'MediaMassKg · REAL', address: 'DB102.DBD28', description: 'Масса шаров', value: number(x?.mediaMassKg, 'кг') },
      { name: 'SolidPercent · REAL', address: 'DB102.DBD32', description: 'Объём шаров', value: number(x?.solidPercent, '%') },
      { name: 'RunningSeconds · REAL', address: 'DB102.DBD36', description: 'Наработка модели', value: number(x?.runningSeconds, 'с') },
      { name: 'UpdateCounter · DINT', address: 'DB102.DBD40', description: 'Счётчик обновлений', value: number(x?.updateCounter, '', 0) },
      { name: 'OilPressureBar · REAL', address: 'DB102.DBD44', description: 'Давление масла', value: number(x?.oilPressureBar, 'бар', 2) },
      { name: 'OilTempC · REAL', address: 'DB102.DBD48', description: 'Температура масла', value: number(x?.oilTempC, '°C') },
      { name: 'PumpOn · DINT', address: 'DB102.DBD52', description: 'Насос модели включён', value: bit(x?.lubricationPumpOn) },
      { name: 'LubricationReady · DINT', address: 'DB102.DBD56', description: 'Давление достигнуто', value: bit(x?.lubricationReady) },
    ]} />
    <SignalGroup title="Команды ПЛК → модель" caption="DB103 · дополнительный блок" status={commandState} filter={filter} query={query} signals={[
      { name: 'SchemaId · DINT', address: 'DB103.DBD0', description: 'Сигнатура схемы', value: commandOk ? 'проверена' : '–' },
      { name: 'PumpCommand · BOOL', address: 'DB103.DBX4.0', description: 'Команда насосу', value: bit(c?.pumpOn) },
      { name: 'UsePlcSpeed · BOOL', address: 'DB103.DBX4.1', description: 'Скорость задаёт ПЛК', value: bit(c?.speedEnabled) },
      { name: 'TargetRpm · REAL', address: 'DB103.DBD8', description: 'Задание скорости', value: number(c?.targetRpm, 'об/мин') },
    ]} />
    <p className="signal-footnote">DB102: последняя успешная запись моста, не обратное чтение ПЛК. DB102 и DB103 требуют настройки и проверки в TIA. Короткие импульсы могут не попасть в опрос.</p>
  </div>
}

const filters: [SignalFilter, string][] = [
  ['to-plc', 'В ПЛК'], ['from-plc', 'Из ПЛК'],
  ['db100', 'DB100'], ['db101', 'DB101'], ['db102', 'DB102'], ['db103', 'DB103'],
]

export function PlcSignals({ status, open, onClose }: { status: PlcStatus | null; open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<SignalFilter>('db100')
  function close() {
    onClose()
    document.getElementById('signals-toggle')?.focus()
  }

  return <aside id="plc-signals-panel" className="assembly-tools signals-panel" aria-label="Сигналы ПЛК" hidden={!open}
    onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); close() } }}>
        <header className="signal-panel-head"><div><span className="panel-kicker">ПЛК · ОБМЕН ДАННЫМИ</span>
          <h2>Карта сигналов</h2></div>
          <button type="button" className="signal-close" aria-label="Закрыть карту сигналов" onClick={close}>×</button></header>
        <div className="panel-content signal-panel-content">
          <div className="signal-toolbar"><label className="signal-search"><span>Поиск по названию, тегу или адресу</span>
            <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Температура или DB100.DBD0" /></label>
            <nav className="signal-filters" aria-label="Фильтр сигналов">{filters.map(([key, label]) =>
              <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}</nav></div>
          <div className="signal-table-scroll">
            <PlcSignalsContent status={status} filter={filter} query={query} />
            <p className="signal-empty">По вашему запросу сигналы не найдены.</p>
          </div>
        </div>
  </aside>
}
