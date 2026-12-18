import type { StaminaEstimate } from '../api'
import { APTITUDES, DEFAULT_STAMINA, GROUNDS, MOODS, formatStamina, formatStaminaRange, type StaminaSettings } from '../lib/stamina'

const capital = (text: string) => text ? text[0].toUpperCase() + text.slice(1) : text

/**
 * Rough Stamina needed on one course, as one range across the running styles (G, 2026-12-18:
 * "800~850", no table). Each style's own number is in the tooltip.
 */
export function StaminaStrip({ data, error }: { data?: StaminaEstimate; error?: string }) {
  if (error) return <p className="viz-stamina-note muted">Stamina estimate: {error}</p>
  if (!data) return <p className="viz-stamina-note muted">Stamina estimate loading…</p>
  const rush = Math.round(data.rush.max / 10) * 10
  const perStyle = data.styles.map((row) => `${row.name}: ${formatStamina(row.stamina)}`).join('\n')
  return <div className="viz-stamina">
    <span className="viz-bar-label">Stamina</span>
    <strong className="viz-stamina-range" title={perStyle}>{formatStaminaRange(data.range.min, data.range.max)}</strong>
    <span className="viz-stamina-note muted">
      {[
        `Speed ${data.settings.speed}`, `Power ${data.settings.power}`, `Guts ${data.settings.guts}`, `Wit ${data.settings.wit}`,
        `${capital(data.settings.mood)} mood`, `${data.settings.distanceAptitude} distance`, capital(data.settings.ground),
        data.settings.heal ? `${data.settings.heal}% heals` : 'no heals',
      ].join(' · ')}
      {rush > 0 ? ` · rushed up to +${rush}` : ''}
    </span>
  </div>
}

function NumberField({ label, title, value, min, max, onChange }: { label: string; title?: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  return <label className="admin-field viz-stamina-field" title={title}>{label}
    <input type="number" min={min} max={max} step={1} value={value} onChange={(event) => onChange(Math.max(min, Math.min(max, Math.round(Number(event.target.value) || 0))))} />
  </label>
}

/** The stats and heals the estimate assumes, behind the "Stamina stats" toggle. */
export function StaminaSettingsForm({ settings, onChange }: { settings: StaminaSettings; onChange: (settings: StaminaSettings) => void }) {
  const set = <K extends keyof StaminaSettings>(key: K, value: StaminaSettings[K]) => onChange({ ...settings, [key]: value })
  return <div className="viz-windows">
    <NumberField label="Speed" value={settings.speed} min={1} max={2000} onChange={(value) => set('speed', value)} />
    <NumberField label="Power" value={settings.power} min={1} max={2000} onChange={(value) => set('power', value)} />
    <NumberField label="Guts" value={settings.guts} min={1} max={2000} onChange={(value) => set('guts', value)} />
    <NumberField label="Wit" value={settings.wit} min={1} max={2000} onChange={(value) => set('wit', value)} />
    <label className="admin-field viz-stamina-field">Mood
      <select value={settings.mood} onChange={(event) => set('mood', event.target.value as StaminaSettings['mood'])}>
        {MOODS.map((mood) => <option key={mood} value={mood}>{capital(mood)}</option>)}
      </select>
    </label>
    <label className="admin-field viz-stamina-field">Ground
      <select value={settings.ground} onChange={(event) => set('ground', event.target.value as StaminaSettings['ground'])}>
        {GROUNDS.map((ground) => <option key={ground} value={ground}>{ground ? capital(ground) : 'Course'}</option>)}
      </select>
    </label>
    <label className="admin-field viz-stamina-field">Distance
      <select value={settings.apt} onChange={(event) => set('apt', event.target.value as StaminaSettings['apt'])}>
        {APTITUDES.map((apt) => <option key={apt} value={apt}>{apt}</option>)}
      </select>
    </label>
    <label className="admin-field viz-stamina-field" title="Add up your recovery skills: a gold heals 5.5%, a white 1.5%">Heal %
      <input type="number" min={0} max={100} step={0.5} value={settings.heal} onChange={(event) => set('heal', Math.max(0, Math.min(100, Number(event.target.value) || 0)))} />
    </label>
    <button type="button" className="text-button" onClick={() => onChange(DEFAULT_STAMINA)}>Reset</button>
  </div>
}
