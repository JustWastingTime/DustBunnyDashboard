import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { adminFetch } from './api'
import type { Tourney, TourneyMember, TourneyPayload, TourneyPlayer, TourneyRace, TourneyStage, TourneyTeam } from '../types'

// Admin → Tourneys (owner only): every tourney with its maps (grouped by category, each with the
// rounds it's used for and its conditions), stage dates, hosting clubs and teams. Players on a team
// get a tourney badge when it's over: a rosette for a top 3 team, a pin for taking part. /tourney
// shows it in Discord.

const tourneyApi = {
  load: () => adminFetch<TourneyPayload>('/api/admin/tourneys'),
  save: (tourney: Tourney) => adminFetch<TourneyPayload>('/api/admin/tourneys', { method: 'PUT', body: JSON.stringify({ tourney }) }),
  remove: (id: string) => adminFetch<TourneyPayload>(`/api/admin/tourneys/${encodeURIComponent(id)}`, { method: 'DELETE' }),
}

const DISTANCE_CATEGORIES = ['Sprint', 'Mile', 'Medium', 'Long', 'Dirt']
const PLACE_LABEL = { 1: '1st', 2: '2nd', 3: '3rd' } as const
const PHASE_LABEL = { upcoming: 'Upcoming', live: 'Live', finished: 'Finished' } as const

const blankRace = (label = ''): TourneyRace => ({ label, rounds: '', course: '', season: '', weather: '', ground: '', notes: '' })
const blankTourney = (): Tourney => ({ name: '', short: '', description: '', hostedBy: '', link: '', invite: '', finished: false, races: [], stages: [], teams: [] })

