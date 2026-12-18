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
  /** Total heal from the uma's recovery skills, in % of max HP (a gold is 5.5, a white 1.5). */
  heal: number
}

/** G's defaults (2026-12-18), the same as /map's. */
export const DEFAULT_STAMINA: StaminaSettings = {
  speed: 1500,
  power: 1300,
  guts: 800,
  wit: 1200,
  mood: 'great',
  ground: '',
  apt: 'S',
  heal: 0,
}

/** Highest stat a trainee can have: anything above it can't be reached without (more) heals. */
export const STAT_CAP = 2000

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
  if (settings.heal > 0) params.heal = String(settings.heal)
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

/** "800~850" (rounded up to 10), one number when they match, "Any" when none is needed; same as /map. */
export function formatStaminaRange(min: number, max: number) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return '—'
  if (max <= 0) return 'Any'
  const lo = min <= 0 ? '0' : formatStamina(min)
  const hi = formatStamina(max)
  if (lo === hi) return hi
  if (lo === `${STAT_CAP}+`) return lo
  return `${lo}~${hi}`
}
