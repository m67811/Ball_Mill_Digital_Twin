import { useState } from 'react'
import { validateDriveProfile } from './millPhysicsConfig'
import type { DriveProfile } from './millPhysicsConfig'

export function DriveSettings({ profile, disabled, error, onApply }: {
  profile: DriveProfile; disabled: boolean; error: string | null; onApply: (profile: DriveProfile) => void
}) {
  const [draft, setDraft] = useState<DriveProfile>({ ...profile })
  const invalid = validateDriveProfile(draft)
  const dirty = draft.startSeconds !== profile.startSeconds || draft.stopSeconds !== profile.stopSeconds

  return <section className="media-settings">
    <div className="section-heading"><h3>Пуск и торможение</h3>
      <p>Задайте ориентировочное время изменения скорости барабана.</p></div>
    <label className="settings-field" htmlFor="start-seconds"><span>Разгон до заданной скорости, с</span>
      <input id="start-seconds" type="number" min="1" max="120" step="1" value={draft.startSeconds}
        onChange={event => setDraft({ ...draft, startSeconds: Number(event.target.value) })} /></label>
    <label className="settings-field" htmlFor="stop-seconds"><span>Торможение с текущей скорости, с</span>
      <input id="stop-seconds" type="number" min="1" max="120" step="1" value={draft.stopSeconds}
        onChange={event => setDraft({ ...draft, stopSeconds: Number(event.target.value) })} /></label>
    {invalid && <p className="settings-error" role="alert">{invalid}</p>}
    {error && <p className="settings-error" role="alert">{error}</p>}
    <div className="settings-actions">
      <button type="button" disabled={disabled || !dirty || Boolean(invalid)} onClick={() => onApply({ ...draft })}>Применить времена</button>
    </div>
    <small>Диапазон: 1–120 с. Фактическое время зависит от загрузки и момента. Новое время торможения используется при следующем останове.</small>
  </section>
}
