import { describe, expect, it } from 'vitest'
import { clampBox, cropFileName, handleAt, moveBox, newBox, outputSize, resizeBox } from './crop'

describe('quiz cropper geometry', () => {
  it('starts square boxes 1:1 at their saved size, centred, and smaller on small pictures', () => {
    const box = newBox('hard', 1000, 800)
    expect(box).toMatchObject({ w: 128, h: 128, x: 436, y: 336 })
    expect(newBox('medium', 150, 100)).toMatchObject({ w: 100, h: 100, x: 25, y: 0 })
  })

  it('keeps boxes inside the picture', () => {
    expect(clampBox({ x: -20, y: 900, w: 50, h: 50 }, 500, 600)).toEqual({ x: 0, y: 550, w: 50, h: 50 })
    expect(moveBox({ x: 10, y: 10, w: 100, h: 100 }, 1000, -50, 300, 300)).toEqual({ x: 200, y: 0, w: 100, h: 100 })
  })

  it('resizes square boxes from a corner, anchored on the other corner', () => {
    const start = { x: 100, y: 100, w: 100, h: 100 }
    expect(resizeBox(start, 'se', 260, 230, true, 1000, 1000)).toEqual({ x: 100, y: 100, w: 160, h: 160 })
    expect(resizeBox(start, 'nw', 50, 80, true, 1000, 1000)).toEqual({ x: 50, y: 50, w: 150, h: 150 })
  })

  it('never grows a square past the edge of the picture', () => {
    const grown = resizeBox({ x: 300, y: 300, w: 100, h: 100 }, 'se', 900, 900, true, 500, 450)
    expect(grown).toEqual({ x: 300, y: 300, w: 150, h: 150 })
  })

  it('resizes free boxes on one edge only', () => {
    expect(resizeBox({ x: 10, y: 10, w: 100, h: 50 }, 'e', 300, 999, false, 400, 400)).toEqual({ x: 10, y: 10, w: 290, h: 50 })
    expect(resizeBox({ x: 10, y: 10, w: 100, h: 50 }, 'n', 0, 55, false, 400, 400)).toEqual({ x: 10, y: 44, w: 100, h: 16 })
  })

  it('finds edges and corners near a point', () => {
    const box = { x: 100, y: 100, w: 100, h: 100 }
    expect(handleAt(box, 102, 98, 6)).toBe('nw')
    expect(handleAt(box, 150, 203, 6)).toBe('s')
    expect(handleAt(box, 150, 150, 6)).toBeNull()
  })

  it('saves square crops at their preset size and free crops at most 1024 px', () => {
    expect(outputSize({ ...newBox('expert', 500, 500), w: 300, h: 300 })).toEqual({ w: 64, h: 64 })
    expect(outputSize({ ...newBox('free', 3000, 3000), w: 2048, h: 1024 })).toEqual({ w: 1024, h: 512 })
  })

  it('names files after the answer', () => {
    expect(cropFileName('Special Week', newBox('hard', 500, 500), 2)).toBe('special-week-hard-2.png')
    expect(cropFileName('', newBox('free', 500, 500), 1)).toBe('crop-free-1.png')
  })
})
