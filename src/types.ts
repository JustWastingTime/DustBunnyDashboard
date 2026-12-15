export type Status = 'pending' | 'approved' | 'waitlisted' | 'rejected'
export type Band = 'promotion' | 'meeting' | 'under' | 'severe' | 'inactive'

export type Club = {
  circleId: string
  name: string
  dailyTarget: number
  promotionRatio: number
  severeRatio: number
  inactiveDays: number
  promotionEnabled?: boolean
  /** Daily average required to count as a promotion candidate: the next tier's join requirement. */
  promotionTarget?: number | null
  promotionTier?: string | null
  /** Next-month planner roster, never above 30. */
  plannedMembers?: number
  rank?: number | null
  yesterdayRank?: number | null
  /** Positions gained today (positive = rose). live vs yesterday. */
  rankDelta?: number | null
  lastMonthRank?: number | null
  /** Current monthly fan total (live_points). */
  monthlyFans?: number | null
  /** Fans gained since yesterday (live_points - yesterday_points). */
  fansSinceYesterday?: number | null
  /** Letter grade for rank badge image (SS/S/A/…). */
  rankGrade?: string | null
  cardColor?: string | null
  cardColor2?: string | null
  sortOrder?: number
  dynamicRequirement?: boolean
  /** uma.moe tier the club's target follows ('S+'), shared with the bot's /club target. */
  targetTier?: string | null
  storedDailyTarget?: number
  showTotal?: boolean
  showAvg?: boolean
  showToday?: boolean
  leaderboardChannelId?: string | null
  /** `image` (premium picture board, the default) or `embed` (text). */
  leaderboardFormat?: LeaderboardFormat
  /** Monthly report channel; `off` turns it off, null posts in the leaderboard channel. */
  reportChannelId?: string | null
  sourceUpdatedAt?: string | null
  syncedAt?: string | null
  members?: Member[]
}

export type LeaderboardFormat = 'image' | 'embed'

export type DiscordChannel = { id: string; name: string; category: string | null }

export type BirthdaySettings = { enabled: boolean; channelId: string | null }

export type BirthdayMember = {
  discordId: string
  displayName: string | null
  month: number
  day: number | null
  oshi: string | null
  showInList: boolean
  setAt: string | null
  editedAt: string | null
  giftThisYear: boolean
}

export type BirthdayPayload = {
  settings: BirthdaySettings
  members: BirthdayMember[]
  coins: { fullDate: number; monthOnly: number }
  fixWindowHours: number
}

export type ClubPostingPatch = {
  showTotal?: boolean
  showAvg?: boolean
  showToday?: boolean
  leaderboardFormat?: LeaderboardFormat
  reportChannelId?: string | null
  /** Post (or move) the auto-updating leaderboard to this channel. */
  leaderboardChannelId?: string
}

export type Member = {
  umaId: string
  circleId?: string
  ign: string
  lastUpdatedAt?: string | null
  totalFans: number
  monthlyGain: number
  dailyAverage: number
  todayGain: number
  dailyGains: number[]
  band: Band
  reason: string
  discordId?: string | null
  former?: boolean
  networkMonths?: number | null
  historyIncomplete?: boolean
  firstSeenOn?: string | null
  lastSeenOn?: string | null
}

export type Applicant = {
  umaId: string
  ign: string
  discordUsername?: string
  targetClubId: string
  targetClubIds?: string[]
  status: Status
  privateNotes?: string
  publishPublicly?: boolean
  currentClubId?: string | null
  currentClubName?: string | null
  lastUpdatedAt?: string | null
  totalFans: number
  monthlyGain: number
  dailyAverage: number
  todayGain: number
  dailyGains: number[]
  performanceSyncedAt?: string | null
}

export type BlacklistEntry = {
  id: number
  umaId: string
  discordUsername: string
  reason: string
  createdBy: string
  createdAt: string | null
}

export type TournamentDistance = 'sprint' | 'mile' | 'medium' | 'long' | 'dirt'

export type Tournament = {
  id: number
  name: string
  rounds: number
  eventDate: string
  createdAt: string | null
  updatedAt: string | null
  locked: boolean
  playerCount?: number
}

export type TournamentPlayer = {
  id: number
  tournamentId: number
  discordId: string
  displayName: string
  team: number
  distance: TournamentDistance
  sortOrder: number
  umaId: string | null
}

export type TournamentPick = {
  playerId: number
  round: number
  team: number
  characterId: string
  characterName: string
  updatedAt: string | null
  updatedBy: string
}

export type TournamentBoard = {
  tournament: Tournament
  players: TournamentPlayer[]
  picks: TournamentPick[]
  canEditAll?: boolean
  locked?: boolean
}

export type Assignment = {
  entityType: 'member' | 'applicant'
  entityId: string
  destination: string
  position: number
  /** Snapshot taken when the move was planned, so the card survives gaps in uma.moe data. */
  name?: string
  fromCircleId?: string
}

