import { useEffect, useId, useState } from 'react'
import { adminApi } from './api'
import { SUPPORT_ICONS, UMA_TYPES } from './icons'
import { SkillTip } from './SkillTip'
import { RacePicker } from './RacePicker'
import { displayGrade, type RaceOption } from './lib/raceSearch'

const STATS = ['speed', 'stamina', 'power', 'guts', 'wit'] as const
const GRADES = ['A', 'B', 'C', 'D', 'E', 'F', 'G']
const TERRAIN = ['Turf', 'Dirt']
const DISTANCE = ['Sprint', 'Mile', 'Medium', 'Long']
const STYLE = ['Front', 'Pace', 'Late', 'End']
const STAT_CAP = 30

export function readStatBonuses(raw: unknown) {
  const source = Array.isArray(raw) ? raw[0] : raw
  const row = source && typeof source === 'object' ? source as Record<string, unknown> : {}
  const values: Record<(typeof STATS)[number], number> = { speed: 0, stamina: 0, power: 0, guts: 0, wit: 0 }
  for (const key of STATS) {
    const parsed = Number(String(row[key] ?? '').replace('%', '').trim())
    values[key] = Number.isFinite(parsed) ? Math.max(0, Math.round(parsed)) : 0
  }
  return values
}

export function statBonusEntry(values: Record<(typeof STATS)[number], number>) {
  const row: Record<string, string> = {}
  for (const key of STATS) row[key] = values[key] > 0 ? `${values[key]}%` : ''
  return [row]
}

function gradeRow(raw: unknown, keys: string[]) {
  const source = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {}
  const row: Record<string, string> = {}
  for (const key of keys) {
    const grade = String(source[key] || 'G').toUpperCase()
    row[key] = GRADES.includes(grade) ? grade : 'G'
  }
  return row
}

export function readAptitudes(raw: unknown) {
  const rows = Array.isArray(raw) ? raw : []
  return [
    gradeRow(rows[0], TERRAIN),
    gradeRow(rows[1], DISTANCE),
    gradeRow(rows[2], STYLE),
  ]
}

function stringList(raw: unknown) {
  return Array.isArray(raw) ? raw.map((item) => String(item)) : []
}

export function UmaTypeField({ value, disabled, onChange }: {
  value: string
  disabled: boolean
  onChange: (value: string) => void
}) {
  const listId = useId()
  const [known, setKnown] = useState<string[]>([])
  useEffect(() => {
    adminApi.publicList('characters').then((payload) => {
      setKnown([...new Set(payload.entries.map((entry) => entry.type).filter(Boolean))])
    }).catch(() => setKnown([]))
  }, [])
  const options = [...new Set([...UMA_TYPES.map((type) => type.value), ...known, value].filter(Boolean))].sort((a, b) => a.localeCompare(b))
  return <label className="admin-field">Type
    <input list={listId} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} />
    <datalist id={listId}>{options.map((type) => <option key={type} value={type} />)}</datalist>
  </label>
}

