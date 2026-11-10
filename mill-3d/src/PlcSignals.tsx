import type { ReactNode } from 'react'
import type { PlcStatus } from './PlcConnection'

type Signal = { name: string; address: string; description: string; value: ReactNode }
const number = (value: number | undefined | null, unit = '', digits = 1) =>
  value == null || !Number.isFinite(value) ? '—' : `${value.toLocaleString('ru-RU', { maximumFractionDigits: digits })}${unit ? ' ' + unit : ''}`
const bit = (value: boolean | undefined) => value === undefined ? '—' : value ? '1' : '0'

function SignalGroup({ title, caption, status, signals, open = false }: {
  title: string; caption: string; status: string; signals: Signal[]; open?: boolean
}) {
  return <details className="signal-group" open={open || undefined}>
    <summary><span><strong>{title}</strong><small>{caption}</small></span><em>{status}</em></summary>
    <div className="signal-rows">
      {signals.map(signal => <div className="signal-row" key={signal.address}>
        <div className="signal-name"><strong>{signal.description}</strong><span>{signal.name}</span></div>
        <div className="signal-reading"><b>{signal.value}</b><code>{signal.address}</code></div>
      </div>)}
    </div>
  </details>
}

export function PlcSignals({ status }: { status: PlcStatus | null }) {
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

  return <details className="signal-map">
    <summary><span><strong>Карта сигналов</strong><small>Адреса, направления и значения</small></span><span aria-hidden="true">↗</span></summary>
    <p className="signal-intro">Направления указаны относительно ПЛК. Значения появляются при связи; короткие импульсы могут не попасть в опрос.</p>
    <SignalGroup title="Основной обмен" caption="DB100 · DB101" status={connected ? 'на связи' : 'нет связи'} open signals={[
      { name: 'BearingTemp · REAL · ПЛК → интерфейс', address: 'DB100.DBD0', description: 'Температура подшипника', value: number(v?.bearingTempC, '°C') },
      { name: 'MotorReady · BOOL · интерфейс → ПЛК', address: 'DB100.DBX4.0', description: 'Готовность двигателя', value: bit(v?.motorReady) },
      { name: 'StartCmd · BOOL · интерфейс → ПЛК', address: 'DB100.DBX4.1', description: 'Команда пуска', value: bit(v?.startCmd) },
      { name: 'StopCmd · BOOL · интерфейс → ПЛК', address: 'DB100.DBX4.2', description: 'Команда остановки', value: bit(v?.stopCmd) },
      { name: 'MillSpeedRPM · REAL · модель → ПЛК', address: 'DB100.DBD6', description: 'Скорость барабана', value: number(v?.millSpeedRpm, 'об/мин', 2) },
      { name: 'MillAngleDeg · REAL · модель → ПЛК', address: 'DB100.DBD10', description: 'Угол барабана', value: number(v?.millAngleDeg, '°') },
      { name: 'MotorStart · BOOL · ПЛК → модель', address: 'DB101.DBX0.0', description: 'Двигатель включён', value: bit(v?.motorStart) },
    ]} />
    <SignalGroup title="Показания модели → ПЛК" caption="DB102 · дополнительный блок" status={extState} signals={[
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
    <p className="signal-footnote">DB102: последняя успешная запись моста, не обратное чтение ПЛК. Блок и смещения нужно создать и проверить в TIA.</p>
    <SignalGroup title="Команды ПЛК → модель" caption="DB103 · дополнительный блок" status={commandState} signals={[
      { name: 'SchemaId · DINT', address: 'DB103.DBD0', description: 'Сигнатура схемы', value: commandOk ? 'проверена' : '—' },
      { name: 'PumpCommand · BOOL', address: 'DB103.DBX4.0', description: 'Команда насосу', value: bit(c?.pumpOn) },
      { name: 'UsePlcSpeed · BOOL', address: 'DB103.DBX4.1', description: 'Скорость задаёт ПЛК', value: bit(c?.speedEnabled) },
      { name: 'TargetRpm · REAL', address: 'DB103.DBD8', description: 'Задание скорости', value: number(c?.targetRpm, 'об/мин') },
    ]} />
    <p className="signal-footnote">DB103 требует отдельной настройки и запуска моста. Резервные байты DBB5–DBB7 не являются сигналами.</p>
  </details>
}
