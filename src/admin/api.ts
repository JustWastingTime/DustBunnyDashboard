import type { WheelCatalog } from './lib/wheel'

export class AdminError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function adminFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  if (init?.body != null && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const method = (init?.method || 'GET').toUpperCase()
  if (method !== 'GET' && method !== 'HEAD') headers.set('X-Tazuna-Admin', '1')
  const response = await fetch(url, { ...init, credentials: 'include', headers })
  if (response.status === 204) return undefined as T
  const body = await response.json().catch(() => null) as { error?: string } | null
  if (!response.ok) {
    throw new AdminError(response.status, body?.error || response.statusText || 'Request failed')
  }
  return body as T
}

export type Summary = Record<string, string>
export type GitEntry = { entry: Record<string, unknown>; blobSha: string; commitSha: string }
export type SaveResult = { commitSha: string; blobSha: string; key?: string; warnings?: string[] }

export type AdvanceSlot = { id?: string; label: string; eventIds: string[]; hint?: string }
export type AdvanceResult = { eventId: string; entryNumber: number; entryName?: string }
export type GambaTournament = {
  id: string
  name: string
  rounds: Array<{
    id?: string
    label: string
    eventIds: string[]
    pickemPayouts: number[]
    advanceSlots?: AdvanceSlot[]
    advanceResults?: Record<string, AdvanceResult>
  }>
}
export type GambaChain = {
  id: string
  name: string
  stages: Array<{ id?: string; label: string; eventIds: string[] }>
}
export type GambaEntry = { number: number; name: string; ageSex: string; jockey: string; odds: number }
export type GambaEvent = {
  id: string
  name: string
  type: string
  status: string
  startsAt: string | null
  endsAt: string | null
  availability: string
  listing?: string
  guildIds: string[]
  threadId?: string | null
  entries: GambaEntry[]
}

export type AdminMe = {
  authenticated: boolean
  isOwner: boolean
  quiz?: { role: 'owner' | 'reviewer' | 'editor'; categories: string[]; canPublish: boolean } | null
  user?: { discordId: string; username: string; globalName: string | null; avatar: string | null }
}

export type PremiumGuild = {
  guildId: string
  /** Server name from Discord or a saved label; older bots don't send it. */
  name?: string | null
  premium: boolean
  fromEnv: boolean
  stored: boolean
  note: string
  endsAt: string | null
  slug?: string | null
  /** False when premium was turned on before sites were created automatically. */
  hasSite?: boolean
  clubCount?: number
}

export type SiteManager = { discordId: string; label: string; role: 'owner' | 'manager'; clubIds?: string[] | null }

export type PremiumSite = {
  guildId: string
  exists: boolean
  slug: string | null
  path: string
  siteName: string
  managers: SiteManager[]
}

export type ClubGuild = {
  guildId: string
  name?: string | null
  slug: string | null
  siteName: string | null
  premium: boolean
  fromEnv?: boolean
  clubs: Array<{ circleId: string; circleName: string | null }>
}

