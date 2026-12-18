import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { adminApi, type CatalogMap, type CatalogTourney, type SkillType, type CourseCatalog, type CourseQuery, type SkillMarker, type SkillMarkers, type SkillPick, type SkillPicks, type StaminaEstimate } from '../api'
import { skillIcon } from '../icons'
import { SkillTip } from '../SkillTip'
import './visualizer.css'
import { DEFAULT_STYLE_ODDS, STYLES, TYPE_LABEL, applyStyleOdds, chanceSentence, chanceTitle, styleNote, variantLabel, combineBrowse, combineOthers, combinePicks, filterPicks, firingShort, firingText, kindLabel, markerText, otherConditions, rarityLabel, type BrowseRow, type MultiPick, type OtherRow } from '../lib/skillPicks'
import { slopeProfile } from '../lib/elevation'
import { DEFAULT_STAMINA, staminaKey, staminaParams, type StaminaSettings } from '../lib/stamina'
import { StaminaSettingsForm, StaminaStrip } from './StaminaStrip'

type Rule = SkillPick['rule']
/** The rule tabs recommend with a %; All and Recovery just list what works on the course (G, 2026-12-15). */
type Tab = Rule | 'recovery' | 'all'
/** Where a course comes from (G, 2026-12-15): Champions Meet, League of Heroes, a tourney race or any course. */
type EventKind = 'cm' | 'loh' | 'tourney' | 'custom'
type CourseChoice = { id: number; event: EventKind; cmNumber: string; lohNumber: string; tourneyId: string; category: string; mapQuery: string }
/** One loaded course. A tourney category with several maps fills several slots from one picker (G, 2026-12-15). */
type Slot = { id: string; picker: number; params: CourseQuery }
const EVENTS: Array<{ value: EventKind; label: string }> = [
  { value: 'cm', label: 'Champions Meet' },
  { value: 'loh', label: 'League of Heroes' },
  { value: 'tourney', label: 'Tourney' },
  { value: 'custom', label: 'Custom' },
]
/** What the bars are showing: a recommended skill, or any skill typed into "Check any skill". */
type Focus = { kind: 'pick'; skill: string } | { kind: 'custom'; skillName?: string; skill?: unknown }
type Loaded<T> = { data?: T; error?: string }

const RARITY_CHIPS = ['unique', 'evo', 'rare', 'normal']
/** Window sizes in percent of course length, measured from the late-race start (G's defaults, 2026-12-16). */
const DEFAULT_WINDOWS = { target: 7, accelBefore: 3, accelAfter: 3, currentBefore: 7, currentAfter: 10 }
const WINDOW_FIELDS: Array<{ key: keyof typeof DEFAULT_WINDOWS; label: string }> = [
  { key: 'target', label: 'Target speed before' },
  { key: 'accelBefore', label: 'Acceleration before' },
  { key: 'accelAfter', label: 'Acceleration after' },
  { key: 'currentBefore', label: 'Current speed before' },
  { key: 'currentAfter', label: 'Current speed after' },
]
const windowKey = (windows: typeof DEFAULT_WINDOWS) => WINDOW_FIELDS.map((field) => windows[field.key]).join('/')
type Windows = typeof DEFAULT_WINDOWS
/** Tournaments that share one uma across courses rarely use more than a handful. */
const MAX_COURSES = 4
const RULES: Array<{ rule: Rule; label: string }> = [
  { rule: 'accel', label: 'Acceleration' },
  { rule: 'current', label: 'Current speed' },
  { rule: 'target', label: 'Target speed' },
]
const TABS: Array<{ tab: Tab; label: string }> = [...RULES.map((item) => ({ tab: item.rule as Tab, label: item.label })), { tab: 'recovery', label: 'Recovery' }, { tab: 'all', label: 'All' }]

function isRule(tab: Tab): tab is Rule {
  return tab === 'accel' || tab === 'current' || tab === 'target'
}
const WINDOW_LABEL: Record<Rule, string> = { accel: 'Accel window', current: 'Current speed window', target: 'Target speed window' }
const SLOPE_COLORS: Record<string, string> = { flat: '#8DB86A', uphill: '#E89548', downhill: '#C49AA8' }

function message(reason: unknown) {
  return reason instanceof Error ? reason.message : String(reason)
}

type TourneyRace = CatalogTourney['races'][number]

/** A tourney race's category as set in Staff → Tourneys (older bots only send the label). */
function categoryOf(race: TourneyRace) {
  return race.category || race.label
}

/**
 * The courses one picker loads. A tourney category loads every map it has (one per round);
 * a Tourney or Custom pick that hasn't got as far as a course yet loads nothing.
 */
function courseQueries(course: CourseChoice, catalog: CourseCatalog): CourseQuery[] {
  if (course.event === 'loh') return course.lohNumber ? [{ lohNumber: course.lohNumber }] : []
  if (course.event === 'custom') return course.mapQuery ? [{ mapQuery: course.mapQuery }] : []
  if (course.event === 'tourney') {
    const tourney = (catalog.tourneys || []).find((item) => item.id === course.tourneyId)
    return (tourney?.races || []).filter((race) => categoryOf(race) === course.category).map((race) => ({ raceKey: race.key }))
  }
  return [{ cmNumber: course.cmNumber || undefined }]
}

function courseKey(params: CourseQuery) {
  if (params.lohNumber) return `loh:${params.lohNumber}`
  if (params.raceKey) return `race:${params.raceKey}`
  if (params.mapQuery) return `map:${params.mapQuery}`
  return `cm:${params.cmNumber || ''}`
}

function meters(value?: string) {
  return Number(String(value || '').replace(/\D/g, '')) || 0
}

/** "Kyoto 1600m (outer) (clockwise)" at Kyoto reads "1600m (outer, clockwise)". */
function distanceLabel(map: CatalogMap) {
  const shape = [...map.name.matchAll(/\(([^)]*)\)/g)].map((match) => match[1].trim()).filter(Boolean)
  const length = map.distance_meters || map.name.match(/\d+m/)?.[0] || map.name
  return `${length}${shape.length ? ` (${shape.join(', ')})` : ''}`
}

/** Shortest first; at the same length turf before dirt. */
function byLength(a: CatalogMap, b: CatalogMap) {
  const dirt = (map: CatalogMap) => Number(/dirt/i.test(map.terrain || map.name))
  return meters(a.distance_meters) - meters(b.distance_meters) || dirt(a) - dirt(b) || a.name.localeCompare(b.name)
}

function newCourse(): CourseChoice {
  return { id: nextCourseId++, event: 'cm', cmNumber: '', lohNumber: '', tourneyId: '', category: '', mapQuery: '' }
}

function focusBody(focus: Focus) {
  if (focus.kind === 'pick') return { skillName: focus.skill }
  return focus.skill ? { skill: focus.skill } : { skillName: focus.skillName }
}

