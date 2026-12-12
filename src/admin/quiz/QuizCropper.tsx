import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { AdminError } from '../api'
import { errorText, uploadPicture } from './api'
import {
  CROP_SIZES, boxAt, cropFileName, cursorFor, handleAt, moveBox, newBox, outputSize, resizeBox,
  type Box, type CropSize, type Handle,
} from './crop'
import { DIFFICULTIES, DIFFICULTY_LABEL, uid, type EditEntry } from './model'
import { TagInput } from './TagInput'

type Props = {
  /** The question's own difficulty, shown as what "Inherit" means. */
  questionDifficulty: string
  onAdd: (entries: EditEntry[]) => void
  onClose: () => void
}

type Source = { img: HTMLImageElement; name: string; w: number; h: number; gif: boolean; url: string }
type Drag = { id: string; mode: 'move' | 'resize'; handle: Handle | null; start: Box; px: number; py: number }

const SIZES = Object.keys(CROP_SIZES) as CropSize[]
const ACCENT = '#5ee0a0'
/** Small pictures are shown bigger, up to this many times their own size. */
const MAX_ZOOM = 3

/** Ask Tazuna's server for a picture from a link (the browser can't read pixels from other sites). */
async function fetchSource(link: string): Promise<Blob> {
  const response = await fetch(`/api/admin/quiz/media/source?url=${encodeURIComponent(link)}`, { credentials: 'include' })
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: string } | null
    throw new AdminError(response.status, body?.error || response.statusText || 'Could not load that picture')
  }
  return response.blob()
}

function nameFromLink(link: string) {
  try {
    return decodeURIComponent(new URL(link).pathname.split('/').pop() || '') || 'linked picture'
  } catch {
    return 'linked picture'
  }
}

function cropBlob(img: HTMLImageElement, box: Box): Promise<Blob> {
  const out = outputSize(box)
  const canvas = document.createElement('canvas')
  canvas.width = out.w
  canvas.height = out.h
  const ctx = canvas.getContext('2d')
  if (!ctx) return Promise.reject(new Error('This browser cannot crop pictures.'))
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, box.x, box.y, box.w, box.h, 0, 0, out.w, out.h)
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not save the crop as a PNG.'))), 'image/png'))
}