export type Firing = { mode: 'point'; at: number; reach?: Array<{ start: number; end: number }> } | { mode: 'random'; ranges: Array<{ start: number; end: number }> }
export type SkillPick = {
  skill: string
  rarity: string
  category: string
  gametoraId: string | null
  horse: string | null
  rule: 'accel' | 'current' | 'target'
  kinds: Array<'accel' | 'target' | 'current'>
  effect: number
  chance: number
  /** 0% as computed, but its as-soon-as-possible box runs into the window, so it can land there if it fires late. */
  possible?: boolean
  firing: Firing
  window: { start: number; end: number }
  /** Meters the effect runs: seconds × course length / 1000 × base speed. */
  span: number
  duration: number | null
  /** The same for the inherited version (uniques), or null. */
  inheritedSpan?: number | null
  inheritedDuration?: number | null
  /** Target speed only: chance the shorter inherited boost still carries over into the late race. */
  inheritedChance?: number | null
  /** Skills with more than one version of this effect (Mission: Triumph downhill / not): every version, scored. */
  variants?: SkillVariant[]
  /** Champions Meet places (1–9) its position conditions allow, or null when it has none. */
  positions?: number[] | null
  /** Set by the page when a running style is picked: the timing % before style odds, and those odds (0–1). */
  timingChance?: number
  styleOdds?: number
  value: number | null
  description: string
  inherited: string
  conditions: string[]
  styles: string[]
}
export type SkillVariant = {
  effect: number
  /** Conditions only this version has, e.g. ["Downhill"]. */
  only: string[]
  description: string
  inherited: string
  conditions: string[]
  firing: Firing | null
  chance: number
  possible: boolean
  span: number
  inheritedSpan: number | null
  inheritedChance: number | null
  positions?: number[] | null
}
export type CourseRow = { start: number; end: number; label: string }
/** A speed or acceleration skill that isn't recommended on a course: it misses the window, or it doesn't work there at all. */
export type OtherPick = {
  skill: string
  rarity: string
  category: string
  gametoraId: string | null
  horse: string | null
  styles: string[]
  rule: 'accel' | 'current' | 'target'
  status: 'miss' | 'off'
  reasons: string[]
}
/** What a skill does, for the visualizer's All and Recovery tabs. */
export type SkillType = 'accel' | 'current' | 'target' | 'recovery' | 'debuff' | 'other'
/** A skill that works on the course, listed without a % (All and Recovery tabs). */
export type BrowseSkill = {
  skill: string
  rarity: string
  category: string
  gametoraId: string | null
  horse: string | null
  types: SkillType[]
  /** null when it doesn't work on this course (`off`). */
  firing: Firing | null
  /** Doesn't work here (wrong distance, terrain, track…); `reasons` says why. */
  off?: boolean
  reasons?: string[]
  description: string
  inherited: string
  conditions: string[]
  styles: string[]
}
/** One course for the skill tools: a Champions Meet, League of Heroes, tourney race or bare maps.json course. */
export type CourseQuery = { cmNumber?: string; mapQuery?: string; lohNumber?: string; raceKey?: string }
/** Rough Stamina needed per running style on one course (bot scripts/staminaEstimate.js). */
export type StaminaStyleRow = {
  style: 'front' | 'pace' | 'late' | 'end'
  name: string
  short: string
  /** With the heal % that was sent. */
  stamina: number
  /** Extra Stamina if she gets rushed for an average length of time. */
  rushExtra: number
  rushChance: number
  hpBeforeLate: number
  hpForSpurt: number
  maxHp: number
  spurtSpeed: number
  lateStart: number
}
export type StaminaEstimate = {
  label: string
  length: number
  settings: { speed: number; power: number; guts: number; wit: number; mood: string; ground: string; distanceAptitude: string; heal: number; heals: Array<string | number> }
  styles: StaminaStyleRow[]
  /** Lowest and highest Stamina needed across the styles: what the page shows (G, 2026-12-18). */
  range: { min: number; max: number }
  rush: { min: number; max: number }
  /** Heals sent, as a share of max HP. */
  heal: number
  cap: number
}
export type CatalogMap = { name: string; cid?: string | null; racetrack?: string; distance_meters?: string; terrain?: string }
export type CatalogTourney = {
  id: string
  name: string
  /** category and rounds as set in Staff → Tourneys; label is "Mile (Grand Finals)". */
  races: Array<{ key: string; label: string; category?: string; rounds?: string; course: string; racetrack: string; distance: string; conditions: string }>
}
export type CourseCatalog = {
  maps: CatalogMap[]
  meets: Array<{ number: string; name: string; map_id?: string | null }>
  lohs?: Array<{ number: string; name: string; course: string; map_id: string | null }>
  tourneys?: CatalogTourney[]
}
export type SkillMarker =
  | { type: 'box'; behavior: string; effects: number[]; start: number; end: number }
  | { type: 'line'; at: number }
export type SkillMarkers = {
  label: string
  skill: { name: string; rarity: string; category: string; description: string; effects: Array<{ description: string; inherited: string; conditions: string[] }> }
  shouldShowChart: boolean
  doesNotWork: boolean
  reasons: string[]
  markers: SkillMarker[]
}
export type SkillPicks = {
  label: string
  /** maps.json name of the course, when known. */
  mapId?: string | null
  track: Record<string, string> | null
  zones: CourseRow[]
  layout: CourseRow[]
  elevation: Array<CourseRow & { type: string; change?: number }>
  elevationScale: number | null
  positionKeepEnds: number[]
  timing: { length: number; lateStart: number; lastSpurtStart: number | null; baseSpeed: number; durationScale: number }
  windows: { targetBefore: number; accelBefore: number; accelAfter: number; currentBefore: number; currentAfter: number }
  ruleWindows: Record<'accel' | 'current' | 'target', { start: number; end: number }>
  considered: number
  notOnCourse: number
  /** Every skill that works on this course, sorted by where it fires (older bots leave it out). */
  browse?: BrowseSkill[]
  /** Skills of a rule's kind that miss its window or don't work here (older bots leave it out). */
  others?: OtherPick[]
  recommendations: SkillPick[]
}

