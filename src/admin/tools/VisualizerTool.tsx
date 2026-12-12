import { useEffect, useMemo, useState } from 'react'
import { adminApi, type SkillPick, type SkillPicks } from '../api'
import { skillIcon } from '../icons'
import { SkillField, SkillTip } from '../SkillTip'
import './visualizer.css'
import { STYLES, filterPicks, firingText, kindLabel, otherConditions, rarityLabel } from '../lib/skillPicks'

type Rule = SkillPick['rule']
const RARITY_CHIPS = ['unique', 'evo', 'rare', 'normal']
const DEFAULT_LEEWAY = 60

function message(reason: unknown) {
  return reason instanceof Error ? reason.message : String(reason)
}

export function VisualizerTool() {
  const [meets, setMeets] = useState<Array<{ number: string; name: string }>>([])
  const [maps, setMaps] = useState<Array<{ name: string }>>([])
  const [cmNumber, setCmNumber] = useState('')
  const [mapQuery, setMapQuery] = useState('')
  const [leeway, setLeeway] = useState(DEFAULT_LEEWAY)
  const [data, setData] = useState<SkillPicks | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [rule, setRule] = useState<Rule>('accel')
  const [query, setQuery] = useState('')
  const [rarities, setRarities] = useState<string[]>([])
  const [style, setStyle] = useState('')
  const [minChance, setMinChance] = useState(0)
  const [selected, setSelected] = useState<SkillPick | null>(null)

  useEffect(() => {
    adminApi.catalog().then((payload) => { setMeets(payload.meets); setMaps(payload.maps) }).catch((reason) => setError(message(reason)))
  }, [])

  useEffect(() => {
    let live = true
    const handle = window.setTimeout(() => {
      setLoading(true)
      setError('')
      adminApi.skillPicks({ cmNumber, mapQuery }, leeway)
        .then((payload) => { if (live) setData(payload) })
        .catch((reason) => { if (live) { setData(null); setError(message(reason)) } })
        .finally(() => { if (live) setLoading(false) })
    }, 250)
    return () => { live = false; window.clearTimeout(handle) }
  }, [cmNumber, mapQuery, leeway])

  useEffect(() => { setSelected(null) }, [cmNumber, mapQuery, rule])

  const all = useMemo(() => data?.recommendations || [], [data])
  const counts = useMemo(() => ({
    accel: all.filter((pick) => pick.rule === 'accel').length,
    target: all.filter((pick) => pick.rule === 'target').length,
  }), [all])
  const shown = useMemo(
    () => filterPicks(all.filter((pick) => pick.rule === rule), { query, rarities, style, minChance }),
    [all, rule, query, rarities, style, minChance],
  )
  const current = selected && data?.recommendations.find((pick) => pick.skill === selected.skill && pick.rule === selected.rule) || null
  const course = { cmNumber: mapQuery ? undefined : cmNumber, mapQuery: mapQuery || undefined }
  const timing = data?.timing

  return <section className="admin-grid viz-page">
    <div>
      <h1>Skill visualizer</h1>
      <p className="muted">Pick a course to see which speed and acceleration skills fire at the right time for the late race. Click a skill to draw it on the course map.</p>
    </div>
    {error && <p className="notice error">{error}</p>}

    <div className="preview-controls">
      <label className="admin-field">Champions Meet
        <select value={cmNumber} disabled={Boolean(mapQuery)} onChange={(event) => setCmNumber(event.target.value)}>
          <option value="">Next meet</option>
          {meets.map((meet) => <option key={meet.number} value={meet.number}>{meet.number} — {meet.name}</option>)}
        </select>
      </label>
      <label className="admin-field">Course
        <select value={mapQuery} onChange={(event) => setMapQuery(event.target.value)}>
          <option value="">Use Champions Meet</option>
          {maps.map((map) => <option key={map.name} value={map.name}>{map.name}</option>)}
        </select>
      </label>
      <label className="admin-field viz-leeway">Accel leeway
        <span className="viz-unit">
          <input type="number" min={0} max={400} step={10} value={leeway} onChange={(event) => setLeeway(Math.max(0, Math.min(400, Number(event.target.value) || 0)))} />
          <span>m</span>
        </span>
      </label>
    </div>

    {data && timing && <div className="viz-course">
      <div className="viz-course-head">
        <strong>{data.label}</strong>
        <span className="muted">{[data.track?.distance_meters || `${timing.length}m`, data.track?.terrain, data.track?.distance_type, data.track?.direction].filter(Boolean).join(' · ')}</span>
      </div>
      <CourseStrip data={data} rule={rule} pick={current} />
      <p className="viz-rules">
        Late race starts at <b>{timing.lateStart}m</b>.{' '}
        {rule === 'accel'
          ? <>Acceleration and current speed skills count when they fire within {data.leeway}m of it ({Math.max(0, timing.lateStart - data.leeway)}–{Math.min(timing.length, timing.lateStart + data.leeway)}m).</>
          : <>Target speed skills count when they fire before it and are still running when it starts. Durations here are {timing.durationScale.toFixed(1)}× longer than listed, and the uma covers about {timing.baseSpeed} m/s.</>}
      </p>
    </div>}

    <div className="viz-tabs" role="tablist" aria-label="Recommendation rule">
      <button type="button" role="tab" aria-selected={rule === 'accel'} className={rule === 'accel' ? 'on' : ''} onClick={() => setRule('accel')}>
        Acceleration &amp; current speed <span className="muted">{data ? counts.accel : ''}</span>
      </button>
      <button type="button" role="tab" aria-selected={rule === 'target'} className={rule === 'target' ? 'on' : ''} onClick={() => setRule('target')}>
        Target speed <span className="muted">{data ? counts.target : ''}</span>
      </button>
    </div>

    <div className="table-toolbar">
      <input type="search" placeholder="Search skill or uma" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search skills" />
      <div className="filter-chips" role="group" aria-label="Rarity">
        {RARITY_CHIPS.map((rarity) => <button key={rarity} type="button" aria-pressed={rarities.includes(rarity)} className={`chip${rarities.includes(rarity) ? ' on' : ''}`} onClick={() => setRarities((list) => list.includes(rarity) ? list.filter((item) => item !== rarity) : [...list, rarity])}>
          {rarityLabel(rarity)}
        </button>)}
      </div>
      <select value={style} onChange={(event) => setStyle(event.target.value)} aria-label="Running style">
        <option value="">Any running style</option>
        {STYLES.map((item) => <option key={item} value={item}>{item}</option>)}
      </select>
      <select value={minChance} onChange={(event) => setMinChance(Number(event.target.value))} aria-label="Chance">
        <option value={0}>Any chance</option>
        <option value={50}>50% or better</option>
        <option value={100}>Always lands</option>
      </select>
      <span className="table-count muted">{loading ? 'Loading…' : `${shown.length} skills`}</span>
    </div>

    <div className="viz-desk">
      <ol className="viz-list">
        {!loading && data && !shown.length && <li className="muted viz-empty">No skills match on this course with those filters.</li>}
        {shown.map((pick) => {
          const on = current?.skill === pick.skill
          const icon = skillIcon(pick.category)
          return <li key={`${pick.skill}-${pick.rule}`}>
            <button type="button" className={`viz-row${on ? ' on' : ''}`} aria-pressed={on} onClick={() => setSelected(pick)}>
              {icon ? <img src={icon} alt="" width={28} height={28} loading="lazy" /> : <span className="icon-fallback" />}
              <span className="viz-row-main">
                <strong>{pick.skill}</strong>
                <small>{[rarityLabel(pick.rarity), pick.horse, pick.styles.join(' / ')].filter(Boolean).join(' · ')}</small>
                <small>{firingText(pick.firing, timing?.lateStart ?? 0)}</small>
              </span>
              <span className={`viz-chance${pick.chance === 100 ? ' sure' : ''}`} title="Chance the skill fires inside the window">{pick.chance}%</span>
            </button>
          </li>
        })}
      </ol>
      <aside className="viz-detail">
        {current ? <PickDetail pick={current} course={course} lateStart={timing?.lateStart ?? 0} /> : <p className="muted">Click a skill to see its effect, conditions and course map.</p>}
      </aside>
    </div>

    {data && data.notOnCourse > 0 && <p className="muted">{data.notOnCourse} of {data.considered} speed and acceleration skills don't work on this course (distance, terrain or track), so they're left out.</p>}

    <details className="viz-check">
      <summary>Check any skill on this course</summary>
      <SingleSkillPreview course={course} />
    </details>
  </section>
}