let nextCourseId = 1

export function VisualizerTool() {
  const [catalog, setCatalog] = useState<CourseCatalog>({ maps: [], meets: [], lohs: [], tourneys: [] })
  const [courses, setCourses] = useState<CourseChoice[]>(() => [newCourse()])
  const [windows, setWindows] = useState<Windows>(DEFAULT_WINDOWS)
  const [results, setResults] = useState<Record<string, Loaded<SkillPicks>>>({})
  const [catalogError, setCatalogError] = useState('')
  const [tab, setTab] = useState<Tab>('accel')
  // The rule tabs' recommendations; on All and Recovery the last rule is kept but not shown.
  const [rule, setRule] = useState<Rule>('accel')
  const browsing = !isRule(tab)
  const pickTab = (next: Tab) => { setTab(next); if (isRule(next)) setRule(next) }
  const [query, setQuery] = useState('')
  const search = useDeferredValue(query)
  // Skills that miss the window or don't work here stay out of the way until searched for or asked for.
  const [showRest, setShowRest] = useState(false)
  // Window sizes, style odds and stamina stats share one settings panel behind a gear (G, 2026-12-18).
  const [showSettings, setShowSettings] = useState(false)
  const [styleOdds, setStyleOdds] = useState<Record<string, number[]>>(DEFAULT_STYLE_ODDS)
  const [rarities, setRarities] = useState<string[]>([])
  const [style, setStyle] = useState('')
  const [minChance, setMinChance] = useState(0)
  const [everyCourse, setEveryCourse] = useState(false)
  const [focus, setFocus] = useState<Focus | null>(null)
  const [markerCache, setMarkerCache] = useState<Record<string, Loaded<SkillMarkers>>>({})
  // Rough Stamina needed per style on each course (G, 2026-12-18).
  const [stamina, setStamina] = useState<StaminaSettings>(DEFAULT_STAMINA)
  const [staminaCache, setStaminaCache] = useState<Record<string, Loaded<StaminaEstimate>>>({})

  useEffect(() => {
    adminApi.catalog().then(setCatalog).catch((reason) => setCatalogError(message(reason)))
  }, [])

  const windowsKey = windowKey(windows)
  const slots = useMemo<Slot[]>(() => courses.flatMap((course, picker) =>
    courseQueries(course, catalog).map((params, index) => ({ id: `${course.id}-${index}`, picker, params }))), [courses, catalog])
  const resultKey = (slot: Slot) => `${courseKey(slot.params)}|${windowsKey}`
  const wantedKeys = [...new Set(slots.map(resultKey))]
  const wanted = wantedKeys.join('\n')

  // Load each course's recommendations once per course and window setting.
  useEffect(() => {
    const missing = [...new Map(slots.filter((slot) => !results[resultKey(slot)]).map((slot) => [resultKey(slot), slot])).values()]
    if (!missing.length) return
    const handle = window.setTimeout(() => {
      for (const slot of missing) {
        const key = resultKey(slot)
        setResults((current) => current[key] ? current : { ...current, [key]: {} })
        adminApi.skillPicks(slot.params, windows)
          .then((data) => setResults((current) => ({ ...current, [key]: { data } })))
          .catch((reason) => setResults((current) => ({ ...current, [key]: { error: message(reason) } })))
      }
    }, 250)
    return () => window.clearTimeout(handle)
    // `wanted` covers courses and windows; results is read, not watched, to avoid refetch loops.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted])

  const staminaSetting = staminaKey(stamina)
  const windowsChanged = windowsKey !== windowKey(DEFAULT_WINDOWS)
  const oddsChanged = JSON.stringify(styleOdds) !== JSON.stringify(DEFAULT_STYLE_ODDS)
  const staminaChanged = staminaSetting !== staminaKey(DEFAULT_STAMINA)
  const settingsChanged = windowsChanged || oddsChanged || staminaChanged
  const staminaCacheKey = (slot: Slot) => `${courseKey(slot.params)}|${staminaSetting}`
  const wantedStamina = [...new Set(slots.map(staminaCacheKey))].join('\n')

  // Each course's stamina estimate, once per course and stat setting; waits a moment while typing.
  useEffect(() => {
    const missing = [...new Map(slots.filter((slot) => !staminaCache[staminaCacheKey(slot)]).map((slot) => [staminaCacheKey(slot), slot])).values()]
    if (!missing.length) return
    const handle = window.setTimeout(() => {
      for (const slot of missing) {
        const key = staminaCacheKey(slot)
        setStaminaCache((current) => current[key] ? current : { ...current, [key]: {} })
        adminApi.stamina(slot.params, staminaParams(stamina))
          .then((data) => setStaminaCache((current) => ({ ...current, [key]: { data } })))
          .catch((reason) => setStaminaCache((current) => ({ ...current, [key]: { error: message(reason) } })))
      }
    }, 300)
    return () => window.clearTimeout(handle)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedStamina])

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const loaded = useMemo(() => slots.map((slot) => results[resultKey(slot)] || {}), [slots, results, windowsKey])
  const loading = loaded.some((entry) => !entry.data && !entry.error)
  const multi = slots.length > 1

  // A recommendation is only meaningful for the tab it came from.
  useEffect(() => { setFocus((current) => current?.kind === 'pick' ? null : current) }, [tab])

  const focusKey = focus ? (focus.kind === 'pick' ? `pick:${focus.skill}` : `custom:${focus.skillName || JSON.stringify(focus.skill)}`) : ''
  const markerKey = (slot: Slot) => `${focusKey}|${courseKey(slot.params)}`
  const wantedMarkers = focus ? slots.map(markerKey).join('\n') : ''

  // Where the focused skill can fire on each course, drawn on that course's bars.
  useEffect(() => {
    if (!focus) return
    for (const slot of slots) {
      const key = markerKey(slot)
      if (markerCache[key]) continue
      setMarkerCache((current) => ({ ...current, [key]: {} }))
      adminApi.skillMarkers({ ...focusBody(focus), ...slot.params })
        .then((data) => setMarkerCache((current) => ({ ...current, [key]: { data } })))
        .catch((reason) => setMarkerCache((current) => ({ ...current, [key]: { error: message(reason) } })))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantedMarkers])

  // With a running style picked, each % is scaled by how often that style sits in the places
  // the skill needs (G, 2026-12-16); picks it rarely meets join the misses.
  const styled = useMemo(() => applyStyleOdds(
    loaded.map((entry) => entry.data?.recommendations || []),
    loaded.map((entry) => entry.data?.others || []),
    style,
    styleOdds,
  ), [loaded, style, styleOdds])
  const lists = styled.lists
  const combined = useMemo(() => combinePicks(lists, rule), [lists, rule])
  const browseLists = useMemo(() => loaded.map((entry) => entry.data?.browse || []), [loaded])
  const lengths = useMemo(() => loaded.map((entry) => entry.data?.timing.length || 0), [loaded])
  const browseAll = useMemo(() => combineBrowse(browseLists, lengths), [browseLists, lengths])
  const browseRecovery = useMemo(() => combineBrowse(browseLists, lengths, 'recovery'), [browseLists, lengths])
  const counts = useMemo(() => ({
    ...Object.fromEntries(RULES.map(({ rule: item }) => [item, combinePicks(lists, item).length])),
    recovery: browseRecovery.length,
    all: browseAll.length,
  }) as Record<Tab, number>, [lists, browseAll, browseRecovery])
  const shown = useMemo(() => {
    const filtered = filterPicks(combined, { query: search, rarities, style, minChance })
    return multi && everyCourse ? filtered.filter((pick) => pick.hits === slots.length) : filtered
  }, [combined, search, rarities, style, minChance, multi, everyCourse, slots.length])
  const shownBrowse = useMemo(() => {
    const filtered = filterPicks(tab === 'recovery' ? browseRecovery : browseAll, { query: search, rarities, style, minChance: 0 })
    return multi && everyCourse ? filtered.filter((row) => row.hits === slots.length) : filtered
  }, [tab, browseAll, browseRecovery, search, rarities, style, multi, everyCourse, slots.length])
  const otherLists = styled.others
  const shownOthers = useMemo(() => {
    const recommended = new Set(combined.map((pick) => pick.skill))
    return filterPicks(combineOthers(otherLists, rule, recommended), { query: search, rarities, style, minChance: 0 })
  }, [otherLists, rule, combined, search, rarities, style])
  // The main list, and what's left: misses and skills that don't work here.
  const mainBrowse = shownBrowse.filter((row) => row.hits > 0)
  const restBrowse = shownBrowse.filter((row) => row.hits === 0)
  const restCount = browsing ? restBrowse.length : shownOthers.length
  const openRest = showRest || search.trim().length > 0
  const mainCount = browsing ? mainBrowse.length : shown.length
  const focusedName = focus?.kind === 'custom' ? focus.skillName || '' : ''
  const focusedRow = focusedName ? browseAll.find((row) => row.skill === focusedName) || null : null

  const picked = focus?.kind === 'pick' ? combined.find((pick) => pick.skill === focus.skill) || null : null
  const courseMarkers = slots.map((slot) => focus ? markerCache[markerKey(slot)] || {} : {})
  const errors = [catalogError, ...loaded.map((entry, index) => entry.error ? `${multi ? `Course ${index + 1}: ` : ''}${entry.error}` : '')].filter(Boolean)
  const showingName = courseMarkers.find((entry) => entry.data)?.data?.skill.name
    || (focus?.kind === 'pick' ? focus.skill : focus?.kind === 'custom' ? focus.skillName || 'draft' : '')

  const updateCourse = (id: number, patch: Partial<CourseChoice>) =>
    setCourses((list) => list.map((course) => course.id === id ? { ...course, ...patch } : course))

  // Add course and the settings gear sit beside the first picker's dropdowns (G, 2026-12-18).
  // An empty label line, styled like the dropdowns' labels, keeps the buttons level with them.
  const pickerActions = <div className="admin-field viz-picker-actions">
    <span className="viz-picker-actions-label" aria-hidden="true">&nbsp;</span>
    <div className="viz-picker-buttons">
    {courses.length < MAX_COURSES && <button type="button" className="add-row" onClick={() => setCourses((list) => [...list, newCourse()])}>+ Add course</button>}
    <button type="button" className={`viz-gear${showSettings ? ' on' : ''}`} aria-expanded={showSettings} aria-controls="viz-settings" aria-label={`Settings${settingsChanged ? ' (changed)' : ''}`} title="Settings: window sizes, style odds and stamina stats" onClick={() => setShowSettings((open) => !open)}>
      <GearIcon />
      {settingsChanged && <span className="viz-gear-dot" aria-hidden="true" />}
    </button>
    </div>
  </div>

  return <section className="admin-grid viz-page">
    <div>
      <h1>Skill visualizer</h1>
      <p className="muted">Which skills fire at the right time for the late race.</p>
    </div>
    {errors.map((text) => <p key={text} className="notice error">{text}</p>)}

    <div className="viz-pickers">
      <div className="viz-picker-top">
      <div className="viz-picker-list">
      {courses.map((course, index) => {
        // Course numbers match the bars below; a tourney category can cover several ("2–4").
        const mine = slots.map((slot, at) => slot.picker === index ? at + 1 : 0).filter(Boolean)
        const first = slots.findIndex((slot) => slot.picker === index)
        return <CoursePicker
          key={course.id}
          course={course}
          number={multi && mine.length ? (mine.length > 1 ? `${mine[0]}–${mine[mine.length - 1]}` : String(mine[0])) : ''}
          catalog={catalog}
          shownMap={first >= 0 ? loaded[first]?.data?.mapId || '' : ''}
          onChange={(patch) => updateCourse(course.id, patch)}
          onRemove={courses.length > 1 ? () => setCourses((list) => list.filter((item) => item.id !== course.id)) : undefined}
        />
      })}
      </div>
      {pickerActions}
      </div>
      {showSettings && <div className="viz-picker-foot">
        <div className="viz-settings" id="viz-settings">
          <section>
            <h2>Window sizes{windowsChanged ? <span className="muted"> · changed</span> : ''}</h2>
            <div className="viz-windows">
              {WINDOW_FIELDS.map((field) => <PercentField key={field.key} label={field.label} value={windows[field.key]} onChange={(value) => setWindows((w) => ({ ...w, [field.key]: value }))} />)}
              <button type="button" className="text-button" onClick={() => setWindows(DEFAULT_WINDOWS)}>Reset</button>
            </div>
          </section>
          <section>
            <h2>Style odds{oddsChanged ? <span className="muted"> · changed</span> : ''}</h2>
            <StyleOddsTable table={styleOdds} onChange={setStyleOdds} />
          </section>
          <section>
            <h2>Stamina stats{staminaChanged ? <span className="muted"> · changed</span> : ''}</h2>
            <StaminaSettingsForm settings={stamina} onChange={setStamina} />
          </section>
        </div>
      </div>}
    </div>

    {focus && <div className="viz-focus">
      Showing <b>{showingName}</b>
      {picked && multi && <span>· lands on {picked.hits} of {slots.length} courses</span>}
      <button type="button" className="text-button" onClick={() => setFocus(null)}>Clear</button>
    </div>}

    {slots.map((slot, index) => {
      const data = loaded[index].data
      if (!data) return null
      const coursePick = picked?.perCourse[index] || null
      const marks = courseMarkers[index]
      return <div key={slot.id} className="viz-course">
        <div className="viz-course-head">
          {multi && <span className="viz-num">{index + 1}</span>}
          <strong>{data.label}</strong>
          <span className="muted">{[data.track?.distance_meters || `${data.timing.length}m`, data.track?.terrain, data.track?.distance_type, data.track?.direction].filter(Boolean).join(' · ')}</span>
          {[data.track?.season, data.track?.weather, data.track?.ground].some(Boolean) && <span className="viz-conditions">{[data.track?.season, data.track?.weather, data.track?.ground].filter(Boolean).join(' · ')}</span>}
          {multi && focus?.kind === 'pick' && !browsing && <span className={`viz-verdict${coursePick ? (coursePick.chance === 100 ? ' sure' : coursePick.chance > 0 ? '' : ' maybe') : ' miss'}`}>
            {coursePick ? (coursePick.chance > 0 ? `${coursePick.rule === 'target' ? 'Carries over' : coursePick.rule === 'accel' ? 'Worth' : 'In window'} ${coursePick.chance}%` : 'Only if it fires late') : 'Misses the window'}
          </span>}
        </div>
        <CourseBars data={data} rule={browsing ? null : rule} pick={browsing ? null : coursePick} markers={marks.data?.markers || null} markerError={marks.error || (marks.data?.doesNotWork ? `Doesn't work here: ${marks.data.reasons.join(', ') || 'track mismatch'}` : '')} />
        <StaminaStrip {...(staminaCache[staminaCacheKey(slot)] || {})} settings={stamina} style={style} />
      </div>
    })}

    <div className="viz-tabs" role="tablist" aria-label="Skill type">
      {TABS.map((item) => <button key={item.tab} type="button" role="tab" aria-selected={tab === item.tab} className={`${tab === item.tab ? 'on' : ''}${item.tab === 'recovery' ? ' viz-tab-split' : ''}`} onClick={() => pickTab(item.tab)}>
        {item.label} <span className="muted">{loading ? '' : counts[item.tab]}</span>
      </button>)}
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
      {!browsing && <select value={minChance} onChange={(event) => setMinChance(Number(event.target.value))} aria-label="Chance">
        <option value={0}>Any chance</option>
        <option value={1}>Hide 0% (only if it fires late)</option>
        <option value={50}>{multi ? 'Average 50% or better' : '50% or better'}</option>
        <option value={100}>{multi ? 'Always lands on every course' : 'Always lands'}</option>
      </select>}
      {multi && <select value={everyCourse ? 'all' : 'any'} onChange={(event) => setEveryCourse(event.target.value === 'all')} aria-label="Courses">
        <option value="any">On any course</option>
        <option value="all">{browsing ? 'Works on every course' : 'On every course'}</option>
      </select>}
      <span className="table-count muted">{loading ? 'Loading…' : `${mainCount} skills`}</span>
    </div>

    <div className="viz-desk">
      <ol className="viz-list">
        {!loading && !mainCount && !(openRest && restCount) && <li className="muted viz-empty">No skills match.</li>}
        {browsing
          ? mainBrowse.slice(0, 300).map((row) => <li key={row.key}>
            <BrowseRowButton row={row} on={focusedName === row.skill} multi={multi} lateStart={loaded[0].data?.timing.lateStart ?? 0} onClick={() => setFocus({ kind: 'custom', skillName: row.skill })} />
          </li>)
          : shown.map((pick) => <li key={pick.key}>
            <PickRow pick={pick} on={picked?.skill === pick.skill} multi={multi} style={style} lateStart={loaded[0].data?.timing.lateStart ?? 0} onClick={() => setFocus({ kind: 'pick', skill: pick.skill })} />
          </li>)}
        {!loading && restCount > 0 && (openRest
          ? <>
            <li className="viz-rest-head">{browsing ? "Doesn't work here" : 'Misses the window or doesn’t work here'}</li>
            {browsing
              ? restBrowse.slice(0, 200).map((row) => <li key={row.key}>
                <BrowseRowButton row={row} on={focusedName === row.skill} multi={multi} lateStart={0} onClick={() => setFocus({ kind: 'custom', skillName: row.skill })} />
              </li>)
              : shownOthers.slice(0, 300).map((row) => <li key={row.key}>
                <OtherRowButton row={row} on={focusedName === row.skill} multi={multi} onClick={() => setFocus({ kind: 'custom', skillName: row.skill })} />
              </li>)}
          </>
          : <li><button type="button" className="viz-more" onClick={() => setShowRest(true)}>Show {restCount} more that {browsing ? "don't work here" : "miss or don't work here"}</button></li>)}
      </ol>
      <aside className="viz-detail">
        {picked && <PickDetail pick={picked} style={style} courses={loaded.map((entry) => entry.data || null)} />}
        {focus && !picked && <CustomDetail entries={courseMarkers} labels={loaded.map((entry) => entry.data?.label || '')} multi={multi} types={focusedRow?.types} />}
        {!focus && <p className="muted">Pick a skill to see its effect and where it fires.</p>}
      </aside>
    </div>

  </section>
}


function PickRow({ pick, on, multi, lateStart, style, onClick }: { pick: MultiPick; on: boolean; multi: boolean; lateStart: number; style: string; onClick: () => void }) {
  const icon = skillIcon(pick.category)
  const total = pick.perCourse.length
  return <button type="button" className={`viz-row${on ? ' on' : ''}`} aria-pressed={on} onClick={onClick}>
    {icon ? <img src={icon} alt="" width={28} height={28} loading="lazy" /> : <span className="icon-fallback" />}
    <span className="viz-row-main">
      <strong>{pick.skill}</strong>
      <small>{[rarityLabel(pick.rarity), pick.horse, pick.styles.join(' / ')].filter(Boolean).join(' · ')}</small>
      {multi
        ? <span className="viz-chips">{pick.perCourse.map((item, index) => <span key={index} className={`viz-chip${item ? (item.chance === 100 ? ' sure' : item.chance > 0 ? '' : ' maybe') : ' miss'}`} title={`Course ${index + 1}: ${item ? chanceTitle(item) : 'misses the window'}`}>
          {index + 1}: {item ? `${item.chance}%` : '—'}
        </span>)}</span>
        : <small title={pick.pick.possible ? `Fires at ${firingShort(pick.pick.firing)} · can still land late` : firingText(pick.pick.firing, lateStart)}>{pick.pick.description}{style && styleNote(pick.pick, style) ? ` · ${styleNote(pick.pick, style)}` : ''}</small>}
    </span>
    {multi
      ? <span className={`viz-chance${pick.hits === total ? ' sure' : pick.hits ? '' : ' maybe'}`} title={`Lands in the window on ${pick.hits} of ${total} courses, ${pick.chance}% on average${pick.maybes ? `; can only land late on ${pick.maybes} more` : ''}`}>{pick.hits}/{total}</span>
      : <span className={`viz-chance${pick.chance === 100 ? ' sure' : pick.chance > 0 ? '' : ' maybe'}`} title={[chanceTitle({ ...pick.pick, chance: pick.pick.timingChance ?? pick.pick.chance }), styleNote(pick.pick, style)].filter(Boolean).join(' × ')}>{pick.chance}%</span>}
  </button>
}

function BrowseRowButton({ row, on, multi, lateStart, onClick }: { row: BrowseRow; on: boolean; multi: boolean; lateStart: number; onClick: () => void }) {
  const icon = skillIcon(row.category)
  const off = row.hits === 0
  const types = <span className="viz-types">{row.types.map((type) => <span key={type} className={`viz-type t-${type}`}>{TYPE_LABEL[type]}</span>)}</span>
  const reasons = [...new Set(row.perCourse.flatMap((item) => item?.reasons || []))]
  return <button type="button" className={`viz-row${on ? ' on' : ''}${off ? ' viz-off' : ''}`} aria-pressed={on} onClick={onClick} title={off ? `Doesn't work here: ${reasons.join(', ') || 'track mismatch'}` : undefined}>
    {icon ? <img src={icon} alt="" width={28} height={28} loading="lazy" /> : <span className="icon-fallback" />}
    <span className="viz-row-main">
      <strong>{row.skill}</strong>
      <small>{[rarityLabel(row.rarity), row.horse, row.styles.join(' / ')].filter(Boolean).join(' · ')}</small>
      {multi
        ? <span className="viz-chips">{row.perCourse.map((item, index) => <span key={index} className={`viz-chip neutral${item?.firing ? '' : ' miss'}`} title={item?.firing ? `Course ${index + 1}: ${firingText(item.firing, 0).replace(/, .*$/, '')}` : `Course ${index + 1}: doesn't work here`}>
          {index + 1}: {item?.firing ? firingShort(item.firing) : '—'}
        </span>)}</span>
        : <small title={row.item.firing ? firingText(row.item.firing, lateStart) : undefined}>{row.item.firing ? row.item.description : `Doesn't work here: ${reasons.join(', ') || 'track mismatch'}`}</small>}
    </span>
    {types}
  </button>
}



/**
 * One course pick. The first dropdown is the event, the second picks which meet, League of
 * Heroes or tourney. A tourney gets a second row with its categories and the map for each
 * round (G, 2026-12-15); Custom gets Racecourse and Distance over every maps.json course.
 */
function CoursePicker({ course, number, catalog, shownMap, onChange, onRemove }: {
  course: CourseChoice
  /** Course number(s) shown beside the picker, or empty with a single course. */
  number: string
  catalog: CourseCatalog
  /** The course currently on screen, so switching to Custom starts there. */
  shownMap: string
  onChange: (patch: Partial<CourseChoice>) => void
  onRemove?: () => void
}) {
  const lohs = catalog.lohs || []
  const tourneys = catalog.tourneys || []
  const tourney = tourneys.find((item) => item.id === course.tourneyId) || null
  const customMap = catalog.maps.find((map) => map.name === course.mapQuery) || null

  // A tourney is narrowed by its own categories (Staff → Tourneys); every map in it loads.
  const categories = [...new Set((tourney?.races || []).map(categoryOf))]
  const categoryRaces = (tourney?.races || []).filter((item) => categoryOf(item) === course.category)
  const racetracks = [...new Set(catalog.maps.map((map) => map.racetrack || '').filter(Boolean))].sort((a, b) => a.localeCompare(b))
  const racetrack = customMap?.racetrack || ''
  const trackMaps = catalog.maps.filter((map) => map.racetrack === racetrack).sort(byLength)

  const firstCategory = (id: string) => {
    const race = tourneys.find((item) => item.id === id)?.races[0]
    return race ? categoryOf(race) : ''
  }
  const pickTourney = (id: string) => onChange({ tourneyId: id, category: firstCategory(id) })
  const pickEvent = (event: EventKind) => {
    if (event === 'loh') return onChange({ event, lohNumber: course.lohNumber || lohs[0]?.number || '' })
    if (event === 'tourney') {
      if (course.tourneyId && tourney) return onChange({ event })
      const first = tourneys[0]
      return onChange({ event, tourneyId: first?.id || '', category: first ? firstCategory(first.id) : '' })
    }
    if (event === 'custom' && !course.mapQuery) {
      const start = catalog.maps.find((map) => map.name === shownMap) || [...catalog.maps].sort((a, b) => (a.racetrack || '').localeCompare(b.racetrack || '') || byLength(a, b))[0]
      return onChange({ event, mapQuery: start?.name || '' })
    }
    onChange({ event })
  }
  const pickRacetrack = (name: string) => onChange({ mapQuery: catalog.maps.filter((map) => map.racetrack === name).sort(byLength)[0]?.name || '' })

  return <div className="viz-picker">
    {number && <span className={`viz-num${number.length > 2 ? ' wide' : ''}`} aria-hidden="true">{number}</span>}
    <div className="viz-picker-rows">
      <div className="preview-controls viz-picker-row">
        <label className="admin-field">Event
          <select value={course.event} onChange={(event) => pickEvent(event.target.value as EventKind)}>
            {EVENTS.map((item) => <option key={item.value} value={item.value} disabled={(item.value === 'loh' && !lohs.length) || (item.value === 'tourney' && !tourneys.length)}>
              {item.label}{item.value === 'tourney' && !tourneys.length ? ' (none yet)' : ''}
            </option>)}
          </select>
        </label>
        {course.event === 'cm' && <label className="admin-field">Champions Meet
          <select value={course.cmNumber} onChange={(event) => onChange({ cmNumber: event.target.value })}>
            <option value="">Next meet</option>
            {catalog.meets.map((meet) => <option key={meet.number} value={meet.number}>{meet.number} — {meet.name}</option>)}
          </select>
        </label>}
        {course.event === 'loh' && <label className="admin-field">League of Heroes
          <select value={course.lohNumber} onChange={(event) => onChange({ lohNumber: event.target.value })}>
            {lohs.map((loh) => <option key={loh.number} value={loh.number}>{loh.number} — {loh.course || loh.name}</option>)}
          </select>
        </label>}
        {course.event === 'tourney' && <label className="admin-field">Tourney
          <select value={course.tourneyId} onChange={(event) => pickTourney(event.target.value)}>
            {!tourney && <option value="">Pick a tourney</option>}
            {tourneys.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>}
        {course.event === 'custom' && <p className="muted viz-picker-hint">Pick any racecourse and distance.</p>}
      </div>
      {course.event === 'tourney' && <div className="preview-controls viz-picker-row">
        <label className="admin-field">Category
          <select value={course.category} onChange={(event) => onChange({ category: event.target.value })}>
            {!categories.includes(course.category) && <option value="">Pick a category</option>}
            {categories.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <p className="muted viz-picker-hint">{categoryRaces.length > 1
          ? `Showing all ${categoryRaces.length} maps: ${categoryRaces.map((item) => item.rounds || `${item.racetrack} ${item.distance}`).join('; ')}.`
          : categoryRaces.length ? `${categoryRaces[0].racetrack} ${categoryRaces[0].distance}${categoryRaces[0].conditions ? ` · ${categoryRaces[0].conditions}` : ''}` : ''}</p>
      </div>}
      {course.event === 'custom' && <div className="preview-controls viz-picker-row">
        <label className="admin-field">Racecourse
          <select value={racetrack} onChange={(event) => pickRacetrack(event.target.value)}>
            {!racetrack && <option value="">Pick a racecourse</option>}
            {racetracks.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        <label className="admin-field">Distance
          <select value={course.mapQuery} onChange={(event) => onChange({ mapQuery: event.target.value })} disabled={!trackMaps.length}>
            {trackMaps.map((map) => <option key={map.name} value={map.name}>{distanceLabel(map)}</option>)}
          </select>
        </label>
      </div>}
    </div>
    {onRemove && <button type="button" className="icon-button" aria-label={`Remove course ${number}`} title="Remove course" onClick={onRemove}>
      <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
    </button>}
  </div>
}

function OtherRowButton({ row, on, multi, onClick }: { row: OtherRow; on: boolean; multi: boolean; onClick: () => void }) {
  const icon = skillIcon(row.category)
  const why = row.off ? `Doesn't work here: ${row.reasons.join(', ') || 'track mismatch'}` : row.reasons.length ? `Fires in time, but ${row.reasons.join('; ')}` : 'Works here, but fires outside the window'
  return <button type="button" className={`viz-row viz-rest${on ? ' on' : ''}${row.off ? ' viz-off' : ''}`} aria-pressed={on} onClick={onClick} title={why}>
    {icon ? <img src={icon} alt="" width={28} height={28} loading="lazy" /> : <span className="icon-fallback" />}
    <span className="viz-row-main">
      <strong>{row.skill}</strong>
      <small>{[rarityLabel(row.rarity), row.horse, row.styles.join(' / ')].filter(Boolean).join(' · ')}</small>
      {multi
        ? <span className="viz-chips">{row.perCourse.map((item, index) => <span key={index} className="viz-chip miss" title={`Course ${index + 1}: ${item?.status === 'off' ? "doesn't work here" : 'misses the window'}`}>
          {index + 1}: {item?.status === 'off' ? '✕' : 'miss'}
        </span>)}</span>
        : <small>{row.off || row.reasons.length ? why : 'Fires outside the window'}</small>}
    </span>
    <span className="viz-chance maybe">{row.off ? 'Off' : 'Miss'}</span>
  </button>
}

function GearIcon() {
  return <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
}

function PercentField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return <label className="admin-field viz-pct">{label}
    <span className="viz-unit">
      <input type="number" min={0} max={50} step={1} value={value} title="Percent of course length, measured from the late-race start" onChange={(event) => onChange(Math.max(0, Math.min(50, Number(event.target.value) || 0)))} />
      <span>%</span>
    </span>
  </label>
}

/** "8.8s here (4.0s base × 2200m / 1000)": skill seconds scale with course length. */
function spanSeconds(duration: number | null, data: SkillPicks) {
  if (!duration) return 'duration not given, about 3s assumed'
  const seconds = Math.round(duration * data.timing.durationScale * 10) / 10
  return `${seconds}s here: ${duration}s × ${data.timing.length}m / 1000, at ${data.timing.baseSpeed} m/s`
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

function slopeTitle(row: SkillPicks['elevation'][number]) {
  const grade = typeof row.change === 'number' && row.type !== 'flat' ? ` ${Math.abs(row.change)}%` : ''
  return `${row.label}${grade} · ${row.start}–${row.end}m`
}

/** The course's height profile, coloured like the bot's chart: green flat, orange uphill, mauve downhill. */
function SlopeProfile({ data }: { data: SkillPicks }) {
  const { length } = data.timing
  const pieces = slopeProfile(data.elevation, data.elevationScale)
  const rows = [...data.elevation].filter((row) => row.end > row.start).sort((a, b) => a.start - b.start)
  return <svg className="viz-slope" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
    {pieces.map((piece, index) => {
      const x1 = (piece.start / length) * 1000
      const x2 = (piece.end / length) * 1000
      const y1 = piece.y1 * 100
      const y2 = piece.y2 * 100
      return <polygon key={`${piece.start}-${piece.end}`} points={`${x1},${y1} ${x2},${y2} ${x2},100 ${x1},100`} fill={SLOPE_COLORS[piece.type]}>
        <title>{rows[index] ? slopeTitle(rows[index]) : piece.type}</title>
      </polygon>
    })}
    <polyline points={pieces.flatMap((piece) => [`${(piece.start / length) * 1000},${piece.y1 * 100}`, `${(piece.end / length) * 1000},${piece.y2 * 100}`]).join(' ')} fill="none" stroke="rgba(12,16,22,.55)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
  </svg>
}

/** `rule` null (All and Recovery tabs) leaves out the window row. */
function CourseBars({ data, rule, pick, markers, markerError }: { data: SkillPicks; rule: Rule | null; pick: SkillPick | null; markers: SkillMarker[] | null; markerError: string }) {
  const { length, lateStart } = data.timing
  const window = rule ? pick?.window || data.ruleWindows[rule] : null
  const boxes = (markers || []).filter((marker): marker is Extract<SkillMarker, { type: 'box' }> => marker.type === 'box')
  const lines = (markers || []).filter((marker): marker is Extract<SkillMarker, { type: 'line' }> => marker.type === 'line')
  // The effect runs on from where the recommended pick fires.
  const carryFrom = pick?.firing.mode === 'point' ? pick.firing.at : null
  // A skill with several versions (Mission: Triumph downhill / not) gets one row per effect,
  // numbered, so the boxes can be told apart (G, 2026-12-16).
  const effectRows = [...new Set(boxes.flatMap((box) => box.effects))].sort((a, b) => a - b)
  const rowCount = effectRows.length > 1 ? effectRows.length : 1
  const rowOf = (effects: number[]) => rowCount > 1 ? Math.max(0, effectRows.indexOf(effects[0])) : 0
  const rowStyle = (row: number) => rowCount > 1 ? { top: `calc(${(row / rowCount) * 100}% + 2px)`, height: `calc(${100 / rowCount}% - 4px)` } : {}
  const rowName = (effect: number) => {
    const variant = pick?.variants?.find((item) => item.effect === effect)
    return variant ? variantLabel(variant) : `Effect ${effect}`
  }
  const carryRow = rowCount > 1 && pick ? Math.max(0, effectRows.indexOf(pick.effect)) : rowCount - 1
  const carryBottom = (offset: number) => ({ bottom: `calc(${((rowCount - 1 - carryRow) / rowCount) * 100}% + ${offset}px)` })
  const windowLabel = rule ? WINDOW_LABEL[rule] : ''
  const hasPre = boxes.some((box) => box.behavior === 'precondition')
  const hasRandom = boxes.some((box) => box.behavior === 'random')
  const hasAsap = boxes.some((box) => box.behavior !== 'random' && box.behavior !== 'precondition') || lines.length > 0
  const pk = (data.positionKeepEnds || []).filter((at) => at > 0 && at < length)
  const guides = <>
    <span className="viz-late" style={{ left: pct(lateStart, length) }} />
    {pk.map((at) => <span key={`pk-${at}`} className="viz-pk" style={{ left: pct(at, length) }} />)}
  </>
  return <div className="viz-bars" aria-label={`Course ${length}m, late race from ${lateStart}m`}>
    <span />
    <div className="viz-top">
      {pk.map((at) => <b key={`pk-${at}`} className="viz-pk-label" style={{ left: pct(at, length) }} title={`Position keep ends at ${at}m`}>PK<span className="viz-m"> {at}m</span></b>)}
      <b style={{ left: pct(lateStart, length) }}>Late<span className="viz-m"> race</span> {lateStart}m</b>
    </div>
    <span className="viz-bar-label">Slope</span>
    <div className="viz-bar viz-slope-row">
      <SlopeProfile data={data} />
      {guides}
    </div>
    <span className="viz-bar-label">Phase</span>
    <div className="viz-bar">
      {data.zones.map((zone) => <span key={`${zone.label}-${zone.start}`} className={`viz-seg z-${zone.label.toLowerCase().split(' ')[0]}`} style={span(zone.start, zone.end, length)} title={`${zone.label} · ${zone.start}–${zone.end}m`}>{zone.label}</span>)}
      {guides}
    </div>
    <span className="viz-bar-label">Track</span>
    <div className="viz-bar">
      {data.layout.map((row) => {
        const corner = /corner/i.test(row.label)
        return <span key={`${row.label}-${row.start}`} className={`viz-seg ${corner ? 't-corner' : 't-straight'}`} style={span(row.start, row.end, length)} title={`${row.label} · ${row.start}–${row.end}m`}>{corner ? row.label.replace(/^Corner\s*/i, 'C') : 'Straight'}</span>
      })}
      {guides}
    </div>
    {rule && <>
      <span className="viz-bar-label">Window</span>
      <div className="viz-bar viz-bar-thin viz-window-row">
        {window && <span className="viz-window" style={span(window.start, window.end, length)} title={`${windowLabel} ${Math.round(window.start)}–${Math.round(window.end)}m`} />}
        {guides}
      </div>
    </>}
    <span className="viz-bar-label">Skill</span>
    <div className={`viz-bar viz-lane${rowCount > 1 ? ' viz-lane-rows' : ''}`} style={rowCount > 1 ? { height: `${rowCount * 1.25 + .4}rem` } : undefined}>
      {boxes.map((box) => <span key={`${box.behavior}-${box.start}-${box.effects.join()}`} className={`viz-mark b-${box.behavior === 'random' ? 'random' : box.behavior === 'precondition' ? 'pre' : 'asap'}`} style={{ ...span(box.start, box.end, length), ...rowStyle(rowOf(box.effects)) }} title={rowCount > 1 ? `${box.effects.map(rowName).join(' + ')}: ${markerText(box)}` : markerText(box)}>
        {rowCount > 1 && box.effects.length > 0 && <b className="viz-mark-num">{box.effects.join('+')}</b>}
      </span>)}
      {lines.map((line) => <span key={`line-${line.at}`} className="viz-tick" style={{ left: pct(line.at, length) }} title={markerText(line)} />)}
      {carryFrom != null && <span className="viz-tick viz-fire" style={{ left: pct(carryFrom, length) }} title={`Fires at ${carryFrom}m`} />}
      {carryFrom != null && pick && <span className="viz-carry" style={{ ...span(carryFrom, Math.min(length, carryFrom + pick.span), length), ...(rowCount > 1 ? carryBottom(2) : {}) }} title={`Effect running for about ${pick.span}m (${spanSeconds(pick.duration, data)})`} />}
      {carryFrom != null && pick?.inheritedSpan != null && <span className="viz-carry inherited" style={{ ...span(carryFrom, Math.min(length, carryFrom + pick.inheritedSpan), length), ...(rowCount > 1 ? carryBottom(8) : {}) }} title={`Inherited version runs about ${pick.inheritedSpan}m (${spanSeconds(pick.inheritedDuration ?? null, data)})`} />}
      {markerError
        ? <span className="viz-lane-empty">{markerError}</span>
        : null}
      {guides}
    </div>
    <span />
    <div className="viz-scale">
      <span style={{ left: 0 }}>0</span>
      {ticks(length).map((at) => <span key={at} style={{ left: pct(at, length) }}>{at}</span>)}
      <span style={{ left: '100%' }}>{length}m</span>
    </div>
    <span />
    <div className="viz-legend">
      {window && <span title={rule === 'target' ? 'Fire here so the boost is still running when the late race starts' : 'Fire here for the late race'}><i className="k-window" />{windowLabel} {Math.round(window.start)}–{Math.round(window.end)}m</span>}
      {pk.length > 0 && <span><i className="k-pk" />Position keep ends</span>}
      {carryFrom != null && <span><i className="k-fire" />Fires here</span>}
      {hasAsap && <span><i className="k-asap" />Fires as soon as it can</span>}
      {hasRandom && <span><i className="k-random" />Fires at a random point</span>}
      {hasPre && <span><i className="k-pre" />Precondition</span>}
      {rowCount > 1 && effectRows.map((effect) => <span key={`row-${effect}`}><i className="k-num">{effect}</i>{rowName(effect)}</span>)}
      {carryFrom != null && pick && <span title={spanSeconds(pick.duration, data)}><i className="k-carry" />Effect running (~{pick.span}m)</span>}
      {carryFrom != null && pick?.inheritedSpan != null && <span title={spanSeconds(pick.inheritedDuration ?? null, data)}><i className="k-carry inherited" />Inherited (~{pick.inheritedSpan}m)</span>}
    </div>
  </div>
}

function PickDetail({ pick, courses, style }: { pick: MultiPick; courses: Array<SkillPicks | null>; style: string }) {
  const first = pick.pick
  const others = otherConditions(first)
  const multi = courses.length > 1
  const sure = multi ? pick.hits === courses.length : first.chance === 100
  return <div className="viz-detail-body">
    <div className="viz-detail-head">
      <SkillTip name={pick.skill}><strong>{pick.skill}</strong></SkillTip>
      <span className={`viz-chance${sure ? ' sure' : (multi ? pick.hits : first.chance) > 0 ? '' : ' maybe'}`}>{multi ? `${pick.hits}/${courses.length}` : `${first.chance}%`}</span>
    </div>
    <p className="muted">{[rarityLabel(pick.rarity), pick.horse, kindLabel(first.kinds)].filter(Boolean).join(' · ')}</p>
    {first.variants && first.variants.length > 1
      ? <VariantList pick={first} lateStart={courses[0]?.timing.lateStart ?? 0} showFiring={!multi} />
      : <>
        <p>{first.description}</p>
        {first.inherited && <p className="muted">Inherited: {first.inherited}</p>}
      </>}
    {first.variants && first.variants.length > 1 && !multi ? null : multi
      ? <>
        <p className="viz-label">On each course</p>
        <ul className="viz-per-course">
          {pick.perCourse.map((item, index) => <li key={index}>
            <span className="viz-num">{index + 1}</span>
            <span>
              <b>{courses[index]?.label || `Course ${index + 1}`}</b>
              <small>{item
                ? `${firingText(item.firing, courses[index]?.timing.lateStart ?? 0)}. ${chanceSentence({ ...item, chance: item.timingChance ?? item.chance })}.`
                : 'Doesn’t land in the window here (fires elsewhere, or not on this course).'}</small>
            </span>
          </li>)}
        </ul>
      </>
      : <p>{firingText(first.firing, courses[0]?.timing.lateStart ?? 0)}. {chanceSentence({ ...first, chance: first.timingChance ?? first.chance })}.</p>}
    {style && styleNote(first, style) && <p>{`Timing ${first.timingChance ?? first.chance}% × ${styleNote(first, style)} = ${first.chance}%.`}</p>}
    {others.length > 0 && <>
      <p className="viz-label">Also needs</p>
      <ul className="viz-conds">{others.map((line) => <li key={line}>{line}</li>)}</ul>
    </>}
    {pick.styles.length > 0 && <p className="muted">Only for {pick.styles.join(' / ')}.</p>}
  </div>
}

/** Each version of a skill's effect, numbered like its rows on the bars; the one the % uses is marked. */
function VariantList({ pick, lateStart, showFiring }: { pick: SkillPick; lateStart: number; showFiring: boolean }) {
  return <ol className="viz-variants">
    {(pick.variants || []).map((variant) => <li key={variant.effect} className={variant.effect === pick.effect ? 'on' : ''}>
      <p className="viz-variant-head">
        <i className="viz-variant-num">{variant.effect}</i>
        <b>{variantLabel(variant)}</b>
        {showFiring && <span className={`viz-chance${variant.chance === 100 ? ' sure' : variant.chance > 0 ? '' : ' maybe'}`} title={chanceTitle({ ...variant, rule: pick.rule })}>{variant.chance}%</span>}
      </p>
      <p>{variant.description}</p>
      {variant.inherited && <p className="muted">Inherited: {variant.inherited}</p>}
      {showFiring && <p className="muted">{variant.firing
        ? `${firingText(variant.firing, lateStart)}. ${variant.chance > 0 || variant.possible ? `${chanceSentence({ ...variant, firing: variant.firing, rule: pick.rule, window: pick.window })}.` : 'Misses the window.'}`
        : 'Doesn’t fire on this course.'}</p>}
    </li>)}
  </ol>
}

/** Percent of the time each style is in each place; rows don't need to add up to 100. */
function StyleOddsTable({ table, onChange }: { table: Record<string, number[]>; onChange: (table: Record<string, number[]>) => void }) {
  const set = (style: string, index: number, value: number) =>
    onChange({ ...table, [style]: table[style].map((item, at) => at === index ? value : item) })
  return <div className="viz-odds">
    <table>
      <thead><tr><th scope="col">Place</th>{table[STYLES[0]].map((_, index) => <th key={index} scope="col">{index + 1}</th>)}</tr></thead>
      <tbody>
        {STYLES.map((style) => <tr key={style}>
          <th scope="row">{style}</th>
          {table[style].map((value, index) => <td key={index}>
            <input type="number" min={0} max={100} step={1} value={value} aria-label={`${style}, place ${index + 1}, percent`} onChange={(event) => set(style, index, Math.max(0, Math.min(100, Number(event.target.value) || 0)))} />
          </td>)}
        </tr>)}
      </tbody>
    </table>
    <button type="button" className="text-button" onClick={() => onChange(DEFAULT_STYLE_ODDS)}>Reset</button>
  </div>
}

function CustomDetail({ entries, labels, multi, types }: { entries: Array<Loaded<SkillMarkers>>; labels: string[]; multi: boolean; types?: SkillType[] }) {
  const ready = entries.find((entry) => entry.data)?.data
  const error = entries.find((entry) => entry.error)?.error
  if (!ready) return error ? <p className="notice error">{error}</p> : <p className="muted">Loading skill…</p>
  const { skill } = ready
  return <div className="viz-detail-body">
    <div className="viz-detail-head">
      <SkillTip name={skill.name}><strong>{skill.name}</strong></SkillTip>
    </div>
    <p className="muted">{[rarityLabel(skill.rarity), types?.length ? types.map((type) => TYPE_LABEL[type]).join(' + ') : skill.category].filter(Boolean).join(' · ')}</p>
    {skill.description && <p>{skill.description}</p>}
    {entries.map((entry, index) => {
      const markers = entry.data
      if (!markers) return null
      const prefix = multi ? `${labels[index] || `Course ${index + 1}`}: ` : ''
      if (markers.doesNotWork) return <p key={index} className="notice error">{prefix}Doesn't work on this course: {markers.reasons.join(', ') || 'track mismatch'}.</p>
      if (!markers.markers.length) return <p key={index} className="muted">{prefix}No place on the course where it fires (always on, or a stat bonus).</p>
      return <div key={index}>
        <p className="viz-label">{multi ? `Where it fires · ${labels[index] || `Course ${index + 1}`}` : 'Where it fires'}</p>
        <ul className="viz-conds">{markers.markers.map((marker) => <li key={markerText(marker)}>{markerText(marker, skill.effects.length > 1)}</li>)}</ul>
      </div>
    })}
    {skill.effects.map((effect, index) => <div key={index} className="viz-effect">
      <p className="viz-label">{skill.effects.length > 1 ? `Effect ${index + 1}` : 'Effect'}</p>
      <p>{effect.description}</p>
      {effect.inherited && <p className="muted">Inherited: {effect.inherited}</p>}
      {effect.conditions.length > 0 && <ul className="viz-conds">{effect.conditions.map((line) => <li key={line}>{line}</li>)}</ul>}
    </div>)}
  </div>
}

