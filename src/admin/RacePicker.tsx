import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { displayGrade, searchRaces, type RaceOption } from './lib/raceSearch'

function GradeBadge({ grade }: { grade: string }) {
  const label = displayGrade(grade)
  if (!label) return null
  return <span className={`race-grade grade-${label.toLowerCase()}`}>{label}</span>
}

// Type-to-search race field. It stores the race id but shows the race name,
// with the grade and calendar slot beside it so same-name races in different
// years stay apart.
export function RacePicker({ value, races, taken, autoFocus = false, onChange }: {
  value: string
  races: RaceOption[]
  taken: Set<string>
  autoFocus?: boolean
  onChange: (id: string) => void
}) {
  const listId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const selected = races.find((race) => race.id === value) || null
  const shownText = selected ? selected.name : value
  const [query, setQuery] = useState(shownText)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  useEffect(() => {
    if (!open) setQuery(shownText)
  }, [shownText, open])

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus()
  }, [autoFocus])

  useEffect(() => {
    if (!open) return
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close()
    }
    document.addEventListener('mousedown', onPointer)
    return () => document.removeEventListener('mousedown', onPointer)
  })

  // While the box still shows the picked race, list everything so the user can browse.
  const editing = open && query !== shownText
  const searchText = editing ? query : ''
  const results = useMemo(() => searchRaces(races, searchText), [races, searchText])

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  // Races already on this list can't be picked twice, so keyboard moves skip them.
  const pickable = (race: RaceOption | undefined) => Boolean(race) && (race!.id === value || !taken.has(race!.id))
  function step(from: number, delta: number) {
    for (let index = from + delta; index >= 0 && index < results.length; index += delta) {
      if (pickable(results[index])) return index
    }
    return from
  }

  function close() {
    setOpen(false)
    setQuery(shownText)
  }

  function pick(race: RaceOption) {
    if (!pickable(race)) return
    onChange(race.id)
    setQuery(race.name)
    setOpen(false)
  }

  function openList() {
    const index = selected ? results.findIndex((race) => race.id === selected.id) : step(-1, 1)
    setActive(Math.max(0, index))
    setOpen(true)
  }

  const unknown = Boolean(value) && !selected && races.length > 0

  return <div className={`race-picker${open ? ' open' : ''}${unknown ? ' unknown' : ''}`} ref={rootRef}>
    <div className="race-picker-field">
      {selected && !editing ? <GradeBadge grade={selected.grade} /> : null}
      <input
        ref={inputRef}
        value={query}
        placeholder="Type a race name…"
        role="combobox"
        aria-autocomplete="list"
        aria-controls={listId}
        aria-expanded={open}
        aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
        title={unknown ? `"${value}" is not in the race list` : selected ? `${displayGrade(selected.grade)} · ${selected.name} · ${selected.date}` : undefined}
        onFocus={(event) => { event.currentTarget.select(); openList() }}
        onClick={() => { if (!open) openList() }}
        onChange={(event) => {
          setQuery(event.target.value)
          const next = searchRaces(races, event.target.value)
          setActive(Math.max(0, next.findIndex((race) => race.id === value || !taken.has(race.id))))
          setOpen(true)
        }}
        onBlur={(event) => {
          if (!rootRef.current?.contains(event.relatedTarget as Node | null)) close()
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            if (!open) return openList()
            setActive((current) => step(current, event.key === 'ArrowDown' ? 1 : -1))
          } else if (event.key === 'Enter') {
            if (open && pickable(results[active])) {
              event.preventDefault()
              pick(results[active])
            }
          } else if (event.key === 'Escape') {
            if (open) {
              event.preventDefault()
              close()
            }
          }
        }}
      />
      {selected && !editing ? <span className="race-picker-date">{selected.date}</span> : null}
      {unknown && !editing ? <span className="race-picker-warning">Not in race list</span> : null}
    </div>
    {open ? (
      <ul className="race-picker-list" id={listId} role="listbox" ref={listRef}>
        {results.length === 0 ? (
          <li className="race-picker-empty">No races match “{query.trim()}”</li>
        ) : results.map((race, index) => (
          <li
            key={race.id}
            id={`${listId}-${index}`}
            data-index={index}
            role="option"
            aria-selected={race.id === value}
            aria-disabled={!pickable(race)}
            className={[
              index === active ? 'active' : '',
              race.id === value ? 'current' : '',
              pickable(race) ? '' : 'taken',
            ].filter(Boolean).join(' ')}
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => { if (pickable(race)) setActive(index) }}
            onClick={() => pick(race)}
          >
            <GradeBadge grade={race.grade} />
            <span className="race-picker-name">{race.name}</span>
            <small>{pickable(race) ? race.date : 'Already added'}</small>
          </li>
        ))}
      </ul>
    ) : null}
  </div>
}
