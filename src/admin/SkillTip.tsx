import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { adminApi, type Summary } from './api'
import { SKILL_RARITIES, skillIcon } from './icons'

/* Skill lookups shared by every tooltip on the page: one list request, then one entry request per skill opened. */

function skillKey(name: string) {
  return name.trim().toLowerCase()
}

let indexRequest: Promise<Map<string, Summary>> | null = null
let indexValue: Map<string, Summary> | null = null
const entryRequests = new Map<string, Promise<Record<string, unknown>>>()

function loadSkillIndex() {
  if (!indexRequest) {
    indexRequest = adminApi.publicList('skills', '', 5000).then((payload) => {
      const map = new Map<string, Summary>()
      for (const row of payload.entries) if (row.skill_name) map.set(skillKey(row.skill_name), row)
      indexValue = map
      return map
    }).catch((reason) => {
      indexRequest = null
      throw reason
    })
  }
  return indexRequest
}

function loadSkillEntry(key: string) {
  let request = entryRequests.get(key)
  if (!request) {
    request = adminApi.publicEntry('skills', key).then((payload) => payload.entry)
    request.catch(() => entryRequests.delete(key))
    entryRequests.set(key, request)
  }
  return request
}

function useSkillIndex() {
  const [index, setIndex] = useState<Map<string, Summary> | null>(indexValue)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (index) return
    let cancelled = false
    loadSkillIndex()
      .then((map) => { if (!cancelled) setIndex(map) })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [index])
  return { index, failed }
}

/** Sorted skill names, for datalist suggestions. */
function useSkillNames() {
  const { index } = useSkillIndex()
  const [names, setNames] = useState<string[]>([])
  useEffect(() => {
    if (index) setNames([...index.values()].map((row) => row.skill_name).sort((a, b) => a.localeCompare(b)))
  }, [index])
  return names
}

function flatten(value: unknown): string[] {
  if (value == null || value === '') return []
  if (Array.isArray(value)) return value.flatMap(flatten)
  if (typeof value === 'object') return flatten((value as Record<string, unknown>).description)
  return [String(value).trim()].filter(Boolean)
}

function rarityName(rarity: string) {
  return SKILL_RARITIES.find((item) => item.value === rarity)?.label || rarity
}

/* Only one tooltip stays open at a time, so tapping down a list on a phone doesn't stack them. */
let closeOpenTip: (() => void) | null = null

const HOVER_OPEN_MS = 120
const HOVER_CLOSE_MS = 160
const GAP = 8
const EDGE = 8

/**
 * Info trigger for a skill name. Hover with a mouse, or tap/click (and Enter/Space) to pin it.
 * It renders as a span, not a button, so it still works inside a disabled fieldset for viewers who can't edit,
 * and it cancels the click so a wrapping <label> doesn't focus its input (which would pop the phone keyboard).
 */
export function SkillTip({ name, children, className = '' }: { name: string; children?: ReactNode; className?: string }) {
  const { index, failed } = useSkillIndex()
  const [open, setOpen] = useState(false)
  const [pinned, setPinned] = useState(false)
  const triggerRef = useRef<HTMLSpanElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const timer = useRef<number | undefined>(undefined)
  const tipId = useId()
  const key = skillKey(name)
  const summary = key ? index?.get(key) : undefined
  const icon = summary ? skillIcon(summary.category || '') : ''

  const clearTimer = () => { window.clearTimeout(timer.current); timer.current = undefined }
  const close = () => { clearTimer(); setOpen(false); setPinned(false) }
  const show = () => {
    clearTimer()
    if (closeOpenTip && closeOpenTip !== closeRef.current) closeOpenTip()
    closeOpenTip = closeRef.current
    setOpen(true)
  }
  const closeRef = useRef(close)
  closeRef.current = close

  useEffect(() => () => {
    clearTimer()
    if (closeOpenTip === closeRef.current) closeOpenTip = null
  }, [])

  useEffect(() => {
    if (!open) return
    const onDown = (event: globalThis.PointerEvent) => {
      const target = event.target as Node
      if (triggerRef.current?.contains(target) || popRef.current?.contains(target)) return
      close()
    }
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === 'Escape') close() }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!key) return children ? <span className={`skill-tip-trigger ${className}`}>{children}</span> : <span className="skill-tip-trigger empty" aria-hidden="true" />

  const onPointerEnter = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' || pinned) return
    clearTimer()
    timer.current = window.setTimeout(show, HOVER_OPEN_MS)
  }
  const onPointerLeave = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' || pinned) return
    clearTimer()
    timer.current = window.setTimeout(close, HOVER_CLOSE_MS)
  }
  const toggle = (event: MouseEvent | KeyboardEvent) => {
    event.preventDefault()
    event.stopPropagation()
    if (open && pinned) close()
    else { show(); setPinned(true) }
  }

  const state = summary ? '' : index || failed ? 'unknown' : 'loading'
  return <>
    <span
      ref={triggerRef}
      role="button"
      tabIndex={0}
      className={`skill-tip-trigger ${state} ${open ? 'open' : ''} ${className}`}
      aria-label={children ? undefined : `About ${name.trim()}`}
      aria-expanded={open}
      aria-describedby={open ? tipId : undefined}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onClick={toggle}
      onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') toggle(event) }}
    >
      {icon ? <img src={icon} alt="" /> : <span className="skill-tip-glyph" aria-hidden="true">{state === 'unknown' ? '?' : 'i'}</span>}
      {children}
    </span>
    {open && createPortal(
      <SkillPopover
        ref={popRef}
        id={tipId}
        anchor={triggerRef}
        name={name.trim()}
        summary={summary}
        listFailed={failed}
        indexReady={Boolean(index)}
        onPointerEnter={(event) => { if (event.pointerType === 'mouse') clearTimer() }}
        onPointerLeave={(event) => { if (event.pointerType === 'mouse' && !pinned) timer.current = window.setTimeout(close, HOVER_CLOSE_MS) }}
      />,
      document.body,
    )}
  </>
}

