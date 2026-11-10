import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { PlcStatus } from './PlcConnection'

type Signal = { name: string; address: string; description: string; value: ReactNode }
const number = (value: number | undefined | null, unit = '', digits = 1) =>
  value == null || !Number.isFinite(value) ? '—' : `${value.toLocaleString('ru-RU', { maximumFractionDigits: digits })}${unit ? ' ' + unit : ''}`
const bit = (value: boolean | undefined) => value === undefined ? '—' : value ? '1' : '0'

type SignalFilter = 'all' | 'to-plc' | 'from-plc' | 'db100' | 'db102' | 'db103'

function SignalGroup({ title, caption, status, signals, filter, query }: {
  title: string; caption: string; status: string; signals: Signal[]; filter: SignalFilter; query: string
}) {
  const shown = signals.filter(signal => {
    const search = `${signal.name} ${signal.address} ${signal.description}`.toLocaleLowerCase('ru-RU')
    const isMetadata = signal.name.startsWith('SchemaId')
    const toPlc = !isMetadata && (signal.name.includes('→ ПЛК') || signal.address.startsWith('DB102.'))
    const fromPlc = !isMetadata && (signal.name.includes('ПЛК →') || signal.address.startsWith('DB103.'))
    const matchesFilter = filter === 'all' || (filter === 'to-plc' && toPlc) || (filter === 'from-plc' && fromPlc)
      || (filter === 'db100' && (signal.address.startsWith('DB100.') || signal.address.startsWith('DB101.')))
      || (filter === 'db102' && signal.address.startsWith('DB102.')) || (filter === 'db103' && signal.address.startsWith('DB103.'))
    return matchesFilter && search.includes(query.trim().toLocaleLowerCase('ru-RU'))
  })
  if (!shown.length) return null
  return <section className="signal-group">
    <header><span><strong>{title}</strong><small>{caption} · {shown.length}</small></span><em>{status}</em></header>
    <div className="signal-rows">
      {shown.map(signal => <div className="signal-row" key={signal.address}>
        <div className="signal-name"><strong>{signal.description}</strong><span>{signal.name}</span></div>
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
      { name: 'SchemaId · DINT', address: 'DB102.DBD0', description: 'Сигнатура схемы', value: extendedOk ? 'проверена' : '—' },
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
      { name: 'SchemaId · DINT', address: 'DB103.DBD0', description: 'Сигнатура схемы', value: commandOk ? 'проверена' : '—' },
      { name: 'PumpCommand · BOOL', address: 'DB103.DBX4.0', description: 'Команда насосу', value: bit(c?.pumpOn) },
      { name: 'UsePlcSpeed · BOOL', address: 'DB103.DBX4.1', description: 'Скорость задаёт ПЛК', value: bit(c?.speedEnabled) },
      { name: 'TargetRpm · REAL', address: 'DB103.DBD8', description: 'Задание скорости', value: number(c?.targetRpm, 'об/мин') },
    ]} />
    <p className="signal-footnote">DB102: последняя успешная запись моста, не обратное чтение ПЛК. DB102 и DB103 требуют настройки и проверки в TIA. Короткие импульсы могут не попасть в опрос.</p>
  </div>
}

const filters: [SignalFilter, string][] = [
  ['all', 'Все'], ['to-plc', 'В ПЛК'], ['from-plc', 'Из ПЛК'],
  ['db100', 'DB100/101'], ['db102', 'DB102'], ['db103', 'DB103'],
]

export function PlcSignals({ status }: { status: PlcStatus | null }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<SignalFilter>('all')
  const trigger = useRef<HTMLButtonElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const dialog = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const returnFocus = trigger.current
    search.current?.focus()
    return () => returnFocus?.focus()
  }, [open])

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') { event.preventDefault(); setOpen(false); return }
    if (event.key !== 'Tab') return
    const controls = dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)')
    if (!controls?.length) return
    const first = controls[0], last = controls[controls.length - 1]
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
  }

  return <>
    <button ref={trigger} type="button" className="signal-open" onClick={() => setOpen(true)}>
      <span><strong>Карта сигналов ПЛК</strong><small>Открыть список и поиск</small></span><span aria-hidden="true">↗</span>
    </button>
    {open && createPortal(<div className="signal-overlay" onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false) }}>
      <div className="signal-dialog" ref={dialog} role="dialog" aria-modal="true" aria-labelledby="signals-title" onKeyDown={onKeyDown}>
        <header className="signal-dialog-head"><div><span className="signal-eyebrow">ЦИФРОВОЙ ДВОЙНИК · ПЛК</span>
          <h2 id="signals-title">Карта сигналов</h2><p>Адреса, направления и текущие значения</p></div>
          <button type="button" className="signal-close" aria-label="Закрыть карту сигналов" onClick={() => setOpen(false)}>×</button></header>
        <div className="signal-toolbar"><label className="signal-search"><span>Поиск по названию, тегу или адресу</span>
          <input ref={search} type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Например, температура или DB100.DBD0" /></label>
          <nav className="signal-filters" aria-label="Фильтр сигналов">{filters.map(([key, label]) =>
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}</nav></div>
        <div className="signal-dialog-body"><PlcSignalsContent status={status} filter={filter} query={query} />
          <p className="signal-empty">По вашему запросу сигналы не найдены.</p></div>
      </div>
    </div>, document.body)}
  </>
}
