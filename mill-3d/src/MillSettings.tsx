import { useState } from 'react'
import { DEFAULT_SETUP, packingSites, setupSummary, validateSetup } from './millPhysicsConfig'
import type { MillSetup } from './millPhysicsConfig'
import { tags } from './signalTags'

const number = (value: number, digits = 1) => Number.isFinite(value)
  ? value.toLocaleString('ru-RU', { maximumFractionDigits: digits }) : '–'

export function MillSettings({ setup, canApply, onApply }: {
  setup: MillSetup; canApply: boolean; onApply: (next: MillSetup) => void
}) {
  const [draft, setDraft] = useState(() => ({ diameterMm: setup.diameterMm, count: setup.count }))
  const capacity = packingSites(draft.diameterMm).length
  const nextSetup = { ...setup, ...draft }
  const preview = setupSummary(nextSetup)
  const invalid = validateSetup(nextSetup)
  const dirty = draft.diameterMm !== setup.diameterMm || draft.count !== setup.count
  return <section className="media-settings">
    <div className="section-heading"><h3>Загрузка</h3><p>Измените размер и количество шаров.</p></div>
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
    <small>Для Ø {draft.diameterMm} мм: 0–{capacity} шт. Лимит учитывает размещение и объём камеры. Объём шаров указан без межшаровых пустот.</small>
    <div className="setup-preview">
      <span>{tags.ballMass} · Один шар <b>{number(preview.ballMassKg, 2)} кг</b></span>
      <span>{tags.mediaMass} · Загрузка <b>{number(preview.mediaMassKg / 1000, 2)} т</b></span>
      <span>{tags.totalMass} · Мельница с шарами <b>{number(preview.totalMassKg / 1000, 2)} т</b></span>
      <span>{tags.mediaVolume} · Объём шаров / камера <b>{number(preview.solidPercent)} %</b></span>
    </div>
    {invalid && <p className="settings-error" role="alert">{invalid}</p>}
    <div className="settings-actions">
      <button type="button" disabled={!canApply || !dirty || Boolean(invalid)} onClick={() => onApply(nextSetup)}>Применить</button>
      <button type="button" onClick={() => setDraft({ diameterMm: DEFAULT_SETUP.diameterMm, count: DEFAULT_SETUP.count })}>Сбросить загрузку</button>
    </div>
    <small>{!canApply ? 'Остановите мельницу и дождитесь полной остановки для изменения загрузки.'
      : dirty ? 'После применения шары будут заново размещены в барабане.' : 'Применены текущие настройки.'}</small>
  </section>
}
