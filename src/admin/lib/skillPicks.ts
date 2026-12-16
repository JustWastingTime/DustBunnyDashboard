import type { BrowseSkill, Firing, OtherPick, SkillMarker, SkillPick, SkillType } from '../api'

export const STYLES = ['Front Runner', 'Pace Chaser', 'Late Surger', 'End Closer'] as const

export type PickFilters = {
  query: string
  rarities: string[]
  style: string
  minChance: number
}

/** Skills on the All and Recovery tabs have no chance, so the chance filter passes them. */
type Filterable = Pick<SkillPick, 'skill' | 'horse' | 'rarity' | 'styles'> & { chance?: number }

/** A skill locked to running styles is kept only when the chosen style is one of them. */
export function filterPicks<T extends Filterable>(picks: T[], filters: PickFilters) {
  const q = filters.query.trim().toLowerCase()
  return picks.filter((pick) => {
    if (filters.rarities.length && !filters.rarities.includes(pick.rarity)) return false
    if (filters.style && pick.styles.length && !pick.styles.includes(filters.style)) return false
    if (pick.chance != null && pick.chance < filters.minChance) return false
    if (q && !`${pick.skill} ${pick.horse || ''}`.toLowerCase().includes(q)) return false
    return true
  })
}

function meters(value: number) {
  return `${Math.round(value)}m`
}

/** Where the skill fires, said against the late-race start. */
export function firingText(firing: Firing, lateStart: number) {
  if (firing.mode === 'point') {
    const gap = Math.round(firing.at - lateStart)
    if (gap === 0) return `Fires at ${meters(firing.at)}, right as the late race starts`
    if (gap < 0) return `Fires at ${meters(firing.at)}, ${-gap}m before the late race`
    return `Fires at ${meters(firing.at)}, ${gap}m into the late race`
  }
  const shown = firing.ranges.slice(0, 2).map((range) => `${Math.round(range.start)}–${meters(range.end)}`).join(', ')
  const more = firing.ranges.length > 2 ? ` +${firing.ranges.length - 2} more` : ''
  return `Random point in ${shown}${more}`
}

/** For a 0% pick that can still land: the stretch it can wait through into the window. */
/**
 * What a pick's % means, per tab (G, 2026-12-16): acceleration = how useful (full up to the
 * late-race start, less the later it fires), target speed = chance the boost carries over into
 * the late race, current speed = chance it fires in the window.
 */
export function chanceTitle(pick: Pick<SkillPick, 'rule' | 'chance' | 'possible' | 'inheritedChance'>) {
  if (pick.chance <= 0) return pick.possible ? 'Usually fires too early; only counts if its other conditions are met late' : 'Misses the window'
  if (pick.rule === 'accel') return pick.chance === 100 ? 'Full value: fires by the late-race start' : `Worth about ${pick.chance}%: fires after the late race starts`
  if (pick.rule === 'target') {
    const inherited = pick.inheritedChance != null ? `; inherited version ${pick.inheritedChance}%` : ''
    return `${pick.chance}% chance the boost carries over into the late race${inherited}`
  }
  return `${pick.chance}% chance it fires in the window`
}

/** One sentence for the detail panel, after where it fires. */
/** "Downhill" for the version only it has, else "Effect 2". */
export function variantLabel(variant: { effect: number; only: string[] }) {
  return variant.only.length ? variant.only.join(', ') : `Effect ${variant.effect}`
}

export function chanceSentence(pick: Pick<SkillPick, 'rule' | 'chance' | 'possible' | 'firing' | 'window' | 'inheritedChance'>) {
  if (pick.chance <= 0) return reachText(pick)
  const random = pick.firing.mode === 'random'
  if (pick.rule === 'accel') {
    if (pick.chance === 100) return 'Full value, it fires by the late-race start'
    return random ? `Worth about ${pick.chance}% on average, since it can fire after the late race starts` : `Worth about ${pick.chance}%, since acceleration helps most right at the late-race start`
  }
  if (pick.rule === 'target') {
    const base = pick.chance === 100 ? 'The boost always carries over into the late race' : `${pick.chance}% chance the boost carries over into the late race`
    if (pick.inheritedChance == null) return base
    return `${base}. Inherited: ${pick.inheritedChance === 100 ? 'always carries over' : pick.inheritedChance > 0 ? `${pick.inheritedChance}% chance` : "too short to carry over"}`
  }
  return pick.chance === 100 ? 'It always lands in the window' : `${pick.chance}% of its random range is in the window`
}

