// Wheelspin logic (ported from TazunaTools): pools built from the bot's data,
// filters, slice weights and where the wheel stops. The page is WheelTool.tsx.

export type WheelUma = { name: string; outfit: string; type: string; aptitudes: Record<string, string> }
export type WheelTrack = { name: string; racetrack: string; surface: string; meters: number; distance: string; direction: string }
export type WheelRace = { name: string; grade: string; racetrack: string; surface: string; distance: string; meters: number }
export type WheelSupporter = { name: string; character: string; rarity: string; type: string }
export type WheelSkill = { name: string; rarity: string }
export type WheelEpithet = { name: string; rank: string }
export type WheelCatalog = {
  umas: WheelUma[]
  tracks: WheelTrack[]
  races: WheelRace[]
  supporters: WheelSupporter[]
  skills: WheelSkill[]
  epithets: WheelEpithet[]
}

export const emptyCatalog: WheelCatalog = { umas: [], tracks: [], races: [], supporters: [], skills: [], epithets: [] }

/** One slice. `group` splits the odds evenly between groups (seasons for conditions). */
export type WheelEntry = { label: string; group?: string }

export type FilterGroup = { key: string; label: string; options: Array<[value: string, label: string]> }
export type Selection = Record<string, string[]>

export type PoolId = 'umas' | 'racecourses' | 'tracks' | 'races' | 'conditions' | 'supporters' | 'skills' | 'epithets' | 'styles' | 'distances' | 'custom'

export type PoolSpec = {
  id: PoolId
  label: string
  hint: string
  filters: FilterGroup[]
  /** Filters ticked when the pool is first opened, so huge pools start readable. */
  defaults?: Selection
  options?: Array<{ key: string; label: string }>
}

const SURFACE: FilterGroup = { key: 'surface', label: 'Surface', options: [['turf', 'Turf'], ['dirt', 'Dirt']] }
const DISTANCE: FilterGroup = { key: 'distance', label: 'Distance', options: [['sprint', 'Sprint'], ['mile', 'Mile'], ['medium', 'Medium'], ['long', 'Long']] }
const STYLE: FilterGroup = { key: 'style', label: 'Style', options: [['front', 'Front'], ['pace', 'Pace'], ['late', 'Late'], ['end', 'End']] }
const SEASONS: Array<[string, string]> = [['spring', 'Spring'], ['summer', 'Summer'], ['fall', 'Fall'], ['winter', 'Winter']]

export const POOLS: PoolSpec[] = [
  {
    id: 'umas',
    label: 'Umas',
    hint: 'Filters keep umas with A or better in any ticked aptitude of each row.',
    filters: [SURFACE, DISTANCE, STYLE],
    options: [{ key: 'outfits', label: 'One slice per outfit' }],
  },
  { id: 'racecourses', label: 'Racecourses', hint: 'Every racecourse with a playable course.', filters: [SURFACE] },
  {
    id: 'tracks',
    label: 'Tracks',
    hint: 'Every playable course, by distance and surface.',
    filters: [DISTANCE, SURFACE, { key: 'direction', label: 'Turns', options: [['right', 'Right-handed'], ['left', 'Left-handed']] }],
  },
  {
    id: 'races',
    label: 'Races',
    hint: 'Career races, each listed once.',
    filters: [{ key: 'grade', label: 'Grade', options: [['G1', 'G1'], ['G2', 'G2'], ['G3', 'G3']] }, SURFACE, DISTANCE],
    defaults: { grade: ['G1'] },
  },
  {
    id: 'conditions',
    label: 'Track conditions',
    hint: 'Each season gets the same odds, however many weathers it has.',
    filters: [{ key: 'season', label: 'Season', options: SEASONS }],
  },
  {
    id: 'supporters',
    label: 'Support cards',
    hint: 'Released support cards.',
    filters: [
      { key: 'rarity', label: 'Rarity', options: [['ssr', 'SSR'], ['sr', 'SR'], ['r', 'R']] },
      { key: 'type', label: 'Type', options: [['speed', 'Speed'], ['stamina', 'Stamina'], ['power', 'Power'], ['guts', 'Guts'], ['wit', 'Wit'], ['pal', 'Pal']] },
    ],
    defaults: { rarity: ['ssr'] },
  },
  {
    id: 'skills',
    label: 'Skills',
    hint: 'Released skills.',
    filters: [{ key: 'rarity', label: 'Rarity', options: [['normal', 'White'], ['rare', 'Gold'], ['unique', 'Unique'], ['evo', 'Evolved']] }],
    defaults: { rarity: ['rare'] },
  },
  { id: 'epithets', label: 'Epithets', hint: 'Every Global epithet.', filters: [{ key: 'rank', label: 'Rank', options: [['gold', 'Gold'], ['silver', 'Silver'], ['bronze', 'Bronze']] }] },
  { id: 'styles', label: 'Running style', hint: 'Front, Pace, Late or End.', filters: [] },
  { id: 'distances', label: 'Distance', hint: 'Sprint, Mile, Medium or Long.', filters: [] },
  { id: 'custom', label: 'Custom', hint: 'Your own list. It stays in this browser.', filters: [] },
]

