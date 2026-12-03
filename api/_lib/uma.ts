import { readFileSync } from 'node:fs'
import path from 'node:path'
import {
  applicantCircleCandidates,
  applicantClubName,
  classifyPerformance,
  getActiveCutoffMs,
  getFullPeriodFanStats,
  getMemberFanStats,
  getPeriodElapsedDays,
  getTodayFanGain,
  isMemberActive,
  pickCurrentMonthRecord,
  withMonthSummary,
} from '../../server/performance.js'

export type ClubConfig = {
  circleId: string
  name: string
  dailyTarget: number
  promotionRatio: number
  severeRatio: number
  inactiveDays: number
  promotionEnabled?: boolean
  rankGrade?: string | null
  cardColor?: string | null
  cardColor2?: string | null
  sortOrder?: number
  dynamicRequirement?: boolean
}

const RANK_GRADE_NAMES: Record<string, string> = {
  ss: 'SS',
  splus: 'S+',
  s: 'S',
  aplus: 'A+',
  a: 'A',
  bplus: 'B+',
  b: 'B',
}

export type RankThreshold = {
  name: string
  current_min_fans?: number | null
  current_fans_per_day?: number | null
  last_month_fans_per_day?: number | null
}

let thresholdCache: { at: number; rows: RankThreshold[] } | null = null
const THRESHOLD_TTL_MS = 10 * 60 * 1000
const CLUB_CAPACITY = 30

/**
 * Club fans per day needed to hold a tier, steady through the day.
 *
 * uma.moe's current_fans_per_day divides the live minimum fans by the day number with today
 * counted whole, so right after each reset it fell to about half (day 2) and climbed back over
 * the day. Divide by the real time elapsed instead, with last month's pace standing in for one
 * day's worth so the first hours of the month are not noise. Same maths as the bot.
 */
export function steadyClubFansPerDay(row: RankThreshold | undefined, asOf: Date | number = Date.now()) {
  if (!row) return null
  const minFans = Number(row.current_min_fans)
  if (row.current_min_fans == null || !Number.isFinite(minFans)) {
    const perDay = Number(row.current_fans_per_day)
    return row.current_fans_per_day != null && Number.isFinite(perDay) ? perDay : null
  }
  const elapsed = getPeriodElapsedDays(asOf)
  const lastMonth = Number(row.last_month_fans_per_day)
  if (row.last_month_fans_per_day != null && Number.isFinite(lastMonth) && lastMonth > 0) {
    return (lastMonth + minFans) / (1 + elapsed)
  }
  return minFans / Math.max(1, elapsed)
}

export function dailyTargetFromThreshold(
  rankGrade: string | null | undefined,
  thresholds: RankThreshold[],
  fallback: number,
  asOf: Date | number = Date.now(),
) {
  const name = RANK_GRADE_NAMES[String(rankGrade || '').toLowerCase()]
  if (!name) return fallback
  const row = thresholds.find((item) => item.name === name)
  const clubDaily = steadyClubFansPerDay(row, asOf)
  if (clubDaily == null || !Number.isFinite(clubDaily) || clubDaily <= 0) return fallback
  return Math.max(1, Math.round(clubDaily / CLUB_CAPACITY))
}

export async function fetchRankThresholds(): Promise<RankThreshold[]> {
  if (thresholdCache && Date.now() - thresholdCache.at < THRESHOLD_TTL_MS) {
    return thresholdCache.rows
  }
  const payload = await fetchUmaJson<{ thresholds?: RankThreshold[] }>('https://uma.moe/api/v4/circles/rank-thresholds')
  const rows = Array.isArray(payload?.thresholds) ? payload.thresholds : []
  thresholdCache = { at: Date.now(), rows }
  return rows
}

export async function withResolvedDailyTargets<T extends ClubConfig>(clubs: T[]): Promise<Array<T & { storedDailyTarget: number }>> {
  const withStored = clubs.map((club) => ({ ...club, storedDailyTarget: club.dailyTarget }))
  if (!withStored.some((club) => club.dynamicRequirement)) return withStored
  try {
    const thresholds = await fetchRankThresholds()
    // Divide by the time the live numbers were fetched, not a later clock.
    const asOf = thresholdCache?.at ?? Date.now()
    return withStored.map((club) => (
      club.dynamicRequirement
        ? { ...club, dailyTarget: dailyTargetFromThreshold(club.rankGrade, thresholds, club.dailyTarget, asOf) }
        : club
    ))
  } catch (error) {
    console.error('Failed to load uma.moe rank thresholds; using stored daily targets.', error)
    return withStored
  }
}

