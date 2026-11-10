import { useState } from 'react'
import { DEFAULT_SETUP, validateSetup } from './millPhysicsConfig'
import type { MillSetup } from './millPhysicsConfig'

const massAndDrive = (setup: MillSetup) => ({
  emptyMillMassKg: setup.emptyMillMassKg,
  rotatingMassKg: setup.rotatingMassKg,
  maxDrumTorqueNm: setup.maxDrumTorqueNm,
})

export function MassDriveSettings({ setup, canApply, onApply }: {
  setup: MillSetup; canApply: boolean; onApply: (next: MillSetup) => void
}) {
  const [draft, setDraft] = useState(() => massAndDrive(setup))
  const nextSetup = { ...setup, ...draft }
  const invalid = validateSetup(nextSetup)
  const dirty = draft.emptyMillMassKg !== setup.emptyMillMassKg || draft.rotatingMassKg !== setup.rotatingMassKg
    || draft.maxDrumTorqueNm !== setup.maxDrumTorqueNm

  return <section className="media-settings">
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
      {invalid && <p className="settings-error" role="alert">{invalid}</p>}
      <div className="settings-actions">
        <button type="button" disabled={!canApply || !dirty || Boolean(invalid)} onClick={() => onApply(nextSetup)}>Применить</button>
        <button type="button" onClick={() => setDraft(massAndDrive(DEFAULT_SETUP))}>Сбросить массы и момент</button>
      </div>
      <small>{!canApply ? 'Остановите мельницу и дождитесь полной остановки для изменения масс и момента.'
        : dirty ? 'После применения шары будут заново размещены в барабане.' : 'Применены текущие настройки.'}</small>
    </details>
  </section>
}