export function QuizCropper({ questionDifficulty, onAdd, onClose }: Props) {
  const [source, setSource] = useState<Source | null>(null)
  const [boxes, setBoxes] = useState<Box[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [size, setSize] = useState<CropSize>('hard')
  const [answer, setAnswer] = useState('')
  const [wrong, setWrong] = useState<string[]>(['$uma'])
  const [link, setLink] = useState('')
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [over, setOver] = useState(false)
  const [stageWidth, setStageWidth] = useState(0)
  const stage = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const answerInput = useRef<HTMLInputElement>(null)
  const drag = useRef<Drag | null>(null)

  const active = boxes.find((b) => b.id === activeId) || null
  const maxHeight = Math.min(typeof window === 'undefined' ? 600 : window.innerHeight * 0.62, 640)
  const scale = source && stageWidth ? Math.min(stageWidth / source.w, maxHeight / source.h, MAX_ZOOM) : 1

  useEffect(() => {
    const el = stage.current
    if (!el) return
    const observer = new ResizeObserver(() => setStageWidth(el.clientWidth))
    observer.observe(el)
    setStageWidth(el.clientWidth)
    return () => observer.disconnect()
  }, [])

  // Free the picture's memory when it is replaced or the cropper closes.
  useEffect(() => () => { if (source) URL.revokeObjectURL(source.url) }, [source])

  const loadBlob = (blob: Blob, name: string) => {
    if (!/^image\//.test(blob.type)) { setError(`${name} is not a picture.`); return }
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => {
      const w = img.naturalWidth
      const h = img.naturalHeight
      const first = newBox(size, w, h)
      setSource({ img, name, w, h, gif: blob.type === 'image/gif', url })
      setBoxes([first])
      setActiveId(first.id)
      setError('')
      setStatus('')
      setLoading(false)
      requestAnimationFrame(() => answerInput.current?.focus())
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      setLoading(false)
      setError(`Couldn’t open ${name}. Try a PNG, JPEG, WebP, or GIF.`)
    }
    img.src = url
  }

  const loadLink = async (value = link.trim()) => {
    if (!value) return
    setLoading(true)
    setError('')
    try {
      loadBlob(await fetchSource(value), nameFromLink(value))
      setLink('')
    } catch (reason) {
      setLoading(false)
      setError(errorText(reason))
    }
  }

  // Paste a picture anywhere on the page while the cropper is open (not into a text box).
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null
      const tag = (target?.tagName || '').toLowerCase()
      if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) return
      const file = Array.from(event.clipboardData?.files || []).find((f) => f.type.startsWith('image/'))
      if (file) { event.preventDefault(); loadBlob(file, file.name || 'pasted picture') }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  })

  // Draw the picture, dimmed outside the boxes, with the boxes on top.
  useEffect(() => {
    const el = canvas.current
    if (!el || !source) return
    const dpr = window.devicePixelRatio || 1
    const cssW = Math.round(source.w * scale)
    const cssH = Math.round(source.h * scale)
    el.style.width = `${cssW}px`
    el.style.height = `${cssH}px`
    el.width = Math.round(cssW * dpr)
    el.height = Math.round(cssH * dpr)
    const ctx = el.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0)
    ctx.imageSmoothingEnabled = scale < 1.5
    ctx.drawImage(source.img, 0, 0)
    ctx.fillStyle = 'rgba(8, 11, 16, 0.55)'
    ctx.fillRect(0, 0, source.w, source.h)
    const px = 1 / scale
    boxes.forEach((b, i) => {
      const on = b.id === activeId
      ctx.drawImage(source.img, b.x, b.y, b.w, b.h, b.x, b.y, b.w, b.h)
      ctx.save()
      ctx.lineWidth = (on ? 2 : 1.5) * px
      ctx.strokeStyle = on ? ACCENT : 'rgba(230, 237, 247, 0.8)'
      ctx.setLineDash(on ? [] : [5 * px, 4 * px])
      ctx.strokeRect(b.x, b.y, b.w, b.h)
      ctx.setLineDash([])
      const label = `${i + 1}`
      ctx.font = `700 ${11 * px}px system-ui, sans-serif`
      const tw = ctx.measureText(label).width + 10 * px
      const ty = b.y >= 18 * px ? b.y - 17 * px : b.y
      ctx.fillStyle = on ? ACCENT : '#e6edf7'
      ctx.fillRect(b.x, ty, tw, 17 * px)
      ctx.fillStyle = '#062117'
      ctx.fillText(label, b.x + 5 * px, ty + 12.5 * px)
      if (on) {
        const s = 9 * px
        for (const [hx, hy] of [[0, 0], [0.5, 0], [1, 0], [0, 0.5], [1, 0.5], [0, 1], [0.5, 1], [1, 1]]) {
          const cx = b.x + b.w * hx
          const cy = b.y + b.h * hy
          ctx.fillStyle = '#0c1016'
          ctx.fillRect(cx - s / 2 - px, cy - s / 2 - px, s + 2 * px, s + 2 * px)
          ctx.fillStyle = ACCENT
          ctx.fillRect(cx - s / 2, cy - s / 2, s, s)
        }
      }
      ctx.restore()
    })
  }, [source, boxes, activeId, scale])

  const pointAt = (event: PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    return { x: (event.clientX - rect.left) / scale, y: (event.clientY - rect.top) / scale }
  }
  const padFor = (event: PointerEvent) => (event.pointerType === 'touch' ? 16 : 8) / scale

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!source) return
    const pt = pointAt(event)
    const pad = padFor(event)
    const onHandle = active ? handleAt(active, pt.x, pt.y, pad) : null
    const target = onHandle ? active : boxAt(boxes, pt.x, pt.y)
    if (!target) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    event.currentTarget.focus({ preventScroll: true })
    const handle = onHandle || handleAt(target, pt.x, pt.y, pad)
    setActiveId(target.id)
    drag.current = { id: target.id, mode: handle ? 'resize' : 'move', handle, start: target, px: pt.x, py: pt.y }
  }

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!source) return
    const pt = pointAt(event)
    const d = drag.current
    if (!d) {
      const handle = active ? handleAt(active, pt.x, pt.y, padFor(event)) : null
      event.currentTarget.style.cursor = cursorFor(handle, Boolean(boxAt(boxes, pt.x, pt.y)))
      return
    }
    const next = d.mode === 'move'
      ? moveBox(d.start, Math.round(pt.x - d.px), Math.round(pt.y - d.py), source.w, source.h)
      : resizeBox(d.start, d.handle as Handle, Math.round(pt.x), Math.round(pt.y), d.start.size !== 'free', source.w, source.h)
    setBoxes((list) => list.map((b) => (b.id === d.id ? next : b)))
    event.currentTarget.style.cursor = d.mode === 'move' ? 'grabbing' : cursorFor(d.handle, true)
  }

  const endDrag = () => { drag.current = null }

  const onKeyDown = (event: KeyboardEvent<HTMLCanvasElement>) => {
    if (!source || !active) return
    const step = event.shiftKey ? 10 : 1
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
    if (moves[event.key]) {
      event.preventDefault()
      const [dx, dy] = moves[event.key]
      setBoxes((list) => list.map((b) => (b.id === active.id ? moveBox(b, dx, dy, source.w, source.h) : b)))
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      removeBox(active.id)
    }
  }

  const addBox = () => {
    if (!source) return
    const box = newBox(size, source.w, source.h, active?.difficulty || '')
    // Step new boxes off the last one so they don't stack exactly.
    const offset = (boxes.length % 5) * Math.round(Math.min(source.w, source.h) * 0.04)
    const placed = moveBox(box, offset, offset, source.w, source.h)
    setBoxes((list) => [...list, placed])
    setActiveId(placed.id)
  }

  const removeBox = (id: string) => {
    const next = boxes.filter((b) => b.id !== id)
    setBoxes(next)
    if (activeId === id) setActiveId(next[next.length - 1]?.id || null)
  }

  const pickSize = (next: CropSize) => {
    setSize(next)
    if (!source || !active || active.size === next) return
    // The selected box takes the new size (1:1, like a new box), around the same centre.
    const cx = active.x + active.w / 2
    const cy = active.y + active.h / 2
    const side = Math.min(CROP_SIZES[next].px, source.w, source.h)
    const w = next === 'free' ? active.w : side
    const h = next === 'free' ? active.h : side
    const reshaped = moveBox({ ...active, size: next, w, h, x: Math.round(cx - w / 2), y: Math.round(cy - h / 2) }, 0, 0, source.w, source.h)
    setBoxes((list) => list.map((b) => (b.id === active.id ? reshaped : b)))
  }

  const setDifficulty = (id: string, difficulty: string) => setBoxes((list) => list.map((b) => (b.id === id ? { ...b, difficulty } : b)))

  const reset = () => {
    setSource(null)
    setBoxes([])
    setActiveId(null)
    setAnswer('')
    setStatus('')
  }

  const addEntries = async () => {
    if (!source || !boxes.length) return
    const correct = answer.trim()
    if (!correct) { setError('Type who is in the picture first.'); answerInput.current?.focus(); return }
    setBusy(true)
    setError('')
    try {
      const rows: EditEntry[] = []
      for (let i = 0; i < boxes.length; i++) {
        const box = boxes[i]
        setStatus(`Uploading crop ${i + 1} of ${boxes.length}…`)
        const blob = await cropBlob(source.img, box)
        const file = new File([blob], cropFileName(correct, box, i + 1), { type: 'image/png' })
        const { url } = await uploadPicture(file)
        rows.push({ uid: uid(), subject: url, correct, wrong: [...wrong], difficulty: box.difficulty, flags: [] })
      }
      onAdd(rows)
      reset()
      setStatus(`Added ${rows.length} entr${rows.length === 1 ? 'y' : 'ies'} for ${correct}. Load the next picture, or Close.`)
    } catch (reason) {
      setError(errorText(reason))
      setStatus('')
    } finally {
      setBusy(false)
    }
  }

  const inherit = DIFFICULTY_LABEL[questionDifficulty as keyof typeof DIFFICULTY_LABEL] || 'question'

  return <div className="quiz-crop" aria-label="Crop a picture">
    <div className="quiz-crop-bar">
      <div className="quiz-crop-load">
        <button type="button" onClick={() => fileInput.current?.click()} disabled={busy}>Choose picture</button>
        <form className="quiz-crop-link" onSubmit={(event) => { event.preventDefault(); void loadLink() }}>
          <input type="url" aria-label="Picture link" placeholder="…or paste a picture link" value={link} onChange={(event) => setLink(event.target.value)} disabled={busy} />
          <button type="submit" disabled={busy || loading || !link.trim()}>{loading ? 'Loading…' : 'Load'}</button>
        </form>
        <input ref={fileInput} type="file" accept="image/*" hidden onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) loadBlob(file, file.name)
        }} />
      </div>
      <div className="quiz-crop-size">
        <span className="quiz-label">Crop size</span>
        <span className="quiz-seg" role="group" aria-label="Crop size">
          {SIZES.map((s) => <button key={s} type="button" className={size === s ? 'on' : ''} aria-pressed={size === s} onClick={() => pickSize(s)}
            title={s === 'free' ? 'Any shape, saved at the size you draw' : `Square, saved at ${CROP_SIZES[s].px}×${CROP_SIZES[s].px} px`}>
            {CROP_SIZES[s].label}{CROP_SIZES[s].px ? <small> {CROP_SIZES[s].px}</small> : null}
          </button>)}
        </span>
        <button type="button" onClick={addBox} disabled={!source || busy}>+ Box</button>
      </div>
    </div>

    <div ref={stage} className={`quiz-crop-stage${over ? ' over' : ''}${source ? '' : ' empty'}`}
      onDragOver={(event) => { event.preventDefault(); setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault()
        setOver(false)
        const file = Array.from(event.dataTransfer.files).find((f) => f.type.startsWith('image/'))
        if (file) { loadBlob(file, file.name); return }
        const dropped = event.dataTransfer.getData('text/uri-list') || event.dataTransfer.getData('text/plain')
        if (/^https?:\/\//i.test(dropped.trim())) void loadLink(dropped.trim())
      }}>
      {source
        ? <canvas ref={canvas} className="quiz-crop-canvas" tabIndex={0} aria-label={`${source.name}. Drag a box to move it, drag its edges to resize. Arrow keys move the selected box.`}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag} onKeyDown={onKeyDown} />
        : <button type="button" className="quiz-crop-drop" onClick={() => fileInput.current?.click()}>
          <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M6 2v14a2 2 0 0 0 2 2h14M18 22V8a2 2 0 0 0-2-2H2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <strong>Drop a picture here, paste one (Ctrl+V), or click to choose</strong>
          <span className="muted">A full stand or a screenshot works. Each box you place becomes one entry.</span>
        </button>}
    </div>
    {source && <p className="muted quiz-help">
      {source.name} · {source.w}×{source.h}
      {source.gif && <> · <b className="quiz-crop-warn">GIF: crops keep only the first frame.</b></>}
      {' '}· Drag a box to move it, its edges to resize. Arrow keys nudge (Shift for 10 px), Delete removes.
    </p>}

    {source && <>
      <div className="quiz-crop-list">
        {boxes.map((b, i) => {
          const out = outputSize(b)
          return <div key={b.id} className={`quiz-crop-item${b.id === activeId ? ' on' : ''}`} onClick={() => setActiveId(b.id)}>
            <CropThumb img={source.img} box={b} />
            <div className="quiz-crop-meta">
              <strong>{i + 1} · {CROP_SIZES[b.size].label}</strong>
              <span className="muted">{b.size !== 'free' && Math.round(b.w) !== out.w ? `${Math.round(b.w)} px area, saved at ${out.w}` : `${out.w}×${out.h} px`}</span>
              <select aria-label={`Difficulty for crop ${i + 1}`} value={b.difficulty} onClick={(event) => event.stopPropagation()} onChange={(event) => setDifficulty(b.id, event.target.value)} className={b.difficulty ? `quiz-diff-text ${b.difficulty}` : 'muted'}>
                <option value="">Inherit ({inherit})</option>
                {DIFFICULTIES.map((d) => <option key={d} value={d}>{DIFFICULTY_LABEL[d]}</option>)}
              </select>
            </div>
            <button type="button" className="icon-button" aria-label={`Remove crop ${i + 1}`} onClick={(event) => { event.stopPropagation(); removeBox(b.id) }}>
              <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            </button>
          </div>
        })}
        {!boxes.length && <p className="muted">No boxes. Press + Box to add one.</p>}
      </div>

      <div className="quiz-row quiz-crop-answers">
        <label className="admin-field grow">
          <span className="quiz-label">Who is it? (correct answer)</span>
          <input ref={answerInput} className="quiz-correct" list="quiz-answer-options" value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder="Special Week"
            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void addEntries() } }} />
        </label>
        <div className="admin-field grow">
          <span className="quiz-label">Wrong answers</span>
          <TagInput label="Wrong answers for the crops" values={wrong} disabled={busy} onChange={setWrong} />
        </div>
      </div>
    </>}

    {error && <p className="notice error" role="alert">{error}</p>}
    {!busy && !source && status && <p className="notice quiz-ok" role="status">{status}</p>}
    <div className="admin-row quiz-crop-actions">
      <button type="button" className="primary" disabled={!source || !boxes.length || busy} onClick={() => void addEntries()}>
        {busy ? status || 'Uploading…' : `Add ${boxes.length} entr${boxes.length === 1 ? 'y' : 'ies'}`}
      </button>
      {source && <button type="button" disabled={busy} onClick={reset}>Start over</button>}
      <button type="button" disabled={busy} onClick={onClose}>Close</button>
      <span className="muted quiz-help">Crops upload to Tazuna’s server as PNGs and are added as new entries below.</span>
    </div>
  </div>
}

/** The crop as it will be saved, scaled into a small square. */
function CropThumb({ img, box }: { img: HTMLImageElement; box: Box }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = ref.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx) return
    const side = 128
    el.width = side
    el.height = side
    ctx.clearRect(0, 0, side, side)
    const out = outputSize(box)
    const fit = Math.min(side / out.w, side / out.h)
    const w = out.w * fit
    const h = out.h * fit
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, box.x, box.y, box.w, box.h, (side - w) / 2, (side - h) / 2, w, h)
  }, [img, box])
  return <canvas ref={ref} className="quiz-crop-thumb" aria-hidden="true" />
}
