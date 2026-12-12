import type { Firing, SkillMarker, SkillPick } from '../api'

export const STYLES = ['Front Runner', 'Pace Chaser', 'Late Surger', 'End Closer'] as const

export type PickFilters = {
  query: string
  rarities: string[]
  style: string
  minChance: number
}

type Filterable = Pick<SkillPick, 'skill' | 'horse' | 'rarity' | 'styles' | 'chance'>

/** A skill locked to running styles is kept only when the chosen style is one of them. */
export function filterPicks<T extends Filterable>(picks: T[], filters: PickFilters) {
  const q = filters.query.trim().toLowerCase()
  return picks.filter((pick) => {
    if (filters.rarities.length && !filters.rarities.includes(pick.rarity)) return false
    if (filters.style && pick.styles.length && !pick.styles.includes(filters.style)) return false
    if (pick.chance < filters.minChance) return false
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
