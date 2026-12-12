import { describe, expect, it } from 'vitest'
import {
  buildEntries,
  entryWeights,
  indexAtPointer,
  oddsLabel,
  parseEntryText,
  pickIndex,
  rotationFor,
  seasonOf,
  type WheelCatalog,
  type WheelEntry,
} from './wheel'

const catalog: WheelCatalog = {
  umas: [
    { name: 'Special Week', outfit: 'Special Dreamer', type: 'Original', aptitudes: { turf: 'A', dirt: 'G', sprint: 'F', mile: 'C', medium: 'A', long: 'A', front: 'G', pace: 'A', late: 'A', end: 'C' } },
    { name: 'Special Week', outfit: 'Summer', type: 'Summer', aptitudes: { turf: 'A', dirt: 'G', sprint: 'F', mile: 'A', medium: 'A', long: 'B', front: 'G', pace: 'A', late: 'A', end: 'C' } },
    { name: 'Smart Falcon', outfit: 'Original', type: 'Original', aptitudes: { turf: 'E', dirt: 'A', sprint: 'B', mile: 'A', medium: 'A', long: 'G', front: 'A', pace: 'A', late: 'G', end: 'G' } },
  ],
  tracks: [
    { name: 'Tokyo 2400m (counterclockwise)', racetrack: 'Tokyo', surface: 'turf', meters: 2400, distance: 'medium', direction: 'left' },
    { name: 'Tokyo 1600m (counterclockwise) (dirt)', racetrack: 'Tokyo', surface: 'dirt', meters: 1600, distance: 'mile', direction: 'left' },
    { name: 'Kyoto 3200m (clockwise)', racetrack: 'Kyoto', surface: 'turf', meters: 3200, distance: 'long', direction: 'right' },
    { name: 'Ooi 2000m (clockwise) (dirt)', racetrack: 'Ooi', surface: 'dirt', meters: 2000, distance: 'medium', direction: 'right' },
  ],
  races: [
    { name: 'Japan Cup', grade: 'G1', racetrack: 'Tokyo', surface: 'turf', distance: 'medium', meters: 2400 },
    { name: 'February Stakes', grade: 'G1', racetrack: 'Tokyo', surface: 'dirt', distance: 'mile', meters: 1600 },
    { name: 'Kisaragi Sho', grade: 'G3', racetrack: 'Kyoto', surface: 'turf', distance: 'mile', meters: 1800 },
  ],
  supporters: [
    { name: 'Tracen Academy', character: 'Special Week', rarity: 'r', type: 'guts' },
    { name: 'The Setting Sun and Rising Stars', character: 'Special Week', rarity: 'ssr', type: 'guts' },
  ],
  skills: [{ name: 'Corner Adept', rarity: 'normal' }, { name: 'Professor of Curvature', rarity: 'rare' }],
  epithets: [{ name: 'Eat My Dust', rank: 'gold' }],
}

const labels = (entries: WheelEntry[]) => entries.map((entry) => entry.label)

describe('wheel pools', () => {
  it('lists each uma once unless outfits are split', () => {
    expect(labels(buildEntries('umas', catalog))).toEqual(['Smart Falcon', 'Special Week'])
    expect(labels(buildEntries('umas', catalog, {}, { outfits: true }))).toEqual([
      'Special Week (Special Dreamer)',
      'Special Week (Summer)',
      'Smart Falcon (Original)',
    ])
  })

  it('filters umas by A-or-better aptitude, any option in a row, every row', () => {
    expect(labels(buildEntries('umas', catalog, { surface: ['dirt'] }))).toEqual(['Smart Falcon'])
    expect(labels(buildEntries('umas', catalog, { distance: ['long'], style: ['late'] }))).toEqual(['Special Week'])
    expect(labels(buildEntries('umas', catalog, { distance: ['mile'] }, { outfits: true }))).toEqual([
      'Special Week (Summer)',
      'Smart Falcon (Original)',
    ])
    expect(labels(buildEntries('umas', catalog, { surface: ['dirt'], style: ['end'] }))).toEqual([])
  })

  it('filters tracks and racecourses', () => {
    expect(labels(buildEntries('tracks', catalog, { surface: ['dirt'], distance: ['medium'] }))).toEqual(['Ooi 2000m (clockwise) (dirt)'])
    expect(labels(buildEntries('tracks', catalog, { direction: ['right'] }))).toHaveLength(2)
    expect(labels(buildEntries('racecourses', catalog))).toEqual(['Kyoto', 'Ooi', 'Tokyo'])
    expect(labels(buildEntries('racecourses', catalog, { surface: ['dirt'] }))).toEqual(['Ooi', 'Tokyo'])
  })

  it('filters races, cards and skills', () => {
    expect(labels(buildEntries('races', catalog, { grade: ['G1'], surface: ['turf'] }))).toEqual(['Japan Cup'])
    expect(labels(buildEntries('supporters', catalog, { rarity: ['ssr'] }))).toEqual(['Special Week (The Setting Sun and Rising Stars)'])
    expect(labels(buildEntries('skills', catalog, { rarity: ['rare'] }))).toEqual(['Professor of Curvature'])
  })

  it('builds track conditions grouped by season', () => {
    const all = buildEntries('conditions', catalog)
    expect(all).toHaveLength(26)
    expect(all.at(-1)).toEqual({ label: 'Winter Snowy Soft', group: 'winter' })
    expect(labels(buildEntries('conditions', catalog, { season: ['summer'] }))).toHaveLength(6)
    expect(seasonOf('Autumn Sunny Firm')).toBe('fall')
    expect(seasonOf('Tokyo')).toBeUndefined()
  })
})

describe('wheel odds', () => {
  it('splits odds evenly between seasons', () => {
    const entries = buildEntries('conditions', catalog)
    const weights = entryWeights(entries)
    const winter = weights.filter((_, i) => entries[i].group === 'winter')
    expect(winter.reduce((a, b) => a + b, 0)).toBeCloseTo(0.25)
    expect(winter[0]).toBeCloseTo(0.25 / 8)
    expect(oddsLabel(entries)).toBe('25% / season')
    expect(oddsLabel(buildEntries('styles', catalog))).toBe('25%')
    expect(oddsLabel([])).toBe('0%')
  })

  it('picks by weight', () => {
    const entries = [{ label: 'a', group: 'x' }, { label: 'b', group: 'y' }, { label: 'c', group: 'y' }]
    expect(pickIndex(entries, () => 0.49)).toBe(0)
    expect(pickIndex(entries, () => 0.7)).toBe(1)
    expect(pickIndex(entries, () => 0.99)).toBe(2)
  })

  it('stops the wheel on the picked slice', () => {
    const entries = buildEntries('conditions', catalog)
    let rotation = 123
    for (let index = 0; index < entries.length; index++) {
      for (const r of [0, 0.5, 0.999]) {
        const next = rotationFor(entries, index, rotation, 6, () => r)
        expect(next).toBeGreaterThan(rotation + 5 * 360)
        expect(indexAtPointer(entries, next)).toBe(index)
        rotation = next
      }
    }
  })
})

describe('entry paste', () => {
  it('splits lines, or commas on one line', () => {
    expect(parseEntryText('Tokyo\n  Kyoto \n\nHanshin')).toEqual(['Tokyo', 'Kyoto', 'Hanshin'])
    expect(parseEntryText('Front, Pace,Late')).toEqual(['Front', 'Pace', 'Late'])
    expect(parseEntryText('Mr. C.B.')).toEqual(['Mr. C.B.'])
  })
})