export function readClubs(): ClubConfig[] {
  const file = path.join(process.cwd(), 'config', 'clubs.json')
  const payload = JSON.parse(readFileSync(file, 'utf8')) as { clubs: ClubConfig[] }
  return payload.clubs
}

/** Prefer Neon club settings (seeded from config); fall back to config file if DB is unavailable. */
export async function loadClubs(clubIds?: string[]): Promise<ClubConfig[]> {
  try {
    const { listClubs } = await import('./db.js')
    const rows = await listClubs(clubIds)
    if (rows.length) {
      return withResolvedDailyTargets(rows.map((club) => ({
        circleId: club.circleId,
        name: club.name,
        dailyTarget: club.dailyTarget,
        promotionRatio: club.promotionRatio,
        severeRatio: club.severeRatio,
        inactiveDays: club.inactiveDays,
        promotionEnabled: club.promotionEnabled,
        rankGrade: club.rankGrade,
        cardColor: club.cardColor,
        cardColor2: club.cardColor2,
        sortOrder: club.sortOrder,
        dynamicRequirement: club.dynamicRequirement,
      })))
    }
  } catch (error) {
    console.error('Failed to load clubs from database; using config file.', error)
  }
  const fallback = readClubs()
  const filtered = clubIds?.length ? fallback.filter((club) => clubIds.includes(club.circleId)) : fallback
  return withResolvedDailyTargets(filtered)
}

