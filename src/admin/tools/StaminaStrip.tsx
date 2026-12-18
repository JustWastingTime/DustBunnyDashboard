import type { StaminaEstimate } from '../api'
import { APTITUDES, DEFAULT_STAMINA, GROUNDS, MOODS, STAT_CAP, formatStamina, healLabel, type StaminaSettings } from '../lib/stamina'

const capital = (text: string) => text ? text[0].toUpperCase() + text.slice(1) : text

/**
 * Rough Stamina needed on one course, per running style (G, 2026-12-18): with the heals set
 * under "Stamina stats", then with 1 and 2 more golds. The picked running style is highlighted.
 */
export function StaminaStrip({ data, error, settings, style }: { data?: StaminaEstimate; error?: string; settings: StaminaSettings; style: string }) {
  if (error) return <p className="viz-stamina-note muted">Stamina estimate: {error}</p>
  if (!data) return <p className="viz-stamina-note muted">Stamina estimate loading…</p>
  const heals = healLabel(settings)
  const cell = (value: number) => <span className={value > STAT_CAP ? 'viz-stamina-over' : undefined}>{formatStamina(value)}</span>
  const rows: Array<{ label: string; values: number[] }> = [
    { label: heals || 'No heals', values: data.styles.map((row) => row.stamina) },
    { label: `+1 gold`, values: data.styles.map((row) => row.withGold[0]) },
    { label: `+2 gold`, values: data.styles.map((row) => row.withGold[1]) },
  ]
  const rush = data.styles.map((row) => Math.round(row.rushExtra / 10) * 10)
  return <div className="viz-stamina">
    <table>
      <thead>
        <tr>
          <th scope="col" className="viz-bar-label">Stamina</th>
          {data.styles.map((row) => <th key={row.style} scope="col" className={style === row.name ? 'on' : undefined}>{row.short}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => <tr key={row.label}>
          <th scope="row">{row.label}</th>
          {row.values.map((value, index) => {
            const styleRow = data.styles[index]
            return <td key={styleRow.style} className={style === styleRow.name ? 'on' : undefined} title={`${styleRow.name}: ${styleRow.hpBeforeLate} HP before the late race + ${styleRow.hpForSpurt} HP for a full spurt at ${styleRow.spurtSpeed} m/s`}>
              {cell(value)}
            </td>
          })}
        </tr>)}
      </tbody>
    </table>
    <p className="viz-stamina-note muted">
      {[
        `Speed ${data.settings.speed}`, `Power ${data.settings.power}`, `Guts ${data.settings.guts}`, `Wit ${data.settings.wit}`,
        `${capital(data.settings.mood)} mood`, `${data.settings.distanceAptitude} distance`, capital(data.settings.ground),
      ].join(' · ')}
      {' · '}rushed +{Math.min(...rush) === Math.max(...rush) ? rush[0] : `${Math.min(...rush)}–${Math.max(...rush)}`}
      {' · '}clean race only: no pace changes, debuffs or luck
    </p>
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
    <NumberField label="Gold heals" title="Gold recovery skills, 5.5% of max HP each" value={settings.golds} min={0} max={6} onChange={(value) => set('golds', value)} />
    <NumberField label="Unique heals" title="Unique recovery skills, 3.5% of max HP each (check the uma's own)" value={settings.uniques} min={0} max={3} onChange={(value) => set('uniques', value)} />
    <NumberField label="White heals" title="White recovery skills, 1.5% of max HP each" value={settings.whites} min={0} max={6} onChange={(value) => set('whites', value)} />
    <button type="button" className="text-button" onClick={() => onChange(DEFAULT_STAMINA)}>Reset</button>
  </div>
}