export function poolSpec(id: string): PoolSpec {
  return POOLS.find((pool) => pool.id === id) || POOLS[0]
}

const WEATHERS: Record<string, string[]> = {
  spring: ['Sunny Firm', 'Sunny Good', 'Cloudy Firm', 'Cloudy Good', 'Rainy Soft', 'Rainy Heavy'],
  summer: ['Sunny Firm', 'Sunny Good', 'Cloudy Firm', 'Cloudy Good', 'Rainy Soft', 'Rainy Heavy'],
  fall: ['Sunny Firm', 'Sunny Good', 'Cloudy Firm', 'Cloudy Good', 'Rainy Soft', 'Rainy Heavy'],
  winter: ['Sunny Firm', 'Sunny Good', 'Cloudy Firm', 'Cloudy Good', 'Rainy Soft', 'Rainy Heavy', 'Snowy Good', 'Snowy Soft'],
}

/** Season of a condition label like "Winter Snowy Good" ("Autumn" counts as fall). */
export function seasonOf(label: string) {
  const first = label.trim().split(/\s+/)[0]?.toLowerCase() || ''
  if (first === 'autumn') return 'fall'
  return SEASONS.some(([season]) => season === first) ? first : undefined
}

export const DEFAULT_CUSTOM = ['Option A', 'Option B', 'Option C', 'Option D']

const GOOD = new Set(['S', 'A'])

/** True when the row is empty, or the value is one of the ticked options. */
function passes(selection: Selection, key: string, value: string) {
  const ticked = selection[key] || []
  return !ticked.length || ticked.includes(value)
}

/** Aptitude rows: the uma needs A or better in at least one ticked option. */
function aptitudeOk(uma: WheelUma, selection: Selection, key: string) {
  const ticked = selection[key] || []
  return !ticked.length || ticked.some((option) => GOOD.has(uma.aptitudes[option] || ''))
}

function unique(labels: string[]) {
  return [...new Set(labels)]
}

export function buildEntries(
  id: PoolId,
  catalog: WheelCatalog,
  selection: Selection = {},
  options: Record<string, boolean> = {},
  custom: string[] = DEFAULT_CUSTOM,
): WheelEntry[] {
  const plain = (labels: string[]) => labels.map((label) => ({ label }))
  switch (id) {
    case 'umas': {
      const fit = catalog.umas.filter((uma) => ['surface', 'distance', 'style'].every((key) => aptitudeOk(uma, selection, key)))
      if (options.outfits) return plain(unique(fit.map((uma) => (uma.outfit ? `${uma.name} (${uma.outfit})` : uma.name))))
      return plain(unique(fit.map((uma) => uma.name)).sort((a, b) => a.localeCompare(b)))
    }
    case 'racecourses': {
      const fit = catalog.tracks.filter((track) => passes(selection, 'surface', track.surface))
      return plain(unique(fit.map((track) => track.racetrack).filter(Boolean)).sort((a, b) => a.localeCompare(b)))
    }
    case 'tracks':
      return plain(catalog.tracks
        .filter((track) => ['surface', 'distance', 'direction'].every((key) => passes(selection, key, track[key as 'surface'])))
        .map((track) => track.name))
    case 'races':
      return plain(catalog.races
        .filter((race) => ['grade', 'surface', 'distance'].every((key) => passes(selection, key, race[key as 'grade'])))
        .map((race) => race.name))
    case 'conditions':
      return SEASONS
        .filter(([season]) => passes(selection, 'season', season))
        .flatMap(([season, name]) => WEATHERS[season].map((weather) => ({ label: `${name} ${weather}`, group: season })))
    case 'supporters':
      return plain(catalog.supporters
        .filter((card) => passes(selection, 'rarity', card.rarity) && passes(selection, 'type', card.type))
        .map((card) => `${card.character} (${card.name})`))
    case 'skills':
      return plain(catalog.skills.filter((skill) => passes(selection, 'rarity', skill.rarity)).map((skill) => skill.name))
    case 'epithets':
      return plain(catalog.epithets.filter((epithet) => passes(selection, 'rank', epithet.rank)).map((epithet) => epithet.name))
    case 'styles':
      return plain(['Front', 'Pace', 'Late', 'End'])
    case 'distances':
      return plain(['Sprint', 'Mile', 'Medium', 'Long'])
    case 'custom':
      return plain(custom.filter((label) => label.trim()))
  }
}

