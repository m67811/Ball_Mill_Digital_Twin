import type { FormEvent } from 'react'
import { PLANT } from './plantProcess'
import type { PlantAction, PlantSettings, PlantTelemetry } from './plantProcess'

export type PlantHistorySample = Pick<PlantTelemetry, 'timeS' | 'feedFlowTph' | 'productFlowTph'>
const number = (n: number, digits = 1) => n.toLocaleString('ru-RU', { maximumFractionDigits: digits, minimumFractionDigits: digits })

function Sensor({ id, title, value, unit = '', warning = false }: { id: string; title: string; value: string; unit?: string; warning?: boolean }) {
  return <div className={'plant-sensor-row' + (warning ? ' sensor-warning' : '')}>
    <span><code>{id}</code><span>{title}</span></span><strong>{value} <small>{unit}</small></strong>
  </div>
}

export function PlantPanel({ open, onClose, value, available, plcMode, busy, error, section, onSection, onSettings, onAction, history }: {
  open: boolean; onClose: () => void; value: PlantTelemetry | null; available: boolean; plcMode: boolean; busy: boolean; error: string | null
  section: 'feed' | 'product'; onSection: (section: 'feed' | 'product') => void
  onSettings: (settings: PlantSettings) => void; onAction: (action: PlantAction) => void; history: PlantHistorySample[]
}) {
  const live = Boolean(available && value)
  const show = (x: number | undefined, digits = 1) => live && x !== undefined ? number(x, digits) : '–'
  function applyRate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (value) onSettings({ ...value.settings, feedRateTph: Number(new FormData(event.currentTarget).get('rate')) })
  }
  const samples = history.filter(sample => sample.timeS >= (history.at(-1)?.timeS ?? 0) - 60)
  const time = samples.at(-1)?.timeS ?? 0
  const chartMax = Math.max(70, ...samples.map(sample => Math.ceil((section === 'feed' ? sample.feedFlowTph : sample.productFlowTph) / 10) * 10))
  const path = samples.map((sample, i) => `${i ? 'L' : 'M'}${(300 - (time - sample.timeS) * 5).toFixed(1)},${(90 - (section === 'feed' ? sample.feedFlowTph : sample.productFlowTph) / chartMax * 85).toFixed(1)}`).join(' ')
  const level = section === 'feed' ? value?.feedLevelPct : value?.productLevelPct
  return <aside id="plant-panel" className="assembly-tools plant-panel" hidden={!open} aria-label="Датчики и управление цехом"
    onKeyDown={event => { if (event.key === 'Escape') { onClose(); document.querySelector<HTMLButtonElement>('#plant-toggle')?.focus() } }}>
    <div className="signal-panel-head"><div><span className="panel-kicker">ТЕХНОЛОГИЧЕСКАЯ ЛИНИЯ</span><h2>Датчики цеха</h2></div>
      <button type="button" className="signal-close" aria-label="Закрыть датчики цеха" onClick={() => { onClose(); document.querySelector<HTMLButtonElement>('#plant-toggle')?.focus() }}>×</button></div>
    <nav className="plant-tabs" aria-label="Датчики участков">
      <button type="button" aria-pressed={section === 'feed'} onClick={() => onSection('feed')}>01 / Подача</button>
      <button type="button" aria-pressed={section === 'product'} onClick={() => onSection('product')}>03 / Продукт</button>
    </nav>
    <div className="panel-content">
      <p className={'plant-source' + (live ? '' : ' sensor-warning')} role="status">{live ? (plcMode ? 'Фоновая модель цеха · расчётные датчики' : 'Локальная модель цеха · расчётные датчики') : plcMode && !value ? 'Перезапустите мост Snap7 для запуска модели цеха.' : 'Нет свежих данных. Транспорт приостановлен.'}</p>
      <div className="plant-level-card">
        <span>{section === 'feed' ? 'Бункер сырья · LT-101' : 'Бункер продукта · LT-301'}</span>
        <strong>{show(level)} <small>%</small></strong>
        <div className="plant-level-track"><i style={{ width: `${live ? level : 0}%` }} /></div>
        <small>{section === 'feed' ? 'CALC-W101' : 'CALC-W301'} · {show(section === 'feed' ? value?.feedMassKg : value?.productMassKg, 0)} / {number(section === 'feed' ? PLANT.feedCapacityKg : PLANT.productCapacityKg, 0)} кг</small>
      </div>
      <p className="plant-process-status">{live ? section === 'feed' ? value?.feedReason : value?.productReason : 'Показания недоступны'}</p>
      <div className="plant-operation-buttons">
        <button type="button" disabled={!live || busy} aria-pressed={section === 'feed' ? value?.settings.feedEnabled : value?.settings.productEnabled}
          onClick={() => { if (value) onSettings({ ...value.settings, ...(section === 'feed' ? { feedEnabled: !value.settings.feedEnabled } : { productEnabled: !value.settings.productEnabled }) }) }}>
          {section === 'feed' ? value?.settings.feedEnabled ? 'Отключить подачу' : 'Разрешить подачу' : value?.settings.productEnabled ? 'Отключить разгрузку' : 'Разрешить разгрузку'}
        </button>
        <button type="button" disabled={!live || busy || (section === 'feed' ? (value?.feedMassKg ?? 0) >= PLANT.feedCapacityKg : (value?.productMassKg ?? 0) <= 0)}
          onClick={() => onAction(section === 'feed' ? 'refill' : 'ship')}>{section === 'feed' ? 'Пополнить до +2 т' : 'Отгрузить до 2 т'}</button>
      </div>
      {section === 'feed' && <form className="plant-rate-form" onSubmit={applyRate}>
        <label htmlFor="plant-feed-rate">SP-101 · Задание питателя, т/ч</label>
        <div><input key={value?.settings.feedRateTph} id="plant-feed-rate" name="rate" type="number" min="0" max="60" step="1" defaultValue={value?.settings.feedRateTph ?? 36} required disabled={!live || busy} />
          <button type="submit" disabled={!live || busy}>Задать</button></div>
      </form>}
      {error && <p className="plc-error" role="alert">{error}</p>}
      <h3>Вода, аспирация и классификация</h3>
      <div className="plant-operation-buttons">
        <button type="button" disabled={!live || busy} aria-pressed={value?.settings.waterEnabled}
          onClick={() => { if (value) onSettings({ ...value.settings, waterEnabled: !value.settings.waterEnabled }) }}>
          {value?.settings.waterEnabled ? 'Выключить воду' : 'Включить воду'}
        </button>
        <button type="button" disabled={!live || busy} onClick={() => onAction('refillWater')}>Наполнить бак воды</button>
        <button type="button" disabled={!live || busy} aria-pressed={value?.settings.aspirationEnabled}
          onClick={() => { if (value) onSettings({ ...value.settings, aspirationEnabled: !value.settings.aspirationEnabled }) }}>
          {value?.settings.aspirationEnabled ? 'Выключить аспирацию' : 'Включить аспирацию'}
        </button>
      </div>
      <div className="plant-sensors">
        <Sensor id="LT-401" title="Уровень бака воды" value={show(value?.waterLevelPct)} unit="%" />
        <Sensor id="FT-401" title="Расход воды" value={show(value?.waterFlowM3h)} unit="м³/ч" />
        <Sensor id="FT-501" title="Расход воздуха" value={show(value?.airFlowM3h, 0)} unit="м³/ч" />
        <Sensor id="FT-601" title="Возврат в мельницу" value={show(value?.returnFlowTph)} unit="т/ч" />
      </div>
      <form className="plant-rate-form" onSubmit={event => {
        event.preventDefault()
        if (value) onSettings({ ...value.settings, returnPct: Number(new FormData(event.currentTarget).get('returnPct')) })
      }}>
        <label htmlFor="plant-return">Доля возврата классификатора, %</label>
        <div><input key={value?.settings.returnPct} id="plant-return" name="returnPct" type="number" min="0" max="80" step="1" defaultValue={value?.settings.returnPct ?? 0} required disabled={!live || busy} />
          <button type="submit" disabled={!live || busy}>Задать</button></div>
      </form>
      <p className="plc-note">Учебные расчёты: вода учитывается отдельно от массы руды, воздух не влияет на процесс, разделение задано долей возврата. Сигналы пока не передаются в ПЛК.</p>
      <div className="plant-sensors" aria-label={section === 'feed' ? 'Показания датчиков подачи' : 'Показания датчиков продукта'}>
        {section === 'feed' ? <>
          <Sensor id="FT-101" title="Расход питателя" value={show(value?.feedFlowTph)} unit="т/ч" />
          <Sensor id="ST-102" title="Скорость ленты" value={show(value?.feedSpeedMs, 2)} unit="м/с" />
          <Sensor id="WIT-102" title="Материал на ленте" value={show(value?.feedBeltKg.reduce((a, b) => a + b, 0))} unit="кг" />
          <Sensor id="IT-102" title="Ток конвейера" value={show(value?.feedCurrentA)} unit="А" />
          <Sensor id="TT-102" title="Температура привода" value={show(value?.feedTempC)} unit="°C" />
          <Sensor id="LSL-101" title="Низкий уровень ≤ 10 %" value={live ? value?.feedLow ? 'Сработал' : 'Норма' : '–'} warning={live && value?.feedLow} />
          <Sensor id="LSH-101" title="Высокий уровень ≥ 90 %" value={live ? value?.feedHigh ? 'Сработал' : 'Норма' : '–'} warning={live && value?.feedHigh} />
        </> : <>
          <Sensor id="FT-301" title="Поступление в бункер" value={show(value?.productFlowTph)} unit="т/ч" />
          <Sensor id="FT-302" title="Выгрузка из мельницы" value={show(value?.millFlowTph)} unit="т/ч" />
          <Sensor id="ST-302" title="Скорость отводящей ленты" value={show(value?.productSpeedMs, 2)} unit="м/с" />
          <Sensor id="IT-302" title="Ток отводящего конвейера" value={show(value?.productCurrentA)} unit="А" />
          <Sensor id="WIT-302" title="Материал на отводящей ленте" value={show(value?.productBeltKg.reduce((a, b) => a + b, 0))} unit="кг" />
          <Sensor id="ST-303" title="Скорость элеватора" value={show(value?.elevatorSpeedMs, 2)} unit="м/с" />
          <Sensor id="ZS-303" title="Датчик движения элеватора" value={live ? value?.elevatorRotation ? 'Движение' : 'Стоит' : '–'} />
          <Sensor id="IT-303" title="Ток элеватора" value={show(value?.elevatorCurrentA)} unit="А" />
          <Sensor id="TT-303" title="Температура привода" value={show(value?.elevatorTempC)} unit="°C" />
          <Sensor id="LSHH-301" title="Верхний предел ≥ 95 %" value={live ? value?.productHigh ? 'Сработал' : 'Норма' : '–'} warning={live && value?.highLevelTrip} />
          <Sensor id="LSL-301" title="Низкий уровень ≤ 10 %" value={live ? value?.productLow ? 'Сработал' : 'Норма' : '–'} warning={live && value?.productLow} />
        </>}
      </div>
      <p className="plc-note">CALC-W204 · Материал в мельнице по балансу: {show(value?.millMassKg)} кг. CALC-W104 · Пополнено: {show(value?.addedKg, 0)} кг · CALC-W304 · отгружено: {show(value?.shippedKg, 0)} кг.</p>
      <div className="plant-trend" role="figure" aria-label="График расхода за 60 секунд">
        <div><strong>{section === 'feed' ? 'FT-101 · Расход питателя' : 'FT-301 · Поступление продукта'}</strong><span>0–{number(chartMax, 0)} т/ч</span></div>
        <svg viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 5H300M0 47H300M0 90H300" className="chart-grid" /><path d={path} className="chart-line" /></svg>
        <small>−60 с <span>сейчас{live ? '' : ' · нет свежих данных'}</span></small>
      </div>
      <p className="plc-note">Приводы разрешены по умолчанию: подача начинается при работающей мельнице от 2 об/мин. Разгрузка дорабатывает материал после останова. Уровень 95 % блокирует подачу до снижения до 90 %.</p>
      <p className="plc-note">Датчики расчётные. Их значения пока доступны в интерфейсе и API модели цеха. Транспорт учитывает задержки и массу; дробление и влияние руды на момент барабана не рассчитываются.</p>
    </div>
  </aside>
}