export function reachText(pick: Pick<SkillPick, 'firing' | 'window' | 'possible'>) {
  if (!pick.possible || pick.firing.mode !== 'point') return ''
  const range = (pick.firing.reach || []).find((item) => item.end > pick.window.start && item.start < pick.window.end)
  if (!range) return ''
  return `Can still land in the window if its other conditions are only met late (it can fire up to ${meters(range.end)})`
}

export function kindLabel(kinds: SkillPick['kinds']) {
  const words = { accel: 'Acceleration', target: 'Target speed', current: 'Current speed' } as const
  return kinds.map((kind) => words[kind]).join(' + ')
}

/** Conditions that the course map can't show, such as position or passing. */
export function otherConditions(pick: SkillPick) {
  return pick.conditions.filter((line) => !STYLES.some((style) => line === style))
}

export function rarityLabel(rarity: string) {
  if (rarity === 'normal') return 'White'
  if (rarity === 'rare') return 'Gold'
  if (rarity === 'evo') return 'Evolved'
  if (rarity === 'unique') return 'Unique'
  return rarity || 'Skill'
}

/** One activation box or line, in words, for the course bars' tooltips and the detail panel. */
export function markerText(marker: SkillMarker, showEffect = true) {
  if (marker.type === 'line') return `Fires at ${meters(marker.at)}`
  const range = `${Math.round(marker.start)}–${meters(marker.end)}`
  const effect = showEffect && marker.effects.length ? ` (effect ${marker.effects.join(', ')})` : ''
  if (marker.behavior === 'random') return `Random point in ${range}${effect}`
  if (marker.behavior === 'precondition') return `Precondition in ${range}${effect}`
  return `As soon as it can in ${range}${effect}`
}

/** One skill across every course being compared. `perCourse[i]` is null where it misses course i. */
export type MultiPick = {
  key: string
  skill: string
  rarity: string
  category: string
  horse: string | null
  styles: string[]
  /** The recommendation from the first course it lands on, for its effect text. */
  pick: SkillPick
  perCourse: Array<SkillPick | null>
  /** How many courses it lands on (chance above 0). */
  hits: number
  /** How many more it can only land on if it fires late (0%, possible). */
  maybes: number
  /** Average chance over all courses (a miss counts as 0). */
  chance: number
}

const RARITY_ORDER: Record<string, number> = { unique: 0, evo: 1, rare: 2, normal: 3 }

/**
 * Merge each course's recommendations for one rule. Skills that land on more courses
 * come first, then by average chance, rarity, effect size and name.
 */
export function combinePicks(lists: SkillPick[][], rule: SkillPick['rule']): MultiPick[] {
  const byName = new Map<string, MultiPick>()
  lists.forEach((list, index) => {
    for (const pick of list) {
      if (pick.rule !== rule) continue
      let entry = byName.get(pick.skill)
      if (!entry) {
        entry = {
          key: `${pick.skill}-${rule}`,
          skill: pick.skill,
          rarity: pick.rarity,
          category: pick.category,
          horse: pick.horse,
          styles: pick.styles,
          pick,
          perCourse: lists.map(() => null),
          hits: 0,
          maybes: 0,
          chance: 0,
        }
        byName.set(pick.skill, entry)
      }
      entry.perCourse[index] = pick
    }
  })
  const out = [...byName.values()]
  for (const entry of out) {
    const present = entry.perCourse.filter((item): item is SkillPick => Boolean(item))
    entry.pick = present[0]
    entry.hits = present.filter((item) => item.chance > 0).length
    entry.maybes = present.filter((item) => item.chance <= 0 && item.possible).length
    entry.chance = Math.round(present.reduce((sum, item) => sum + item.chance, 0) / Math.max(1, lists.length))
  }
  return out.sort((a, b) =>
    b.hits - a.hits
    || b.chance - a.chance
    || b.maybes - a.maybes
    || (RARITY_ORDER[a.rarity] ?? 9) - (RARITY_ORDER[b.rarity] ?? 9)
    || (b.pick.value ?? 0) - (a.pick.value ?? 0)
    || a.skill.localeCompare(b.skill))
}