function pct(value: number, length: number) {
  return `${Math.max(0, Math.min(100, (value / length) * 100))}%`
}

function CourseStrip({ data, rule, pick }: { data: SkillPicks; rule: Rule; pick: SkillPick | null }) {
  const { length, lateStart } = data.timing
  const window = pick?.window || (rule === 'accel' ? { start: Math.max(0, lateStart - data.leeway), end: Math.min(length, lateStart + data.leeway) } : null)
  return <div className="viz-strip" role="img" aria-label={`Course ${length}m, late race from ${lateStart}m`}>
    <div className="viz-track">
      <div className="viz-zones">
        {data.zones.map((zone) => <span key={zone.label} className={`viz-zone z-${zone.label.toLowerCase().split(' ')[0]}`} style={{ left: pct(zone.start, length), width: pct(zone.end - zone.start, length) }}>{zone.label}</span>)}
      </div>
      <div className="viz-lane">
        {window && <span className="viz-window" style={{ left: pct(window.start, length), width: pct(window.end - window.start, length) }} />}
        {pick?.firing.mode === 'random' && pick.firing.ranges.map((range) => <span key={`${range.start}-${range.end}`} className="viz-fire-range" style={{ left: pct(range.start, length), width: pct(range.end - range.start, length) }} />)}
        {pick?.firing.mode === 'point' && <span className="viz-carry" style={{ left: pct(pick.firing.at, length), width: pct(Math.min(pick.span, length - pick.firing.at), length) }} />}
        {pick?.firing.mode === 'point' && <span className="viz-fire-point" style={{ left: pct(pick.firing.at, length) }} />}
      </div>
      <span className="viz-late" style={{ left: pct(lateStart, length) }}><b>{lateStart}m</b></span>
    </div>
    <div className="viz-scale"><span>0m</span><span>{length}m</span></div>
    <div className="viz-legend">
      {window && <span><i className="k-window" />{rule === 'accel' ? 'Good window' : 'Fires here and still running at late race'}</span>}
      {pick && <span><i className="k-fire" />{pick.firing.mode === 'point' ? 'Fires' : 'Can fire'}</span>}
      {pick?.firing.mode === 'point' && <span><i className="k-carry" />Effect running (~{pick.span}m)</span>}
    </div>
  </div>
}