/** Share of the wheel for each entry. Entries with a group split their group's equal share. */
export function entryWeights(entries: WheelEntry[]): number[] {
  if (!entries.length) return []
  if (!entries.some((entry) => entry.group)) return entries.map(() => 1 / entries.length)
  const counts = new Map<string, number>()
  for (const entry of entries) counts.set(entry.group || '', (counts.get(entry.group || '') || 0) + 1)
  const share = 1 / counts.size
  return entries.map((entry) => share / (counts.get(entry.group || '') || 1))
}

export type Slice = { start: number; arc: number; weight: number }

/** Slices in degrees, clockwise from 3 o'clock (canvas angle 0). */
export function sliceLayout(entries: WheelEntry[]): Slice[] {
  let angle = 0
  return entryWeights(entries).map((weight) => {
    const slice = { start: angle, arc: weight * 360, weight }
    angle += slice.arc
    return slice
  })
}

/** Index of the slice under the pointer at 12 o'clock after the wheel is turned `rotation` degrees clockwise. */
export function indexAtPointer(entries: WheelEntry[], rotation: number) {
  const slices = sliceLayout(entries)
  if (!slices.length) return -1
  const angle = (((270 - rotation) % 360) + 360) % 360
  const index = slices.findIndex((slice) => angle >= slice.start && angle < slice.start + slice.arc)
  return index < 0 ? slices.length - 1 : index
}

/** Weighted pick. `random` returns [0, 1). */
export function pickIndex(entries: WheelEntry[], random: () => number) {
  const weights = entryWeights(entries)
  let roll = random()
  for (let i = 0; i < weights.length; i++) {
    roll -= weights[i]
    if (roll < 0) return i
  }
  return weights.length - 1
}

/**
 * The rotation that lands `index` under the pointer after a few full turns.
 * The stop point is somewhere inside the slice, away from its edges.
 */
export function rotationFor(entries: WheelEntry[], index: number, current: number, turns: number, random: () => number) {
  const slice = sliceLayout(entries)[index]
  if (!slice) return current
  const inside = slice.start + slice.arc * (0.15 + random() * 0.7)
  const base = current - (((current % 360) + 360) % 360)
  let target = base + turns * 360 + ((((270 - inside) % 360) + 360) % 360)
  if (target <= current) target += 360
  return target
}

/** Splits pasted text into entries: one per line, or commas when it is a single line. */
export function parseEntryText(text: string) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  if (lines.length === 1 && lines[0].includes(',')) return lines[0].split(',').map((part) => part.trim()).filter(Boolean)
  return lines
}

/** Odds line under the wheel: "12.5%", or "25% / season" when groups split the odds. */
export function oddsLabel(entries: WheelEntry[]) {
  if (!entries.length) return '0%'
  const groups = new Set(entries.map((entry) => entry.group || ''))
  if (groups.size > 1) return `${(100 / groups.size).toFixed(0)}% / season`
  const pct = 100 / entries.length
  return `${pct >= 10 ? pct.toFixed(0) : pct.toFixed(1)}%`
}

export function randomUnit() {
  const buffer = new Uint32Array(1)
  globalThis.crypto.getRandomValues(buffer)
  return buffer[0] / 2 ** 32
}
