import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { adminApi } from '../api'
import {
  buildEntries,
  DEFAULT_CUSTOM,
  emptyCatalog,
  indexAtPointer,
  oddsLabel,
  parseEntryText,
  pickIndex,
  POOLS,
  poolSpec,
  randomUnit,
  rotationFor,
  seasonOf,
  sliceLayout,
  type PoolId,
  type Selection,
  type WheelCatalog,
  type WheelEntry,
} from '../lib/wheel'

const STORE = {
  pool: 'tazuna-wheel-pool',
  muted: 'tazuna-wheel-muted',
  custom: 'tazuna-wheel-custom',
}
const NEEDS_DATA = new Set<PoolId>(['umas', 'racecourses', 'tracks', 'races', 'supporters', 'skills', 'epithets'])
const SPIN_MS = 4600
const SPIN_MS_REDUCED = 900
const LABEL_LIMIT = 72

const FILLS = ['#1d3350', '#1f3b33', '#3b3320', '#33264a', '#402430', '#1d3a44']
const SEASON_FILLS: Record<string, [string, string, string]> = {
  spring: ['#2a4634', '#335640', '#b8f0c8'],
  summer: ['#4a3c18', '#5a491d', '#ffe08a'],
  fall: ['#4a2c18', '#5a361d', '#ffb061'],
  winter: ['#1c3348', '#244159', '#9ec9ff'],
}

function readStore(key: string) {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStore(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    /* private mode */
  }
}

function savedCustom() {
  try {
    const list = JSON.parse(readStore(STORE.custom) || 'null')
    return Array.isArray(list) && list.every((item) => typeof item === 'string') ? list as string[] : DEFAULT_CUSTOM
  } catch {
    return DEFAULT_CUSTOM
  }
}

function reducedMotion() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Small WebAudio ticks and a win chime, ported from TazunaTools. */
function useWheelSound() {
  const ctxRef = useRef<AudioContext | null>(null)
  const [muted, setMuted] = useState(() => readStore(STORE.muted) === '1')
  const mutedRef = useRef(muted)
  mutedRef.current = muted
  const audio = useCallback(() => {
    if (mutedRef.current) return null
    if (!ctxRef.current) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctx) return null
      ctxRef.current = new Ctx()
    }
    if (ctxRef.current.state === 'suspended') void ctxRef.current.resume()
    return ctxRef.current
  }, [])
  const tone = useCallback((ctx: AudioContext, freq: number, start: number, duration: number, type: OscillatorType, gain: number) => {
    const osc = ctx.createOscillator()
    const amp = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, start)
    amp.gain.setValueAtTime(0.0001, start)
    amp.gain.exponentialRampToValueAtTime(gain, start + 0.01)
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    osc.connect(amp)
    amp.connect(ctx.destination)
    osc.start(start)
    osc.stop(start + duration + 0.02)
  }, [])
  const tick = useCallback((intensity: number) => {
    const ctx = audio()
    if (!ctx) return
    const t = ctx.currentTime
    tone(ctx, 180 + intensity * 40, t, 0.045, 'triangle', 0.045 * intensity)
    tone(ctx, 520 + intensity * 80, t, 0.03, 'square', 0.025 * intensity)
  }, [audio, tone])
  const win = useCallback(() => {
    const ctx = audio()
    if (!ctx) return
    const t = ctx.currentTime
    ;[523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      tone(ctx, freq, t + i * 0.09, 0.22, 'triangle', 0.09)
      tone(ctx, freq * 2, t + i * 0.09, 0.16, 'sine', 0.035)
    })
    tone(ctx, 1318.5, t + 0.38, 0.35, 'sine', 0.05)
  }, [audio, tone])
  const toggle = () => {
    setMuted((value) => {
      writeStore(STORE.muted, value ? '0' : '1')
      return !value
    })
  }
  return { muted, toggle, tick, win, unlock: audio }
}