export function CharacterStats({ draft, owner, onChange }: {
  draft: Record<string, unknown>
  owner: boolean
  onChange: (next: Record<string, unknown>) => void
}) {
  const bonuses = readStatBonuses(draft.stat_bonuses)
  const aptitudes = readAptitudes(draft.aptitudes)
  const spent = STATS.reduce((sum, key) => sum + bonuses[key], 0)
  const setStat = (key: (typeof STATS)[number], raw: string) => {
    const next = { ...bonuses }
    const others = spent - next[key]
    const parsed = Math.max(0, Math.round(Number(raw) || 0))
    next[key] = Math.min(parsed, Math.max(0, STAT_CAP - others))
    onChange({ ...draft, stat_bonuses: statBonusEntry(next) })
  }
  const setGrade = (group: number, key: string, grade: string) => {
    const next = aptitudes.map((row) => ({ ...row }))
    next[group][key] = grade
    onChange({ ...draft, aptitudes: next })
  }
  return <>
    <fieldset className="stat-panel">
      <legend>Stat bonuses</legend>
      <div className="stat-grid">
        {STATS.map((key) => (
          <label key={key} className="stat-cell">
            {SUPPORT_ICONS[key] && <img src={SUPPORT_ICONS[key]} alt="" />}
            <span>{key[0].toUpperCase() + key.slice(1)}</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={Math.max(0, STAT_CAP - (spent - bonuses[key]))}
              step={1}
              value={bonuses[key]}
              disabled={!owner}
              onChange={(event) => setStat(key, event.target.value)}
            />
          </label>
        ))}
      </div>
      <p className="stat-total">Total {spent} / {STAT_CAP}</p>
    </fieldset>
    <fieldset className="apt-panel">
      <legend>Aptitudes</legend>
      <GradeRow title="Terrain" keys={TERRAIN} values={aptitudes[0]} disabled={!owner} onChange={(key, grade) => setGrade(0, key, grade)} />
      <GradeRow title="Distance" keys={DISTANCE} values={aptitudes[1]} disabled={!owner} onChange={(key, grade) => setGrade(1, key, grade)} />
      <GradeRow title="Style" keys={STYLE} values={aptitudes[2]} disabled={!owner} onChange={(key, grade) => setGrade(2, key, grade)} />
    </fieldset>
  </>
}

export function CharacterFields({ draft, owner, onChange }: {
  draft: Record<string, unknown>
  owner: boolean
  onChange: (next: Record<string, unknown>) => void
}) {
  const [skillNames, setSkillNames] = useState<string[]>([])
  const [races, setRaces] = useState<RaceOption[]>([])
  const [inherited, setInherited] = useState<string[]>([])
  const name = String(draft.character_name || '')
  const isOriginal = String(draft.type || 'Original') === 'Original'
  const ownRaces = stringList(draft.races)

  useEffect(() => {
    adminApi.publicList('skills').then((payload) => {
      setSkillNames([...new Set(payload.entries.map((entry) => entry.skill_name).filter(Boolean))].sort((a, b) => a.localeCompare(b)))
    }).catch(() => setSkillNames([]))
    adminApi.races().then((payload) => setRaces(payload.races)).catch(() => setRaces([]))
  }, [])

  useEffect(() => {
    if (isOriginal || !name) {
      setInherited([])
      return
    }
    let cancel = false
    adminApi.publicList('characters').then(async (payload) => {
      const original = payload.entries.find((entry) => entry.character_name === name && entry.type === 'Original')
      if (!original || cancel) return
      const full = await adminApi.publicEntry('characters', original.key)
      if (!cancel) setInherited(stringList(full.entry.races))
    }).catch(() => { if (!cancel) setInherited([]) })
    return () => { cancel = true }
  }, [isOriginal, name])

  const setList = (key: string, values: string[]) => {
    const next = { ...draft }
    if (key === 'evo_skills' && values.length === 0) delete next.evo_skills
    else next[key] = values
    onChange(next)
  }

  return <>
    <section className="admin-section">
      <h2>Skills</h2>
      <div className="list-grid">
        <StringList label="Skills" values={stringList(draft.skills)} suggestions={skillNames} disabled={!owner} onChange={(values) => setList('skills', values)} />
        <StringList label="Potential" values={stringList(draft.potential)} suggestions={skillNames} disabled={!owner} onChange={(values) => setList('potential', values)} />
        <StringList label="Event skills" values={stringList(draft.event_skills)} suggestions={skillNames} disabled={!owner} onChange={(values) => setList('event_skills', values)} />
        <StringList label="Evo skills" values={stringList(draft.evo_skills)} suggestions={skillNames} disabled={!owner} onChange={(values) => setList('evo_skills', values)} />
      </div>
    </section>
    <section className="admin-section">
      <h2><span>Races <span className="list-count">{ownRaces.length}</span></span></h2>
      <RaceList
        isOriginal={isOriginal}
        values={ownRaces}
        inherited={inherited}
        races={races}
        disabled={!owner}
        onChange={(values) => {
          if (!isOriginal && values.length === 0) {
            const next = { ...draft }
            delete next.races
            onChange(next)
            return
          }
          onChange({ ...draft, races: values })
        }}
      />
    </section>
  </>
}