export const TYPE_LABEL: Record<SkillType, string> = {
  accel: 'Acceleration',
  current: 'Current speed',
  target: 'Target speed',
  recovery: 'Recovery',
  debuff: 'Debuff',
  other: 'Other',
}

/** Short "where it fires" for list chips: "1067m" or "random 800–1200m". */
export function firingShort(firing: Firing) {
  if (firing.mode === 'point') return meters(firing.at)
  const first = firing.ranges[0]
  return `random ${Math.round(first.start)}–${meters(firing.ranges[firing.ranges.length - 1].end)}`
}

/** One skill on the All or Recovery tab across every course. `perCourse[i]` is null where it doesn't work. */
export type BrowseRow = {
  key: string
  skill: string
  rarity: string
  category: string
  horse: string | null
  styles: string[]
  types: SkillType[]
  item: BrowseSkill
  perCourse: Array<BrowseSkill | null>
  /** How many courses it works on. 0 means it doesn't work on any (shown crossed out). */
  hits: number
}

/**
 * Merge each course's skill list for the All (or Recovery) tab. Skills that work on more
 * courses come first, then by where they fire (share of the first course it works on).
 */
export function combineBrowse(lists: BrowseSkill[][], lengths: number[], only?: SkillType): BrowseRow[] {
  const byName = new Map<string, BrowseRow>()
  lists.forEach((list, index) => {
    for (const item of list) {
      if (only && !item.types.includes(only)) continue
      let row = byName.get(item.skill)
      if (!row) {
        row = { key: `${item.skill}-browse`, skill: item.skill, rarity: item.rarity, category: item.category, horse: item.horse, styles: item.styles, types: item.types, item, perCourse: lists.map(() => null), hits: 0 }
        byName.set(item.skill, row)
      }
      row.perCourse[index] = item
    }
  })
  const firstAt = (row: BrowseRow) => {
    const index = row.perCourse.findIndex((item) => item?.firing)
    const firing = row.perCourse[index]?.firing
    if (!firing) return Infinity
    const at = firing.mode === 'point' ? firing.at : firing.ranges[0].start
    return at / Math.max(1, lengths[index] || 1)
  }
  const rows = [...byName.values()]
  for (const row of rows) {
    row.hits = row.perCourse.filter((item) => item && !item.off).length
    row.item = (row.perCourse.find((item) => item && !item.off) || row.perCourse.find(Boolean)) as BrowseSkill
  }
  return rows.sort((a, b) => b.hits - a.hits
    || firstAt(a) - firstAt(b)
    || (RARITY_ORDER[a.rarity] ?? 9) - (RARITY_ORDER[b.rarity] ?? 9)
    || a.skill.localeCompare(b.skill))
}

/** A speed or acceleration skill with no hit on any course: it misses every window, or doesn't work at all. */
export type OtherRow = {
  key: string
  skill: string
  rarity: string
  category: string
  horse: string | null
  styles: string[]
  /** Per course: 'miss', 'off' (doesn't work there) or null (not listed for that course). */
  perCourse: Array<OtherPick | null>
  /** Doesn't work on any course: crossed out. */
  off: boolean
  reasons: string[]
}

/** Skills of one rule that aren't recommended on any course, misses first. */
export function combineOthers(lists: OtherPick[][], rule: SkillPick['rule'], recommended: Set<string>): OtherRow[] {
  const byName = new Map<string, OtherRow>()
  lists.forEach((list, index) => {
    for (const item of list) {
      if (item.rule !== rule || recommended.has(item.skill)) continue
      let row = byName.get(item.skill)
      if (!row) {
        row = { key: `${item.skill}-${rule}-other`, skill: item.skill, rarity: item.rarity, category: item.category, horse: item.horse, styles: item.styles, perCourse: lists.map(() => null), off: true, reasons: [] }
        byName.set(item.skill, row)
      }
      row.perCourse[index] = item
    }
  })
  const rows = [...byName.values()]
  for (const row of rows) {
    const present = row.perCourse.filter((item): item is OtherPick => Boolean(item))
    row.off = present.every((item) => item.status === 'off')
    row.reasons = [...new Set(present.flatMap((item) => item.reasons))]
  }
  return rows.sort((a, b) => Number(a.off) - Number(b.off)
    || (RARITY_ORDER[a.rarity] ?? 9) - (RARITY_ORDER[b.rarity] ?? 9)
    || a.skill.localeCompare(b.skill))
}