function fitLabel(ctx: CanvasRenderingContext2D, label: string, width: number) {
  if (ctx.measureText(label).width <= width) return label
  let text = label
  while (text.length > 1 && ctx.measureText(`${text}…`).width > width) text = text.slice(0, -1)
  return `${text.trimEnd()}…`
}

function drawWheel(canvas: HTMLCanvasElement, entries: WheelEntry[], winner: number) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const css = canvas.clientWidth || 480
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  if (canvas.width !== Math.round(css * dpr)) {
    canvas.width = Math.round(css * dpr)
    canvas.height = Math.round(css * dpr)
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  const center = css / 2
  const radius = center - 8
  const hub = Math.max(26, css * 0.075)
  ctx.clearRect(0, 0, css, css)

  if (!entries.length) {
    ctx.fillStyle = '#121a28'
    ctx.beginPath()
    ctx.arc(center, center, radius, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#8ea0b5'
    ctx.font = '600 15px "Segoe UI", ui-sans-serif, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('Add some entries', center, center - hub - 16)
    return
  }

  const slices = sliceLayout(entries)
  const showLabels = slices.length <= LABEL_LIMIT
  const fontSize = slices.length > 40 ? 10 : slices.length > 24 ? 12 : slices.length > 12 ? 14 : 16
  const toRad = Math.PI / 180
  slices.forEach((slice, i) => {
    const entry = entries[i]
    const season = entry.group ? SEASON_FILLS[entry.group] : undefined
    const fill = season ? season[i % 2] : FILLS[i % FILLS.length]
    const isWinner = i === winner
    ctx.beginPath()
    ctx.moveTo(center, center)
    ctx.arc(center, center, radius, slice.start * toRad, (slice.start + slice.arc) * toRad)
    ctx.closePath()
    ctx.fillStyle = isWinner ? '#2fbf72' : fill
    ctx.fill()
    if (slices.length <= 180) {
      ctx.strokeStyle = '#0c1016'
      ctx.lineWidth = slices.length > 60 ? 1 : 2
      ctx.stroke()
    }
    if (!showLabels) return
    ctx.save()
    ctx.translate(center, center)
    ctx.rotate((slice.start + slice.arc / 2) * toRad)
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    ctx.font = `${isWinner ? 700 : 600} ${fontSize}px "Segoe UI", ui-sans-serif, sans-serif`
    ctx.fillStyle = isWinner ? '#062117' : season ? season[2] : '#e7eef8'
    // Course names drop the turn direction on the wheel so the course and length fit.
    const short = entry.label.replace(/\s*\((?:counter)?clockwise\)/i, '')
    ctx.fillText(fitLabel(ctx, short, radius - hub - 26), radius - 16, 0)
    ctx.restore()
  })

  ctx.lineWidth = 6
  ctx.strokeStyle = '#2c3b50'
  ctx.beginPath()
  ctx.arc(center, center, radius, 0, Math.PI * 2)
  ctx.stroke()

  ctx.fillStyle = '#0c1016'
  ctx.beginPath()
  ctx.arc(center, center, hub, 0, Math.PI * 2)
  ctx.fill()
  ctx.lineWidth = 3
  ctx.strokeStyle = '#5ee0a0'
  ctx.stroke()
  if (!showLabels) {
    ctx.fillStyle = '#8ea0b5'
    ctx.font = '600 12px "Segoe UI", ui-sans-serif, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(entries.length), center, center)
  }
}

/** Current rotation of the spinning element, in degrees, read from its live transform. */
function liveRotation(el: HTMLElement) {
  const value = getComputedStyle(el).transform
  if (!value || value === 'none') return 0
  const match = value.match(/matrix\(([^)]+)\)/)
  if (!match) return 0
  const [a, b] = match[1].split(',').map(Number)
  return (Math.atan2(b, a) * 180) / Math.PI
}

type Result = { label: string; pool: string }