export type SyncError = {
  id: string
  error: string
}

export type DashboardState = {
  clubs: Club[]
  members: Member[]
  applicants: Applicant[]
  assignments: Assignment[]
  board?: { status: string; updated_at?: string; confirmed_at?: string | null }
  publications?: Array<Record<string, unknown>>
  syncErrors?: SyncError[]
}

export type MemberDirectoryRow = {
  umaId: string
  ign: string
  currentCircleId: string | null
  lastCircleId: string | null
  firstSeenOn: string
  lastSeenOn: string
  networkMonths?: number | null
  historyIncomplete?: boolean
  status: 'current' | 'former'
  discordId: string | null
  pastNames?: PastName[]
}

/** A name the trainer used before, with the JST days it was seen (newest first in lists). */
export type PastName = { ign: string; from: string | null; until: string | null }

export type TrainerMiniProfile = {
  umaId: string
  ign: string
  discordId: string | null
  status: 'current' | 'former' | 'unknown'
  currentCircleId: string | null
  currentClubName: string | null
  lastCircleId: string | null
  lastClubName: string | null
  firstSeenOn: string | null
  lastSeenOn: string | null
  observedDays?: number
  networkMonths?: number | null
  firstNetworkMonth?: string | null
  lastNetworkMonth?: string | null
  historyIncomplete?: boolean
  historyNote?: string
  pastNames?: PastName[]
  stints: Array<{
    circleId: string
    circleName: string
    startYear: number
    startMonth: number
    endYear: number
    endMonth: number
    monthCount: number
  }>
  clubDays: Array<{ circleId: string; circleName: string; days: number; firstSeenOn: string; lastSeenOn: string }>
  umaMoeUrl: string
  badges?: TrainerBadges | null
}

export type TenureBadge = { id: string; months: number; label: string; short: string }

export type ClubMedal = {
  place: 1 | 2 | 3
  medal: 'Gold' | 'Silver' | 'Bronze'
  year: number
  month: number
  circleId: string
  circleName: string
  fans: number
}

/** A tourney the trainer played in: place 1-3 for a podium team, null for taking part. */
export type TourneyBadge = {
  tourneyId: string
  name: string
  short: string
  place: 1 | 2 | 3 | null
  team: string
  endedAt: number
}

export type TrainerBadges = {
  tenure: TenureBadge[]
  nextTenure: (TenureBadge & { monthsToGo: number }) | null
  medals: ClubMedal[]
  medalsPending: boolean
  tourneys?: TourneyBadge[]
}

export type TourneyRace = {
  id?: string
  /** Category, e.g. Sprint. A category can have several maps. */
  label: string
  /** Which rounds use this map, e.g. "Grand Finals". Empty: the whole category. */
  rounds: string
  /** A maps.json course name. */
  course: string
  season: string
  weather: string
  ground: string
  notes: string
}

/** start/end are unix seconds; a stage without an end counts as one day. */
export type TourneyStage = { id?: string; label: string; start: number | null; end: number | null }

export type TourneyPlayer = { umaId: string | null; discordId: string | null; name: string }

export type TourneyTeam = { id?: string; name: string; place: 1 | 2 | 3 | null; players: TourneyPlayer[] }

export type Tourney = {
  id?: string
  guildId?: string
  name: string
  short: string
  description: string
  link: string
  /** Discord invite to the hosting server, shown as a Join button on /tourney. */
  invite?: string
  /** The club(s) hosting it, shown as "Hosted by …" on /tourney. */
  hostedBy?: string
  finished: boolean
  races: TourneyRace[]
  stages: TourneyStage[]
  teams: TourneyTeam[]
  phase?: 'upcoming' | 'live' | 'finished'
  updatedAt?: string
}

/** A trainer the admin can put on a tourney team. */
export type TourneyMember = { umaId: string; ign: string; discordId: string | null; clubName: string | null }

export type TourneyCourse = { name: string; racetrack: string; distance: string; terrain: string }

export type TourneyPayload = {
  tourneys: Tourney[]
  courses: TourneyCourse[]
  players: TourneyMember[]
  options: {
    seasons: string[]
    weathers: string[]
    grounds: string[]
    limits: { races: number; stages: number; teams: number; players: number }
  }
  savedId?: string
}

export type PublicData = {
  schemaVersion: number
  generatedAt: string
  source: string
  guildId?: string
  slug?: string | null
  site?: {
    /** The page title: the name staff gave the site, or the Discord server's name. */
    title?: string | null
    siteName?: string
    networkName?: string
    description?: string
    publicEyebrow?: string
    applyTitle?: string
    applyBlocked?: string
  }
  theme?: string
  clubs: Array<Club & { members: Member[] }>
  applicants: Applicant[]
}