function SkillPopover({ ref, id, anchor, name, summary, listFailed, indexReady, onPointerEnter, onPointerLeave }: {
  ref: RefObject<HTMLDivElement | null>
  id: string
  anchor: RefObject<HTMLSpanElement | null>
  name: string
  summary: Summary | undefined
  listFailed: boolean
  indexReady: boolean
  onPointerEnter: (event: PointerEvent) => void
  onPointerLeave: (event: PointerEvent) => void
}) {
  const [entry, setEntry] = useState<Record<string, unknown> | null>(null)
  const [entryFailed, setEntryFailed] = useState(false)
  const [place, setPlace] = useState<{ top: number; left: number; above: boolean } | null>(null)

  useEffect(() => {
    if (!summary) return
    let cancelled = false
    loadSkillEntry(summary.skill_name)
      .then((value) => { if (!cancelled) setEntry(value) })
      .catch(() => { if (!cancelled) setEntryFailed(true) })
    return () => { cancelled = true }
  }, [summary])

  useLayoutEffect(() => {
    const position = () => {
      const trigger = anchor.current
      const pop = ref.current
      if (!trigger || !pop) return
      const rect = trigger.getBoundingClientRect()
      const width = pop.offsetWidth
      const height = pop.offsetHeight
      const vw = document.documentElement.clientWidth
      const vh = window.innerHeight
      const roomBelow = vh - rect.bottom - GAP - EDGE
      const above = roomBelow < height && rect.top - GAP - EDGE > roomBelow
      const top = above ? Math.max(EDGE, rect.top - GAP - height) : Math.min(rect.bottom + GAP, Math.max(EDGE, vh - EDGE - height))
      // Line the card up with the trigger's left edge (triggers sit at the start of a row), then keep it on screen.
      const left = Math.min(Math.max(EDGE, rect.left - 4), Math.max(EDGE, vw - EDGE - width))
      setPlace((current) => (current && current.top === top && current.left === left && current.above === above ? current : { top, left, above }))
    }
    position()
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    return () => {
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
    }
  })

  const effects = Array.isArray(entry?.effect) ? entry.effect as Array<Record<string, unknown>> : []
  const requirements = flatten(entry?.requirements)
  const horse = typeof entry?.horse === 'string' ? entry.horse : ''
  const icon = summary ? skillIcon(summary.category || '') : ''

  return <div
    ref={ref}
    id={id}
    role="tooltip"
    className={`skill-tip-pop ${place?.above ? 'above' : ''}`}
    style={place ? { top: place.top, left: place.left } : { top: 0, left: 0, visibility: 'hidden' }}
    onPointerEnter={onPointerEnter}
    onPointerLeave={onPointerLeave}
  >
    <div className="skill-tip-head">
      {icon && <img src={icon} alt="" />}
      <strong>{summary?.skill_name || name}</strong>
      {summary?.rarity && <span className={`skill-tip-rarity r-${summary.rarity}`}>{rarityName(summary.rarity)}</span>}
    </div>
    {!summary && <p className="skill-tip-muted">{
      listFailed ? 'Couldn’t load the skill list.'
        : indexReady ? 'Not in the skill list. Check the spelling.'
          : 'Loading…'
    }</p>}
    {summary?.description && <p className="skill-tip-desc">{summary.description}</p>}
    {summary && !entry && !entryFailed && <p className="skill-tip-muted">Loading effects…</p>}
    {effects.map((effect, index) => {
      const pre = flatten(effect.preconditions)
      const conditions = flatten(effect.conditions)
      return <div className="skill-tip-effect" key={index}>
        {effect.description ? <p>{String(effect.description)}</p> : null}
        {pre.length > 0 && <p className="skill-tip-muted">Before: {pre.join(' · ')}</p>}
        {conditions.length > 0 && <p className="skill-tip-muted">{conditions.join(' · ')}</p>}
      </div>
    })}
    {requirements.length > 0 && <div className="skill-tip-effect">
      <p className="skill-tip-label">To evolve</p>
      <p className="skill-tip-muted">{requirements.join(' · ')}</p>
    </div>}
    {horse && <p className="skill-tip-muted skill-tip-foot">{horse}</p>}
  </div>
}

/** A labeled skill-name input with name suggestions and the tooltip trigger beside it. */
export function SkillField({ label, value, disabled, onChange, className }: {
  label: string
  value: string
  disabled?: boolean
  onChange: (value: string) => void
  className?: string
}) {
  const names = useSkillNames()
  const listId = useId()
  return <label className={className ? `admin-field ${className}` : 'admin-field'}>{label}
    <span className="skill-input">
      <SkillTip name={value} />
      <input list={listId} value={value} disabled={disabled} autoComplete="off" onChange={(event) => onChange(event.target.value)} />
    </span>
    <datalist id={listId}>
      {names.map((name) => <option key={name} value={name} />)}
    </datalist>
  </label>
}