export function WheelTool() {
  const [catalog, setCatalog] = useState<WheelCatalog>(emptyCatalog)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [poolId, setPoolId] = useState<PoolId>(() => poolSpec(readStore(STORE.pool) || 'umas').id)
  const pool = poolSpec(poolId)
  const [selection, setSelection] = useState<Selection>(() => ({ ...(pool.defaults || {}) }))
  const [options, setOptions] = useState<Record<string, boolean>>({})
  const [custom, setCustom] = useState<string[]>(savedCustom)
  const [entries, setEntries] = useState<WheelEntry[]>([])
  const [elimination, setElimination] = useState(false)
  const [eliminated, setEliminated] = useState<WheelEntry[]>([])
  const [winner, setWinner] = useState(-1)
  const [spinning, setSpinning] = useState(false)
  const [rotation, setRotation] = useState(0)
  const [spinMs, setSpinMs] = useState(SPIN_MS)
  const [history, setHistory] = useState<Result[]>([])
  const [total, setTotal] = useState(0)
  const [draft, setDraft] = useState('')
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const spinnerRef = useRef<HTMLDivElement | null>(null)
  const sound = useWheelSound()

  useEffect(() => {
    adminApi.wheel()
      .then(setCatalog)
      .catch((reason) => setError(`Could not load the bot's data (${reason instanceof Error ? reason.message : String(reason)}). Track conditions, running styles, distances and custom lists still work.`))
      .finally(() => setLoading(false))
  }, [])

  const poolEntries = useMemo(() => buildEntries(poolId, catalog, selection, options, custom), [poolId, catalog, selection, options, custom])

  // Reload the wheel whenever the pool or its filters change.
  useEffect(() => {
    setEntries(poolEntries)
    setEliminated([])
    setWinner(-1)
  }, [poolEntries])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    drawWheel(canvas, entries, winner)
    const onResize = () => drawWheel(canvas, entries, winner)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [entries, winner])

  const commitEntries = (next: WheelEntry[]) => {
    setEntries(next)
    setWinner(-1)
    if (poolId === 'custom') {
      const list = next.map((entry) => entry.label)
      writeStore(STORE.custom, JSON.stringify(list))
    }
  }

  const choosePool = (id: PoolId) => {
    writeStore(STORE.pool, id)
    setPoolId(id)
    setSelection({ ...(poolSpec(id).defaults || {}) })
    setOptions({})
    if (id === 'custom') setCustom(savedCustom())
  }

  const toggleFilter = (key: string, value: string) => {
    setSelection((current) => {
      const ticked = current[key] || []
      return { ...current, [key]: ticked.includes(value) ? ticked.filter((item) => item !== value) : [...ticked, value] }
    })
  }

  const addEntries = (text: string) => {
    const labels = parseEntryText(text)
    if (!labels.length) return false
    commitEntries([...entries, ...labels.map((label) => ({ label, group: poolId === 'conditions' ? seasonOf(label) : undefined }))])
    return true
  }

  const spin = () => {
    if (spinning) return
    sound.unlock()
    let wheel = entries
    // Elimination: the last winner leaves the wheel when the next spin starts.
    if (elimination && winner >= 0 && wheel.length > 1) {
      const out = wheel[winner]
      setEliminated((list) => [...list, out])
      wheel = wheel.filter((_, i) => i !== winner)
      setEntries(wheel)
    }
    if (!wheel.length) return
    setWinner(-1)
    const index = pickIndex(wheel, randomUnit)
    const reduced = reducedMotion()
    const ms = reduced ? SPIN_MS_REDUCED : SPIN_MS
    const next = wheel.length === 1 ? rotation + 360 : rotationFor(wheel, index, rotation, reduced ? 1 : 6 + Math.floor(randomUnit() * 3), randomUnit)
    setSpinMs(ms)
    setSpinning(true)
    // Start the turn on the next frame so the new transition applies.
    requestAnimationFrame(() => setRotation(next))

    const started = performance.now()
    let lastSlice = indexAtPointer(wheel, rotation)
    let lastTick = 0
    const follow = () => {
      const el = spinnerRef.current
      const elapsed = performance.now() - started
      if (!el || elapsed >= ms) return
      const slice = indexAtPointer(wheel, liveRotation(el))
      const now = performance.now()
      if (slice !== lastSlice && now - lastTick > 38) {
        sound.tick(Math.max(0.35, 1 - (elapsed / ms) * 0.6))
        lastTick = now
      }
      lastSlice = slice
      requestAnimationFrame(follow)
    }
    if (!reduced) requestAnimationFrame(follow)

    window.setTimeout(() => {
      setSpinning(false)
      setWinner(index)
      setTotal((count) => count + 1)
      setHistory((list) => [{ label: wheel[index].label, pool: poolSpec(poolId).label }, ...list].slice(0, 10))
      sound.win()
    }, ms + 60)
  }

  const putBack = (index: number) => {
    const entry = eliminated[index]
    setEliminated((list) => list.filter((_, i) => i !== index))
    commitEntries([...entries, entry])
  }

  const result = winner >= 0 && !spinning ? entries[winner] : null
  const needsData = NEEDS_DATA.has(poolId)

  return <section className="admin-grid wheel-page">
    <div className="wheel-head">
      <div>
        <h1>Wheelspin</h1>
        <p className="muted">Spin for a random pick from the bot's data, or from your own list.</p>
      </div>
      <button type="button" className="wheel-sound" aria-pressed={!sound.muted} onClick={sound.toggle}>
        <SoundIcon muted={sound.muted} />{sound.muted ? 'Sound off' : 'Sound on'}
      </button>
    </div>
    {error && <p className="notice error">{error}</p>}

    <div className="wheel-layout">
      <div className="wheel-stage">
        <div className="wheel-frame">
          <svg className="wheel-pointer" viewBox="0 0 32 28" aria-hidden="true"><path d="M2 2h28L16 26z" /></svg>
          <div
            ref={spinnerRef}
            className="wheel-spinner"
            style={{ transform: `rotate(${rotation}deg)`, transitionDuration: spinning ? `${spinMs}ms` : '0ms' }}
          >
            <canvas ref={canvasRef} className="wheel-canvas" role="img" aria-label={`Wheel with ${entries.length} entries`} />
          </div>
        </div>
        <button type="button" className="primary wheel-spin" onClick={spin} disabled={spinning || !entries.length || (loading && needsData)}>
          {spinning ? 'Spinning…' : 'Spin the wheel'}
        </button>
        <div className="wheel-result" aria-live="polite">
          {result
            ? <><span className="effect-label">Result</span><strong>{result.label}</strong>{elimination && entries.length > 1 && <small>Leaves the wheel on the next spin.</small>}</>
            : <span className="muted">{spinning ? '…' : loading && needsData ? 'Loading the bot data…' : 'No spin yet.'}</span>}
        </div>
        <dl className="wheel-stats">
          <div><dt>Entries</dt><dd>{entries.length}</dd></div>
          <div><dt>Chance each</dt><dd>{oddsLabel(entries)}</dd></div>
          <div><dt>Spins</dt><dd>{total}</dd></div>
        </dl>
        {history.length > 0 && <div className="wheel-history">
          <span className="effect-label">Recent results</span>
          <ol>{history.map((item, i) => <li key={`${i}-${item.label}`}><span>{item.label}</span><small>{item.pool}</small></li>)}</ol>
        </div>}
      </div>

      <div className="admin-section wheel-panel">
        <label className="admin-field">Wheel
          <select value={poolId} onChange={(event) => choosePool(event.target.value as PoolId)} disabled={spinning}>
            {POOLS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <p className="muted wheel-hint">{pool.hint}</p>
        {pool.filters.map((group) => <div key={group.key} className="wheel-filter">
          <span className="effect-label">{group.label}</span>
          <div className="filter-chips">
            {group.options.map(([value, label]) => {
              const on = (selection[group.key] || []).includes(value)
              return <button key={value} type="button" className={`chip${on ? ' on' : ''}`} aria-pressed={on} disabled={spinning} onClick={() => toggleFilter(group.key, value)}>{label}</button>
            })}
          </div>
        </div>)}
        {(pool.options || []).map((option) => <label key={option.key} className="check-line">
          <input type="checkbox" checked={Boolean(options[option.key])} disabled={spinning} onChange={(event) => setOptions((current) => ({ ...current, [option.key]: event.target.checked }))} />
          {option.label}
        </label>)}
        <label className="check-line">
          <input type="checkbox" checked={elimination} onChange={(event) => { setElimination(event.target.checked); if (!event.target.checked) setEliminated([]) }} />
          Elimination mode (each winner leaves the wheel)
        </label>
        {elimination && <div className="wheel-out">
          <span className="effect-label">Out</span>
          {eliminated.length
            ? <div className="filter-chips">{eliminated.map((entry, i) => <button key={`${i}-${entry.label}`} type="button" className="chip" title="Put back on the wheel" onClick={() => putBack(i)}>{entry.label} <span aria-hidden="true">↩</span></button>)}</div>
            : <span className="muted">Nobody yet.</span>}
        </div>}

        <div className="wheel-entries-head">
          <span className="effect-label">On the wheel</span>
          <span className="chip-count">{entries.length}</span>
        </div>
        <ul className="wheel-entries">
          {entries.map((entry, i) => <li key={`${i}-${entry.label}`} className={i === winner ? 'won' : ''}>
            <span className="wheel-swatch" style={{ background: entry.group ? SEASON_FILLS[entry.group]?.[2] : FILLS[i % FILLS.length] }} />
            <input
              defaultValue={entry.label}
              aria-label={`Entry ${i + 1}`}
              disabled={spinning}
              onBlur={(event) => {
                const label = event.target.value.trim()
                if (!label) { event.target.value = entry.label; return }
                if (label !== entry.label) commitEntries(entries.map((item, j) => (j === i ? { ...item, label } : item)))
              }}
              onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }}
            />
            <button type="button" className="icon-button" aria-label={`Remove ${entry.label}`} disabled={spinning} onClick={() => commitEntries(entries.filter((_, j) => j !== i))}>×</button>
          </li>)}
          {!entries.length && <li className="muted wheel-empty">{loading && needsData ? 'Loading…' : 'Nothing matches these filters.'}</li>}
        </ul>
        <form className="wheel-add" onSubmit={(event) => { event.preventDefault(); if (addEntries(draft)) setDraft('') }}>
          <input
            value={draft}
            placeholder="Add an entry, or paste a list"
            aria-label="Add entries"
            disabled={spinning}
            onChange={(event) => setDraft(event.target.value)}
            onPaste={(event) => {
              const text = event.clipboardData.getData('text')
              if (parseEntryText(text).length > 1) {
                event.preventDefault()
                addEntries(text)
              }
            }}
          />
          <button type="submit" disabled={spinning || !draft.trim()}>Add</button>
        </form>
        <div className="wheel-actions">
          <button type="button" disabled={spinning} onClick={() => { setEntries(poolEntries); setEliminated([]); setWinner(-1); if (poolId === 'custom') writeStore(STORE.custom, JSON.stringify(poolEntries.map((entry) => entry.label))) }}>Reset list</button>
          <button type="button" className="danger-button" disabled={spinning || !entries.length} onClick={() => commitEntries([])}>Clear all</button>
        </div>
      </div>
    </div>
  </section>
}

function SoundIcon({ muted }: { muted: boolean }) {
  return <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
    <path d="M4 9h4l5-4v14l-5-4H4z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    {muted
      ? <path d="M17 9l4 6M21 9l-4 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      : <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />}
  </svg>
}
