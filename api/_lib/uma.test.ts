import { describe, expect, it } from 'vitest'
import { getPeriodElapsedDays } from '../../server/performance.js'
import { dailyTargetFromThreshold, type RankThreshold } from './uma.js'

// December club month starts 2026-12-02 00:00 JST = 2026-12-01T15:00Z.
const START = Date.parse('2026-12-01T15:00:00Z')
const DAY = 24 * 60 * 60 * 1000
const at = (days: number) => START + days * DAY

// An S tier whose minimum club earns a steady 300M fans/day, as uma.moe reports it `days` in.
function thresholdsAt(days: number, lastMonth: number | null = 309_000_000): RankThreshold[] {
  const minFans = 300_000_000 * days
  return [{
    name: 'S',
    current_min_fans: minFans,
    current_fans_per_day: minFans / Math.ceil(days),
    last_month_fans_per_day: lastMonth,
  }]
}

describe('period clock', () => {
  it('counts fractional days from day 2 00:00 JST', () => {
    expect(getPeriodElapsedDays(at(0))).toBe(0)
    expect(getPeriodElapsedDays(at(1.5))).toBe(1.5)
    expect(getPeriodElapsedDays(new Date('2026-12-01T03:00:00Z'))).toBe(29.5)
  })
})

describe('dynamic daily target', () => {
  it('does not halve after the day 2 reset', () => {
    const targets = [0.25, 0.99, 1.01, 1.5, 1.99, 2.01, 5.5].map((d) => dailyTargetFromThreshold('s', thresholdsAt(d), 1, at(d)))
    for (const target of targets) {
      expect(target).toBeGreaterThan(9_900_000)
      expect(target).toBeLessThan(10_400_000)
    }
    expect(Math.abs(targets[1] - targets[2])).toBeLessThan(10_000)
  })

  it('falls back to whole days without last month, and to the stored value without data', () => {
    expect(dailyTargetFromThreshold('s', thresholdsAt(3.5, null), 1, at(3.5))).toBe(10_000_000)
    expect(dailyTargetFromThreshold('s', [], 2_000_000, at(3.5))).toBe(2_000_000)
  })
})