function PickDetail({ pick, course, lateStart }: { pick: SkillPick; course: { cmNumber?: string; mapQuery?: string }; lateStart: number }) {
  const [png, setPng] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const { cmNumber, mapQuery } = course
  useEffect(() => {
    let live = true
    setBusy(true); setPng(''); setNote('')
    adminApi.preview({ skillName: pick.skill, cmNumber, mapQuery })
      .then((result) => {
        if (!live) return
        setPng(result.pngBase64 || '')
        if (!result.shouldShowChart) setNote(`No chart. ${(result.reasons || []).join(' ')}`)
      })
      .catch((reason) => { if (live) setNote(message(reason)) })
      .finally(() => { if (live) setBusy(false) })
    return () => { live = false }
  }, [pick.skill, cmNumber, mapQuery])
  const others = otherConditions(pick)
  return <div className="viz-detail-body">
    <div className="viz-detail-head">
      <SkillTip name={pick.skill}><strong>{pick.skill}</strong></SkillTip>
      <span className={`viz-chance${pick.chance === 100 ? ' sure' : ''}`}>{pick.chance}%</span>
    </div>
    <p className="muted">{[rarityLabel(pick.rarity), pick.horse, kindLabel(pick.kinds)].filter(Boolean).join(' · ')}</p>
    <p>{pick.description}</p>
    {pick.inherited && <p className="muted">Inherited: {pick.inherited}</p>}
    <p>{firingText(pick.firing, lateStart)}. {pick.chance === 100 ? 'It always lands in the window.' : `${pick.chance}% of its random range is in the window.`}</p>
    {others.length > 0 && <>
      <p className="viz-label">Also needs</p>
      <ul className="viz-conds">{others.map((line) => <li key={line}>{line}</li>)}</ul>
    </>}
    {pick.styles.length > 0 && <p className="muted">Only for {pick.styles.join(' / ')}.</p>}
    {busy && <p className="muted">Drawing the course map…</p>}
    {note && <p className="muted">{note}</p>}
    {png && <img className="admin-map" alt={`${pick.skill} activation on the course`} src={`data:image/png;base64,${png}`} />}
  </div>
}

function SingleSkillPreview({ course }: { course: { cmNumber?: string; mapQuery?: string } }) {
  const [skillName, setSkillName] = useState('')
  const [skillJson, setSkillJson] = useState('')
  const [png, setPng] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  return <div className="admin-grid">
    <p className="muted">Draws any saved skill, or a JSON draft, on the course picked above. Same renderer as the Discord skill command.</p>
    <SkillField label="Saved skill name" value={skillName} onChange={setSkillName} />
    <label className="admin-field">Or a skill JSON draft
      <textarea value={skillJson} onChange={(event) => setSkillJson(event.target.value)} placeholder='{"skill_name":"Example","activation_map":{...}}' />
    </label>
    <div><button type="button" onClick={async () => {
      setError(''); setNote('')
      try {
        let skill: unknown
        if (skillJson.trim()) skill = JSON.parse(skillJson)
        const result = await adminApi.preview({ skill, skillName: skill ? undefined : skillName, ...course })
        setPng(result.pngBase64 || '')
        setNote(result.shouldShowChart
          ? `${result.label}${result.doesNotWork ? ' — does not work on this course' : ''}`
          : `${result.label}: no chart. ${(result.reasons || []).join(' ')}`)
      } catch (reason) {
        setError(message(reason))
      }
    }}>Render</button></div>
    {error && <p className="notice error">{error}</p>}
    {note && <p>{note}</p>}
    {png && <img className="admin-map" alt="Skill activation map" src={`data:image/png;base64,${png}`} />}
  </div>
}
