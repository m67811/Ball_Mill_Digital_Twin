import { useState } from 'react'
import { DEFAULT_SETUP, packingSites, setupSummary, validateSetup } from './millPhysicsConfig'
import type { MillSetup } from './millPhysicsConfig'

const number = (value: number, digits = 1) => Number.isFinite(value)
  ? value.toLocaleString('ru-RU', { maximumFractionDigits: digits }) : '—'

export function MillSettings({ setup, canApply, onApply }: {
  setup: MillSetup; canApply: boolean; onApply: (next: MillSetup) => void
}) {
  const [draft, setDraft] = useState<MillSetup>({ ...setup })
  const capacity = packingSites(draft.diameterMm).length
  const preview = setupSummary(draft)
  const invalid = validateSetup(draft)
  const dirty = Object.keys(draft).some(key => draft[key as keyof MillSetup] !== setup[key as keyof MillSetup])
  return <section className="media-settings">
    <div className="section-heading"><h3>Загрузка и привод</h3><p>Измените размер и количество шаров.</p></div>
    <label className="settings-range" htmlFor="ball-diameter">
      <span>Диаметр шаров</span><strong>{draft.diameterMm} мм</strong>
    </label>
    <input id="ball-diameter" type="range" min="80" max="260" step="10" value={draft.diameterMm}
      onChange={event => {
        const diameterMm = Number(event.target.value)
        setDraft({ ...draft, diameterMm, count: Math.min(draft.count, packingSites(diameterMm).length) })
      }} />
    <label className="settings-field" htmlFor="ball-count">
      <span>Количество шаров</span>
      <input id="ball-count" type="number" min="0" max={capacity} step="1" value={draft.count}
        onChange={event => setDraft({ ...draft, count: Number(event.target.value) })} />
    </label>
    <small>Для Ø {draft.diameterMm} мм: 0–{capacity} шт. Лимит учитывает размещение и объём камеры.</small>
    <div className="setup-preview">
      <span>Один шар <b>{number(preview.ballMassKg, 2)} кг</b></span>
      <span>Загрузка <b>{number(preview.mediaMassKg / 1000, 2)} т</b></span>
      <span>Мельница с шарами <b>{number(preview.totalMassKg / 1000, 2)} т</b></span>
      <span>Объём шаров / камера <b>{number(preview.solidPercent)} %</b></span>
    </div>
    <details className="drive-assumptions">
      <summary>Масса и привод · учебные значения</summary>
      <label className="settings-field" htmlFor="empty-mass"><span>Пустая мельница, т</span>
        <input id="empty-mass" type="number" min="1" max="100" step="0.5" value={draft.emptyMillMassKg / 1000}
          onChange={event => setDraft({ ...draft, emptyMillMassKg: Number(event.target.value) * 1000 })} /></label>
      <label className="settings-field" htmlFor="rotating-mass"><span>Из неё вращается, т</span>
        <input id="rotating-mass" type="number" min="0.5" max={draft.emptyMillMassKg / 1000} step="0.5" value={draft.rotatingMassKg / 1000}
          onChange={event => setDraft({ ...draft, rotatingMassKg: Number(event.target.value) * 1000 })} /></label>
      <label className="settings-field" htmlFor="torque-limit"><span>Момент на барабане,<br />предел, кН·м</span>
        <input id="torque-limit" type="number" min="1" max="250" step="5" value={draft.maxDrumTorqueNm / 1000}
          onChange={event => setDraft({ ...draft, maxDrumTorqueNm: Number(event.target.value) * 1000 })} /></label>
      <small>Массы и предел момента задаются пользователем. Объём шаров указан без межшаровых пустот.</small>
    </details>
    {invalid && <p className="settings-error" role="alert">{invalid}</p>}
    <div className="settings-actions">
      <button type="button" disabled={!canApply || !dirty || Boolean(invalid)} onClick={() => onApply({ ...draft })}>Применить</button>
      <button type="button" onClick={() => setDraft({ ...DEFAULT_SETUP })}>Сбросить настройки</button>
    </div>
    <small>{!canApply ? 'Остановите мельницу и дождитесь полной остановки для изменения загрузки.'
      : dirty ? 'После применения шары будут заново размещены в барабане.' : 'Применены текущие настройки.'}</small>
  </section>
}
