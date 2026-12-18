// Stamina estimate settings for the skill visualizer (G, 2026-12-18). The bot does the maths
// (scripts/staminaEstimate.js); this file only builds the query and formats numbers.

export const MOODS = ['great', 'good', 'normal', 'bad', 'awful'] as const
/** '' = the course's own ground (a CM or tourney race has one), else Firm. */
export const GROUNDS = ['', 'firm', 'good', 'soft', 'heavy'] as const
export const APTITUDES = ['S', 'A', 'B', 'C'] as const

export type StaminaSettings = {
  speed: number
  power: number
  guts: number
  wit: number
  mood: (typeof MOODS)[number]
  ground: (typeof GROUNDS)[number]
  apt: (typeof APTITUDES)[number]
  /** Recovery skills the uma already has: counts of each size. */
  golds: number
  uniques: number
  whites: number
}

/** G's defaults (2026-12-18), the same as /map's. */
export const DEFAULT_STAMINA: StaminaSettings = {
  speed: 1600,
  power: 1300,
  guts: 800,
  wit: 1200,
  mood: 'great',
  ground: '',
  apt: 'A',
  golds: 0,
  uniques: 0,
  whites: 0,
}

/** Highest stat a trainee can have: anything above it can't be reached without (more) heals. */
export const STAT_CAP = 2000

/** gold,gold,white for the bot's heals param. */
export function healList(settings: StaminaSettings) {
  return [
    ...Array(Math.max(0, settings.golds)).fill('gold'),
    ...Array(Math.max(0, settings.uniques)).fill('unique'),
    ...Array(Math.max(0, settings.whites)).fill('white'),
  ] as string[]
}

export function staminaParams(settings: StaminaSettings) {
  const params: Record<string, string> = {
    speed: String(settings.speed),
    power: String(settings.power),
    guts: String(settings.guts),
    wit: String(settings.wit),
    mood: settings.mood,
    apt: settings.apt,
  }
  if (settings.ground) params.ground = settings.ground
  const heals = healList(settings)
  if (heals.length) params.heals = heals.join(',')
  return params
}

export function staminaKey(settings: StaminaSettings) {
  return JSON.stringify(staminaParams(settings))
}

/** Rounded up to 10; "Any" when Stamina doesn't matter; "2000+" past the stat cap. */
export function formatStamina(value: number) {
  if (!Number.isFinite(value)) return '—'
  if (value <= 0) return 'Any'
  if (value > STAT_CAP) return `${STAT_CAP}+`
  return String(Math.ceil(value / 10) * 10)
}

/** "1 gold + 1 white" for the heals already counted in. */
export function healLabel(settings: StaminaSettings) {
  const parts: string[] = []
  if (settings.golds) parts.push(`${settings.golds} gold`)
  if (settings.uniques) parts.push(`${settings.uniques} unique`)
  if (settings.whites) parts.push(`${settings.whites} white`)
  return parts.join(' + ')
}
