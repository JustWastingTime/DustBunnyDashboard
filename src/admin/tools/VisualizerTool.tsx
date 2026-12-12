import { useEffect, useMemo, useState } from 'react'
import { adminApi, type SkillMarker, type SkillMarkers, type SkillPick, type SkillPicks } from '../api'
import { skillIcon } from '../icons'
import { SkillField, SkillTip } from '../SkillTip'
import './visualizer.css'
import { STYLES, filterPicks, firingText, kindLabel, markerText, otherConditions, rarityLabel } from '../lib/skillPicks'

type Rule = SkillPick['rule']
type Course = { cmNumber?: string; mapQuery?: string }
/** What the bars are showing: a recommended skill, or any skill typed into "Check any skill". */
type Focus = { kind: 'pick'; pick: SkillPick } | { kind: 'custom'; skillName?: string; skill?: unknown }

const RARITY_CHIPS = ['unique', 'evo', 'rare', 'normal']
/** Window sizes in percent of course length (G, 2026-12-12). */
const DEFAULT_WINDOWS = { target: 10, accelBefore: 5, accelAfter: 10 }
type Windows = typeof DEFAULT_WINDOWS

function message(reason: unknown) {
  return reason instanceof Error ? reason.message : String(reason)
}

export function VisualizerTool() {
  const [meets, setMeets] = useState<Array<{ number: string; name: string }>>([])
  const [maps, setMaps] = useState<Array<{ name: string }>>([])
  const [cmNumber, setCmNumber] = useState('')
  const [mapQuery, setMapQuery] = useState('')
  const [windows, setWindows] = useState<Windows>(DEFAULT_WINDOWS)
  const [data, setData] = useState<SkillPicks | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [rule, setRule] = useState<Rule>('accel')
  const [query, setQuery] = useState('')
  const [rarities, setRarities] = useState<string[]>([])
  const [style, setStyle] = useState('')
  const [minChance, setMinChance] = useState(0)
  const [focus, setFocus] = useState<Focus | null>(null)
  const [markers, setMarkers] = useState<SkillMarkers | null>(null)
  const [markerError, setMarkerError] = useState('')

  useEffect(() => {
    adminApi.catalog().then((payload) => { setMeets(payload.meets); setMaps(payload.maps) }).catch((reason) => setError(message(reason)))
  }, [])

  useEffect(() => {
    let live = true
    const handle = window.setTimeout(() => {
      setLoading(true)
      setError('')
      adminApi.skillPicks({ cmNumber, mapQuery }, windows)
        .then((payload) => { if (live) setData(payload) })
        .catch((reason) => { if (live) { setData(null); setError(message(reason)) } })
        .finally(() => { if (live) setLoading(false) })
    }, 250)
    return () => { live = false; window.clearTimeout(handle) }
  }, [cmNumber, mapQuery, windows])

  // A recommendation is only meaningful for the course and tab it came from.
  useEffect(() => { setFocus((current) => current?.kind === 'pick' ? null : current) }, [cmNumber, mapQuery, rule])

  const course: Course = useMemo(() => ({ cmNumber: mapQuery ? undefined : cmNumber, mapQuery: mapQuery || undefined }), [cmNumber, mapQuery])
  const focusKey = focus ? (focus.kind === 'pick' ? `pick:${focus.pick.skill}` : `custom:${focus.skillName || JSON.stringify(focus.skill)}`) : ''

  // Where the focused skill can fire on this course, drawn on the bars.
  useEffect(() => {
    setMarkers(null)
    setMarkerError('')
    if (!focus) return
    let live = true
    const body = focus.kind === 'pick'
      ? { skillName: focus.pick.skill }
      : focus.skill ? { skill: focus.skill } : { skillName: focus.skillName }
    adminApi.skillMarkers({ ...body, ...course })
      .then((payload) => { if (live) setMarkers(payload) })
      .catch((reason) => { if (live) setMarkerError(message(reason)) })
    return () => { live = false }
    // focusKey stands in for focus, which is a new object on every click.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey, course])

  const all = useMemo(() => data?.recommendations || [], [data])
  const counts = useMemo(() => ({
    accel: all.filter((pick) => pick.rule === 'accel').length,
    target: all.filter((pick) => pick.rule === 'target').length,
  }), [all])
  const shown = useMemo(
    () => filterPicks(all.filter((pick) => pick.rule === rule), { query, rarities, style, minChance }),
    [all, rule, query, rarities, style, minChance],
  )
  const picked = focus?.kind === 'pick'
    ? all.find((pick) => pick.skill === focus.pick.skill && pick.rule === focus.pick.rule) || null
    : null
  const timing = data?.timing

  return <section className="admin-grid viz-page">
    <div>
      <h1>Skill visualizer</h1>
      <p className="muted">Pick a course to see which speed and acceleration skills fire at the right time for the late race. Click a skill to see where it fires on the course.</p>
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
      <PercentField label="Target speed before" value={windows.target} onChange={(target) => setWindows((w) => ({ ...w, target }))} />
      <PercentField label="Accel before" value={windows.accelBefore} onChange={(accelBefore) => setWindows((w) => ({ ...w, accelBefore }))} />
      <PercentField label="Accel after" value={windows.accelAfter} onChange={(accelAfter) => setWindows((w) => ({ ...w, accelAfter }))} />
    </div>

    {data && timing && <div className="viz-course">
      <div className="viz-course-head">
        <strong>{data.label}</strong>
        <span className="muted">{[data.track?.distance_meters || `${timing.length}m`, data.track?.terrain, data.track?.distance_type, data.track?.direction].filter(Boolean).join(' · ')}</span>
        {focus && <span className="viz-focus">
          Showing <b>{markers?.skill.name || (focus.kind === 'pick' ? focus.pick.skill : focus.skillName || 'draft')}</b>
          <button type="button" className="text-button" onClick={() => setFocus(null)}>Clear</button>
        </span>}
      </div>
      <CourseBars data={data} rule={rule} pick={picked} markers={markers?.markers || null} />
      <p className="viz-rules">
        Late race starts at <b>{timing.lateStart}m</b>.{' '}
        {rule === 'accel'
          ? <>Acceleration and current speed skills count when they fire from {pctText(data.windows.accelBefore)} of the course before it to {pctText(data.windows.accelAfter)} after it ({data.ruleWindows.accel.start}–{data.ruleWindows.accel.end}m).</>
          : <>Target speed skills count when they fire in the {pctText(data.windows.targetBefore)} of the course before it ({data.ruleWindows.target.start}–{data.ruleWindows.target.end}m), so the boost is already running when the late race begins. Firing right at the late-race start is too late.</>}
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
          const on = picked?.skill === pick.skill
          const icon = skillIcon(pick.category)
          return <li key={`${pick.skill}-${pick.rule}`}>
            <button type="button" className={`viz-row${on ? ' on' : ''}`} aria-pressed={on} onClick={() => setFocus({ kind: 'pick', pick })}>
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
        {picked && <PickDetail pick={picked} lateStart={timing?.lateStart ?? 0} />}
        {focus?.kind === 'custom' && <CustomDetail markers={markers} error={markerError} />}
        {!focus && <p className="muted">Click a skill to see its effect and conditions. Where it fires shows on the course bars above.</p>}
      </aside>
    </div>

    {data && data.notOnCourse > 0 && <p className="muted">{data.notOnCourse} of {data.considered} speed and acceleration skills don't work on this course (distance, terrain or track), so they're left out.</p>}

    <details className="viz-check">
      <summary>Check any skill on this course</summary>
      <CheckSkill onShow={(next) => { setFocus(next); window.scrollTo({ top: 0, behavior: 'smooth' }) }} />
    </details>
  </section>
}

function pctText(fraction: number) {
  return `${Math.round(fraction * 1000) / 10}%`
}

function PercentField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return <label className="admin-field viz-pct">{label}
    <span className="viz-unit">
      <input type="number" min={0} max={50} step={1} value={value} title="Percent of course length, measured from the late-race start" onChange={(event) => onChange(Math.max(0, Math.min(50, Number(event.target.value) || 0)))} />
      <span>%</span>
    </span>
  </label>
}

function pct(value: number, length: number) {
  return `${Math.max(0, Math.min(100, (value / length) * 100))}%`
}

function span(start: number, end: number, length: number) {
  return { left: pct(start, length), width: pct(Math.max(0, end - start), length) }
}

function ticks(length: number) {
  const step = length > 2400 ? 400 : 200
  const out: number[] = []
  for (let at = step; at < length; at += step) out.push(at)
  return out
}

function CourseBars({ data, rule, pick, markers }: { data: SkillPicks; rule: Rule; pick: SkillPick | null; markers: SkillMarker[] | null }) {
  const { length, lateStart } = data.timing
  const window = pick?.window || data.ruleWindows[rule]
  const boxes = (markers || []).filter((marker): marker is Extract<SkillMarker, { type: 'box' }> => marker.type === 'box')
  const lines = (markers || []).filter((marker): marker is Extract<SkillMarker, { type: 'line' }> => marker.type === 'line')
  // The effect runs on from where the recommended pick fires.
  const carryFrom = pick?.firing.mode === 'point' ? pick.firing.at : null
  const windowLabel = rule === 'accel' ? 'Accel window' : 'Target speed window'
  const hasPre = boxes.some((box) => box.behavior === 'precondition')
  const hasRandom = boxes.some((box) => box.behavior === 'random')
  const hasAsap = boxes.some((box) => box.behavior !== 'random' && box.behavior !== 'precondition') || lines.length > 0
  const late = <span className="viz-late" style={{ left: pct(lateStart, length) }} />
  return <div className="viz-bars" aria-label={`Course ${length}m, late race from ${lateStart}m`}>
    <span />
    <div className="viz-top"><b style={{ left: pct(lateStart, length) }}>Late race {lateStart}m</b></div>
    <span className="viz-bar-label">Phase</span>
    <div className="viz-bar">
      {data.zones.map((zone) => <span key={`${zone.label}-${zone.start}`} className={`viz-seg z-${zone.label.toLowerCase().split(' ')[0]}`} style={span(zone.start, zone.end, length)} title={`${zone.label} · ${zone.start}–${zone.end}m`}>{zone.label}</span>)}
      {late}
    </div>
    <span className="viz-bar-label">Track</span>
    <div className="viz-bar">
      {data.layout.map((row) => {
        const corner = /corner/i.test(row.label)
        return <span key={`${row.label}-${row.start}`} className={`viz-seg ${corner ? 't-corner' : 't-straight'}`} style={span(row.start, row.end, length)} title={`${row.label} · ${row.start}–${row.end}m`}>{corner ? row.label.replace(/^Corner\s*/i, 'C') : 'Straight'}</span>
      })}
      {late}
    </div>
    <span className="viz-bar-label">Slope</span>
    <div className="viz-bar viz-bar-thin">
      {data.elevation.filter((row) => row.type !== 'flat').map((row) => <span key={`${row.type}-${row.start}`} className={`viz-seg e-${row.type === 'uphill' ? 'up' : 'down'}`} style={span(row.start, row.end, length)} title={`${row.label} · ${row.start}–${row.end}m`}>{row.type === 'uphill' ? 'Up' : 'Down'}</span>)}
      {late}
    </div>
    <span className="viz-bar-label">Window</span>
    <div className="viz-bar viz-bar-thin viz-window-row">
      {window && <span className="viz-window" style={span(window.start, window.end, length)} title={`${windowLabel} ${Math.round(window.start)}–${Math.round(window.end)}m`} />}
      {late}
    </div>
    <span className="viz-bar-label">Skill</span>
    <div className="viz-bar viz-lane">
      {boxes.map((box) => <span key={`${box.behavior}-${box.start}-${box.effects.join()}`} className={`viz-mark b-${box.behavior === 'random' ? 'random' : box.behavior === 'precondition' ? 'pre' : 'asap'}`} style={span(box.start, box.end, length)} title={markerText(box)} />)}
      {lines.map((line) => <span key={`line-${line.at}`} className="viz-tick" style={{ left: pct(line.at, length) }} title={markerText(line)} />)}
      {carryFrom != null && <span className="viz-tick viz-fire" style={{ left: pct(carryFrom, length) }} title={`Fires at ${carryFrom}m`} />}
      {carryFrom != null && pick && <span className="viz-carry" style={span(carryFrom, Math.min(length, carryFrom + pick.span), length)} title={`Effect running for about ${pick.span}m`} />}
      {!markers && <span className="viz-lane-empty">Click a skill to show it here</span>}
      {late}
    </div>
    <span />
    <div className="viz-scale">
      <span style={{ left: 0 }}>0</span>
      {ticks(length).map((at) => <span key={at} style={{ left: pct(at, length) }}>{at}</span>)}
      <span style={{ left: '100%' }}>{length}m</span>
    </div>
    <span />
    <div className="viz-legend">
      {window && <span><i className="k-window" />{rule === 'accel' ? 'Where an accel skill should fire' : 'Where a target speed skill should fire to still be running at late race'}</span>}
      {carryFrom != null && <span><i className="k-fire" />Fires here</span>}
      {hasAsap && <span><i className="k-asap" />Fires as soon as it can</span>}
      {hasRandom && <span><i className="k-random" />Fires at a random point</span>}
      {hasPre && <span><i className="k-pre" />Precondition</span>}
      {carryFrom != null && pick && <span><i className="k-carry" />Effect running (~{pick.span}m)</span>}
    </div>
  </div>
}

function PickDetail({ pick, lateStart }: { pick: SkillPick; lateStart: number }) {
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
  </div>
}

function CustomDetail({ markers, error }: { markers: SkillMarkers | null; error: string }) {
  if (error) return <p className="notice error">{error}</p>
  if (!markers) return <p className="muted">Loading skill…</p>
  const { skill } = markers
  return <div className="viz-detail-body">
    <div className="viz-detail-head">
      <SkillTip name={skill.name}><strong>{skill.name}</strong></SkillTip>
    </div>
    <p className="muted">{[rarityLabel(skill.rarity), skill.category].filter(Boolean).join(' · ')}</p>
    {skill.description && <p>{skill.description}</p>}
    {markers.doesNotWork && <p className="notice error">Doesn't work on this course: {markers.reasons.join(', ') || 'track mismatch'}.</p>}
    {!markers.doesNotWork && !markers.markers.length && <p className="muted">This skill has no place on the course where it fires (always on, or a stat bonus).</p>}
    {markers.markers.length > 0 && <>
      <p className="viz-label">Where it fires</p>
      <ul className="viz-conds">{markers.markers.map((marker) => <li key={markerText(marker)}>{markerText(marker, skill.effects.length > 1)}</li>)}</ul>
    </>}
    {skill.effects.map((effect, index) => <div key={index} className="viz-effect">
      <p className="viz-label">{skill.effects.length > 1 ? `Effect ${index + 1}` : 'Effect'}</p>
      <p>{effect.description}</p>
      {effect.inherited && <p className="muted">Inherited: {effect.inherited}</p>}
      {effect.conditions.length > 0 && <ul className="viz-conds">{effect.conditions.map((line) => <li key={line}>{line}</li>)}</ul>}
    </div>)}
  </div>
}

function CheckSkill({ onShow }: { onShow: (focus: Focus) => void }) {
  const [skillName, setSkillName] = useState('')
  const [skillJson, setSkillJson] = useState('')
  const [error, setError] = useState('')
  return <div className="admin-grid">
    <p className="muted">Shows any saved skill, or a JSON draft, on the course bars above.</p>
    <SkillField label="Saved skill name" value={skillName} onChange={setSkillName} />
    <label className="admin-field">Or a skill JSON draft
      <textarea value={skillJson} onChange={(event) => setSkillJson(event.target.value)} placeholder='{"skill_name":"Example","activation_map":{...}}' />
    </label>
    {error && <p className="notice error">{error}</p>}
    <div><button type="button" className="primary" disabled={!skillName.trim() && !skillJson.trim()} onClick={() => {
      setError('')
      if (skillJson.trim()) {
        try {
          onShow({ kind: 'custom', skill: JSON.parse(skillJson) })
        } catch (reason) {
          setError(`That JSON doesn't parse: ${message(reason)}`)
        }
        return
      }
      onShow({ kind: 'custom', skillName: skillName.trim() })
    }}>Show on course</button></div>
  </div>
}
