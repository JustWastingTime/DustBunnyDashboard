import { describe, expect, it } from 'vitest'
import type { SkillPick } from '../api'
import { combinePicks, filterPicks, firingText, kindLabel, markerText, otherConditions, reachText } from './skillPicks'

function pick(partial: Partial<SkillPick>): SkillPick {
  return {
    skill: 'Example',
    rarity: 'rare',
    category: 'goldenaccel',
    gametoraId: null,
    horse: null,
    rule: 'accel',
    kinds: ['accel'],
    effect: 1,
    chance: 100,
    firing: { mode: 'point', at: 1600 },
    window: { start: 1540, end: 1660 },
    span: 140,
    duration: 3,
    value: 0.4,
    description: '',
    inherited: '',
    conditions: [],
    styles: [],
    ...partial,
  }
}

describe('skill picks', () => {
  const picks = [
    pick({ skill: 'Any Style' }),
    pick({ skill: 'Closer Only', styles: ['End Closer'], rarity: 'normal' }),
    pick({ skill: 'Sometimes', chance: 40, rarity: 'unique', horse: 'Special Week (Original)' }),
  ]

  it('keeps style-free skills for every style', () => {
    const names = (style: string) => filterPicks(picks, { query: '', rarities: [], style, minChance: 0 }).map((p) => p.skill)
    expect(names('')).toEqual(['Any Style', 'Closer Only', 'Sometimes'])
    expect(names('Pace Chaser')).toEqual(['Any Style', 'Sometimes'])
    expect(names('End Closer')).toEqual(['Any Style', 'Closer Only', 'Sometimes'])
  })

  it('filters by rarity, chance and name or uma', () => {
    expect(filterPicks(picks, { query: '', rarities: ['unique'], style: '', minChance: 0 }).map((p) => p.skill)).toEqual(['Sometimes'])
    expect(filterPicks(picks, { query: '', rarities: [], style: '', minChance: 50 }).map((p) => p.skill)).toEqual(['Any Style', 'Closer Only'])
    expect(filterPicks(picks, { query: 'special week', rarities: [], style: '', minChance: 0 }).map((p) => p.skill)).toEqual(['Sometimes'])
  })

  it('says where a skill fires against the late race', () => {
    expect(firingText({ mode: 'point', at: 1600 }, 1600)).toBe('Fires at 1600m, right as the late race starts')
    expect(firingText({ mode: 'point', at: 1500 }, 1600)).toBe('Fires at 1500m, 100m before the late race')
    expect(firingText({ mode: 'point', at: 1650 }, 1600)).toBe('Fires at 1650m, 50m into the late race')
    expect(firingText({ mode: 'random', ranges: [{ start: 10, end: 20 }, { start: 30, end: 40 }, { start: 50, end: 60 }] }, 0))
      .toBe('Random point in 10–20m, 30–40m +1 more')
  })

  it('labels effects and drops style lines from conditions', () => {
    expect(kindLabel(['current', 'accel'])).toBe('Current speed + Acceleration')
    expect(otherConditions(pick({ conditions: ['End Closer', 'Overtake another uma'] }))).toEqual(['Overtake another uma'])
  })

  it('describes activation boxes and lines', () => {
    expect(markerText({ type: 'box', behavior: 'asap', effects: [], start: 1467, end: 2200 })).toBe('As soon as it can in 1467–2200m')
    expect(markerText({ type: 'box', behavior: 'random', effects: [2], start: 10, end: 20 })).toBe('Random point in 10–20m (effect 2)')
    expect(markerText({ type: 'box', behavior: 'precondition', effects: [], start: 0, end: 5 })).toBe('Precondition in 0–5m')
    expect(markerText({ type: 'line', at: 1900 })).toBe('Fires at 1900m')
  })
})

describe('combining courses', () => {
  it('ranks skills that land on more courses first', () => {
    const a = [pick({ skill: 'Both', chance: 50 }), pick({ skill: 'Only A', chance: 100 })]
    const b = [pick({ skill: 'Both', chance: 100 }), pick({ skill: 'Target', rule: 'target' })]
    const combined = combinePicks([a, b], 'accel')
    expect(combined.map((c) => [c.skill, c.hits, c.chance])).toEqual([['Both', 2, 75], ['Only A', 1, 50]])
    expect(combined[1].perCourse[1]).toBeNull()
  })

  it('counts a 0% possible pick as a maybe, not a hit', () => {
    const maybe = pick({ skill: 'Late Waiter', chance: 0, possible: true })
    const combined = combinePicks([[maybe], [pick({ skill: 'Late Waiter', chance: 100 })]], 'accel')
    expect(combined[0].hits).toBe(1)
    expect(combined[0].maybes).toBe(1)
  })

  it('says how far a possible pick can wait', () => {
    const maybe = pick({ chance: 0, possible: true, firing: { mode: 'point', at: 825, reach: [{ start: 825, end: 1067 }] }, window: { start: 987, end: 1227 } })
    expect(reachText(maybe)).toMatch(/up to 1067m/)
    expect(reachText(pick({}))).toBe('')
  })
})
