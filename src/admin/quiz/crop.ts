// Geometry for the quiz picture cropper. Boxes are in the source picture's own pixels.

export type CropSize = 'medium' | 'hard' | 'expert' | 'free'

/** Square sizes the crops are saved at, the same as the old TazunaTools cropper. Free keeps the box's own size. */
export const CROP_SIZES: Record<CropSize, { label: string; px: number }> = {
  medium: { label: 'Medium', px: 192 },
  hard: { label: 'Hard', px: 128 },
  expert: { label: 'Expert', px: 64 },
  free: { label: 'Free', px: 0 },
}

/** Free crops bigger than this are scaled down when saved. */
export const MAX_FREE_PX = 1024
export const MIN_BOX = 16

export type Box = { id: string; x: number; y: number; w: number; h: number; size: CropSize; difficulty: string }
export type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'
export type Rect = { x: number; y: number; w: number; h: number }

let boxCounter = 0

/** A new box in the middle of the picture. Square sizes start 1:1 at their saved size (smaller on small pictures). */
export function newBox(size: CropSize, imgW: number, imgH: number, difficulty = ''): Box {
  const side = size === 'free' ? 0 : Math.min(CROP_SIZES[size].px, imgW, imgH)
  const w = size === 'free' ? Math.round(Math.min(imgW * 0.4, 400)) : side
  const h = size === 'free' ? Math.round(Math.min(imgH * 0.4, 400)) : side
  return { id: `c${++boxCounter}`, x: Math.round((imgW - w) / 2), y: Math.round((imgH - h) / 2), w, h, size, difficulty }
}

/** Keep a box inside the picture and at least MIN_BOX big. */
export function clampBox<T extends Rect>(box: T, imgW: number, imgH: number): T {
  const w = Math.max(Math.min(MIN_BOX, imgW), Math.min(box.w, imgW))
  const h = Math.max(Math.min(MIN_BOX, imgH), Math.min(box.h, imgH))
  return { ...box, w, h, x: Math.min(Math.max(0, box.x), imgW - w), y: Math.min(Math.max(0, box.y), imgH - h) }
}

/** Move a box by (dx, dy) from where it started, without leaving the picture. */
export function moveBox<T extends Rect>(start: T, dx: number, dy: number, imgW: number, imgH: number): T {
  return clampBox({ ...start, x: start.x + dx, y: start.y + dy }, imgW, imgH)
}

/**
 * Drag one edge or corner to (px, py). Square boxes stay square, anchored on the opposite side,
 * and never grow past the picture.
 */
export function resizeBox<T extends Rect>(start: T, handle: Handle, px: number, py: number, square: boolean, imgW: number, imgH: number): T {
  const right = start.x + start.w
  const bottom = start.y + start.h
  let x = start.x
  let y = start.y
  let w = start.w
  let h = start.h
  if (handle.includes('e')) w = Math.min(px, imgW) - start.x
  if (handle.includes('s')) h = Math.min(py, imgH) - start.y
  if (handle.includes('w')) { x = Math.max(0, px); w = right - x }
  if (handle.includes('n')) { y = Math.max(0, py); h = bottom - y }
  if (square) {
    let side = handle === 'e' || handle === 'w' ? w : handle === 'n' || handle === 's' ? h : Math.max(w, h)
    // Room the square has on each side of its anchor.
    const roomX = handle.includes('w') ? right : imgW - start.x
    const roomY = handle.includes('n') ? bottom : imgH - start.y
    const roomSide = handle === 'e' || handle === 'w' ? Math.min(roomX, imgH) : handle === 'n' || handle === 's' ? Math.min(roomY, imgW) : Math.min(roomX, roomY)
    side = Math.max(Math.min(MIN_BOX, roomSide), Math.min(side, roomSide))
    w = side
    h = side
    x = handle.includes('w') ? right - side : start.x
    y = handle.includes('n') ? bottom - side : start.y
    // Edge drags grow both ways along the other axis; keep the box inside.
    if (handle === 'e' || handle === 'w') y = Math.min(Math.max(0, start.y + (start.h - side) / 2), imgH - side)
    if (handle === 'n' || handle === 's') x = Math.min(Math.max(0, start.x + (start.w - side) / 2), imgW - side)
  } else {
    if (w < MIN_BOX) { if (handle.includes('w')) x = right - MIN_BOX; w = MIN_BOX }
    if (h < MIN_BOX) { if (handle.includes('n')) y = bottom - MIN_BOX; h = MIN_BOX }
  }
  return clampBox({ ...start, x, y, w, h }, imgW, imgH)
}

/** Which edge or corner of a box is under a point, within `pad` (all in the same units). */
export function handleAt(box: Rect, px: number, py: number, pad: number): Handle | null {
  const near = (a: number, b: number) => Math.abs(a - b) <= pad
  const inX = px >= box.x - pad && px <= box.x + box.w + pad
  const inY = py >= box.y - pad && py <= box.y + box.h + pad
  const left = near(px, box.x) && inY
  const right = near(px, box.x + box.w) && inY
  const top = near(py, box.y) && inX
  const bottom = near(py, box.y + box.h) && inX
  if (top && left) return 'nw'
  if (top && right) return 'ne'
  if (bottom && left) return 'sw'
  if (bottom && right) return 'se'
  if (top) return 'n'
  if (bottom) return 's'
  if (left) return 'w'
  if (right) return 'e'
  return null
}

export function boxAt<T extends Rect>(boxes: T[], px: number, py: number): T | null {
  for (let i = boxes.length - 1; i >= 0; i--) {
    const b = boxes[i]
    if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) return b
  }
  return null
}

export function cursorFor(handle: Handle | null, overBox: boolean): string {
  if (handle === 'n' || handle === 's') return 'ns-resize'
  if (handle === 'e' || handle === 'w') return 'ew-resize'
  if (handle === 'ne' || handle === 'sw') return 'nesw-resize'
  if (handle === 'nw' || handle === 'se') return 'nwse-resize'
  return overBox ? 'grab' : 'crosshair'
}

/** Pixel size a crop is saved at. */
export function outputSize(box: Box): { w: number; h: number } {
  if (box.size !== 'free') return { w: CROP_SIZES[box.size].px, h: CROP_SIZES[box.size].px }
  const w = Math.max(1, Math.round(box.w))
  const h = Math.max(1, Math.round(box.h))
  const shrink = Math.min(1, MAX_FREE_PX / Math.max(w, h))
  return { w: Math.max(1, Math.round(w * shrink)), h: Math.max(1, Math.round(h * shrink)) }
}

/** A short file name for a crop: "special-week-hard-2". */
export function cropFileName(answer: string, box: Box, n: number): string {
  const base = answer.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'crop'
  return `${base}-${box.size}-${n}.png`
}
