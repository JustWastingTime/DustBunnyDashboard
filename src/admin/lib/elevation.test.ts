import { describe, expect, it } from 'vitest'
import { slopeProfile } from './elevation'

describe('slope profile', () => {
  it('climbs on uphills and drops on downhills', () => {
    const pieces = slopeProfile([
      { start: 0, end: 100, type: 'flat' },
      { start: 100, end: 300, type: 'uphill', change: 2 },
      { start: 300, end: 400, type: 'downhill', change: -2 },
    ])
    expect(pieces.map((p) => p.type)).toEqual(['flat', 'uphill', 'downhill'])
    expect(pieces[0].y1).toBe(pieces[0].y2)
    expect(pieces[1].y2).toBeLessThan(pieces[1].y1) // higher = closer to the top
    expect(pieces[2].y2).toBeGreaterThan(pieces[2].y1)
    expect(pieces[1].y1).toBe(pieces[0].y2) // continuous
  })

  it('uses the course scale when there is one, and stays inside the row', () => {
    const pieces = slopeProfile([{ start: 0, end: 1000, type: 'uphill', change: 10 }], 1)
    for (const p of pieces) for (const y of [p.y1, p.y2]) expect(y).toBeGreaterThanOrEqual(0.02)
    expect(slopeProfile([])).toEqual([])
  })
})