/** unix seconds -> the value a datetime-local input wants, in the viewer's time zone. */
function toLocalInput(sec: number | null) {
  if (!sec) return ''
  const d = new Date(sec * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function fromLocalInput(value: string) {
  if (!value) return null
  const ms = new Date(value).getTime()
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null
}

function stageDates(stage: TourneyStage) {
  if (!stage.start) return ''
  const fmt = (sec: number) => new Date(sec * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  return stage.end ? `${fmt(stage.start)} – ${fmt(stage.end)}` : fmt(stage.start)
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`
}

function defaultShort(name: string) {
  const words = name.split(/\s+/).filter(Boolean)
  const letters = words.filter((w) => !/^\d+$/.test(w)).map((w) => w[0]).join('')
  const number = words.find((w) => /^\d+$/.test(w)) || ''
  return `${letters}${number}`.toUpperCase().slice(0, 6) || 'CUP'
}

export function TourneysAdmin({ owner, checking = false }: { owner: boolean; checking?: boolean }) {
  const [data, setData] = useState<TourneyPayload | null>(null)
  const [loadError, setLoadError] = useState('')
  const [draft, setDraft] = useState<Tourney | null>(null)
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    if (!owner) return () => { live = false }
    tourneyApi.load()
      .then((payload) => { if (live) setData(payload) })
      .catch((reason) => { if (live) setLoadError((reason as Error).message) })
    return () => { live = false }
  }, [owner])

  if (checking) return <section className="panel tny-list-panel"><p className="muted">Checking Discord login…</p></section>
  if (!owner) return <section className="panel tny-list-panel"><h1>Tourneys</h1><p className="muted">Only the bot owner can add and edit tourneys.</p></section>
  if (loadError) return <section className="panel"><p className="notice error">{loadError}</p></section>
  if (!data) return <section className="panel"><p className="muted">Loading tourneys…</p></section>

  const open = (tourney: Tourney | null) => {
    setMessage(null)
    setDraft(tourney ? structuredClone(tourney) : blankTourney())
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!draft) return
    setBusy(true)
    setMessage(null)
    try {
      const payload = await tourneyApi.save(draft)
      setData(payload)
      const saved = payload.tourneys.find((t) => t.id === payload.savedId)
      if (saved) setDraft(structuredClone(saved))
      setMessage({ text: `Saved. Anyone can look it up with /tourney name:${saved?.name ?? draft.name}` })
    } catch (reason) {
      setMessage({ text: (reason as Error).message, error: true })
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!draft?.id) return
    if (!window.confirm(`Delete ${draft.name}? Its badges go too.`)) return
    setBusy(true)
    try {
      setData(await tourneyApi.remove(draft.id))
      setDraft(null)
      setMessage({ text: 'Deleted.' })
    } catch (reason) {
      setMessage({ text: (reason as Error).message, error: true })
    } finally {
      setBusy(false)
    }
  }

  if (!draft) {
    return <section className="panel tny-list-panel">
      <div className="section-heading">
        <div>
          <h1>Tourneys</h1>
          <p>Every tourney: the maps and their conditions, stage dates, hosting clubs and teams. Anyone can see one with <code>/tourney</code>, which shows the dates, player count and podium, with every map in its dropdown. The maps also show up in <code>/map</code> and the skill visualizer. When a tourney is over, everyone on a team gets a badge on <code>/profile</code>: a gold, silver or bronze rosette for the top 3 teams, a pin for taking part.</p>
        </div>
        <button type="button" className="primary tny-new" onClick={() => open(null)}>New tourney</button>
      </div>
      {message ? <p className={`notice ${message.error ? 'error' : ''}`} role="status">{message.text}</p> : null}
      {data.tourneys.length ? (
        <ul className="tny-cards">
          {data.tourneys.map((t) => {
            const players = t.teams.reduce((n, team) => n + team.players.length, 0)
            const next = t.stages.find((s) => (s.start ?? 0) * 1000 > Date.now())
            return <li key={t.id}>
              <button type="button" className="tny-card" onClick={() => open(t)}>
                <span className="tny-card-top">
                  <strong>{t.name}</strong>
                  {t.phase ? <span className={`tny-phase ${t.phase}`}>{PHASE_LABEL[t.phase]}</span> : null}
                </span>
                <span className="muted">
                  {plural(new Set(t.races.map((r) => r.label.toLowerCase())).size, 'category', 'categories')} · {t.races.length} map{t.races.length === 1 ? '' : 's'} · {t.teams.length} team{t.teams.length === 1 ? '' : 's'}, {players} player{players === 1 ? '' : 's'}
                </span>
                {t.hostedBy ? <span className="muted">Hosted by {t.hostedBy}</span> : null}
                {next ? <span className="muted">Next: {next.label}, {stageDates(next)}</span> : null}
              </button>
            </li>
          })}
        </ul>
      ) : <p className="muted tny-empty">No tourneys yet.</p>}
    </section>
  }

  return <TourneyEditor
    draft={draft}
    setDraft={setDraft}
    data={data}
    members={data.players}
    busy={busy}
    message={message}
    onSave={save}
    onDelete={remove}
    onClose={() => { setDraft(null); setMessage(null) }}
  />
}

function TourneyEditor({ draft, setDraft, data, members, busy, message, onSave, onDelete, onClose }: {
  draft: Tourney
  setDraft: (next: Tourney) => void
  data: TourneyPayload
  members: TourneyMember[]
  busy: boolean
  message: { text: string; error?: boolean } | null
  onSave: (event: FormEvent) => void
  onDelete: () => void
  onClose: () => void
}) {
  const { limits, seasons, weathers, grounds } = data.options
  const patch = (next: Partial<Tourney>) => setDraft({ ...draft, ...next })
  const setRace = (index: number, next: Partial<TourneyRace>) =>
    patch({ races: draft.races.map((race, i) => (i === index ? { ...race, ...next } : race)) })
  const setStage = (index: number, next: Partial<TourneyStage>) =>
    patch({ stages: draft.stages.map((stage, i) => (i === index ? { ...stage, ...next } : stage)) })
  const setTeam = (index: number, next: Partial<TourneyTeam>) =>
    patch({ teams: draft.teams.map((team, i) => (i === index ? { ...team, ...next } : team)) })

  const categories = useMemo(() => {
    const seen = new Map<string, string>()
    for (const race of draft.races) if (race.label.trim()) seen.set(race.label.trim().toLowerCase(), race.label.trim())
    return [...seen.values()]
  }, [draft.races])

  const addCategoryMap = (label: string) => {
    const lastIndex = draft.races.map((r) => r.label.toLowerCase()).lastIndexOf(label.toLowerCase())
    const races = [...draft.races]
    races.splice(lastIndex + 1, 0, blankRace(label))
    patch({ races })
  }
  const addDistanceCategories = () => {
    const have = new Set(categories.map((c) => c.toLowerCase()))
    const added = DISTANCE_CATEGORIES.filter((c) => !have.has(c.toLowerCase())).map((c) => blankRace(c))
    patch({ races: [...draft.races, ...added].slice(0, limits.races) })
  }

  return <form className="panel tny-editor" onSubmit={onSave}>
    <div className="tny-editor-head">
      <button type="button" className="link-button" onClick={onClose}>← All tourneys</button>
      <h1>{draft.id ? draft.name || 'Tourney' : 'New tourney'}</h1>
    </div>

    <fieldset className="tny-section">
      <legend>About</legend>
      <div className="tny-grid tny-about">
        <label>Name
          <input value={draft.name} maxLength={80} required placeholder="Uma Legends Cup 2" onChange={(e) => patch({ name: e.target.value })} />
        </label>
        <label>Badge tag
          <input value={draft.short} maxLength={6} placeholder={defaultShort(draft.name)} onChange={(e) => patch({ short: e.target.value.toUpperCase() })} />
          <small>Up to 6 letters, printed on the badge.</small>
        </label>
      </div>
      <label>Hosted by (optional)
        <input value={draft.hostedBy ?? ''} maxLength={120} placeholder="Dust Bunny and Bunny Hop" onChange={(e) => patch({ hostedBy: e.target.value })} />
        <small>The club(s) hosting it. /tourney shows “Hosted by …” under the description.</small>
      </label>
      <label>Description
        <textarea value={draft.description} maxLength={500} rows={2} placeholder="Rules, format, who can join…" onChange={(e) => patch({ description: e.target.value })} />
      </label>
      <div className="tny-grid tny-links">
        <label>Server invite (optional)
          <input value={draft.invite ?? ''} placeholder="https://discord.gg/…" onChange={(e) => patch({ invite: e.target.value })} />
          <small>/tourney shows a Join the server button.</small>
        </label>
        <label>Rules or info link (optional)
          <input value={draft.link} type="url" placeholder="https://…" onChange={(e) => patch({ link: e.target.value })} />
          <small>Rules doc or sign-up page, shown as a Rules and info button.</small>
        </label>
      </div>
    </fieldset>

    <fieldset className="tny-section">
      <legend>Maps</legend>
      <p className="muted small">Group maps by category. A category can have one map for every round, or several maps with the rounds each is used for, like <em>Round 1, UB1, LB1</em> or <em>Grand Finals</em>.</p>
      {categories.map((category) => {
        const rows = draft.races.map((race, index) => ({ race, index })).filter(({ race }) => race.label.trim().toLowerCase() === category.toLowerCase())
        return <div key={category.toLowerCase()} className="tny-category">
          <CategoryName
            name={category}
            onRename={(next) => patch({ races: draft.races.map((race) => (race.label.trim().toLowerCase() === category.toLowerCase() ? { ...race, label: next } : race)) })}
          />
          {rows.map(({ race, index }) => <RaceRow
            key={index}
            race={race}
            courses={data.courses}
            seasons={seasons}
            weathers={weathers}
            grounds={grounds}
            onChange={(next) => setRace(index, next)}
            onRemove={() => patch({ races: draft.races.filter((_, i) => i !== index) })}
          />)}
          <button type="button" className="link-button" disabled={draft.races.length >= limits.races} onClick={() => addCategoryMap(category)}>+ Another {category} map</button>
        </div>
      })}
      {draft.races.filter((race) => !race.label.trim()).map((race) => {
        const index = draft.races.indexOf(race)
        return <div key={`new-${index}`} className="tny-category">
          <RaceRow
            race={race}
            courses={data.courses}
            seasons={seasons}
            weathers={weathers}
            grounds={grounds}
            onChange={(next) => setRace(index, next)}
            onRemove={() => patch({ races: draft.races.filter((_, i) => i !== index) })}
          />
        </div>
      })}
      <div className="button-row">
        <button type="button" disabled={draft.races.length >= limits.races} onClick={() => patch({ races: [...draft.races, blankRace()] })}>Add a category</button>
        {DISTANCE_CATEGORIES.some((c) => !categories.some((have) => have.toLowerCase() === c.toLowerCase()))
          ? <button type="button" disabled={draft.races.length >= limits.races} onClick={addDistanceCategories}>Add Sprint, Mile, Medium, Long, Dirt</button>
          : null}
        <span className="muted small">{draft.races.length}/{limits.races} maps</span>
      </div>
      <datalist id="tny-courses">
        {data.courses.map((course) => <option key={course.name} value={course.name} />)}
      </datalist>
    </fieldset>

    <fieldset className="tny-section">
      <legend>Schedule</legend>
      <p className="muted small">Times are in your time zone. Discord shows them in each reader’s own. Leave the end empty for a one-day stage.</p>
      {draft.stages.map((stage, index) => (
        <div key={index} className="tny-row tny-stage">
          <label>Stage
            <input value={stage.label} maxLength={40} required placeholder="Sign-ups" onChange={(e) => setStage(index, { label: e.target.value })} />
          </label>
          <label>Starts
            <input type="datetime-local" required value={toLocalInput(stage.start)} onChange={(e) => setStage(index, { start: fromLocalInput(e.target.value) })} />
          </label>
          <label>Ends
            <input type="datetime-local" value={toLocalInput(stage.end)} onChange={(e) => setStage(index, { end: fromLocalInput(e.target.value) })} />
          </label>
          <button type="button" className="tny-remove" aria-label={`Remove ${stage.label || 'stage'}`} onClick={() => patch({ stages: draft.stages.filter((_, i) => i !== index) })}>×</button>
        </div>
      ))}
      <div className="button-row">
        <button type="button" disabled={draft.stages.length >= limits.stages} onClick={() => patch({ stages: [...draft.stages, { label: '', start: null, end: null }] })}>Add a stage</button>
      </div>
    </fieldset>

    <fieldset className="tny-section">
      <legend>Teams</legend>
      <p className="muted small">Players get their badge when the tourney is over (a team is placed, it’s marked finished, or the last stage ends). Badges follow the trainer ID, so pick a trainer from the list (registered trainers and every club network’s members) or type a trainer ID.</p>
      <div className="tny-teams">
        {draft.teams.map((team, index) => <TeamCard
          key={index}
          team={team}
          members={members}
          maxPlayers={limits.players}
          onChange={(next) => setTeam(index, next)}
          onRemove={() => patch({ teams: draft.teams.filter((_, i) => i !== index) })}
        />)}
      </div>
      <div className="button-row">
        <button type="button" disabled={draft.teams.length >= limits.teams} onClick={() => patch({ teams: [...draft.teams, { name: '', place: null, players: [] }] })}>Add a team</button>
      </div>
      <datalist id="tny-members">
        {members.map((m) => <option key={m.umaId} value={`${m.ign} · ${m.umaId}`}>{m.clubName || ''}</option>)}
      </datalist>
      <label className="switch-row">
        <input type="checkbox" checked={draft.finished} onChange={(e) => patch({ finished: e.target.checked })} />
        <span>
          <strong>The tourney is over</strong>
          <small>Hands out the badges now, even if no team is placed and the last stage hasn’t ended.</small>
        </span>
      </label>
    </fieldset>

    <div className="tny-save">
      {message ? <p className={`notice ${message.error ? 'error' : ''}`} role="status">{message.text}</p> : <span />}
      <div className="button-row">
        {draft.id ? <button type="button" className="danger-link link-button" disabled={busy} onClick={onDelete}>Delete</button> : null}
        <button type="button" disabled={busy} onClick={onClose}>Close</button>
        <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </div>
  </form>
}

function CategoryName({ name, onRename }: { name: string; onRename: (next: string) => void }) {
  const [value, setValue] = useState(name)
  useEffect(() => { setValue(name) }, [name])
  return <input
    className="tny-category-name"
    value={value}
    maxLength={40}
    aria-label={`Rename the ${name} category`}
    onChange={(e) => setValue(e.target.value)}
    onBlur={() => { if (value.trim() && value.trim() !== name) onRename(value.trim()); else setValue(name) }}
  />
}

function RaceRow({ race, courses, seasons, weathers, grounds, onChange, onRemove }: {
  race: TourneyRace
  courses: TourneyPayload['courses']
  seasons: string[]
  weathers: string[]
  grounds: string[]
  onChange: (next: Partial<TourneyRace>) => void
  onRemove: () => void
}) {
  const known = courses.some((c) => c.name === race.course)
  const [label, setLabel] = useState(race.label)
  useEffect(() => { setLabel(race.label) }, [race.label])
  const showCategory = !race.label.trim() || label !== race.label
  return <div className={`tny-row tny-race${showCategory ? ' with-category' : ''}`}>
    {showCategory ? (
      <label>Category
        <input value={label} maxLength={40} placeholder="Sprint" autoFocus onChange={(e) => setLabel(e.target.value)} onBlur={() => onChange({ label: label.trim() })} />
      </label>
    ) : null}
    <label>Used for
      <input value={race.rounds} maxLength={80} placeholder="All rounds" onChange={(e) => onChange({ rounds: e.target.value })} />
    </label>
    <label className="tny-course">Course
      <input list="tny-courses" value={race.course} required placeholder="Type a track, e.g. Tokyo 1600" onChange={(e) => onChange({ course: e.target.value })} aria-invalid={race.course ? !known : undefined} />
    </label>
    <label>Season
      <select value={race.season} onChange={(e) => onChange({ season: e.target.value })}>
        <option value="">—</option>
        {seasons.map((s) => <option key={s}>{s}</option>)}
      </select>
    </label>
    <label>Weather
      <select value={race.weather} onChange={(e) => onChange({ weather: e.target.value })}>
        <option value="">—</option>
        {weathers.map((s) => <option key={s}>{s}</option>)}
      </select>
    </label>
    <label>Ground
      <select value={race.ground} onChange={(e) => onChange({ ground: e.target.value })}>
        <option value="">—</option>
        {grounds.map((s) => <option key={s}>{s}</option>)}
      </select>
    </label>
    <label className="tny-notes">Notes
      <input value={race.notes} maxLength={200} placeholder="Optional, e.g. no unique skills" onChange={(e) => onChange({ notes: e.target.value })} />
    </label>
    <button type="button" className="tny-remove" aria-label="Remove map" onClick={onRemove}>×</button>
  </div>
}

function playerFromText(text: string, members: TourneyMember[]): TourneyPlayer | null {
  const value = text.trim()
  if (!value) return null
  const idMatch = /(\d{6,15})\s*$/.exec(value)
  const byId = idMatch ? members.find((m) => m.umaId === idMatch[1]) : null
  const byName = members.filter((m) => m.ign.toLowerCase() === value.toLowerCase())
  const member = byId || (byName.length === 1 ? byName[0] : null)
  if (member) return { umaId: member.umaId, discordId: member.discordId, name: member.ign }
  if (idMatch) return { umaId: idMatch[1], discordId: null, name: value.replace(idMatch[1], '').replace(/[·\s-]+$/, '').trim() || `Trainer ${idMatch[1]}` }
  return { umaId: null, discordId: null, name: value.slice(0, 40) }
}

function TeamCard({ team, members, maxPlayers, onChange, onRemove }: {
  team: TourneyTeam
  members: TourneyMember[]
  maxPlayers: number
  onChange: (next: Partial<TourneyTeam>) => void
  onRemove: () => void
}) {
  const [entry, setEntry] = useState('')
  const add = () => {
    const player = playerFromText(entry, members)
    if (!player) return
    onChange({ players: [...team.players, player].slice(0, maxPlayers) })
    setEntry('')
  }
  return <div className={`tny-team${team.place ? ` place-${team.place}` : ''}`}>
    <div className="tny-team-head">
      <input value={team.name} maxLength={40} required placeholder="Team name" aria-label="Team name" onChange={(e) => onChange({ name: e.target.value })} />
      <select value={team.place ?? ''} aria-label="Placing" onChange={(e) => onChange({ place: e.target.value ? Number(e.target.value) as 1 | 2 | 3 : null })}>
        <option value="">No place</option>
        {([1, 2, 3] as const).map((p) => <option key={p} value={p}>{PLACE_LABEL[p]}</option>)}
      </select>
      <button type="button" className="tny-remove" aria-label={`Remove ${team.name || 'team'}`} onClick={onRemove}>×</button>
    </div>
    <ul className="tny-players">
      {team.players.map((player, index) => (
        <li key={`${player.umaId || player.name}-${index}`} className={player.umaId || player.discordId ? '' : 'unlinked'} title={player.umaId ? `Trainer ID ${player.umaId}` : 'No trainer ID: this player gets no badge'}>
          {player.name}
          <button type="button" aria-label={`Remove ${player.name}`} onClick={() => onChange({ players: team.players.filter((_, i) => i !== index) })}>×</button>
        </li>
      ))}
    </ul>
    {team.players.length < maxPlayers ? (
      <div className="inline-field">
        <input
          list="tny-members"
          value={entry}
          placeholder="Member name or trainer ID"
          aria-label={`Add a player to ${team.name || 'this team'}`}
          onChange={(e) => setEntry(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }}
        />
        <button type="button" onClick={add} disabled={!entry.trim()}>Add</button>
      </div>
    ) : null}
  </div>
}
