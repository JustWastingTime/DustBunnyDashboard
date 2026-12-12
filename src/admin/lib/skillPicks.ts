import type { Firing, SkillMarker, SkillPick } from '../api'

export const STYLES = ['Front Runner', 'Pace Chaser', 'Late Surger', 'End Closer'] as const

export type PickFilters = {
  query: string
  rarities: string[]
  style: string
  minChance: number
}

/** A skill locked to running styles is kept only when the chosen style is one of them. */
export function filterPicks(picks: SkillPick[], filters: PickFilters) {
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