export const adminApi = {
  me: () => adminFetch<AdminMe>('/api/admin/me'),
  publicList: (dataset: string, q = '', limit = 5000) =>
    adminFetch<{ total: number; entries: Summary[] }>(`/api/admin/public/${dataset}?q=${encodeURIComponent(q)}&limit=${limit}`),
  publicEntry: (dataset: string, key: string) =>
    adminFetch<{ entry: Record<string, unknown> }>(`/api/admin/public/${dataset}/entry?key=${encodeURIComponent(key)}`),
  gitEntry: (dataset: string, key: string) =>
    adminFetch<GitEntry>(`/api/admin/data/${dataset}/entry?key=${encodeURIComponent(key)}`),
  head: (dataset: string) =>
    adminFetch<{ blobSha: string; commitSha: string; file: string }>(`/api/admin/data/${dataset}/meta`),
  create: (dataset: string, body: { entry: unknown; message: string; baseBlobSha: string; afterKey?: string }) =>
    adminFetch<SaveResult>(`/api/admin/data/${dataset}/entry`, { method: 'POST', body: JSON.stringify(body) }),
  update: (dataset: string, key: string, body: { entry: unknown; message: string; baseBlobSha: string }) =>
    adminFetch<SaveResult>(`/api/admin/data/${dataset}/entry?key=${encodeURIComponent(key)}`, { method: 'PUT', body: JSON.stringify(body) }),
  remove: (dataset: string, key: string, baseBlobSha: string, message: string) =>
    adminFetch<SaveResult>(`/api/admin/data/${dataset}/entry?key=${encodeURIComponent(key)}&baseBlobSha=${encodeURIComponent(baseBlobSha)}&message=${encodeURIComponent(message)}`, { method: 'DELETE' }),
  raw: (dataset: string) => adminFetch<{ text: string; blobSha: string; file: string }>(`/api/admin/data/${dataset}/raw`),
  saveRaw: (dataset: string, body: { text: string; message: string; baseBlobSha: string }) =>
    adminFetch<SaveResult>(`/api/admin/data/${dataset}/raw`, { method: 'PUT', body: JSON.stringify(body) }),
  datasets: () => adminFetch<{ datasets: Array<{ name: string; mode: string; public: boolean; file: string; count: number }> }>('/api/admin/datasets'),
  catalog: () => adminFetch<CourseCatalog>('/api/admin/public/catalog/maps'),
  races: () => adminFetch<{ races: Array<{ id: string; name: string; grade: string; date: string }> }>('/api/admin/public/catalog/races'),
  wheel: () => adminFetch<WheelCatalog>('/api/admin/public/catalog/wheel'),
  preview: (body: { skill?: unknown; skillName?: string; cmNumber?: string; mapQuery?: string }) =>
    adminFetch<{ label: string; shouldShowChart: boolean; doesNotWork: boolean; reasons: string[]; pngBase64: string | null }>(
      '/api/admin/public/skill-preview',
      { method: 'POST', body: JSON.stringify(body) },
    ),
  /** Window sizes are percent of course length. */
  skillPicks: (course: CourseQuery, windows: { target: number; accelBefore: number; accelAfter: number; currentBefore: number; currentAfter: number }) => {
    const query = new URLSearchParams(Object.entries(windows).map(([key, value]) => [key, String(value)]))
    if (course.raceKey) query.set('race', course.raceKey)
    else if (course.lohNumber) query.set('loh', course.lohNumber)
    else if (course.mapQuery) query.set('map', course.mapQuery)
    else if (course.cmNumber) query.set('cm', course.cmNumber)
    return adminFetch<SkillPicks>(`/api/admin/public/tools/skill-recommendations?${query}`)
  },
  stamina: (course: CourseQuery, params: Record<string, string>) => {
    const query = new URLSearchParams(params)
    if (course.raceKey) query.set('race', course.raceKey)
    else if (course.lohNumber) query.set('loh', course.lohNumber)
    else if (course.mapQuery) query.set('map', course.mapQuery)
    else if (course.cmNumber) query.set('cm', course.cmNumber)
    return adminFetch<StaminaEstimate>(`/api/admin/public/tools/stamina-estimate?${query}`)
  },
  skillMarkers: (body: { skill?: unknown; skillName?: string } & CourseQuery) =>
    adminFetch<SkillMarkers>('/api/admin/public/tools/skill-markers', { method: 'POST', body: JSON.stringify(body) }),
  premium: () => adminFetch<{ guilds: PremiumGuild[] }>('/api/admin/premium'),
  setPremium: (guildId: string, body: { enabled?: boolean; note?: string; endsAt?: string | null; extendMonth?: boolean }) =>
    adminFetch<{ guildId: string; premium: boolean; note: string; endsAt: string | null }>(`/api/admin/premium/${guildId}`, { method: 'PUT', body: JSON.stringify(body) }),
  premiumSite: (guildId: string) => adminFetch<PremiumSite>(`/api/admin/premium/${guildId}/site`),
  setPremiumSite: (guildId: string, body: { slug?: string; managers?: SiteManager[] }) =>
    adminFetch<PremiumSite>(`/api/admin/premium/${guildId}/site`, { method: 'PUT', body: JSON.stringify(body) }),
  clubs: () => adminFetch<{ guilds: ClubGuild[] }>('/api/admin/clubs'),
  refreshCache: () => adminFetch<{ ok: true; events?: number }>('/api/admin/cache/refresh', { method: 'POST', body: '{}' }),
  gambaEvents: () => adminFetch<{ events: Array<{ id: string; name: string; status: string; phase?: string; startsAt: string | null; endsAt: string | null; file: string; entryCount: number; availability?: string; listing?: string }> }>('/api/admin/gamba-events'),
  gambaEvent: (key: string) => adminFetch<{ event: GambaEvent; file: string; blobSha: string | null }>(`/api/admin/gamba-events/entry?key=${encodeURIComponent(key)}`),
  saveGambaEvent: (body: { event: GambaEvent; file?: string; creating?: boolean; message: string; baseBlobSha?: string | null }) =>
    adminFetch<{ id: string; file: string; commitSha: string; blobSha: string }>('/api/admin/gamba-events/entry', { method: 'PUT', body: JSON.stringify(body) }),
  removeGambaEvent: (key: string, baseBlobSha: string | null, message: string) =>
    adminFetch<{ ok: true }>(`/api/admin/gamba-events/entry?key=${encodeURIComponent(key)}&baseBlobSha=${encodeURIComponent(baseBlobSha || '')}&message=${encodeURIComponent(message)}`, { method: 'DELETE' }),
  gambaGuilds: () => adminFetch<{ guilds: Array<{ id: string; label: string }> }>('/api/admin/gamba-guilds'),
  saveGambaGuilds: (guilds: Array<{ id: string; label: string }>) =>
    adminFetch<{ guilds: Array<{ id: string; label: string }> }>('/api/admin/gamba-guilds', { method: 'PUT', body: JSON.stringify({ guilds }) }),
  removeGambaGuild: (id: string) =>
    adminFetch<{ ok: true }>(`/api/admin/gamba-guilds/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  gambaChains: () => adminFetch<{ chains: GambaChain[] }>('/api/admin/gamba-chains'),
  saveGambaChain: (chain: GambaChain) =>
    adminFetch<{ chain: GambaChain }>('/api/admin/gamba-chains', { method: 'PUT', body: JSON.stringify({ chain }) }),
  removeGambaChain: (id: string) =>
    adminFetch<{ ok: true }>(`/api/admin/gamba-chains/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  gambaTournaments: () => adminFetch<{ tournaments: GambaTournament[] }>('/api/admin/gamba-tournaments'),
  saveGambaTournament: (tournament: GambaTournament) =>
    adminFetch<{ tournament: GambaTournament }>('/api/admin/gamba-tournaments', { method: 'PUT', body: JSON.stringify({ tournament }) }),
  removeGambaTournament: (id: string) =>
    adminFetch<{ ok: true }>(`/api/admin/gamba-tournaments/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  audit: () => adminFetch<{ entries: Array<{ at: string; username: string | null; file: string; summary: string; commitSha: string }> }>('/api/admin/audit'),
}