export async function fetchUmaJson<T>(url: string): Promise<T> {
  const key = String(process.env.UMA_API_KEY || process.env.UMA_MOE_API_KEY || '').trim()
  if (!key) throw new Error('UMA_API_KEY is not configured.')
  const response = await fetch(url, {
    headers: { 'X-API-Key': key, Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(20_000),
  })
  if (!response.ok) {
    if (response.status === 404) throw new Error('Not found on uma.moe.')
    if (response.status === 401 || response.status === 403) throw new Error('uma.moe rejected this API key.')
    throw new Error(`uma.moe returned ${response.status}.`)
  }
  return response.json() as Promise<T>
}

export async function resolveUmaProfile(umaId: string) {
  const root = await fetchUmaJson<any>(`https://uma.moe/api/v4/user/profile/${encodeURIComponent(umaId)}`)
  const trainer = root?.trainer ?? root?.user ?? root?.profile ?? root
  const month = pickCurrentMonthRecord(root?.fan_history?.monthly)
  const circle = root?.circle ?? trainer?.circle ?? root?.club
  const ign = trainer?.name ?? trainer?.trainer_name ?? month?.trainer_name
  if (!ign) throw new Error(`Trainer ${umaId} was not found on uma.moe.`)
  let member: any = null
  let loadedClubName: string | null = null
  let currentClubId: string | null = null
  for (const circleId of applicantCircleCandidates(root)) {
    const circleData = await fetchUmaJson<any>(`https://uma.moe/api/v4/circles?circle_id=${encodeURIComponent(circleId)}`)
    const found = (circleData?.members || []).find((item: any) => String(item.viewer_id) === String(umaId))
    if (found) {
      member = found
      currentClubId = circleId
      loadedClubName = circleData?.circle?.name ?? null
      break
    }
  }
  const stats = withMonthSummary(getFullPeriodFanStats(member?.daily_fans), month)
  return {
    ign: String(ign),
    currentClubId,
    currentClubName: applicantClubName(month, circle, loadedClubName),
    lastUpdatedAt: member?.last_updated ?? null,
    totalFans: stats.totalFans,
    monthlyGain: stats.monthlyGain,
    dailyAverage: stats.dailyAverage,
    todayGain: getTodayFanGain(member?.daily_fans),
    dailyGains: stats.dailyGains,
  }
}

const LIVE_APPLICANT_STATUSES = new Set(['pending', 'waitlisted', 'approved'])
const APPLICANT_STALE_MS = 30 * 60 * 1000
const APPLICANT_REFRESH_LIMIT = 5
const APPLICANT_REFRESH_WORKERS = 2

export async function refreshStaleApplicantStats(
  applicants: Array<{ umaId: string; status: string; performanceSyncedAt?: string | null }>,
) {
  const cutoff = Date.now() - APPLICANT_STALE_MS
  const stale = applicants
    .filter((applicant) => LIVE_APPLICANT_STATUSES.has(applicant.status))
    .filter((applicant) => {
      const synced = applicant.performanceSyncedAt ? Date.parse(applicant.performanceSyncedAt) : 0
      return !Number.isFinite(synced) || synced < cutoff
    })
    .sort((a, b) => Date.parse(a.performanceSyncedAt || '0') - Date.parse(b.performanceSyncedAt || '0'))
    .slice(0, APPLICANT_REFRESH_LIMIT)
  if (!stale.length) return

  const { updateApplicantPerformance } = await import('./db.js')
  const queue = [...stale]
  const worker = async () => {
    while (queue.length) {
      const applicant = queue.shift()
      if (!applicant) return
      try {
        const profile = await resolveUmaProfile(applicant.umaId)
        await updateApplicantPerformance(applicant.umaId, profile)
      } catch (error) {
        console.error(`Failed to refresh applicant ${applicant.umaId}`, error)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(APPLICANT_REFRESH_WORKERS, stale.length) }, () => worker()))
}

export async function buildPublicClub(club: ClubConfig) {
  const data = await fetchUmaJson<any>(`https://uma.moe/api/v4/circles?circle_id=${encodeURIComponent(club.circleId)}`)
  const circle = data?.circle || {}
  const roster = data?.members || []
  const cutoff = getActiveCutoffMs(roster)
  const members = roster
    .filter((member: any) => isMemberActive(member, cutoff))
    .map((member: any) => {
      const stats = getMemberFanStats(member.daily_fans)
      const decision = classifyPerformance({
        dailyAverage: stats.dailyAverage,
        dailyTarget: club.dailyTarget,
        lastUpdatedAt: member.last_updated,
        promotionRatio: club.promotionRatio,
        severeRatio: club.severeRatio,
        inactiveDays: club.inactiveDays,
        promotionEnabled: club.promotionEnabled !== false,
      })
      return {
        umaId: String(member.viewer_id),
        ign: member.trainer_name || 'Unknown',
        lastUpdatedAt: member.last_updated ?? null,
        totalFans: stats.totalFans,
        monthlyGain: stats.monthlyGain,
        dailyAverage: stats.dailyAverage,
        todayGain: getTodayFanGain(member.daily_fans),
        dailyGains: stats.dailyGains,
        band: decision.band,
        reason: decision.reason,
      }
    })

  const liveRank = circle.live_rank ?? circle.monthly_rank ?? null
  const yesterdayRank = circle.yesterday_rank ?? null
  const livePoints = typeof circle.live_points === 'number' ? circle.live_points : null
  const yesterdayPoints = typeof circle.yesterday_points === 'number' ? circle.yesterday_points : null
  const monthlyFans = livePoints ?? (typeof circle.monthly_point === 'number' ? circle.monthly_point : null)
  const rankDelta =
    liveRank != null && yesterdayRank != null ? yesterdayRank - liveRank : null

  const built = {
    ...club,
    rank: liveRank,
    yesterdayRank,
    rankDelta,
    lastMonthRank: circle.last_month_rank ?? null,
    monthlyFans,
    fansSinceYesterday:
      livePoints != null && yesterdayPoints != null ? livePoints - yesterdayPoints : null,
    rankGrade: club.rankGrade || null,
    sourceUpdatedAt: circle.last_live_update ?? circle.last_updated ?? null,
    members,
  }

  try {
    const { recordManagedRoster } = await import('./db.js')
    await recordManagedRoster(
      club.circleId,
      members.map((member: { umaId: string; ign: string }) => ({ umaId: member.umaId, ign: member.ign })),
    )
  } catch (error) {
    console.error(`Failed to persist roster for ${club.circleId}`, error)
  }

  return built
}