function GradeRow({ title, keys, values, disabled, onChange }: {
  title: string
  keys: string[]
  values: Record<string, string>
  disabled: boolean
  onChange: (key: string, grade: string) => void
}) {
  return <div className="apt-row">
    <span>{title}</span>
    {keys.map((key) => (
      <label key={key}>{key}
        <select value={values[key]} disabled={disabled} onChange={(event) => onChange(key, event.target.value)}>
          {GRADES.map((grade) => <option key={grade} value={grade}>{grade}</option>)}
        </select>
      </label>
    ))}
  </div>
}

function StringList({ label, values, suggestions, disabled, onChange }: {
  label: string
  values: string[]
  suggestions: string[]
  disabled: boolean
  onChange: (values: string[]) => void
}) {
  const listId = useId()
  return <fieldset className="string-list" disabled={disabled}>
    <legend>{label} <span className="list-count">{values.length}</span></legend>
    {values.map((value, index) => (
      <div className="string-row" key={`${label}-${index}`}>
        <SkillTip name={value} />
        <input list={listId} value={value} aria-label={`${label} ${index + 1}`} onChange={(event) => {
          const next = [...values]
          next[index] = event.target.value
          onChange(next)
        }} />
        <RemoveButton label={`Remove ${value || 'row'}`} onClick={() => onChange(values.filter((_, item) => item !== index))} />
      </div>
    ))}
    <button type="button" className="add-row" onClick={() => onChange([...values, ''])}>+ Add</button>
    <datalist id={listId}>
      {suggestions.map((name) => <option key={name} value={name} />)}
    </datalist>
  </fieldset>
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return <button type="button" className="icon-button" aria-label={label} title="Remove" onClick={onClick}>
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
  </button>
}

function raceLabel(race: RaceOption) {
  return [displayGrade(race.grade), race.name, race.date].filter(Boolean).join(' · ')
}

function RaceList({ isOriginal, values, inherited, races, disabled, onChange }: {
  isOriginal: boolean
  values: string[]
  inherited: string[]
  races: RaceOption[]
  disabled: boolean
  onChange: (values: string[]) => void
}) {
  const [focusIndex, setFocusIndex] = useState(-1)
  const taken = new Set(values.filter(Boolean))
  const labelFor = (id: string) => {
    const race = races.find((item) => item.id === id)
    return race ? raceLabel(race) : id
  }
  return <fieldset className="string-list race-list" disabled={disabled}>
    <legend>Races <span className="list-count">{values.length}</span></legend>
    {!isOriginal && (
      <p className="inherited">
        {inherited.length
          ? `Original races stay empty here unless you add a list for this outfit. Original runs: ${inherited.map(labelFor).join(', ')}.`
          : 'Alt outfits keep races empty unless you add a list for this outfit.'}
      </p>
    )}
    <div className="race-rows">
      {values.map((value, index) => (
        <div className="string-row" key={`race-${index}`}>
          <RacePicker
            value={value}
            races={races}
            taken={taken}
            autoFocus={index === focusIndex}
            onChange={(id) => {
              const next = [...values]
              next[index] = id
              onChange(next)
            }}
          />
          <RemoveButton label={`Remove ${labelFor(value) || 'race'}`} onClick={() => onChange(values.filter((_, item) => item !== index))} />
        </div>
      ))}
    </div>
    <button type="button" className="add-row" onClick={() => { setFocusIndex(values.length); onChange([...values, '']) }}>+ Add race</button>
  </fieldset>
}
