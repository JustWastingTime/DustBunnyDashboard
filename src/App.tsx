import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { DndContext, DragOverlay, pointerWithin, rectIntersection, useDraggable, useDroppable, type CollisionDetection, type DragEndEvent, type DragStartEvent } from '@dnd-kit/core'
import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts'
import { api } from './api'
import { assessMember } from './assess'
import { MemberProfileModal } from './MemberProfile'
import { StaffTourneys, type TourneyMember } from './StaffTourneys'
import type { Applicant, Assignment, Band, BirthdayMember, BirthdayPayload, BlacklistEntry, Club, ClubPostingPatch, DashboardState, DiscordChannel, LeaderboardFormat, Member, MemberDirectoryRow, PublicData, Status } from './types'
import { site, applyRuntimeSite } from './site'
import { applySiteTheme, THEMES } from './themes'
import { AdminApp } from './admin/AdminApp'
import { PaddockApp } from './gamba/PaddockApp'
import { HelpApp } from './help/HelpApp'
import { authLoginHref, restPath, tenantFromPath, tenantPrefix } from './guild'
import './App.css'

const number = new Intl.NumberFormat('en-US')
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const statusOptions: Status[] = ['pending', 'approved', 'waitlisted', 'rejected']
const rankGradeOptions = [
  { value: 'ss', label: 'SS' },
  { value: 'splus', label: 'S+' },
  { value: 's', label: 'S' },
  { value: 'aplus', label: 'A+' },
  { value: 'a', label: 'A' },
  { value: 'bplus', label: 'B+' },
  { value: 'b', label: 'B' },
] as const

function rankGradeLabel(grade?: string | null) {
  return rankGradeOptions.find((option) => option.value === grade)?.label || grade || 'Unset'
}

function byClubOrder<T extends { sortOrder?: number; name: string }>(clubs: T[]) {
  return [...clubs].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name))
}

function flagshipClub<T extends { name: string; promotionEnabled?: boolean; rank?: number | null; sortOrder?: number }>(clubs: T[]) {
  const ordered = byClubOrder(clubs)
  const marked = ordered.find((club) => club.promotionEnabled === false)
  if (marked) return marked
  const ranked = ordered
    .filter((club) => club.rank != null && Number.isFinite(club.rank) && club.rank > 0)
    .sort((a, b) => Number(a.rank) - Number(b.rank))
  return ranked[0] || ordered[0] || null
}

function applicantClubIds(applicant: { targetClubId: string; targetClubIds?: string[] | null }) {
  const extra = Array.isArray(applicant.targetClubIds) ? applicant.targetClubIds : []
  return [...new Set([applicant.targetClubId, ...extra].filter(Boolean))]
}

function joinClubNames(ids: string[], names: Map<string, string>) {
  const labels = ids.map((id) => names.get(id) || id)
  if (labels.length <= 1) return labels[0] || '—'
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`
  return `${labels.slice(0, -1).join(', ')}, and ${labels[labels.length - 1]}`
}

function Freshness({ date }: { date?: string | null }) {
  if (!date) return <span className="freshness stale">Not synced</span>
  const hours = Math.max(0, (Date.now() - new Date(date).getTime()) / 3_600_000)
  return <span className={`freshness ${hours > 24 ? 'stale' : ''}`}>{hours < 1 ? 'Updated recently' : `Updated ${Math.floor(hours)}h ago`}</span>
}

function ClubRankBadge({ grade }: { grade?: string | null }) {
  const [failed, setFailed] = useState(false)
  if (!grade) return null
  const src = `${import.meta.env.BASE_URL}club-ranks/${grade}.webp`
  if (!failed) {
    return <img
      className="club-rank-image"
      src={src}
      alt={`Club rank ${grade}`}
      width={56}
      height={56}
      onError={() => setFailed(true)}
    />
  }
  return <span className={`club-rank-fallback grade-${grade.toLowerCase()}`} aria-label={`Club rank ${grade}`}>{grade}</span>
}

function RankDelta({ delta }: { delta?: number | null }) {
  if (delta == null || !Number.isFinite(delta) || delta === 0) {
    return <span className="rank-delta flat">—</span>
  }
  if (delta > 0) return <span className="rank-delta up" title="Positions gained today">▲ {delta}</span>
  return <span className="rank-delta down" title="Positions lost today">▼ {Math.abs(delta)}</span>
}

/** The active theme's card colors, so "Pick colors" starts from what the card already looks like. */
function themeCardColors(): { a: string; b: string } {
  const style = getComputedStyle(document.documentElement)
  const read = (name: string, fallback: string) => toHexColor(style.getPropertyValue(name).trim()) || fallback
  const a = read('--club-card', '#3a2a32')
  return { a, b: read('--club-card-2', a) }
}

function sameColors(x: { a: string; b: string }, y: { a: string; b: string }) {
  return x.a.toLowerCase() === y.a.toLowerCase() && x.b.toLowerCase() === y.b.toLowerCase()
}

/** `<input type="color">` only takes #rrggbb. */
function toHexColor(value: string): string | null {
  if (/^#[0-9a-f]{6}$/i.test(value)) return value.toLowerCase()
  const short = value.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i)
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toLowerCase()
  const rgb = value.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i)
  if (rgb) return `#${rgb.slice(1, 4).map((n) => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('')}`
  return null
}

function clubCardStyle(club: { cardColor?: string | null; cardColor2?: string | null }): CSSProperties | undefined {
  if (!club.cardColor) return undefined
  return {
    '--club-card': club.cardColor,
    '--club-card-2': club.cardColor2 || club.cardColor,
  } as CSSProperties
}

function ClubOverviewCard({ club }: { club: Club & { members?: Member[] } }) {
  const memberCount = club.members?.length ?? 0
  return <article className="club-card" style={clubCardStyle(club)}>
    <div className="club-card-top">
      <div className="club-card-heading">
        <p className="eyebrow club-live-rank">
          Rank {club.rank != null ? `#${club.rank}` : 'unavailable'}
          <RankDelta delta={club.rankDelta} />
        </p>
        <h2>{club.name}</h2>
        <p className="club-id">ID: {club.circleId}</p>
      </div>
      <ClubRankBadge key={club.rankGrade || 'none'} grade={club.rankGrade} />
    </div>
    <div className="club-card-stats">
      <div>
        <span>Fans this month</span>
        <strong>{club.monthlyFans != null ? number.format(club.monthlyFans) : '—'}</strong>
      </div>
      <div>
        <span title="Fans gained since the last daily tally">Since yesterday</span>
        <strong className={club.fansSinceYesterday != null && club.fansSinceYesterday > 0 ? 'gain' : ''}>
          {club.fansSinceYesterday != null
            ? `${club.fansSinceYesterday >= 0 ? '+' : ''}${number.format(club.fansSinceYesterday)}`
            : '—'}
        </strong>
      </div>
    </div>
    <div className="club-band">
      <span>{memberCount}/30 members</span>
      <Freshness date={club.sourceUpdatedAt} />
    </div>
  </article>
}

const bandOptions: Array<{ value: Band | 'all'; label: string }> = [
  { value: 'all', label: 'All assessments' },
  { value: 'promotion', label: 'Promotion candidate' },
  { value: 'meeting', label: 'Meeting target' },
  { value: 'under', label: 'Under target' },
  { value: 'severe', label: 'Severely under' },
  { value: 'inactive', label: 'Inactive' },
]

function BandBadge({ band, reason, compact = false }: { band?: Band | null; reason?: string | null; compact?: boolean }) {
  const labels: Record<Band, string> = {
    promotion: 'Promotion candidate', meeting: 'Meeting target', under: 'Under target',
    severe: 'Severely under', inactive: 'Inactive',
  }
  const short: Record<Band, string> = {
    promotion: 'Promo', meeting: 'Meeting', under: 'Under', severe: 'Severe', inactive: 'Inactive',
  }
  if (!band || !(band in labels)) {
    return <span className={`badge band-inactive ${compact ? 'badge-compact' : ''}`} title={reason || 'No assessment yet'}>
      {compact ? '—' : <>Unassessed<small>{reason || 'Refresh data to classify'}</small></>}
    </span>
  }
  return <span className={`badge band-${band} ${compact ? 'badge-compact' : ''}`} title={reason || ''}>
    {compact ? short[band] : <>{labels[band]}<small>{reason}</small></>}
  </span>
}

function Header({ children, publicMode = false, title }: { children?: ReactNode; publicMode?: boolean; title?: string }) {
  const heading = title || (publicMode ? site.siteName : 'Club operations')
  return <header className="site-header">
    <div>
      <p className="eyebrow">{publicMode ? site.publicEyebrow : 'Local management workspace'}</p>
      <h1>{heading}</h1>
      {publicMode ? (
        <p className="lede">A cozy look at how our clubs are doing — ranks, fans, and who’s applying next.</p>
      ) : null}
    </div>
    {children}
  </header>
}

function usePath() {
  const here = () => window.location.pathname + window.location.search
  const [path, setPath] = useState(here)
  useEffect(() => {
    const onPop = () => setPath(here())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const navigate = (to: string) => {
    const prefix = tenantPrefix()
    const next = to.startsWith('/g/') || to.startsWith('/api') || to.startsWith('/admin') || to.startsWith('/gamba') || to.startsWith('/help')
      ? to
      : `${prefix}${to.startsWith('/') ? to : `/${to}`}`
    if (next === path) return
    window.history.pushState({}, '', next)
    setPath(next)
  }
  return { path, navigate }
}

function SiteNav({ path, navigate }: { path: string; navigate: (to: string) => void }) {
  return <nav className="tabs public-nav" aria-label="Site sections">
    <button type="button" className={path === '/' ? 'active' : ''} onClick={() => navigate('/')}>Overview</button>
    <button type="button" className={path.startsWith('/apply') ? 'active' : ''} onClick={() => navigate('/apply')}>Apply</button>
  </nav>
}

function ClubSummary({ clubs }: { clubs: Array<Club & { members?: Member[] }> }) {
  const chart = clubs.map((club) => {
    const members = club.members || []
    return {
      name: club.name,
      average: members.length ? Math.round(members.reduce((sum, member) => sum + member.dailyAverage, 0) / members.length) : 0,
      target: club.dailyTarget,
    }
  })
  return <section className="panel chart-panel">
    <div className="section-heading"><div><p className="eyebrow">Cross-club comparison</p><h2>Average daily fans</h2></div><p>Club average against each configured member requirement.</p></div>
    <div className="chart" role="img" aria-label="Average daily fans by club">
      <ResponsiveContainer width="100%" height={300}>
        <BarChart data={chart}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="name" /><YAxis tickFormatter={(value) => compact.format(value)} />
          <Tooltip formatter={(value) => number.format(Number(value))} /><Legend />
          <Bar dataKey="average" name="Member average (fans/day)" fill="var(--accent)" radius={[4, 4, 0, 0]} />
          <Bar dataKey="target" name="Requirement (fans/day)" fill="var(--muted-chart)" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  </section>
}

function TrendChart({
  label,
  dailyGains,
  height = 54,
  className = 'mini-chart',
}: {
  label: string
  dailyGains?: number[] | null
  height?: number
  className?: string
}) {
  const gains = Array.isArray(dailyGains) ? dailyGains : []
  const data = gains.map((fans, index) => ({ day: index + 1, fans }))
  if (!data.length) return <span className="muted">No 30-day history available</span>
  return <div className={className} aria-label={`${label} 30-day fan history`}>
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
        <XAxis dataKey="day" hide />
        <YAxis hide domain={['auto', 'auto']} />
        <Tooltip
          formatter={(value) => number.format(Number(value))}
          labelFormatter={(day) => `Day ${day}`}
        />
        <Line type="monotone" dataKey="fans" name="Fans gained" stroke="var(--accent)" dot={false} strokeWidth={2} />
      </LineChart>
    </ResponsiveContainer>
  </div>
}

function planStatusLabel(
  member: Member,
  assignments: Assignment[],
  clubById: Map<string, Club>,
) {
  const assignment = assignments.find((item) => item.entityType === 'member' && item.entityId === member.umaId)
  if (!assignment) return null
  const home = member.circleId || ''
  const destination = assignment.destination === 'unassigned' ? 'applicants' : assignment.destination
  if (!destination || destination === home) return null
  if (destination === 'kick') return { kind: 'kick' as const, label: 'Kick / remove' }
  if (destination === 'waitlist') return { kind: 'waitlist' as const, label: 'Waitlist' }
  if (destination === 'applicants') return { kind: 'applicant' as const, label: 'To applicants' }
  const clubName = clubById.get(destination)?.name || destination
  return { kind: 'move' as const, label: `Moving to ${clubName}` }
}

function DiscordIdField({
  umaId,
  value,
  onSave,
}: {
  umaId: string
  value: string
  onSave: (umaId: string, discordId: string | null) => Promise<void>
}) {
  const [draft, setDraft] = useState(value)
  const [busy, setBusy] = useState(false)
  useEffect(() => { setDraft(value) }, [value, umaId])
  const save = async () => {
    const next = draft.trim()
    if (next === (value || '').trim()) return
    setBusy(true)
    try {
      await onSave(umaId, next || null)
    } catch (reason) {
      setDraft(value)
      alert((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return <input
    className="discord-id-input"
    inputMode="numeric"
    placeholder="Discord ID"
    aria-label={`Discord ID for ${umaId}`}
    value={draft}
    disabled={busy}
    onChange={(event) => setDraft(event.target.value)}
    onBlur={() => { void save() }}
    onKeyDown={(event) => {
      if (event.key === 'Enter') {
        event.preventDefault()
        void save()
      }
    }}
  />
}

function MemberTable({
  clubs,
  members: supplied,
  assignments = [],
  onSaveDiscord,
  directory = NO_DIRECTORY,
  onOpenProfile,
}: {
  clubs: Club[]
  members?: Member[]
  assignments?: Assignment[]
  onSaveDiscord?: (umaId: string, discordId: string | null) => Promise<void>
  directory?: MemberDirectoryRow[]
  onOpenProfile?: (umaId: string) => void
}) {
  const [query, setQuery] = useState('')
  const [clubFilter, setClubFilter] = useState('all')
  const [bandFilter, setBandFilter] = useState<Band | 'all'>('all')
  const [rosterFilter, setRosterFilter] = useState<'current' | 'former' | 'all'>('current')
  const [sort, setSort] = useState<'dailyAverage' | 'monthlyGain' | 'todayGain'>('dailyAverage')
  const [view, setView] = useState<'list' | 'grid'>('list')
  const clubById = new Map(clubs.map((club) => [club.circleId, club]))
  const live = (supplied || clubs.flatMap((club) => (club.members || []).map((member) => ({ ...member, circleId: club.circleId }))))
    .map((member) => {
      const club = clubById.get(member.circleId || '')
      if (!club) return member
      const assessed = assessMember({
        dailyAverage: member.dailyAverage,
        dailyTarget: club.dailyTarget,
        dailyGains: member.dailyGains,
        lastUpdatedAt: member.lastUpdatedAt,
        promotionTarget: club.promotionTarget,
        promotionTier: club.promotionTier,
        severeRatio: club.severeRatio,
        inactiveDays: club.inactiveDays,
        promotionEnabled: club.promotionEnabled !== false,
      })
      return { ...member, band: assessed.band, reason: assessed.reason, former: false }
    })
  const liveIds = new Set(live.map((member) => member.umaId))
  const pastNamesById = new Map(directory.map((row) => [row.umaId, row.pastNames || []]))
  const alumni: Member[] = directory
    .filter((row) => row.status === 'former' && !liveIds.has(row.umaId))
    .map((row) => ({
      umaId: row.umaId,
      ign: row.ign,
      circleId: row.lastCircleId || row.currentCircleId || undefined,
      lastUpdatedAt: row.lastSeenOn,
      totalFans: 0,
      monthlyGain: 0,
      dailyAverage: 0,
      todayGain: 0,
      dailyGains: [],
      band: 'inactive' as Band,
      reason: site.formerMemberReason,
      discordId: row.discordId,
      former: true,
      networkMonths: row.networkMonths,
      historyIncomplete: row.historyIncomplete,
      firstSeenOn: row.firstSeenOn,
      lastSeenOn: row.lastSeenOn,
    }))
  const members = rosterFilter === 'former' ? alumni : rosterFilter === 'all' ? [...live, ...alumni] : live
  const promotionAvailable = clubFilter === 'all'
    ? clubs.some((club) => club.promotionEnabled !== false)
    : clubById.get(clubFilter)?.promotionEnabled !== false
  const visibleBandOptions = bandOptions.filter((option) => option.value !== 'promotion' || promotionAvailable)
  const filtered = [...members]
    .filter((member) => clubFilter === 'all' || member.circleId === clubFilter)
    .filter((member) => bandFilter === 'all' || member.band === bandFilter)
    .filter((member) => {
      const q = query.toLowerCase()
      return member.ign.toLowerCase().includes(q) || member.umaId.includes(query) || (member.discordId || '').includes(query)
        || (pastNamesById.get(member.umaId) || []).some((past) => past.ign.toLowerCase().includes(q))
    })
    .sort((a, b) => b[sort] - a[sort])
  const bandCounts = members.reduce<Record<string, number>>((counts, member) => {
    if (clubFilter !== 'all' && member.circleId !== clubFilter) return counts
    counts[member.band] = (counts[member.band] || 0) + 1
    return counts
  }, {})
  return <section className="panel">
    <div className="section-heading">
      <div>
        <p className="eyebrow">Decision support</p>
        <h2>Member comparison</h2>
        <p>{filtered.length} of {members.length} members shown{!promotionAvailable && clubFilter !== 'all' ? ' · promotion assessments disabled for this club' : ''}</p>
      </div>
      <div className="filters">
        <div className="view-toggle" role="group" aria-label="Member layout">
          <button type="button" className={view === 'list' ? 'active' : ''} onClick={() => setView('list')}>List</button>
          <button type="button" className={view === 'grid' ? 'active' : ''} onClick={() => setView('grid')}>Grid</button>
        </div>
        {onOpenProfile ? (
          <select aria-label="Current or former members" value={rosterFilter} onChange={(event) => setRosterFilter(event.target.value as typeof rosterFilter)}>
            <option value="current">Current members</option>
            <option value="former">Former members ({alumni.length})</option>
            <option value="all">Current + former</option>
          </select>
        ) : null}
        <input aria-label="Search members" placeholder="Search IGN, old name or Uma ID" value={query} onChange={(event) => setQuery(event.target.value)} />
        <select aria-label="Filter by club" value={clubFilter} onChange={(event) => {
          const nextClub = event.target.value
          setClubFilter(nextClub)
          const nextAllowsPromotion = nextClub === 'all'
            ? clubs.some((club) => club.promotionEnabled !== false)
            : clubById.get(nextClub)?.promotionEnabled !== false
          if (!nextAllowsPromotion && bandFilter === 'promotion') setBandFilter('all')
        }}>
          <option value="all">All clubs</option>
          {clubs.map((club) => <option key={club.circleId} value={club.circleId}>{club.name}</option>)}
        </select>
        <select aria-label="Filter by assessment" value={bandFilter} onChange={(event) => setBandFilter(event.target.value as Band | 'all')}>
          {visibleBandOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.value === 'all' ? option.label : `${option.label} (${bandCounts[option.value] || 0})`}
            </option>
          ))}
        </select>
        <select aria-label="Sort members" value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}>
          <option value="dailyAverage">Daily average</option><option value="monthlyGain">Monthly gain</option><option value="todayGain">Today</option>
        </select>
      </div>
    </div>
    <div className="band-filter-row" role="group" aria-label="Quick assessment filters">
      {visibleBandOptions.map((option) => (
        <button
          key={option.value}
          type="button"
          className={`band-chip ${bandFilter === option.value ? 'active' : ''} ${option.value !== 'all' ? `chip-${option.value}` : ''}`}
          onClick={() => setBandFilter(option.value)}
        >
          {option.label}
          <span>{option.value === 'all' ? (clubFilter === 'all' ? members.length : members.filter((member) => member.circleId === clubFilter).length) : (bandCounts[option.value] || 0)}</span>
        </button>
      ))}
    </div>
    {view === 'grid' ? (
      filtered.length === 0 ? (
        <p className="empty-row">No members match these filters.</p>
      ) : (
        <div className="member-grid">
          {filtered.map((member) => {
            const plan = planStatusLabel(member, assignments, clubById)
            return <article key={`${member.circleId}:${member.umaId}`} className="member-card">
              <div className="member-card-top">
                <strong>
                  {onOpenProfile ? (
                    <button type="button" className="name-link" onClick={() => onOpenProfile(member.umaId)}>{member.ign}</button>
                  ) : member.ign}
                </strong>
                {member.former ? <small className="id">Former</small> : null}
                {pastNamesById.get(member.umaId)?.length ? (
                  <small className="id past-name">was {pastNamesById.get(member.umaId)![0].ign}</small>
                ) : null}
                <BandBadge band={member.band} reason={member.reason} compact />
              </div>
              <span className="member-card-club">{clubById.get(member.circleId || '')?.name || '—'}</span>
              {onSaveDiscord ? (
                <DiscordIdField
                  umaId={member.umaId}
                  value={member.discordId || ''}
                  onSave={onSaveDiscord}
                />
              ) : member.discordId ? (
                <span className="id">{member.discordId}</span>
              ) : null}
              <div className="member-card-stats">
                <span><small>Daily</small>{compact.format(member.dailyAverage)}</span>
                <span><small>Month</small>{compact.format(member.monthlyGain)}</span>
                <span><small>Today</small>+{compact.format(member.todayGain)}</span>
              </div>
              <TrendChart label={member.ign} dailyGains={member.dailyGains} height={42} className="member-card-chart" />
              {plan ? <span className={`plan-status plan-${plan.kind}`}>{plan.label}</span> : null}
            </article>
          })}
        </div>
      )
    ) : (
      <div className="table-scroll"><table>
        <thead><tr><th>Trainer</th><th>Club</th>{onSaveDiscord ? <th>Discord ID</th> : null}{onOpenProfile ? <th>Tenure</th> : null}<th>Monthly</th><th>Daily avg</th><th>Today</th><th>Trend</th><th>Assessment</th><th>Plan</th></tr></thead>
        <tbody>
          {filtered.length === 0 ? (
            <tr><td colSpan={8 + (onSaveDiscord ? 1 : 0) + (onOpenProfile ? 1 : 0)} className="empty-row">No members match these filters.</td></tr>
          ) : filtered.map((member) => {
            const plan = planStatusLabel(member, assignments, clubById)
            const tracked = directory.find((row) => row.umaId === member.umaId)
            return <tr key={`${member.circleId}:${member.umaId}`}>
              <td>
                <strong>
                  {onOpenProfile ? (
                    <button type="button" className="name-link" onClick={() => onOpenProfile(member.umaId)}>{member.ign}</button>
                  ) : member.ign}
                </strong>
                <small className="id">{member.umaId}{member.former ? ' · former' : ''}</small>
                {tracked?.pastNames?.length ? (
                  <small className="id past-name" title={`Past names: ${tracked.pastNames.map((past) => past.ign).join(', ')}`}>
                    was {tracked.pastNames[0].ign}{tracked.pastNames.length > 1 ? ` +${tracked.pastNames.length - 1}` : ''}
                  </small>
                ) : null}
              </td>
              <td>{clubById.get(member.circleId || '')?.name || '—'}</td>
              {onSaveDiscord ? (
                <td>
                  <DiscordIdField
                    umaId={member.umaId}
                    value={member.discordId || ''}
                    onSave={onSaveDiscord}
                  />
                </td>
              ) : null}
              {onOpenProfile ? (
                <td title={tracked?.historyIncomplete ? 'uma.moe has no earlier months, so this is a minimum.' : 'Months in any registered club. Moves between clubs keep counting.'}>
                  {tracked?.networkMonths != null
                    ? `${tracked.networkMonths} mo${tracked.networkMonths === 1 ? '' : 's'}${tracked.historyIncomplete ? '+' : ''}`
                    : '—'}
                </td>
              ) : null}
              <td>{number.format(member.monthlyGain)}</td><td>{number.format(member.dailyAverage)}</td><td>+{number.format(member.todayGain)}</td>
              <td><TrendChart label={member.ign} dailyGains={member.dailyGains} /></td>
              <td><BandBadge band={member.band} reason={member.reason} /></td>
              <td>{plan ? <span className={`plan-status plan-${plan.kind}`}>{plan.label}</span> : <span className="muted">—</span>}</td>
            </tr>
          })}
        </tbody>
      </table></div>
    )}
  </section>
}

function PublicApplicants({ applicants, clubs }: { applicants: Applicant[]; clubs: Club[] }) {
  const names = new Map(clubs.map((club) => [club.circleId, club.name]))
  return <section className="panel">
    <div className="section-heading"><div><p className="eyebrow">Recruitment</p><h2>Applicants</h2></div><p>Application status and public uma.moe performance.</p></div>
    <div className="table-scroll"><table>
      <thead><tr><th>Trainer</th><th>Applying to</th><th>Status</th><th>Current club</th><th>Monthly</th><th>Daily avg</th></tr></thead>
      <tbody>{applicants.map((applicant) => <tr key={applicant.umaId}>
        <td><a href={`https://uma.moe/profile/${applicant.umaId}`} target="_blank" rel="noreferrer"><strong>{applicant.ign}</strong></a><small className="id">{applicant.umaId}</small></td>
        <td>{joinClubNames(applicantClubIds(applicant), names)}</td><td><span className={`status status-${applicant.status}`}>{applicant.status}</span></td>
        <td>{applicant.currentClubName || 'Unattached'}</td><td>{number.format(applicant.monthlyGain)}</td><td>{number.format(applicant.dailyAverage)}</td>
      </tr>)}</tbody>
    </table></div>
  </section>
}

function loadPublicDashboard(): Promise<PublicData> {
  if (import.meta.env.VITE_PUBLIC_ONLY === 'true') {
    return fetch(`${import.meta.env.BASE_URL}data/dashboard.json`).then(async (response) => {
      if (response.ok) return response.json() as Promise<PublicData>
      throw new Error(
        `Could not load ${import.meta.env.BASE_URL}data/dashboard.json (${response.status}). ` +
          'Run the GitHub Actions deploy workflow so it generates public dashboard data.',
      )
    })
  }
  return api.publicDashboard()
}

function OverviewBody({ data }: { data: PublicData }) {
  const clubs = byClubOrder(data.clubs)
  return <>
    <section className="club-grid">{clubs.map((club) => <ClubOverviewCard key={club.circleId} club={club} />)}</section>
    <ClubSummary clubs={clubs} />
    <MemberTable clubs={clubs} />
    <PublicApplicants applicants={data.applicants} clubs={clubs} />
  </>
}

function ApplyBody({ clubs }: { clubs: Array<Club & { members?: Member[] }> }) {
  const orderedClubs = useMemo(() => byClubOrder(clubs), [clubs])
  const multiple = orderedClubs.length > 1
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [selectedClubIds, setSelectedClubIds] = useState<string[]>(() => (
    orderedClubs.length === 1 ? [orderedClubs[0].circleId] : []
  ))
  const selectedClubs = orderedClubs.filter((club) => selectedClubIds.includes(club.circleId))
  const selectedLabel = joinClubNames(selectedClubIds, new Map(orderedClubs.map((club) => [club.circleId, club.name])))

  const toggleClub = (circleId: string) => {
    setSelectedClubIds((current) => (
      current.includes(circleId) ? current.filter((id) => id !== circleId) : [...current, circleId]
    ))
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const formEl = event.currentTarget
    const form = new FormData(formEl)
    if (!selectedClubIds.length) {
      setError('Choose at least one club.')
      return
    }
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await api.submitApplication({
        umaId: String(form.get('umaId') || '').trim(),
        discordUsername: String(form.get('discordUsername') || '').trim(),
        targetClubId: selectedClubIds[0],
        targetClubIds: selectedClubIds,
        notes: String(form.get('notes') || ''),
      })
      setMessage('Application received. Managers will review it privately.')
      formEl.reset()
      setSelectedClubIds(orderedClubs.length === 1 ? [orderedClubs[0].circleId] : [])
    } catch (reason) {
      const text = (reason as Error).message || 'Could not submit the application.'
      if (/reading ['"]reset['"]/i.test(text)) {
        setMessage('Application received. Managers will review it privately.')
      } else {
        setError(text)
      }
    } finally {
      setBusy(false)
    }
  }

  return <section className="apply-page">
    <header className="apply-intro">
      <p className="eyebrow">Recruitment</p>
      <h2>{site.applyTitle}</h2>
      <p className="muted">
        {multiple
          ? 'Check every club you want on the form. One application covers each club you check. Managers review it privately.'
          : `This application goes to ${orderedClubs[0]?.name || 'the club'}. Managers review it privately.`}
      </p>
    </header>

    <div className="apply-layout">
      <aside className="apply-clubs" aria-label="Club details">
        {orderedClubs.map((club) => {
          const memberCount = Math.min(30, club.plannedMembers ?? club.members?.length ?? 0)
          const selected = selectedClubIds.includes(club.circleId)
          return <article
            key={club.circleId}
            className={`apply-club-pick ${selected ? 'selected' : ''}`}
            style={club.cardColor ? { borderColor: club.cardColor } : undefined}
          >
            <div className="apply-club-copy">
              <div className="apply-club-title-row">
                <strong>{club.name}</strong>
                <span className="apply-club-rank">
                  {selected ? <span className="apply-club-chosen">Selected</span> : null}
                  {club.rank != null ? `#${club.rank}` : '—'}
                  <RankDelta delta={club.rankDelta} />
                </span>
              </div>
              <dl className="apply-club-meta">
                <div>
                  <dt>Requirement</dt>
                  <dd>{compact.format(club.dailyTarget)}/day</dd>
                </div>
                <div>
                  <dt>Members</dt>
                  <dd>{memberCount}/30</dd>
                </div>
                <div>
                  <dt>This month</dt>
                  <dd>{club.monthlyFans != null ? compact.format(club.monthlyFans) : '—'}</dd>
                </div>
              </dl>
            </div>
            <ClubRankBadge key={club.rankGrade || 'none'} grade={club.rankGrade} />
          </article>
        })}
      </aside>

      <section className="panel form-stack apply-form">
        <div>
          <p className="eyebrow">Your application</p>
          <h2>{selectedClubIds.length ? `Apply to ${selectedLabel}` : 'Choose clubs'}</h2>
          <p className="muted">{selectedClubs.length > 1 ? 'One application is sent for every checked club.' : 'Discord details stay off the public overview.'}</p>
        </div>
        <form className="form-stack" onSubmit={submit}>
          {multiple ? (
            <fieldset className="apply-club-options">
              <legend>Clubs</legend>
              {orderedClubs.map((club) => {
                const checked = selectedClubIds.includes(club.circleId)
                return <label key={club.circleId} className={`check apply-club-option ${checked ? 'checked' : ''}`}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleClub(club.circleId)}
                  />
                  <span>
                    <strong>{club.name}</strong>
                    <small>{compact.format(club.dailyTarget)}/day · {Math.min(30, club.plannedMembers ?? club.members?.length ?? 0)}/30{club.rank != null ? ` · #${club.rank}` : ''}</small>
                  </span>
                </label>
              })}
            </fieldset>
          ) : null}
          <div className="field-row">
            <label>Uma ID<input name="umaId" inputMode="numeric" pattern="\d+" required placeholder="123456789" /></label>
            <label>Discord username<input name="discordUsername" required minLength={2} maxLength={64} placeholder="name or name#0000" /></label>
          </div>
          <label>Notes for managers<textarea name="notes" rows={5} maxLength={2000} placeholder="Optional — availability, current club, anything managers should know" /></label>
          <div className="button-row">
            <button className="primary" disabled={busy || !selectedClubIds.length}>
              {busy ? 'Submitting…' : selectedClubIds.length ? `Submit to ${selectedLabel}` : 'Choose a club'}
            </button>
          </div>
        </form>
        {message && <p className="notice">{message}</p>}
        {error && <p className="notice error">{error}</p>}
      </section>
    </div>
  </section>
}

function PublicSite({ path, navigate }: { path: string; navigate: (to: string) => void }) {
  const [data, setData] = useState<PublicData | null>(null)
  const [error, setError] = useState('')
  const pagesOnly = import.meta.env.VITE_PUBLIC_ONLY === 'true'
  const isApply = !pagesOnly && path.startsWith('/apply')

  useEffect(() => {
    applySiteTheme()
    let cancelled = false
    loadPublicDashboard()
      .then((payload) => {
        if (cancelled) return
        if (payload.site) applyRuntimeSite(payload.site)
        setData(payload)
      })
      .catch((reason) => { if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason)) })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (data?.theme) applySiteTheme(data.theme)
  }, [data?.theme])

  // A club network's own name (or its Discord server's), from the bot. The flagship club's name is
  // only the fallback for a standalone page with no network behind it.
  const pageTitle = data ? (data.site?.title || flagshipClub(data.clubs)?.name || site.siteName) : site.siteName
  useEffect(() => {
    if (data) document.title = pageTitle
  }, [data, pageTitle])

  if (error) return <main className="center-message"><h1>{site.siteName}</h1><p>{error}</p></main>
  if (!data) return <main className="center-message"><h1>{site.siteName}</h1><p>Gathering the latest club vibes…</p></main>

  return <main className="shell">
    <Header publicMode title={pageTitle}>
      <div className="button-row">
        <Freshness date={data.generatedAt} />
        {!pagesOnly && !isApply && (
          <button type="button" className="primary" onClick={() => navigate('/apply')}>Apply to a club</button>
        )}
      </div>
    </Header>
    {!pagesOnly && <SiteNav path={isApply ? '/apply' : '/'} navigate={navigate} />}
    {isApply ? <ApplyBody clubs={data.clubs} /> : <OverviewBody data={data} />}
    <footer>Source: uma.moe · Updated {new Date(data.generatedAt).toLocaleString()}</footer>
  </main>
}

function PublicDashboard({ navigate }: { navigate: (to: string) => void }) {
  return <PublicSite path="/" navigate={navigate} />
}

type ApplicantsUpdate = (update: (list: Applicant[]) => Applicant[]) => void

function StaffApplicants({
  applicants,
  clubs,
  onApplicantsChange,
  refreshApplicants,
}: {
  applicants: Applicant[]
  clubs: Array<{ circleId: string; name: string }>
  onApplicantsChange: ApplicantsUpdate
  refreshApplicants: () => Promise<void>
}) {
  const [editing, setEditing] = useState<Applicant | null>(null)
  const [statusFilter, setStatusFilter] = useState<Status | 'all'>('pending')
  // Per-card action in flight ("Approving…"), so a click shows a reaction straight away.
  const [busy, setBusy] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState('')
  const clubNames = new Map(clubs.map((club) => [club.circleId, club.name]))
  const statusCounts = applicants.reduce<Record<string, number>>((counts, applicant) => {
    counts[applicant.status] = (counts[applicant.status] || 0) + 1
    return counts
  }, {})
  const filtered = applicants.filter((applicant) => statusFilter === 'all' || applicant.status === statusFilter)
  // Approve / waitlist / delete only touch the bot's own records, so apply the server's answer to
  // this card directly instead of reloading the whole staff page (which waits on uma.moe).
  const runAction = async (applicant: Applicant, label: string, action: () => Promise<void>) => {
    setBusy((current) => ({ ...current, [applicant.umaId]: label }))
    setActionError('')
    try {
      await action()
    } catch (error) {
      setActionError(`${applicant.ign}: ${(error as Error).message}`)
    } finally {
      setBusy((current) => {
        const next = { ...current }
        delete next[applicant.umaId]
        return next
      })
    }
  }
  const setStatus = (applicant: Applicant, status: Status) => runAction(
    applicant,
    status === 'approved' ? 'Approving…' : status === 'waitlisted' ? 'Waitlisting…' : 'Saving…',
    async () => {
      const saved = await api.staffUpdateApplicant(applicant.umaId, { status }) as Partial<Applicant> | undefined
      onApplicantsChange((list) => list.map((row) => (
        row.umaId === applicant.umaId ? { ...row, status: saved?.status || status } : row
      )))
    },
  )
  const remove = (applicant: Applicant) => {
    if (!confirm(`Delete ${applicant.ign}?`)) return
    void runAction(applicant, 'Deleting…', async () => {
      await api.staffDeleteApplicant(applicant.umaId)
      onApplicantsChange((list) => list.filter((row) => row.umaId !== applicant.umaId))
    })
  }
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const formEl = event.currentTarget
    const form = new FormData(formEl)
    const selected = form.getAll('targetClubIds').map(String).filter(Boolean)
    if (!selected.length) {
      alert('Select at least one club.')
      return
    }
    const body = {
      umaId: String(form.get('umaId')),
      discordUsername: String(form.get('discordUsername') || ''),
      targetClubId: selected[0] || '',
      targetClubIds: selected,
      status: String(form.get('status')),
      privateNotes: String(form.get('privateNotes') || ''),
      publishPublicly: form.get('publishPublicly') === 'on',
    }
    setSaving(true)
    setActionError('')
    try {
      if (editing) {
        await api.staffUpdateApplicant(editing.umaId, {
          ...body,
          refresh: true,
        })
      } else {
        // Adding looks the trainer up on uma.moe, so this one can take a moment.
        await api.staffAddApplicant(body)
      }
      setEditing(null)
      formEl.reset()
      await refreshApplicants()
    } catch (error) {
      setActionError((error as Error).message)
    } finally {
      setSaving(false)
    }
  }
  return <section className="split-layout applicants-layout">
    <form className="panel form-stack" onSubmit={submit} key={editing?.umaId || 'new-applicant'}>
      <div><p className="eyebrow">Intake</p><h2>{editing ? 'Edit applicant' : 'Add applicant'}</h2></div>
      <label>Uma ID<input name="umaId" inputMode="numeric" pattern="\d+" required readOnly={Boolean(editing)} defaultValue={editing?.umaId} /></label>
      <label>Discord username<input name="discordUsername" defaultValue={editing?.discordUsername || ''} /></label>
      <fieldset className="club-pick-list">
        <legend>Applying to</legend>
        {clubs.map((club) => (
          <label className="check" key={club.circleId}>
            <input
              type="checkbox"
              name="targetClubIds"
              value={club.circleId}
              defaultChecked={editing ? applicantClubIds(editing).includes(club.circleId) : false}
            />
            {club.name}
          </label>
        ))}
      </fieldset>
      <label>Status<select name="status" defaultValue={editing?.status || 'pending'}>{statusOptions.map((status) => <option key={status}>{status}</option>)}</select></label>
      <label>Private notes<textarea name="privateNotes" rows={4} defaultValue={editing?.privateNotes} /></label>
      <label className="check"><input name="publishPublicly" type="checkbox" defaultChecked={editing?.publishPublicly ?? true} /> Show on public overview</label>
      <div className="button-row">
        <button className="primary" disabled={saving}>
          {saving && <span className="spinner" aria-hidden="true" />}
          {saving ? (editing ? 'Saving…' : 'Looking up on uma.moe…') : (editing ? 'Save applicant' : 'Resolve and add')}
        </button>
        {editing && <button type="button" disabled={saving} onClick={() => setEditing(null)}>Cancel</button>}
      </div>
    </form>
    <section className="panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Recruitment</p>
          <h2>{filtered.length} applicants</h2>
          <p>{statusFilter === 'all' ? `${applicants.length} total` : `${statusCounts[statusFilter] || 0} ${statusFilter}`}</p>
        </div>
      </div>
      {actionError && <p className="notice error" role="alert">{actionError}</p>}
      <div className="band-filter-row" role="group" aria-label="Filter applicants by status">
        <button type="button" className={`band-chip ${statusFilter === 'all' ? 'active' : ''}`} onClick={() => setStatusFilter('all')}>
          All<span>{applicants.length}</span>
        </button>
        {statusOptions.map((status) => (
          <button
            key={status}
            type="button"
            className={`band-chip status-chip status-${status} ${statusFilter === status ? 'active' : ''}`}
            onClick={() => setStatusFilter(status)}
          >
            {status}<span>{statusCounts[status] || 0}</span>
          </button>
        ))}
      </div>
      <div className="applicant-cards">{filtered.length === 0 ? (
        <p className="muted empty-applicants">No applicants in this status.</p>
      ) : filtered.map((applicant) => <article key={applicant.umaId} className={busy[applicant.umaId] ? 'is-busy' : undefined} aria-busy={Boolean(busy[applicant.umaId])}>
        <div><strong>{applicant.ign}</strong><small className="id">{applicant.umaId}</small></div>
        <span className={`status status-${applicant.status}`}>{applicant.status}</span>
        <dl>
          <div><dt>Discord</dt><dd>{applicant.discordUsername || '—'}</dd></div>
          <div><dt>Daily average</dt><dd>{number.format(applicant.dailyAverage)}</dd></div>
          <div><dt>Applying to</dt><dd>{joinClubNames(applicantClubIds(applicant), clubNames)}</dd></div>
          <div><dt>Current club</dt><dd>{applicant.currentClubName || '—'}</dd></div>
          <div><dt>Monthly</dt><dd>{number.format(applicant.monthlyGain)}</dd></div>
        </dl>
        <div className="applicant-trend">
          <p className="trend-label">30-day fans</p>
          <TrendChart label={applicant.ign} dailyGains={applicant.dailyGains} height={96} className="applicant-chart" />
        </div>
        <p>{applicant.privateNotes || 'No private notes'}</p>
        <div className="button-row">
          {busy[applicant.umaId] ? (
            <span className="busy-label" role="status"><span className="spinner" aria-hidden="true" />{busy[applicant.umaId]}</span>
          ) : (
            <>
              {applicant.status !== 'approved' && (
                <button className="primary" onClick={() => { void setStatus(applicant, 'approved') }}>Approve</button>
              )}
              {applicant.status !== 'waitlisted' && (
                <button onClick={() => { void setStatus(applicant, 'waitlisted') }}>Waitlist</button>
              )}
              <button onClick={() => setEditing(applicant)}>Edit</button>
              <button className="danger-link" onClick={() => remove(applicant)}>Delete</button>
            </>
          )}
        </div>
      </article>)}</div>
    </section>
  </section>
}

type StaffPerson = { discordId: string; label: string; source: 'owner' | 'staff'; clubIds: string[] }
type SettingsSection = 'clubs' | 'site' | 'birthdays' | 'staff'

/** The staff page's view of the site: its address and the name shown as the public page title. */
type SiteInfo = { guildId: string; slug: string | null; siteName: string; serverName: string | null; nameTag?: string; nameTagColor?: string }

const SETTINGS_SECTIONS: Array<{ id: SettingsSection; label: string; hint: string }> = [
  { id: 'clubs', label: 'Clubs', hint: 'Requirements, looks and Discord posts' },
  { id: 'site', label: 'Site', hint: 'Name, theme, address and applications' },
  { id: 'birthdays', label: 'Birthdays', hint: 'Wishes channel and on/off' },
  { id: 'staff', label: 'Staff', hint: 'Who can open this page' },
]

const SETTINGS_SECTION_KEY = 'tazuna-staff-settings-section'

function readSettingsSection(): SettingsSection {
  try {
    const saved = window.sessionStorage.getItem(SETTINGS_SECTION_KEY)
    return SETTINGS_SECTIONS.some((item) => item.id === saved) ? saved as SettingsSection : 'clubs'
  } catch {
    return 'clubs'
  }
}

function StaffSettings({
  members,
  directory,
  staff,
  theme,
  clubs,
  applyWebhookUrl,
  site,
  canRenameSite,
  premium,
  reload,
}: {
  members: Member[]
  directory: MemberDirectoryRow[]
  staff: StaffPerson[]
  theme: string
  clubs: Club[]
  applyWebhookUrl: string
  site: SiteInfo | null
  canRenameSite: boolean
  premium: boolean
  reload: () => Promise<void>
}) {
  const [section, setSection] = useState<SettingsSection>(readSettingsSection)
  const choose = (next: SettingsSection) => {
    setSection(next)
    try { window.sessionStorage.setItem(SETTINGS_SECTION_KEY, next) } catch { /* private mode */ }
  }
  return <div className="settings-page">
    <nav className="settings-nav" aria-label="Settings sections">
      {SETTINGS_SECTIONS.map((item) => (
        <button
          type="button"
          key={item.id}
          className={section === item.id ? 'active' : ''}
          aria-current={section === item.id ? 'page' : undefined}
          onClick={() => choose(item.id)}
        >
          <strong>{item.label}</strong>
          <small>{item.hint}</small>
        </button>
      ))}
    </nav>
    {section === 'clubs' && <ClubsSettings clubs={clubs} premium={premium} reload={reload} />}
    {section === 'site' && (
      <SiteSettings theme={theme} applyWebhookUrl={applyWebhookUrl} site={site} canRenameSite={canRenameSite} premium={premium} reload={reload} />
    )}
    {section === 'birthdays' && <BirthdaySetupPanel />}
    {section === 'staff' && <StaffAccessSettings members={members} directory={directory} staff={staff} reload={reload} />}
  </div>
}

/** One heading + body block inside a settings card. */
function SettingsGroup({ title, hint, children, aside }: { title: string; hint?: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return <section className="settings-group">
    <header>
      <div>
        <h3>{title}</h3>
        {hint ? <p className="muted">{hint}</p> : null}
      </div>
      {aside}
    </header>
    {children}
  </section>
}

function channelLabel(channels: DiscordChannel[], id?: string | null) {
  if (!id) return ''
  const found = channels.find((channel) => channel.id === id)
  return found ? `#${found.name}` : `channel ${id}`
}

/** Text channels grouped by category, plus any fixed choices on top. */
function ChannelSelect({
  channels,
  value,
  onChange,
  fixed,
  name,
  disabled,
}: {
  channels: DiscordChannel[]
  value: string
  onChange: (value: string) => void
  fixed: Array<{ value: string; label: string }>
  name: string
  disabled?: boolean
}) {
  const groups = new Map<string, DiscordChannel[]>()
  for (const channel of channels) {
    const key = channel.category || ''
    groups.set(key, [...(groups.get(key) || []), channel])
  }
  const known = fixed.some((item) => item.value === value) || channels.some((channel) => channel.id === value)
  return <select name={name} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
    {fixed.map((item) => <option key={item.value || 'none'} value={item.value}>{item.label}</option>)}
    {!known && value ? <option value={value}>Channel {value}</option> : null}
    {[...groups.entries()].map(([category, list]) => (
      category
        ? <optgroup key={category} label={category}>{list.map((channel) => <option key={channel.id} value={channel.id}>#{channel.name}</option>)}</optgroup>
        : list.map((channel) => <option key={channel.id} value={channel.id}>#{channel.name}</option>)
    ))}
  </select>
}

function ClubsSettings({ clubs, premium, reload }: { clubs: Club[]; premium: boolean; reload: () => Promise<void> }) {
  const ordered = useMemo(() => byClubOrder(clubs), [clubs])
  const [selectedId, setSelectedId] = useState<string | null>(ordered[0]?.circleId || null)
  const [railMessage, setRailMessage] = useState('')
  const [busyOrder, setBusyOrder] = useState(false)
  const [adding, setAdding] = useState(false)
  const [channels, setChannels] = useState<DiscordChannel[]>([])
  const [channelError, setChannelError] = useState('')
  const [channelsLoaded, setChannelsLoaded] = useState(false)
  // Kept here, not in the editor: saving reloads the club, which remounts the editor.
  const [editorMessage, setEditorMessage] = useState<{ circleId: string; text: string; error?: boolean } | null>(null)
  const current = ordered.find((club) => club.circleId === selectedId) || ordered[0] || null

  useEffect(() => {
    let live = true
    api.staffChannels()
      .then((payload) => {
        if (!live) return
        setChannels(payload.channels || [])
        setChannelError(payload.error || '')
      })
      .catch((reason) => { if (live) setChannelError((reason as Error).message) })
      .finally(() => { if (live) setChannelsLoaded(true) })
    return () => { live = false }
  }, [])

  const moveClub = async (circleId: string, direction: -1 | 1) => {
    const ids = ordered.map((club) => club.circleId)
    const index = ids.indexOf(circleId)
    const nextIndex = index + direction
    if (index < 0 || nextIndex < 0 || nextIndex >= ids.length) return
    const next = [...ids]
    ;[next[index], next[nextIndex]] = [next[nextIndex], next[index]]
    setBusyOrder(true)
    try {
      await api.staffReorderClubs(next)
      setRailMessage('Order saved.')
      await reload()
    } catch (reason) {
      setRailMessage((reason as Error).message)
    } finally {
      setBusyOrder(false)
    }
  }

  const addClub = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const formEl = event.currentTarget
    const circleId = String(new FormData(formEl).get('circleId') || '').trim()
    setAdding(true)
    try {
      const club = await api.staffAddClub(circleId)
      setRailMessage(`Added ${club.name}.`)
      setSelectedId(club.circleId)
      formEl.reset()
      await reload()
    } catch (reason) {
      setRailMessage((reason as Error).message)
    } finally {
      setAdding(false)
    }
  }

  return <section className="panel settings-card club-settings">
    <aside className="club-rail" aria-label="Clubs">
      <div className="club-rail-head">
        <h2>Clubs</h2>
        <p className="muted">The order here is used on Home, Apply and the planner.</p>
      </div>
      <ol className="club-rail-list">
        {ordered.map((club, index) => (
          <li key={club.circleId} className={club.circleId === current?.circleId ? 'active' : ''}>
            <button type="button" className="club-rail-pick" aria-pressed={club.circleId === current?.circleId} onClick={() => { setSelectedId(club.circleId); setEditorMessage(null) }}>
              <span
                className="club-rail-dot"
                style={{ background: club.cardColor ? `linear-gradient(160deg, ${club.cardColor2 || club.cardColor}, ${club.cardColor})` : 'var(--club-card)' }}
                aria-hidden="true"
              />
              <span className="club-rail-text">
                <strong>{club.name}</strong>
                <small>{club.rankGrade ? `${rankGradeLabel(club.rankGrade)} · ` : ''}{number.format(club.dailyTarget)} / day</small>
              </span>
            </button>
            <span className="club-rail-order">
              <button type="button" disabled={busyOrder || index === 0} aria-label={`Move ${club.name} up`} onClick={() => void moveClub(club.circleId, -1)}>▲</button>
              <button type="button" disabled={busyOrder || index === ordered.length - 1} aria-label={`Move ${club.name} down`} onClick={() => void moveClub(club.circleId, 1)}>▼</button>
            </span>
          </li>
        ))}
      </ol>
      <form className="club-rail-add" onSubmit={addClub}>
        <label htmlFor="add-circle-id">Add a club</label>
        <div className="inline-field">
          <input id="add-circle-id" name="circleId" inputMode="numeric" pattern="\d+" required placeholder="uma.moe circle ID" />
          <button className="primary" disabled={adding}>{adding ? 'Adding…' : 'Add'}</button>
        </div>
      </form>
      {railMessage ? <p className="notice" role="status">{railMessage}</p> : null}
    </aside>
    {current ? (
      <ClubEditor
        key={`${current.circleId}:${current.storedDailyTarget ?? current.dailyTarget}:${current.dynamicRequirement}:${current.rankGrade || ''}:${current.cardColor || ''}:${current.cardColor2 || ''}:${current.leaderboardChannelId || ''}:${current.leaderboardFormat || ''}:${current.reportChannelId || ''}:${current.showTotal}${current.showAvg}${current.showToday}`}
        club={current}
        premium={premium}
        channels={channels}
        channelsLoaded={channelsLoaded}
        channelError={channelError}
        message={editorMessage?.circleId === current.circleId ? editorMessage : null}
        onMessage={(next) => setEditorMessage(next ? { circleId: current.circleId, ...next } : null)}
        reload={reload}
      />
    ) : (
      <div className="club-editor empty"><p className="muted">No clubs yet. Add one with its uma.moe circle ID.</p></div>
    )}
  </section>
}

function ClubEditor({
  club,
  premium,
  channels,
  channelsLoaded,
  channelError,
  message,
  onMessage,
  reload,
}: {
  club: Club
  premium: boolean
  channels: DiscordChannel[]
  channelsLoaded: boolean
  channelError: string
  message: { text: string; error?: boolean } | null
  onMessage: (message: { text: string; error?: boolean } | null) => void
  reload: () => Promise<void>
}) {
  const savedFormat: LeaderboardFormat = premium && club.leaderboardFormat !== 'embed' ? 'image' : 'embed'
  const savedReport = club.reportChannelId || ''
  const savedBoard = club.leaderboardChannelId || ''
  const [dynamic, setDynamic] = useState(club.dynamicRequirement === true)
  const [grade, setGrade] = useState(club.rankGrade || '')
  // The tier followed: the club rank picked above, else the one the bot already follows.
  const followTier = rankGradeOptions.find((option) => option.value === grade)?.label || club.targetTier || ''
  const [colors, setColors] = useState<{ a: string; b: string } | null>(
    club.cardColor ? { a: club.cardColor, b: club.cardColor2 || club.cardColor } : null,
  )
  const [format, setFormat] = useState<LeaderboardFormat>(savedFormat)
  const [columns, setColumns] = useState({
    showTotal: club.showTotal !== false,
    showAvg: club.showAvg !== false,
    showToday: club.showToday !== false,
  })
  const [boardChannel, setBoardChannel] = useState(savedBoard)
  const [reportChannel, setReportChannel] = useState(savedReport)
  const [busy, setBusy] = useState(false)
  const setMessage = onMessage

  const boardMoves = Boolean(boardChannel) && boardChannel !== savedBoard
  const noChannels = channelsLoaded && !channels.length

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') || '').trim()
    if (boardMoves && savedBoard && !confirm(
      `Post ${name}'s leaderboard in ${channelLabel(channels, boardChannel)}? The one in ${channelLabel(channels, savedBoard)} will be deleted.`,
    )) return
    setBusy(true)
    setMessage(null)
    try {
      await api.staffUpdateClub(club.circleId, {
        name,
        dailyTarget: Number(form.get('dailyTarget')),
        severeRatio: Number(form.get('severeRatio')),
        inactiveDays: Number(form.get('inactiveDays')),
        promotionEnabled: form.get('promotionEnabled') === 'on',
        dynamicRequirement: dynamic,
        rankGrade: String(form.get('rankGrade') || '') || null,
        // Colors left at the theme's own aren't a choice; saving them would pin the card to this theme.
        ...(colors && !sameColors(colors, themeCardColors())
          ? { cardColor: colors.a, cardColor2: colors.b }
          : { cardColor: null, cardColor2: null }),
      })
      const patch: ClubPostingPatch = {}
      if (premium && format !== savedFormat) patch.leaderboardFormat = format
      if (columns.showTotal !== (club.showTotal !== false)) patch.showTotal = columns.showTotal
      if (columns.showAvg !== (club.showAvg !== false)) patch.showAvg = columns.showAvg
      if (columns.showToday !== (club.showToday !== false)) patch.showToday = columns.showToday
      if (reportChannel !== savedReport) patch.reportChannelId = reportChannel || null
      if (boardMoves) patch.leaderboardChannelId = boardChannel
      if (Object.keys(patch).length) await api.staffSaveLeaderboard(club.circleId, patch)
      setMessage({
        text: boardMoves
          ? `Saved ${name}. The leaderboard is now posted in ${channelLabel(channels, boardChannel)}.`
          : `Saved ${name}.`,
      })
      await reload()
    } catch (reason) {
      setMessage({ text: (reason as Error).message, error: true })
    } finally {
      setBusy(false)
    }
  }

  const reportTarget = reportChannel === 'off'
    ? 'No report is posted.'
    : reportChannel
      ? `Posted in ${channelLabel(channels, reportChannel)}.`
      : boardChannel
        ? `Posted in ${channelLabel(channels, boardChannel)}, with the leaderboard.`
        : 'Not posted until the club has a leaderboard channel, or you pick a channel here.'

  return <form className="club-editor" onSubmit={submit}>
    <header className="club-editor-head">
      <div>
        <p className="eyebrow">Editing</p>
        <h2>{club.name}</h2>
        <small className="id">Circle {club.circleId}</small>
      </div>
      <a className="club-editor-link" href={`https://uma.moe/circles/${club.circleId}`} target="_blank" rel="noreferrer">uma.moe ↗</a>
    </header>

    <SettingsGroup title="Profile" hint="How the club looks on the public overview and Apply pages.">
      <div className="settings-grid">
        <label>Display name<input name="name" required defaultValue={club.name} /></label>
        <label>Club rank
          <select name="rankGrade" value={grade} onChange={(event) => setGrade(event.target.value)}>
            <option value="">No rank badge</option>
            {rankGradeOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
      </div>
      <div className="color-field">
        <span
          className="color-preview"
          style={{ background: colors ? `linear-gradient(160deg, ${colors.b}, ${colors.a})` : 'linear-gradient(160deg, var(--club-card-2), var(--club-card))' }}
          aria-hidden="true"
        >{club.name}</span>
        {colors ? (
          <>
            <label>Card color<input type="color" value={colors.a} onChange={(event) => setColors({ ...colors, a: event.target.value })} /></label>
            <label>Gradient<input type="color" value={colors.b} onChange={(event) => setColors({ ...colors, b: event.target.value })} /></label>
            <button type="button" className="link-button" onClick={() => setColors(null)}>Use site theme</button>
          </>
        ) : (
          <>
            <span className="muted">Card uses the site theme colors.</span>
            <button type="button" onClick={() => setColors(themeCardColors())}>Pick colors</button>
          </>
        )}
      </div>
    </SettingsGroup>

    <SettingsGroup title="Requirements" hint="Used by the overview bands, the planner and promotion candidates.">
      <label className="switch-row">
        <input type="checkbox" checked={dynamic} onChange={(event) => setDynamic(event.target.checked)} />
        <span>
          <strong>Follow the uma.moe rank threshold</strong>
          <small>
            {followTier
              ? `Uses uma.moe's live fans-per-day threshold for ${followTier} (the club rank above), split across 30 members.`
              : 'Pick a club rank above first. Uses its live fans-per-day threshold from uma.moe, split across 30 members.'}
            {dynamic && club.dynamicRequirement ? ` Live value: ${number.format(club.dailyTarget)} / member / day.` : ''}
            {' '}This is also the bot's target in Discord.
          </small>
        </span>
      </label>
      <div className="settings-grid three">
        <label>{dynamic ? 'Fallback daily requirement' : 'Daily requirement'}
          <input name="dailyTarget" type="number" min="0" required defaultValue={club.storedDailyTarget ?? club.dailyTarget} />
          <small>Fans per member per day</small>
        </label>
        <label>Severe below
          <input name="severeRatio" type="number" min="0" max="1" step=".05" defaultValue={club.severeRatio || .5} />
          <small>Share of the requirement, 0 to 1</small>
        </label>
        <label>Inactive after
          <input name="inactiveDays" type="number" min="1" defaultValue={club.inactiveDays || 3} />
          <small>Days with no fans gained</small>
        </label>
      </div>
      <label className="switch-row">
        <input name="promotionEnabled" type="checkbox" defaultChecked={club.promotionEnabled ?? true} />
        <span>
          <strong>Flag promotion candidates</strong>
          <small>Members on pace for the next rank's requirement are flagged. Turn off for your top club.</small>
        </span>
      </label>
    </SettingsGroup>

    <SettingsGroup
      title="Discord posts"
      hint="The auto-updating leaderboard and the end-of-month report."
      aside={!premium ? <span className="premium-pill" title="Run /premium in Discord to upgrade">Premium perks locked</span> : null}
    >
      {channelError ? <p className="notice error">{channelError} You can still post the leaderboard with <code>/club setleaderboardchannel</code>.</p> : null}
      <div className="settings-grid">
        <label>Leaderboard channel
          <ChannelSelect
            name="leaderboardChannel"
            channels={channels}
            value={boardChannel}
            onChange={setBoardChannel}
            disabled={!channelsLoaded || noChannels}
            fixed={savedBoard ? [] : [{ value: '', label: channelsLoaded ? 'Not posted yet, pick a channel' : 'Loading channels…' }]}
          />
          <small>{boardMoves
            ? `Saving posts the leaderboard in ${channelLabel(channels, boardChannel)}${savedBoard ? ` and deletes the one in ${channelLabel(channels, savedBoard)}` : ''}.`
            : savedBoard ? 'Updates on its own. Pick another channel to move it.' : 'Pick a channel and save to post it.'}</small>
        </label>
        <label>Monthly report
          <ChannelSelect
            name="reportChannel"
            channels={channels}
            value={reportChannel}
            onChange={setReportChannel}
            disabled={!channelsLoaded}
            fixed={[{ value: '', label: 'Same channel as the leaderboard' }, { value: 'off', label: "Don't post a report" }]}
          />
          <small>{reportTarget} Sent on the 1st, after the monthly tally.{premium ? '' : ' Free servers get a one-line summary.'}</small>
        </label>
      </div>
      <fieldset className="format-choice">
        <legend>Leaderboard style</legend>
        <label className={`format-option ${format === 'image' ? 'active' : ''} ${premium ? '' : 'locked'}`}>
          <input type="radio" name="leaderboardFormat" value="image" checked={format === 'image'} disabled={!premium} onChange={() => setFormat('image')} />
          <span>
            <strong>Image {premium ? null : <em className="premium-pill">Premium</em>}</strong>
            <small>A picture board with rank movement and a pace column for every trainer.</small>
          </span>
        </label>
        <label className={`format-option ${format === 'embed' ? 'active' : ''}`}>
          <input type="radio" name="leaderboardFormat" value="embed" checked={format === 'embed'} onChange={() => setFormat('embed')} />
          <span>
            <strong>Text embed</strong>
            <small>A plain Discord embed. You choose the columns.</small>
          </span>
        </label>
      </fieldset>
      {format === 'embed' ? (
        <div className="column-checks" role="group" aria-label="Embed columns">
          <span>Columns</span>
          <label className="check"><input type="checkbox" checked={columns.showTotal} onChange={(event) => setColumns({ ...columns, showTotal: event.target.checked })} /> Total</label>
          <label className="check"><input type="checkbox" checked={columns.showAvg} onChange={(event) => setColumns({ ...columns, showAvg: event.target.checked })} /> Daily average</label>
          <label className="check"><input type="checkbox" checked={columns.showToday} onChange={(event) => setColumns({ ...columns, showToday: event.target.checked })} /> Today</label>
        </div>
      ) : null}
    </SettingsGroup>

    <footer className="club-editor-save">
      {message ? <p className={`notice ${message.error ? 'error' : ''}`} role="status">{message.text}</p> : <span />}
      <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
    </footer>
  </form>
}

// The board's dark panel, so the preview shows the tag as it will look on the image.
const TAG_PREVIEW_BG = '#181b24'
const TAG_DEFAULT_COLOR = '#f5b400'

function NameTagForm({ site, busy, onSave }: { site: SiteInfo; busy: boolean; onSave: (tag: string, color: string) => void }) {
  const [tag, setTag] = useState(site.nameTag || '')
  const [color, setColor] = useState(site.nameTagColor || '')
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    onSave(tag.trim(), color)
  }
  return <form className="name-tag-form" onSubmit={submit}>
    <div className="inline-form">
      <input name="nameTag" aria-label="Club tag" value={tag} onChange={(event) => setTag(event.target.value)} placeholder="@BUNS" maxLength={16} autoComplete="off" spellCheck={false} />
      <button className="primary" disabled={busy}>Save tag</button>
    </div>
    <div className="color-field">
      <span className="tag-preview" style={{ background: TAG_PREVIEW_BG }} aria-hidden="true">
        Trainer<b style={color ? { color } : undefined}>{tag.trim() || '@TAG'}</b>
      </span>
      {color ? (
        <>
          <label>Tag color<input type="color" value={color} onChange={(event) => setColor(event.target.value)} /></label>
          <button type="button" className="link-button" onClick={() => setColor('')}>Use each club's card color</button>
        </>
      ) : (
        <>
          <span className="muted">Each club's tag uses its card color.</span>
          <button type="button" onClick={() => setColor(TAG_DEFAULT_COLOR)}>Pick one color for all clubs</button>
        </>
      )}
    </div>
  </form>
}

function SiteSettings({
  theme,
  applyWebhookUrl,
  site,
  canRenameSite,
  premium,
  reload,
}: {
  theme: string
  applyWebhookUrl: string
  site: SiteInfo | null
  canRenameSite: boolean
  premium: boolean
  reload: () => Promise<void>
}) {
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)

  const run = async (work: () => Promise<string | void>) => {
    setBusy(true)
    setMessage(null)
    try {
      const text = await work()
      if (text) setMessage({ text })
    } catch (reason) {
      setMessage({ text: (reason as Error).message, error: true })
    } finally {
      setBusy(false)
    }
  }

  const saveTheme = (next: string) => run(async () => {
    const saved = await api.staffSaveTheme(next)
    applySiteTheme(saved.theme)
    await reload()
    return `Theme set to ${THEMES.find((item) => item.id === saved.theme)?.label || saved.theme}.`
  })

  const saveSlug = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const slug = String(new FormData(event.currentTarget).get('slug') || '').trim()
    if (slug && !confirm(`Change this site's address to /g/${slug.toLowerCase()}? The old link will stop working.`)) return
    setBusy(true)
    try {
      const saved = await api.staffSaveSlug(slug)
      // The address this page is on just changed, so move to the same page at the new one.
      window.location.assign(`${saved.path}${restPath(window.location.pathname)}${window.location.search}`)
    } catch (reason) {
      setMessage({ text: (reason as Error).message, error: true })
      setBusy(false)
    }
  }

  const saveName = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget).get('siteName') || '').trim()
    void run(async () => {
      const saved = await api.staffSaveSiteName(name)
      await reload()
      return saved.siteName
        ? `The public page is now titled ${saved.siteName}.`
        : `The public page uses the server name${site?.serverName ? `, ${site.serverName}` : ''}.`
    })
  }

  const saveWebhook = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const url = String(new FormData(event.currentTarget).get('applyWebhookUrl') || '').trim()
    void run(async () => {
      await api.staffSaveWebhook(url)
      await reload()
      return url ? 'New applications will be posted to that Discord channel.' : 'Application webhook cleared.'
    })
  }

  const saveNameTag = (tag: string, color: string) => {
    void run(async () => {
      const saved = await api.staffSaveNameTag(tag, color)
      await reload()
      if (!saved.nameTag) return 'Club tag cleared.'
      return saved.nameTagColor
        ? `Saved. ${saved.nameTag} is now drawn in that color on every club's image leaderboard.`
        : `Saved. ${saved.nameTag} is now drawn in each club's card color on the image leaderboards.`
    })
  }

  return <section className="panel settings-card">
    {site ? (
      <SettingsGroup title="Site name" hint="The title at the top of the public page. Leave it empty to use the Discord server's name.">
        <form className="inline-form" key={site.siteName} onSubmit={saveName}>
          <input name="siteName" aria-label="Site name" defaultValue={site.siteName} placeholder={site.serverName || 'Server name'} maxLength={60} autoComplete="off" />
          <button className="primary" disabled={busy}>Save name</button>
        </form>
      </SettingsGroup>
    ) : null}
    <SettingsGroup title="Color theme" hint="Used on the public site and these staff pages, for everyone.">
      <div className="theme-grid">
        {THEMES.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`theme-swatch ${theme === item.id ? 'active' : ''}`}
            aria-pressed={theme === item.id}
            disabled={busy}
            onClick={() => void saveTheme(item.id)}
          >
            <span className="theme-swatch-chip" style={{ background: item.swatch }} />
            <strong>{item.label}</strong>
            <small>{item.hint}</small>
          </button>
        ))}
      </div>
    </SettingsGroup>
    {canRenameSite && site ? (
      <SettingsGroup title="Site address" hint="Use 3 to 32 letters, numbers or dashes. Leave it empty to go back to the server number.">
        <form className="inline-form" key={site.slug || ''} onSubmit={saveSlug}>
          <label className="prefixed-input">
            <span>/g/</span>
            <input name="slug" aria-label="URL name" defaultValue={site.slug || ''} placeholder={site.guildId} maxLength={40} autoComplete="off" spellCheck={false} />
          </label>
          <button className="primary" disabled={busy}>Save address</button>
        </form>
        <p className="muted small">Renaming breaks old links, so update any you've shared.</p>
      </SettingsGroup>
    ) : null}
    {site ? (
      <SettingsGroup
        title="Club tag"
        hint={`The tag members add to their in-game name, like @BUNS. On image leaderboards it is drawn in color, with a count of who wears it.${premium ? '' : ' Image leaderboards are a premium feature.'}`}
      >
        <NameTagForm key={`${site.nameTag || ''}|${site.nameTagColor || ''}`} site={site} busy={busy} onSave={saveNameTag} />
      </SettingsGroup>
    ) : null}
    <SettingsGroup title="Applications channel" hint="In the Discord channel for applications, create a webhook and paste its URL. Each new application is posted there.">
      <form className="inline-form" key={applyWebhookUrl} onSubmit={saveWebhook}>
        <input name="applyWebhookUrl" aria-label="Webhook URL" type="url" defaultValue={applyWebhookUrl} placeholder="https://discord.com/api/webhooks/…" autoComplete="off" spellCheck={false} />
        <button className="primary" disabled={busy}>Save webhook</button>
      </form>
    </SettingsGroup>
    {message ? <p className={`notice ${message.error ? 'error' : ''}`} role="status">{message.text}</p> : null}
  </section>
}

function StaffAccessSettings({
  members,
  directory,
  staff,
  reload,
}: {
  members: Member[]
  directory: MemberDirectoryRow[]
  staff: StaffPerson[]
  reload: () => Promise<void>
}) {
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const staffIds = new Set(staff.map((row) => row.discordId))
  const byUma = new Map<string, { ign: string; discordId: string }>()
  for (const member of members) {
    if (member.discordId && !staffIds.has(member.discordId)) {
      byUma.set(member.umaId, { ign: member.ign, discordId: member.discordId })
    }
  }
  for (const row of directory) {
    if (row.discordId && !staffIds.has(row.discordId) && !byUma.has(row.umaId)) {
      byUma.set(row.umaId, { ign: row.ign, discordId: row.discordId })
    }
  }
  const candidates = [...byUma.entries()].map(([umaId, value]) => ({ umaId, ...value }))
    .sort((a, b) => a.ign.localeCompare(b.ign))

  const promote = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const formEl = event.currentTarget
    const discordId = String(new FormData(formEl).get('discordId') || '')
    const selected = candidates.find((item) => item.discordId === discordId)
    if (!discordId) return
    setBusy(true)
    try {
      await api.staffAddStaff({ discordId, label: selected?.ign || 'Staff' })
      setMessage({ text: `Promoted ${selected?.ign || discordId} to staff.` })
      formEl.reset()
      await reload()
    } catch (reason) {
      setMessage({ text: (reason as Error).message, error: true })
    } finally {
      setBusy(false)
    }
  }

  const demote = async (row: StaffPerson) => {
    if (!confirm(`Demote ${row.label || row.discordId} from staff?`)) return
    setBusy(true)
    try {
      await api.staffRemoveStaff(row.discordId)
      setMessage({ text: `Removed ${row.label || row.discordId} from staff.` })
      await reload()
    } catch (reason) {
      setMessage({ text: (reason as Error).message, error: true })
    } finally {
      setBusy(false)
    }
  }

  return <section className="panel settings-card">
    <SettingsGroup
      title={`Staff · ${staff.length}`}
      hint="Staff sign in at /staff with Discord. Server admins with the tazuna-admin-role can always sign in."
    >
      <ul className="staff-list">
        {staff.map((row) => (
          <li key={row.discordId}>
            <span className="staff-avatar" aria-hidden="true">{(row.label || '?').slice(0, 1).toUpperCase()}</span>
            <span className="staff-who">
              <strong>{row.label}</strong>
              <small className="id">{row.discordId}</small>
            </span>
            <span className={`staff-role ${row.source}`}>{row.source === 'owner' ? 'Owner' : 'Staff'}</span>
            {row.source === 'staff'
              ? <button type="button" className="danger-link" disabled={busy} onClick={() => void demote(row)}>Remove</button>
              : <span className="muted small">Set by the bot owner</span>}
          </li>
        ))}
      </ul>
    </SettingsGroup>
    <SettingsGroup title="Add staff" hint="Pick a member whose Discord ID is saved on Overview.">
      <form className="inline-form" onSubmit={promote}>
        <select name="discordId" aria-label="Member" required defaultValue="" disabled={!candidates.length}>
          <option value="">{candidates.length ? 'Choose a member' : 'No linked members left to add'}</option>
          {candidates.map((item) => <option key={item.umaId} value={item.discordId}>{item.ign} · {item.discordId}</option>)}
        </select>
        <button className="primary" disabled={busy || !candidates.length}>Add to staff</button>
      </form>
    </SettingsGroup>
    {message ? <p className={`notice ${message.error ? 'error' : ''}`} role="status">{message.text}</p> : null}
  </section>
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

/** This month in Japan time, which is how the bot counts birthdays. */
function jstMonth() {
  return new Date(Date.now() + 9 * 3600 * 1000).getUTCMonth() + 1
}

function formatMemberBirthday(member: { month: number; day: number | null }) {
  const month = MONTHS[member.month - 1] || '?'
  return member.day ? `${month.slice(0, 3)} ${member.day}` : `${month} · month only`
}

/** Settings → Birthdays: where Tazuna posts the wishes and the monthly list. */
function BirthdaySetupPanel() {
  const [data, setData] = useState<BirthdayPayload | null>(null)
  const [channels, setChannels] = useState<DiscordChannel[]>([])
  const [channelError, setChannelError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [draft, setDraft] = useState<{ enabled: boolean; channelId: string } | null>(null)
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)

  const adopt = (payload: BirthdayPayload) => {
    setData(payload)
    setDraft({ enabled: payload.settings.enabled, channelId: payload.settings.channelId || '' })
  }

  useEffect(() => {
    let live = true
    api.staffBirthdays()
      .then((payload) => { if (live) adopt(payload) })
      .catch((reason) => { if (live) setLoadError((reason as Error).message) })
    api.staffChannels()
      .then((payload) => {
        if (!live) return
        setChannels(payload.channels || [])
        setChannelError(payload.error || '')
      })
      .catch((reason) => { if (live) setChannelError((reason as Error).message) })
    return () => { live = false }
  }, [])

  const run = async (work: () => Promise<string>) => {
    setBusy(true)
    setMessage(null)
    try {
      setMessage({ text: await work() })
    } catch (reason) {
      setMessage({ text: (reason as Error).message, error: true })
    } finally {
      setBusy(false)
    }
  }

  if (loadError) return <section className="panel settings-card"><p className="notice error">{loadError}</p></section>
  if (!data || !draft) return <section className="panel settings-card"><p className="muted birthday-loading">Loading birthdays…</p></section>

  const dirty = draft.enabled !== data.settings.enabled || draft.channelId !== (data.settings.channelId || '')

  const saveSettings = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void run(async () => {
      const saved = await api.staffSaveBirthdaySettings({ enabled: draft.enabled, channelId: draft.channelId || null })
      adopt(saved)
      if (!saved.settings.enabled) return 'Birthday wishes are off. Saved birthdays are kept.'
      if (!saved.settings.channelId) return 'Saved. Pick a channel so Tazuna knows where to post.'
      return `Saved. ${channelLabel(channels, saved.settings.channelId)} now has this month's birthday list, and wishes go there at midnight Japan time.`
    })
  }

  const sendTest = () => void run(async () => {
    const result = await api.staffTestBirthdayWish()
    const where = channelLabel(channels, data.settings.channelId)
    if (result.hasOshi && result.asPersona === false) {
      return `Test wish posted in ${where} by Tazuna. Your oshi couldn't post it as itself because Tazuna doesn't have Manage Webhooks in that channel. No coins were given.`
    }
    if (result.asPersona) return `Test wish posted in ${where} by your oshi. No coins were given.`
    return `Test wish posted in ${where}. No coins were given.`
  })

  return <section className="panel settings-card">
    <SettingsGroup
      title="Birthday wishes"
      hint={<>Members save a birthday in Discord with <code>/birthday set</code>, either the month only or the month and day. The year is never asked. A full date gets its own post and {data.coins.fullDate.toLocaleString()} GambaCoins on the day; month only members get their own post and {data.coins.monthOnly.toLocaleString()} coins on the 1st. Days count in Japan time (UTC+9). The gift is paid once a year per member.</>}
    >
      <form className="birthday-settings" onSubmit={saveSettings}>
        <label className="switch-row">
          <input type="checkbox" checked={draft.enabled} onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })} />
          <span>
            <strong>Send birthday wishes in this server</strong>
            <small>Turning this off stops the posts and gifts here. Saved birthdays are kept.</small>
          </span>
        </label>
        <label>Birthday channel
          <ChannelSelect
            name="birthdayChannel"
            channels={channels}
            value={draft.channelId}
            onChange={(value) => setDraft({ ...draft, channelId: value })}
            fixed={[{ value: '', label: 'Pick a channel' }]}
            disabled={!draft.enabled}
          />
          <small>Tazuna keeps this month's birthday list at the top and posts the wishes under it. On the 1st, last month's list and wishes are deleted. A channel only Tazuna posts in works best. Give Tazuna <strong>Manage Webhooks</strong> there so each member's oshi uma posts their wish under its own name and portrait; without it, Tazuna posts them. Admins can also run <code>/setbirthdaychannel</code> in Discord.</small>
        </label>
        {channelError ? <p className="notice error">{channelError}</p> : null}
        <div className="birthday-actions">
          <button className="primary" disabled={busy || !dirty}>Save</button>
          <button type="button" disabled={busy || dirty || !data.settings.channelId} onClick={sendTest} title={data.settings.channelId ? '' : 'Save a channel first'}>Send a test wish</button>
          <span className="muted small">{data.members.length} member{data.members.length === 1 ? '' : 's'} saved a birthday. See them on Overview.</span>
        </div>
      </form>
    </SettingsGroup>
    {message ? <p className={`notice ${message.error ? 'error' : ''}`} role="status">{message.text}</p> : null}
  </section>
}

/** Overview card: one month of birthdays at a time, with edit and clear for staff. */
function BirthdaysCard() {
  const [data, setData] = useState<BirthdayPayload | null>(null)
  const [hidden, setHidden] = useState(false)
  const [month, setMonth] = useState(jstMonth)
  const [filter, setFilter] = useState('')
  const [editing, setEditing] = useState<{ discordId: string; month: number; day: string } | null>(null)
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    api.staffBirthdays()
      .then((payload) => { if (live) setData(payload) })
      .catch(() => { if (live) setHidden(true) })
    return () => { live = false }
  }, [])

  if (hidden || !data) return null

  const run = async (work: () => Promise<string>) => {
    setBusy(true)
    setMessage(null)
    try {
      setMessage({ text: await work() })
    } catch (reason) {
      setMessage({ text: (reason as Error).message, error: true })
    } finally {
      setBusy(false)
    }
  }

  const saveMember = (member: BirthdayMember) => {
    if (!editing) return
    const day = editing.day.trim() ? Number(editing.day) : null
    const next = { month: editing.month, day }
    void run(async () => {
      setData(await api.staffSaveMemberBirthday(member.discordId, next.month, next.day))
      setEditing(null)
      return `${member.displayName || member.discordId}'s birthday is now ${formatMemberBirthday(next)}.`
    })
  }

  const clearMember = (member: BirthdayMember) => {
    if (!confirm(`Clear ${member.displayName || member.discordId}'s birthday? They can register it again with /birthday set.`)) return
    void run(async () => {
      setData(await api.staffClearMemberBirthday(member.discordId))
      return `Cleared. ${member.displayName || member.discordId} can register again with /birthday set.`
    })
  }

  const query = filter.trim().toLowerCase()
  const searching = query.length > 0
  const counts = MONTHS.map((_, index) => data.members.filter((member) => member.month === index + 1).length)
  const shown = searching
    ? data.members.filter((member) => (member.displayName || '').toLowerCase().includes(query)
      || member.discordId.includes(query)
      || (member.oshi || '').toLowerCase().includes(query))
    : data.members.filter((member) => member.month === month)
  const today = jstMonth()

  return <section className="panel birthdays-card">
    <div className="section-heading">
      <div><p className="eyebrow">Birthdays · {data.members.length} saved</p><h2>{searching ? 'Search results' : `${MONTHS[month - 1]} birthdays`}</h2></div>
      <p>Members save their own with <code>/birthday set</code>. Only staff can change one after the first {data.fixWindowHours} hours.</p>
    </div>
    <div className="birthday-toolbar">
      <div className="birthday-months" role="tablist" aria-label="Month">
        {MONTHS.map((name, index) => (
          <button
            type="button"
            key={name}
            role="tab"
            aria-selected={!searching && month === index + 1}
            className={`${!searching && month === index + 1 ? 'active' : ''} ${today === index + 1 ? 'now' : ''}`}
            onClick={() => { setMonth(index + 1); setFilter('') }}
          >
            {name.slice(0, 3)}{counts[index] ? <small>{counts[index]}</small> : null}
          </button>
        ))}
      </div>
      <input className="birthday-filter" type="search" placeholder="Find a member or oshi" value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Find a member" />
    </div>
    {shown.length === 0 ? (
      <p className="muted birthday-empty">{searching ? `Nobody matches “${filter}”.` : `No birthdays in ${MONTHS[month - 1]} yet.`}</p>
    ) : (
      <ul className="birthday-list">
        {shown.map((member) => {
          const isEditing = editing?.discordId === member.discordId
          return <li key={member.discordId}>
            <span className="birthday-date">
              <strong>{member.day ? member.day : '–'}</strong>
              <small>{MONTHS[member.month - 1]?.slice(0, 3)}</small>
            </span>
            <span className="staff-who">
              <strong>{member.displayName || 'Unknown member'}{!member.showInList ? <em className="birthday-tag">hidden from list</em> : null}{member.giftThisYear ? <em className="birthday-tag gift">gift sent</em> : null}</strong>
              <small className="id">{member.discordId}{member.oshi ? ` · oshi ${member.oshi}` : ''}{member.day ? '' : ' · month only'}</small>
            </span>
            {isEditing ? (
              <span className="birthday-edit">
                <select aria-label="Month" value={editing.month} onChange={(event) => setEditing({ ...editing, month: Number(event.target.value) })}>
                  {MONTHS.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}
                </select>
                <input aria-label="Day" type="number" min={1} max={MONTH_DAYS[editing.month - 1]} placeholder="Day" value={editing.day} onChange={(event) => setEditing({ ...editing, day: event.target.value })} />
                <button type="button" className="primary" disabled={busy} onClick={() => saveMember(member)}>Save</button>
                <button type="button" disabled={busy} onClick={() => setEditing(null)}>Cancel</button>
              </span>
            ) : (
              <span className="birthday-row-actions">
                <button type="button" className="link-button" disabled={busy} onClick={() => setEditing({ discordId: member.discordId, month: member.month, day: member.day ? String(member.day) : '' })}>Edit</button>
                <button type="button" className="danger-link" disabled={busy} onClick={() => clearMember(member)}>Clear</button>
              </span>
            )}
          </li>
        })}
      </ul>
    )}
    {message ? <p className={`notice ${message.error ? 'error' : ''}`} role="status">{message.text}</p> : null}
  </section>
}

type PlannerEntity = {
  key: string
  kind: 'member' | 'applicant'
  umaId: string
  name: string
  meta: string
  fallback: string
  sortValue: number
  band?: Band | null
  reason?: string
}

type PlannerSort = 'weakest' | 'fans' | 'moved'
type PlannerBandFilter = 'all' | 'promotion' | 'under' | 'severe' | 'inactive'

const BELOW_BANDS = new Set<Band>(['under', 'severe', 'inactive'])
const BAND_ORDER: Record<Band, number> = { severe: 0, inactive: 1, under: 2, meeting: 3, promotion: 4 }
const BAND_LABEL: Record<Band, string> = {
  promotion: 'Promotion candidate',
  meeting: 'Meeting the daily requirement',
  under: 'Under the daily requirement',
  severe: 'Severely under',
  inactive: 'Inactive',
}

function bandTitle(band?: Band | null, reason?: string) {
  if (!band) return reason || ''
  return reason ? `${BAND_LABEL[band]} · ${reason}` : BAND_LABEL[band]
}
const PLANNER_VIEW_KEY = 'planner-view'

const plannerCollision: CollisionDetection = (args) => {
  const hits = pointerWithin(args)
  return hits.length ? hits : rectIntersection(args)
}

function readPlannerView(): 'board' | 'checklist' {
  try {
    return localStorage.getItem(PLANNER_VIEW_KEY) === 'checklist' ? 'checklist' : 'board'
  } catch {
    return 'board'
  }
}

function membersByUmaId(members: Member[]): Map<string, Member[]> {
  const map = new Map<string, Member[]>()
  for (const member of members) {
    const list = map.get(member.umaId) || []
    list.push(member)
    map.set(member.umaId, list)
  }
  return map
}

function isClubDestination(destination: string) {
  return destination !== 'kick' && destination !== 'waitlist' && destination !== 'applicants' && destination !== 'unassigned'
}

function pickLiveMember(copies: Member[], plannedDest?: string): Member {
  if (plannedDest && isClubDestination(plannedDest)) {
    const atDest = copies.find((member) => member.circleId === plannedDest)
    if (atDest) return atDest
  }
  return [...copies].sort((a, b) => {
    const byFans = b.dailyAverage - a.dailyAverage
    if (byFans !== 0) return byFans
    return String(b.lastUpdatedAt || '').localeCompare(String(a.lastUpdatedAt || ''))
  })[0]
}

function uniqueLiveMembers(members: Member[], assignments: Assignment[]): Member[] {
  const destByUma = new Map(
    assignments.filter((item) => item.entityType === 'member').map((item) => [item.entityId, item.destination]),
  )
  return [...membersByUmaId(members).values()].map((copies) => pickLiveMember(copies, destByUma.get(copies[0].umaId)))
}

const NO_DIRECTORY: MemberDirectoryRow[] = []

function assignmentOrigin(item: Assignment, directory: MemberDirectoryRow[] = []): string | null {
  if (item.fromCircleId) return item.fromCircleId
  const row = directory.find((entry) => entry.umaId === item.entityId)
  return row?.currentCircleId || row?.lastCircleId || null
}

/**
 * A planned move is complete only once uma.moe shows the player in the destination club.
 * A kick is complete only once the player is gone from a source club whose roster actually
 * loaded, so a month rollover or failed fetch never wipes the plan.
 */
function pruneCompletedAssignments(
  assignments: Assignment[],
  members: Member[],
  directory: MemberDirectoryRow[] = [],
): Assignment[] {
  const copies = membersByUmaId(members)
  const loadedClubs = new Set(members.map((member) => member.circleId).filter(Boolean))
  return assignments.filter((item) => {
    const dest = item.destination === 'unassigned' ? 'applicants' : item.destination
    const homes = copies.get(item.entityId) || []
    if (dest === 'kick') {
      if (homes.length > 0) return true
      const from = assignmentOrigin(item, directory)
      return !(from && loadedClubs.has(from))
    }
    if (!isClubDestination(dest)) return true
    return !homes.some((member) => member.circleId === dest)
  })
}

/** Cards for planned member moves whose player is missing from the current uma.moe rosters. */
function pendingMemberEntities(
  assignments: Assignment[],
  members: Member[],
  directory: MemberDirectoryRow[] = [],
): PlannerEntity[] {
  const live = new Set(members.map((member) => member.umaId))
  return assignments
    .filter((item) => item.entityType === 'member' && !live.has(item.entityId))
    .map((item) => {
      const row = directory.find((entry) => entry.umaId === item.entityId)
      return {
        key: `member:${item.entityId}`,
        kind: 'member' as const,
        umaId: item.entityId,
        name: item.name || row?.ign || item.entityId,
        meta: 'Not in uma.moe data yet',
        fallback: assignmentOrigin(item, directory) || 'applicants',
        sortValue: 0,
        band: null,
        reason: 'Planned move — waiting for uma.moe to show this player',
      }
    })
}

function assignmentsEqual(left: Assignment[], right: Assignment[]) {
  if (left.length !== right.length) return false
  const signature = (items: Assignment[]) => items
    .map((item) => `${item.entityType}:${item.entityId}:${item.destination}:${item.position}`)
    .sort()
    .join('|')
  return signature(left) === signature(right)
}

function copyUmaId(umaId: string) {
  void navigator.clipboard.writeText(umaId).catch(() => undefined)
}

function CopyIdButton({ umaId }: { umaId: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="id-copy"
      onClick={() => {
        copyUmaId(umaId)
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1200)
      }}
    >
      {copied ? 'Copied' : umaId}
    </button>
  )
}

function CopyTextButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="copy-all"
      onClick={() => {
        void navigator.clipboard.writeText(text).catch(() => undefined)
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1200)
      }}
    >
      {copied ? 'Copied' : label}
    </button>
  )
}

function byName(a: PlannerEntity, b: PlannerEntity) {
  return a.name.localeCompare(b.name)
}

function checklistMessage(clubName: string, kicks: PlannerEntity[], invites: PlannerEntity[]) {
  const lines = [clubName, '', 'Kick']
  if (!kicks.length) lines.push('None')
  else kicks.forEach((entity) => lines.push(entity.name))
  lines.push('', 'Invite')
  if (!invites.length) lines.push('None')
  else invites.forEach((entity) => lines.push(`${entity.name} — ${entity.umaId}`))
  return lines.join('\n')
}

function comparePlannerEntities(
  a: PlannerEntity,
  b: PlannerEntity,
  sortMode: PlannerSort,
  destination: (entity: PlannerEntity) => string,
) {
  if (sortMode === 'moved') {
    const aMoved = destination(a) !== a.fallback ? 1 : 0
    const bMoved = destination(b) !== b.fallback ? 1 : 0
    if (aMoved !== bMoved) return bMoved - aMoved
    return b.sortValue - a.sortValue
  }
  if (sortMode === 'fans') return b.sortValue - a.sortValue
  const aRank = a.band ? BAND_ORDER[a.band] : 5
  const bRank = b.band ? BAND_ORDER[b.band] : 5
  if (aRank !== bRank) return aRank - bRank
  return a.sortValue - b.sortValue
}

function ActionChecklist({
  clubs,
  entities,
  destination,
  focusClubId,
}: {
  clubs: Club[]
  entities: PlannerEntity[]
  destination: (entity: PlannerEntity) => string
  focusClubId: string | 'all'
}) {
  const visibleClubs = focusClubId === 'all' ? clubs : clubs.filter((club) => club.circleId === focusClubId)
  const sections = visibleClubs.map((club) => {
    const invites = entities.filter((entity) => {
      const dest = destination(entity)
      return dest === club.circleId && entity.fallback !== club.circleId
    }).sort(byName)
    const kicks = entities.filter((entity) => {
      if (entity.fallback !== club.circleId) return false
      const dest = destination(entity)
      return dest === 'kick' || (dest !== club.circleId && !['waitlist', 'applicants', 'unassigned'].includes(dest))
    }).sort(byName)
    return { club, invites, kicks }
  })
  const paste = sections
    .filter((section) => section.invites.length || section.kicks.length)
    .map((section) => checklistMessage(section.club.name, section.kicks, section.invites))
    .join('\n\n')
  return <div className="checklist-wrap">
    <div className="checklist-toolbar">
      <CopyTextButton text={paste || 'No planned moves.'} label="Copy all" />
    </div>
    <div className="checklist-grid">
      {sections.map(({ club, invites, kicks }) => {
        if (!invites.length && !kicks.length) {
          return <article key={club.circleId} className="checklist-club checklist-quiet">
            <h3>{club.name}</h3>
            <p>No changes</p>
          </article>
        }
        return <article key={club.circleId} className="checklist-club">
          <header>
            <h3>{club.name}</h3>
            <CopyTextButton text={checklistMessage(club.name, kicks, invites)} label="Copy" />
          </header>
          <h4 className="checklist-remove">Kick ({kicks.length})</h4>
          {kicks.length === 0 ? <p className="muted">None</p> : (
            <ul className="checklist-names">
              {kicks.map((entity) => <li key={entity.key}>{entity.name}</li>)}
            </ul>
          )}
          <h4 className="checklist-invite">Invite ({invites.length})</h4>
          {invites.length === 0 ? <p className="muted">None</p> : (
            <ul className="checklist-names">
              {invites.map((entity) => (
                <li key={entity.key}>
                  <span>{entity.name}</span>
                  <CopyIdButton umaId={entity.umaId} />
                </li>
              ))}
            </ul>
          )}
        </article>
      })}
    </div>
  </div>
}

function TrayTab({
  id,
  title,
  count,
  active,
  onSelect,
}: {
  id: string
  title: string
  count: number
  active: boolean
  onSelect: (id: string) => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `drop:${id}` })
  return (
    <button
      ref={setNodeRef}
      type="button"
      className={`tray-tab ${active ? 'active' : ''} ${isOver ? 'over' : ''}`}
      onClick={() => onSelect(id)}
    >
      {title}<span>{count}</span>
    </button>
  )
}

function StaffPlanner({
  clubs,
  members,
  applicants,
  initialAssignments,
  boardStatus,
  reload,
  directory = NO_DIRECTORY,
}: {
  clubs: Club[]
  members: Member[]
  applicants: Applicant[]
  initialAssignments: Assignment[]
  boardStatus: string
  reload: () => Promise<void>
  directory?: MemberDirectoryRow[]
}) {
  const clubNames = useMemo(() => new Map(clubs.map((club) => [club.circleId, club.name])), [clubs])
  const [checklistFilter, setChecklistFilter] = useState<string | 'all'>('all')
  const [view, setView] = useState<'board' | 'checklist'>(readPlannerView)
  const [sortMode, setSortMode] = useState<PlannerSort>('moved')
  const [bandFilter, setBandFilter] = useState<PlannerBandFilter>('all')
  const [trayTab, setTrayTab] = useState<'applicants' | 'waitlist' | 'kick'>('applicants')
  const [assignments, setAssignments] = useState<Assignment[]>(initialAssignments)
  const assignmentsRef = useRef(assignments)
  const saveChainRef = useRef(Promise.resolve())
  const [busy, setBusy] = useState(false)
  const [activeDragId, setActiveDragId] = useState<string | null>(null)

  const persist = useCallback((next: Assignment[]) => {
    setAssignments(next)
    assignmentsRef.current = next
    setBusy(true)
    const run = saveChainRef.current
      .catch(() => undefined)
      .then(async () => {
        try {
          await api.staffSavePlan(assignmentsRef.current)
        } catch (error) {
          alert((error as Error).message)
          await reload()
        }
      })
    saveChainRef.current = run
    void run.finally(() => {
      if (saveChainRef.current === run) setBusy(false)
    })
    return run
  }, [reload])

  useEffect(() => {
    const normalized = initialAssignments.map((item) => (
      item.destination === 'unassigned' ? { ...item, destination: 'applicants' } : item
    ))
    const pruned = pruneCompletedAssignments(normalized, members, directory)
    setAssignments(pruned)
    assignmentsRef.current = pruned
    if (!assignmentsEqual(pruned, normalized)) void persist(pruned)
  }, [initialAssignments, members, directory, persist])

  const memberIds = useMemo(() => new Set(members.map((member) => member.umaId)), [members])
  const memberIgns = useMemo(
    () => new Set(members.map((member) => member.ign.trim().toLowerCase()).filter(Boolean)),
    [members],
  )
  const liveMembers = useMemo(() => uniqueLiveMembers(members, assignments), [members, assignments])
  const entities = useMemo<PlannerEntity[]>(() => [
    ...liveMembers.map((member) => {
      const home = clubs.find((club) => club.circleId === member.circleId)
      const assessed = home
        ? assessMember({
          dailyAverage: member.dailyAverage,
          dailyTarget: home.dailyTarget,
          dailyGains: member.dailyGains,
          lastUpdatedAt: member.lastUpdatedAt,
          promotionTarget: home.promotionTarget,
          promotionTier: home.promotionTier,
          severeRatio: home.severeRatio,
          inactiveDays: home.inactiveDays,
          promotionEnabled: home.promotionEnabled,
        })
        : { band: member.band, reason: member.reason }
      return {
        key: `member:${member.umaId}`,
        kind: 'member' as const,
        umaId: member.umaId,
        name: member.ign,
        meta: `${compact.format(member.dailyAverage)}/d`,
        fallback: member.circleId || 'applicants',
        sortValue: member.dailyAverage,
        band: assessed.band,
        reason: assessed.reason,
      }
    }),
    ...pendingMemberEntities(assignments, members, directory),
    ...applicants
      .filter((applicant) => (
        applicant.status !== 'rejected'
        && !memberIds.has(applicant.umaId)
        && !memberIgns.has(applicant.ign.trim().toLowerCase())
      ))
      .map((applicant) => ({
        key: `applicant:${applicant.umaId}`,
        kind: 'applicant' as const,
        umaId: applicant.umaId,
        name: applicant.ign,
        meta: `${compact.format(applicant.dailyAverage)}/d · ${applicant.status}`,
        fallback: 'applicants',
        sortValue: applicant.dailyAverage,
        band: null,
        reason: '',
      })),
  ], [liveMembers, assignments, members, directory, applicants, memberIds, memberIgns, clubs])

  const destination = (entity: PlannerEntity) => {
    const assigned = assignments.find((item) => `${item.entityType}:${item.entityId}` === entity.key)?.destination
    if (!assigned) return entity.fallback
    return assigned === 'unassigned' ? 'applicants' : assigned
  }

  const originLabel = (fallback: string) => {
    if (fallback === 'applicants' || fallback === 'unassigned') return 'Applicants'
    return clubNames.get(fallback) || fallback
  }

  const resolveDropDestination = (overId: string) => {
    if (overId.startsWith('drop:')) return overId.slice(5)
    if (!overId.includes(':')) return overId
    const overEntity = entities.find((entity) => entity.key === overId)
    return overEntity ? destination(overEntity) : null
  }

  const onDragStart = ({ active }: DragStartEvent) => {
    setActiveDragId(String(active.id))
  }

  const onDragEnd = async ({ active, over }: DragEndEvent) => {
    setActiveDragId(null)
    if (!over) return
    const activeKey = String(active.id)
    const entity = entities.find((item) => item.key === activeKey)
    if (!entity) return
    const dest = resolveDropDestination(String(over.id))
    if (!dest) return
    const current = destination(entity)
    if (dest === current) return

    const [entityType, entityId] = activeKey.split(':') as ['member' | 'applicant', string]
    const next = assignmentsRef.current.filter((item) => !(item.entityType === entityType && item.entityId === entityId))
    if (dest !== entity.fallback) {
      next.push({
        entityType,
        entityId,
        destination: dest,
        position: next.filter((item) => item.destination === dest).length,
        name: entity.name,
        fromCircleId: entity.fallback,
      })
    }
    if (dest === 'kick' || dest === 'applicants' || dest === 'waitlist') setTrayTab(dest)
    await persist(next)
  }

  const onDragCancel = () => setActiveDragId(null)

  const topLanes = clubs.map((club) => ({ id: club.circleId, title: club.name }))

  const cardsFor = (laneId: string) => entities
    .filter((entity) => destination(entity) === laneId)
    .sort((a, b) => comparePlannerEntities(a, b, sortMode, destination))

  const renderCard = (entity: PlannerEntity) => {
    const dest = destination(entity)
    const moved = dest !== entity.fallback
    const related = checklistFilter !== 'all' && (
      (dest === checklistFilter && entity.fallback !== checklistFilter)
      || (entity.fallback === checklistFilter && dest !== checklistFilter)
    )
    const dim = bandFilter !== 'all' && entity.band !== bandFilter
    const originClass = originTone(entity.fallback, clubNames.get(entity.fallback))
    return <DraggableCard
      key={entity.key}
      id={entity.key}
      name={entity.name}
      meta={entity.meta}
      umaId={entity.umaId}
      kind={entity.kind}
      moved={moved}
      fromLabel={moved ? originLabel(entity.fallback) : null}
      originClass={originClass}
      band={entity.band}
      reason={entity.reason}
      compact
      dim={dim}
      related={related}
    />
  }

  const renderLane = (lane: { id: string; title: string }) => {
    const cards = cardsFor(lane.id)
    const movedIn = cards.filter((entity) => destination(entity) !== entity.fallback).length
    const movedOut = entities.filter((entity) => entity.fallback === lane.id && destination(entity) !== lane.id).length
    const belowCount = cards.filter((entity) => entity.band && BELOW_BANDS.has(entity.band)).length
    return <Lane
      key={lane.id}
      id={lane.id}
      title={lane.title}
      count={cards.length}
      movedCount={movedIn}
      movesOut={movedOut}
      belowCount={belowCount}
      focused={checklistFilter === lane.id}
      compact
    >
      {cards.map(renderCard)}
    </Lane>
  }

  const trayLanes = [
    { id: 'applicants' as const, title: 'Applicants' },
    { id: 'waitlist' as const, title: 'Waitlist' },
    { id: 'kick' as const, title: 'Kick' },
  ]
  const trayCards = cardsFor(trayTab)

  const movedCount = entities.filter((entity) => destination(entity) !== entity.fallback).length
  const activeEntity = activeDragId ? entities.find((entity) => entity.key === activeDragId) : null

  const chooseView = (next: 'board' | 'checklist') => {
    setView(next)
    try { localStorage.setItem(PLANNER_VIEW_KEY, next) } catch { /* ignore private mode */ }
  }

  const bandOptions: Array<{ value: PlannerBandFilter; label: string }> = [
    { value: 'all', label: 'All' },
    { value: 'promotion', label: 'Promotion' },
    { value: 'under', label: 'Under' },
    { value: 'severe', label: 'Severe' },
    { value: 'inactive', label: 'Inactive' },
  ]

  return <section className="planner staff-planner">
    <div className="planner-heading">
      <div>
        <p className="eyebrow">Draft assignments · {boardStatus}</p>
        <h2>Transfer planner</h2>
        <p>{view === 'board'
          ? 'Drag members between clubs. Applicants, the waitlist, and kicks sit in the tray.'
          : 'Kicks on top, invites underneath. Copy all pastes a message you can send to the leaders.'}</p>
      </div>
      <div className="planner-actions">
        <div className="view-toggle" role="group" aria-label="Planner view">
          <button type="button" className={view === 'board' ? 'active' : ''} onClick={() => chooseView('board')}>Board</button>
          <button type="button" className={view === 'checklist' ? 'active' : ''} onClick={() => chooseView('checklist')}>Checklist</button>
        </div>
        <span className="move-summary">{movedCount} planned move{movedCount === 1 ? '' : 's'}</span>
        <button
          className="primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await saveChainRef.current.catch(() => undefined)
              await api.staffConfirmPlan()
              await reload()
            } catch (error) {
              alert((error as Error).message)
            } finally {
              setBusy(false)
            }
          }}
        >
          Confirm plan
        </button>
      </div>
    </div>

    <div className="band-filter-row" role="group" aria-label="Club filter">
      <button type="button" className={`band-chip ${checklistFilter === 'all' ? 'active' : ''}`} onClick={() => setChecklistFilter('all')}>
        All clubs<span>{clubs.length}</span>
      </button>
      {clubs.map((club) => (
        <button
          key={`check-${club.circleId}`}
          type="button"
          className={`band-chip ${checklistFilter === club.circleId ? 'active' : ''}`}
          onClick={() => setChecklistFilter(club.circleId)}
        >
          {club.name}
        </button>
      ))}
    </div>

    {view === 'board' && (
      <div className="planner-toolbar">
        <div className="band-filter-row" role="group" aria-label="Performance filter">
          {bandOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              className={`band-chip ${bandFilter === option.value ? 'active' : ''} ${option.value !== 'all' ? `chip-${option.value}` : ''}`}
              onClick={() => setBandFilter(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <label className="sort-control">Sort
          <select value={sortMode} onChange={(event) => setSortMode(event.target.value as PlannerSort)}>
            <option value="weakest">Weakest first</option>
            <option value="fans">Fans high to low</option>
            <option value="moved">Moved first</option>
          </select>
        </label>
      </div>
    )}

    {view === 'checklist' ? (
      <ActionChecklist
        clubs={clubs}
        entities={entities}
        destination={destination}
        focusClubId={checklistFilter}
      />
    ) : (
      <DndContext collisionDetection={plannerCollision} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={onDragCancel}>
        <div className="planner-board" style={{ '--club-count': clubs.length } as CSSProperties}>
          {topLanes.map(renderLane)}
          <aside className="planner-tray">
            <div className="tray-tabs" role="tablist" aria-label="Holding lanes">
              {trayLanes.map((lane) => (
                <TrayTab
                  key={lane.id}
                  id={lane.id}
                  title={lane.title}
                  count={cardsFor(lane.id).length}
                  active={trayTab === lane.id}
                  onSelect={(id) => setTrayTab(id as typeof trayTab)}
                />
              ))}
            </div>
            <Lane id={trayTab} title={trayLanes.find((lane) => lane.id === trayTab)?.title || ''} count={trayCards.length} movedCount={trayCards.filter((entity) => destination(entity) !== entity.fallback).length} compact hideTitle>
              {trayCards.length === 0 ? <p className="muted tray-empty">None</p> : trayCards.map(renderCard)}
            </Lane>
          </aside>
        </div>
        <DragOverlay dropAnimation={null}>
          {activeEntity ? (
            <DragCardOverlay
              name={activeEntity.name}
              meta={activeEntity.meta}
              umaId={activeEntity.umaId}
              kind={activeEntity.kind}
              moved={destination(activeEntity) !== activeEntity.fallback}
              fromLabel={destination(activeEntity) !== activeEntity.fallback ? originLabel(activeEntity.fallback) : null}
              originClass={originTone(activeEntity.fallback, clubNames.get(activeEntity.fallback))}
              band={activeEntity.band}
              reason={activeEntity.reason}
              compact
            />
          ) : null}
        </DragOverlay>
      </DndContext>
    )}
  </section>
}

function StaffBlacklist({
  entries,
  reload,
}: {
  entries: BlacklistEntry[]
  reload: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')

  const filtered = entries.filter((entry) => {
    const q = query.trim().toLowerCase()
    if (!q) return true
    return (
      entry.umaId.includes(q)
      || entry.discordUsername.toLowerCase().includes(q)
      || entry.reason.toLowerCase().includes(q)
      || entry.createdBy.toLowerCase().includes(q)
    )
  })

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    setBusy(true)
    setError('')
    const data = new FormData(form)
    try {
      await api.staffAddBlacklist({
        umaId: String(data.get('umaId') || '').trim(),
        discordUsername: String(data.get('discordUsername') || '').trim(),
        reason: String(data.get('reason') || '').trim(),
      })
      form.reset()
      await reload()
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async (entry: BlacklistEntry) => {
    if (!confirm(`Remove ${entry.discordUsername} (${entry.umaId}) from the blacklist?`)) return
    setBusy(true)
    setError('')
    try {
      await api.staffDeleteBlacklist(entry.id)
      await reload()
    } catch (reason) {
      setError((reason as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return <section className="split-layout applicants-layout">
    <form className="panel form-stack" onSubmit={submit}>
      <div>
        <p className="eyebrow">Blocklist</p>
        <h2>Add to blacklist</h2>
        <p className="muted">Blocked trainers cannot submit applications. Match is by Uma ID or Discord username.</p>
      </div>
      <label>Uma ID<input name="umaId" inputMode="numeric" pattern="\d+" required placeholder="123456789" /></label>
      <label>Discord username<input name="discordUsername" required minLength={2} maxLength={64} placeholder="name" /></label>
      <label>Reason<textarea name="reason" rows={4} maxLength={2000} placeholder="Optional — staff-only note" /></label>
      <div className="button-row">
        <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Add to blacklist'}</button>
      </div>
      {error && <p className="notice error">{error}</p>}
    </form>
    <section className="panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Blocked</p>
          <h2>{filtered.length} entr{filtered.length === 1 ? 'y' : 'ies'}</h2>
          <p>{entries.length} total on blacklist</p>
        </div>
        <div className="filters">
          <input
            aria-label="Search blacklist"
            placeholder="Search Discord, Uma ID, reason"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Discord</th>
              <th>Uma ID</th>
              <th>Reason</th>
              <th>Added by</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr><td colSpan={5} className="empty-row">No blacklist entries yet.</td></tr>
            ) : filtered.map((entry) => (
              <tr key={entry.id}>
                <td><strong>{entry.discordUsername}</strong></td>
                <td>
                  <a href={`https://uma.moe/profile/${entry.umaId}`} target="_blank" rel="noreferrer">
                    <small className="id">{entry.umaId}</small>
                  </a>
                </td>
                <td>{entry.reason || <span className="muted">—</span>}</td>
                <td>
                  <span className="muted">
                    {entry.createdBy || '—'}
                    {entry.createdAt ? ` · ${new Date(entry.createdAt).toLocaleDateString()}` : ''}
                  </span>
                </td>
                <td>
                  <button type="button" className="danger-link" disabled={busy} onClick={() => void remove(entry)}>
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  </section>
}

function StaffPage() {
  const [auth, setAuth] = useState<'loading' | 'guest' | 'user'>('loading')
  const [userLabel, setUserLabel] = useState('')
  const [tab, setTab] = useState<'overview' | 'applicants' | 'planner' | 'blacklist' | 'tourneys' | 'settings'>('applicants')
  const [dashboard, setDashboard] = useState<PublicData | null>(null)
  const [applicants, setApplicants] = useState<Applicant[]>([])
  const [clubs, setClubs] = useState<Club[]>([])
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [blacklist, setBlacklist] = useState<BlacklistEntry[]>([])
  const [memberLinks, setMemberLinks] = useState<Array<{ umaId: string; discordId: string }>>([])
  const [directory, setDirectory] = useState<MemberDirectoryRow[]>([])
  const [staffPeople, setStaffPeople] = useState<Array<{ discordId: string; label: string; source: 'owner' | 'staff'; clubIds: string[] }>>([])
  const [theme, setTheme] = useState('blossom')
  const [applyWebhookUrl, setApplyWebhookUrl] = useState('')
  const [siteInfo, setSiteInfo] = useState<SiteInfo | null>(null)
  const [canRenameSite, setCanRenameSite] = useState(false)
  const [premium, setPremium] = useState(false)
  const [profileUmaId, setProfileUmaId] = useState<string | null>(null)
  const [boardStatus, setBoardStatus] = useState('draft')
  const [error, setError] = useState('')
  // False until the first full load lands: the tabs (the planner especially) must not render,
  // or act on, empty placeholder data while uma.moe-backed requests are still in flight.
  const [dataLoaded, setDataLoaded] = useState(false)
  const params = new URLSearchParams(window.location.search)
  const loginError = params.get('error')

  useEffect(() => { applySiteTheme() }, [])

  const reload = async () => {
    const me = await api.me()
    if (!me.authenticated || !me.user?.isManager) {
      setAuth('guest')
      return
    }
    setAuth('user')
    setUserLabel(me.user.label || me.user.globalName || me.user.username)
    const [dash, staff, clubPayload, plan, blocked] = await Promise.all([
      api.publicDashboard(),
      api.staffApplicants(),
      api.staffClubs(),
      api.staffPlan(),
      api.staffBlacklist(),
    ])
    setDashboard({ ...dash, clubs: byClubOrder(dash.clubs) })
    setApplicants(staff.applicants)
    setClubs(byClubOrder(clubPayload.clubs))
    setMemberLinks(clubPayload.memberLinks || [])
    setDirectory(clubPayload.directory || [])
    setStaffPeople(clubPayload.staff || [])
    if (dash.theme) applySiteTheme(dash.theme)
    if (clubPayload.theme) {
      setTheme(clubPayload.theme)
      applySiteTheme(clubPayload.theme)
    }
    setApplyWebhookUrl(clubPayload.applyWebhookUrl || '')
    setSiteInfo(clubPayload.site ? {
      guildId: clubPayload.site.guildId,
      slug: clubPayload.site.slug || null,
      siteName: clubPayload.siteName || '',
      serverName: clubPayload.serverName || null,
      nameTag: clubPayload.site.nameTag || '',
      nameTagColor: clubPayload.site.nameTagColor || '',
    } : null)
    setCanRenameSite(clubPayload.canRenameSite === true)
    setPremium(clubPayload.premium === true)
    setAssignments(plan.assignments)
    setBoardStatus(plan.board.status || 'draft')
    setBlacklist(blocked.entries)
    setDataLoaded(true)
  }

  useEffect(() => {
    reload().catch((reason) => {
      setAuth('guest')
      setError((reason as Error).message)
    })
  }, [])

  if (auth === 'loading') {
    return <main className="center-message"><h1>Staff</h1><p>Checking Discord session…</p></main>
  }

  if (auth === 'guest') {
    return <main className="center-message staff-login">
      <h1>Staff login</h1>
      <p>Sign in with Discord. Tazuna admins (<code>tazuna-admin-role</code>) on this premium server can open applicants.</p>
      {(loginError === 'unauthorized' || loginError === 'login_failed') && (
        <p className="notice error">
          {loginError === 'unauthorized'
            ? 'That Discord account is not a staff member.'
            : 'Discord login failed. Try again.'}
        </p>
      )}
      {error && <p className="notice error">{error}</p>}
      <div className="button-row">
        <a className="primary button-link" href={authLoginHref('/staff')}>Log in with Discord</a>
        <a href={tenantPrefix() || '/'}>Public overview</a>
      </div>
    </main>
  }

  const discordByUma = new Map(memberLinks.map((link) => [link.umaId, link.discordId]))
  const members = (dashboard?.clubs || []).flatMap((club) =>
    (club.members || []).map((member) => ({
      ...member,
      circleId: club.circleId,
      discordId: discordByUma.get(member.umaId) || member.discordId || null,
    })),
  )
  // Everyone staff can put on a tourney team: current members first, then former ones.
  const clubNames = new Map((dashboard?.clubs || []).map((club) => [club.circleId, club.name]))
  const tourneyMembers: TourneyMember[] = [
    ...members.map((m) => ({ umaId: m.umaId, ign: m.ign, discordId: m.discordId || null, clubName: (m.circleId && clubNames.get(m.circleId)) || null })),
    ...directory
      .filter((row) => !members.some((m) => m.umaId === row.umaId))
      .map((row) => ({ umaId: row.umaId, ign: row.ign, discordId: row.discordId, clubName: row.status === 'former' ? 'Former member' : null })),
  ]
  const saveMemberDiscord = async (umaId: string, discordId: string | null) => {
    const saved = await api.staffSaveMemberLink(umaId, discordId)
    setMemberLinks((current) => {
      const without = current.filter((link) => link.umaId !== umaId)
      if (!saved.discordId) return without
      return [...without, { umaId, discordId: saved.discordId }]
    })
  }
  const safeReload = async () => {
    try {
      await reload()
      setError('')
    } catch (reason) {
      setError((reason as Error).message)
    }
  }
  // Applicant changes only need the applicant list, not the full reload (which waits on uma.moe).
  // The same change is applied to the overview's public copy so both tabs stay in step.
  const updateApplicants: ApplicantsUpdate = (update) => {
    setApplicants(update)
    setDashboard((current) => (current ? { ...current, applicants: update(current.applicants || []) } : current))
  }
  const refreshApplicants = async () => {
    const staff = await api.staffApplicants()
    setApplicants(staff.applicants)
  }

  return <main className="shell local-shell">
    <Header>
      <div className="button-row">
        <span className="muted">{userLabel}</span>
        <button type="button" onClick={async () => { await api.logout(); window.location.href = `${tenantPrefix()}/staff` }}>Log out</button>
      </div>
    </Header>
    {error && <p className="notice error">{error}</p>}
    <nav className="tabs" aria-label="Staff sections">
      {(['overview', 'applicants', 'planner', 'blacklist', 'tourneys', 'settings'] as const).map((item) => (
        <button type="button" key={item} className={tab === item ? 'active' : ''} onClick={() => setTab(item)}>{item}</button>
      ))}
    </nav>
    {!dataLoaded && (
      <section className="panel staff-loading" role="status" aria-live="polite">
        <span className="spinner" aria-hidden="true" />
        <div>
          <strong>Loading {tab}…</strong>
          <p className="muted">Fetching club rosters from uma.moe. The first load can take a little while.</p>
        </div>
      </section>
    )}
    {dataLoaded && tab === 'overview' && dashboard && (
      <>
        <ClubSummary clubs={byClubOrder(dashboard.clubs)} />
        {premium ? <BirthdaysCard /> : null}
        <MemberTable
          clubs={byClubOrder(dashboard.clubs)}
          members={members}
          assignments={assignments}
          onSaveDiscord={saveMemberDiscord}
          directory={directory}
          onOpenProfile={setProfileUmaId}
        />
        <PublicApplicants applicants={dashboard.applicants} clubs={dashboard.clubs} />
      </>
    )}
    {dataLoaded && tab === 'applicants' && (
      <StaffApplicants
        applicants={applicants}
        clubs={clubs}
        onApplicantsChange={updateApplicants}
        refreshApplicants={refreshApplicants}
      />
    )}
    {dataLoaded && tab === 'planner' && (
      <StaffPlanner
        clubs={clubs}
        members={members}
        applicants={applicants}
        initialAssignments={assignments}
        boardStatus={boardStatus}
        reload={safeReload}
        directory={directory}
      />
    )}
    {dataLoaded && tab === 'blacklist' && (
      <StaffBlacklist entries={blacklist} reload={safeReload} />
    )}
    {dataLoaded && tab === 'tourneys' && <StaffTourneys members={tourneyMembers} />}
    {dataLoaded && tab === 'settings' && (
      <StaffSettings
        members={members}
        directory={directory}
        staff={staffPeople}
        theme={theme}
        clubs={clubs}
        applyWebhookUrl={applyWebhookUrl}
        site={siteInfo}
        canRenameSite={canRenameSite}
        premium={premium}
        reload={safeReload}
      />
    )}
    {profileUmaId ? <MemberProfileModal umaId={profileUmaId} onClose={() => setProfileUmaId(null)} /> : null}
  </main>
}

function ClubSettings({ state, reload }: { state: DashboardState; reload: () => Promise<void> }) {
  const [editing, setEditing] = useState<Club | null>(null)
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const club = {
      circleId: String(form.get('circleId')), name: String(form.get('name')),
      dailyTarget: Number(form.get('dailyTarget')), promotionRatio: Number(form.get('promotionRatio')),
      severeRatio: Number(form.get('severeRatio')), inactiveDays: Number(form.get('inactiveDays')),
      promotionEnabled: form.get('promotionEnabled') === 'on',
    }
    await (editing ? api.updateClub(editing.circleId, club) : api.addClub(club))
    setEditing(null); event.currentTarget.reset(); await reload()
  }
  return <section className="split-layout">
    <form className="panel form-stack" onSubmit={submit} key={editing?.circleId || 'new-club'}>
      <div><p className="eyebrow">Configuration</p><h2>{editing ? 'Edit club' : 'Add club'}</h2></div>
      <label>Circle ID<input name="circleId" required defaultValue={editing?.circleId} readOnly={Boolean(editing)} /></label>
      <label>Display name<input name="name" required defaultValue={editing?.name} /></label>
      <label>Daily requirement<input name="dailyTarget" type="number" min="0" required defaultValue={editing?.dailyTarget || ''} /></label>
      <div className="field-row">
        <label>Promotion ratio<input name="promotionRatio" type="number" min="1" step=".05" defaultValue={editing?.promotionRatio || 1.25} /></label>
        <label>Severe ratio<input name="severeRatio" type="number" min="0" max="1" step=".05" defaultValue={editing?.severeRatio || .5} /></label>
      </div>
      <label>Inactive after days<input name="inactiveDays" type="number" min="1" defaultValue={editing?.inactiveDays || 3} /></label>
      <label className="check"><input name="promotionEnabled" type="checkbox" defaultChecked={editing?.promotionEnabled ?? true} /> Enable promotion-candidate assessments for this club</label>
      <p className="muted">Turn this off for your flagship club, where members cannot be promoted further.</p>
      <div className="button-row"><button className="primary">{editing ? 'Save club' : 'Add club'}</button>{editing && <button type="button" onClick={() => setEditing(null)}>Cancel</button>}</div>
    </form>
    <section className="panel"><div className="section-heading"><div><p className="eyebrow">Requirements</p><h2>Registered clubs</h2></div></div>
      <div className="stack-list">{state.clubs.map((club) => <article key={club.circleId}>
        <div><strong>{club.name}</strong><small className="id">{club.circleId}</small><small className="id">{club.promotionEnabled === false ? 'Promotion disabled' : 'Promotion enabled'}</small></div>
        <span>{number.format(club.dailyTarget)} / day</span>
        <button onClick={() => setEditing(club)}>Edit</button>
        <button className="danger-link" onClick={async () => { if (confirm(`Remove ${club.name}?`)) { await api.deleteClub(club.circleId); await reload() } }}>Remove</button>
      </article>)}</div>
    </section>
  </section>
}

function ApplicantManager({ state, reload }: { state: DashboardState; reload: () => Promise<void> }) {
  const [editing, setEditing] = useState<Applicant | null>(null)
  const [statusFilter, setStatusFilter] = useState<Status | 'all'>('pending')
  const clubNames = new Map(state.clubs.map((club) => [club.circleId, club.name]))
  const statusCounts = state.applicants.reduce<Record<string, number>>((counts, applicant) => {
    counts[applicant.status] = (counts[applicant.status] || 0) + 1
    return counts
  }, {})
  const filtered = state.applicants.filter((applicant) => statusFilter === 'all' || applicant.status === statusFilter)
  const setStatus = async (applicant: Applicant, status: Status) => {
    await api.updateApplicant(applicant.umaId, {
      umaId: applicant.umaId,
      ign: applicant.ign,
      targetClubId: applicant.targetClubId,
      status,
      privateNotes: applicant.privateNotes || '',
      publishPublicly: applicant.publishPublicly ?? true,
    })
    await reload()
  }
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const body = {
      umaId: String(form.get('umaId')), ign: editing?.ign || 'Resolving…',
      targetClubId: String(form.get('targetClubId')), status: String(form.get('status')),
      privateNotes: String(form.get('privateNotes') || ''), publishPublicly: form.get('publishPublicly') === 'on',
    }
    await (editing ? api.updateApplicant(editing.umaId, body) : api.addApplicant(body))
    setEditing(null); event.currentTarget.reset(); await reload()
  }
  return <section className="split-layout applicants-layout">
    <form className="panel form-stack" onSubmit={submit} key={editing?.umaId || 'new-applicant'}>
      <div><p className="eyebrow">Manual intake</p><h2>{editing ? 'Edit applicant' : 'Add applicant'}</h2></div>
      <label>Uma ID<input name="umaId" inputMode="numeric" pattern="\d+" required readOnly={Boolean(editing)} defaultValue={editing?.umaId} /></label>
      <label>Applying to<select name="targetClubId" required defaultValue={editing?.targetClubId}><option value="">Select a club</option>{state.clubs.map((club) => <option key={club.circleId} value={club.circleId}>{club.name}</option>)}</select></label>
      <label>Status<select name="status" defaultValue={editing?.status || 'pending'}>{statusOptions.map((status) => <option key={status}>{status}</option>)}</select></label>
      <label>Private notes<textarea name="privateNotes" rows={4} defaultValue={editing?.privateNotes} /></label>
      <label className="check"><input name="publishPublicly" type="checkbox" defaultChecked={editing?.publishPublicly ?? true} /> Publish Uma ID, IGN, performance, target club, and status</label>
      <div className="button-row"><button className="primary">{editing ? 'Save applicant' : 'Resolve and add'}</button>{editing && <button type="button" onClick={() => setEditing(null)}>Cancel</button>}</div>
    </form>
    <section className="panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Recruitment</p>
          <h2>{filtered.length} applicants</h2>
          <p>{statusFilter === 'all' ? `${state.applicants.length} total` : `${statusCounts[statusFilter] || 0} ${statusFilter}`}</p>
        </div>
      </div>
      <div className="band-filter-row" role="group" aria-label="Filter applicants by status">
        <button type="button" className={`band-chip ${statusFilter === 'all' ? 'active' : ''}`} onClick={() => setStatusFilter('all')}>
          All<span>{state.applicants.length}</span>
        </button>
        {statusOptions.map((status) => (
          <button
            key={status}
            type="button"
            className={`band-chip status-chip status-${status} ${statusFilter === status ? 'active' : ''}`}
            onClick={() => setStatusFilter(status)}
          >
            {status}<span>{statusCounts[status] || 0}</span>
          </button>
        ))}
      </div>
      <div className="applicant-cards">{filtered.length === 0 ? (
        <p className="muted empty-applicants">No applicants in this status.</p>
      ) : filtered.map((applicant) => <article key={applicant.umaId}>
        <div><strong>{applicant.ign}</strong><small className="id">{applicant.umaId}</small></div>
        <span className={`status status-${applicant.status}`}>{applicant.status}</span>
        <dl>
          <div><dt>Daily average</dt><dd>{number.format(applicant.dailyAverage)}</dd></div>
          <div><dt>Applying to</dt><dd>{joinClubNames(applicantClubIds(applicant), clubNames)}</dd></div>
          <div><dt>Current club</dt><dd>{applicant.currentClubName || '—'}</dd></div>
          <div><dt>Monthly</dt><dd>{number.format(applicant.monthlyGain)}</dd></div>
        </dl>
        <div className="applicant-trend">
          <p className="trend-label">30-day fans</p>
          <TrendChart label={applicant.ign} dailyGains={applicant.dailyGains} height={96} className="applicant-chart" />
        </div>
        <p>{applicant.privateNotes || 'No private notes'}</p>
        <div className="button-row">
          {applicant.status !== 'approved' && (
            <button className="primary" onClick={async () => { await setStatus(applicant, 'approved') }}>Approve</button>
          )}
          {applicant.status !== 'waitlisted' && (
            <button onClick={async () => { await setStatus(applicant, 'waitlisted') }}>Waitlist</button>
          )}
          <button onClick={() => setEditing(applicant)}>Edit</button>
          <button className="danger-link" onClick={async () => { if (confirm(`Delete ${applicant.ign}?`)) { await api.deleteApplicant(applicant.umaId); await reload() } }}>Delete</button>
        </div>
      </article>)}</div>
    </section>
  </section>
}

function originTone(sourceId: string, clubName?: string | null) {
  if (sourceId === 'applicants' || sourceId === 'unassigned') return 'origin-applicant'
  const name = (clubName || '').toLowerCase()
  if (name.includes('dust')) return 'origin-dust'
  if (name.includes('dirt')) return 'origin-dirt'
  if (name.includes('damp')) return 'origin-damp'
  if (name.includes('dusk')) return 'origin-dusk'
  return 'origin-other'
}

function PlannerCardFace({
  name,
  meta,
  umaId,
  moved,
  fromLabel,
  originClass,
  kind,
  band,
  reason,
  compact = false,
}: {
  name: string
  meta: string
  umaId: string
  moved: boolean
  fromLabel?: string | null
  originClass?: string
  kind: 'member' | 'applicant'
  band?: Band | null
  reason?: string
  compact?: boolean
}) {
  const tag = moved && fromLabel
    ? <em className={`move-tag ${originClass || ''}`}>{fromLabel.replace(new RegExp(`\\s+${site.networkName}$`, 'i'), '')}</em>
    : kind === 'applicant' && !moved
      ? <em className="move-tag origin-applicant">applicant</em>
      : null
  if (compact) {
    return <div className="drag-card-stack">
      <div className="drag-card-row">
        {band ? <i className={`band-dot band-${band}`} title={bandTitle(band, reason)} /> : null}
        <strong title={bandTitle(band, reason) || umaId}>{name}</strong>
      </div>
      <div className="drag-card-row drag-card-sub">
        <span>{meta}</span>
        {tag}
      </div>
    </div>
  }
  return <div className="drag-card-top">
    <div className="drag-main">
      <strong title={umaId}>{name}</strong>
      <span>{meta}</span>
    </div>
    {tag}
  </div>
}

function DraggableCard({
  id,
  name,
  meta,
  umaId,
  moved,
  fromLabel,
  originClass,
  kind,
  band,
  reason,
  compact = false,
  dim = false,
  related = false,
}: {
  id: string
  name: string
  meta: string
  umaId: string
  moved: boolean
  fromLabel?: string | null
  originClass?: string
  kind: 'member' | 'applicant'
  band?: Band | null
  reason?: string
  compact?: boolean
  dim?: boolean
  related?: boolean
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id })
  return <article
    ref={setNodeRef}
    className={`drag-card ${kind} ${moved ? 'moved' : ''} ${originClass || ''} ${band ? `band-${band}` : ''} ${compact ? 'compact-row' : ''} ${dim ? 'card-dim' : ''} ${related ? 'card-related' : ''} ${isDragging ? 'dragging' : ''}`}
    title={reason || undefined}
    {...listeners}
    {...attributes}
  >
    <PlannerCardFace
      name={name}
      meta={meta}
      umaId={umaId}
      moved={moved}
      fromLabel={fromLabel}
      originClass={originClass}
      kind={kind}
      band={band}
      reason={reason}
      compact={compact}
    />
  </article>
}

function DragCardOverlay({
  name,
  meta,
  umaId,
  moved,
  fromLabel,
  originClass,
  kind,
  band,
  reason,
  compact = false,
}: {
  name: string
  meta: string
  umaId: string
  moved: boolean
  fromLabel?: string | null
  originClass?: string
  kind: 'member' | 'applicant'
  band?: Band | null
  reason?: string
  compact?: boolean
}) {
  return <article className={`drag-card drag-overlay-card ${kind} ${moved ? 'moved' : ''} ${originClass || ''} ${band ? `band-${band}` : ''} ${compact ? 'compact-row' : ''}`}>
    <PlannerCardFace
      name={name}
      meta={meta}
      umaId={umaId}
      moved={moved}
      fromLabel={fromLabel}
      originClass={originClass}
      kind={kind}
      band={band}
      reason={reason}
      compact={compact}
    />
  </article>
}

function Lane({
  id,
  title,
  count,
  movedCount,
  movesOut,
  belowCount = 0,
  focused = false,
  hideTitle = false,
  children,
}: {
  id: string
  title: string
  count: number
  movedCount: number
  movesOut?: number
  belowCount?: number
  focused?: boolean
  compact?: boolean
  hideTitle?: boolean
  children: ReactNode
}) {
  const { setNodeRef, isOver } = useDroppable({ id })
  const capped = !['waitlist', 'kick', 'applicants', 'unassigned'].includes(id)
  const moveLine = movesOut !== undefined
    ? (movedCount > 0 || movesOut > 0 ? `${movedCount} in · ${movesOut} out` : null)
    : (movedCount > 0 ? `${movedCount} move${movedCount === 1 ? '' : 's'}` : null)
  return <section ref={setNodeRef} className={`lane ${isOver ? 'over' : ''} ${focused ? 'lane-focus' : ''}`}>
    {hideTitle ? null : (
      <header>
        <div>
          <h3>{title}</h3>
          <span className="lane-stats">
            {moveLine ? <small className="lane-moves">{moveLine}</small> : null}
            {belowCount > 0 ? <small className="lane-below">{belowCount} below</small> : null}
          </span>
        </div>
        <span className={capped && count > 30 ? 'capacity-error' : ''}>{count}{capped && '/30'}</span>
      </header>
    )}
    <div className="lane-cards">{children}</div>
  </section>
}

function Planner({ state, reload }: { state: DashboardState; reload: () => Promise<void> }) {
  const clubNames = useMemo(() => new Map(state.clubs.map((club) => [club.circleId, club.name])), [state.clubs])
  const memberIds = useMemo(() => new Set(state.members.map((member) => member.umaId)), [state.members])
  const memberIgns = useMemo(
    () => new Set(state.members.map((member) => member.ign.trim().toLowerCase()).filter(Boolean)),
    [state.members],
  )
  const [assignments, setAssignments] = useState<Assignment[]>(state.assignments)
  const assignmentsRef = useRef(assignments)
  const [activeDragId, setActiveDragId] = useState<string | null>(null)
  const persistPlan = useCallback(async (next: Assignment[]) => {
    setAssignments(next)
    assignmentsRef.current = next
    try { await api.savePlan(next) } catch (error) { alert((error as Error).message); await reload() }
  }, [reload])
  useEffect(() => {
    const normalized = state.assignments.map((item) => (
      item.destination === 'unassigned' ? { ...item, destination: 'applicants' } : item
    ))
    const pruned = pruneCompletedAssignments(normalized, state.members)
    setAssignments(pruned)
    assignmentsRef.current = pruned
    if (!assignmentsEqual(pruned, normalized)) void persistPlan(pruned)
  }, [state.assignments, state.members, persistPlan])
  const liveMembers = useMemo(() => uniqueLiveMembers(state.members, assignments), [state.members, assignments])
  const entities = useMemo(() => [
    ...liveMembers.map((member) => ({
      key: `member:${member.umaId}` as const,
      kind: 'member' as const,
      umaId: member.umaId,
      name: member.ign,
      meta: `${compact.format(member.dailyAverage)}/d`,
      fallback: member.circleId || 'applicants',
      sortValue: member.dailyAverage,
    })),
    ...pendingMemberEntities(assignments, state.members).map(({ band: _band, reason: _reason, ...entity }) => ({
      ...entity,
      key: entity.key as `member:${string}`,
    })),
    ...state.applicants
      .filter((applicant) => (
        applicant.status !== 'rejected'
        && !memberIds.has(applicant.umaId)
        && !memberIgns.has(applicant.ign.trim().toLowerCase())
      ))
      .map((applicant) => ({
      key: `applicant:${applicant.umaId}` as const,
      kind: 'applicant' as const,
      umaId: applicant.umaId,
      name: applicant.ign,
      meta: `${compact.format(applicant.dailyAverage)}/d · ${applicant.status}`,
      fallback: 'applicants',
      sortValue: applicant.dailyAverage,
    })),
  ], [liveMembers, assignments, state.members, state.applicants, memberIds, memberIgns])
  const destination = (entity: typeof entities[number]) => {
    const assigned = assignments.find((item) => `${item.entityType}:${item.entityId}` === entity.key)?.destination
    if (!assigned) return entity.fallback
    return assigned === 'unassigned' ? 'applicants' : assigned
  }
  const topLanes = state.clubs.map((club) => ({ id: club.circleId, title: club.name }))
  const bottomLanes = [
    { id: 'kick', title: 'Kick / remove' },
    { id: 'applicants', title: 'Applicants' },
    { id: 'waitlist', title: 'Waitlist' },
  ]
  const movedEntities = entities.filter((entity) => destination(entity) !== entity.fallback)
  const onDragStart = ({ active }: DragStartEvent) => setActiveDragId(String(active.id))
  const onDragCancel = () => setActiveDragId(null)
  const resolveDropDestination = (overId: string) => {
    if (!overId.includes(':')) return overId
    const overEntity = entities.find((entity) => entity.key === overId)
    return overEntity ? destination(overEntity) : null
  }
  const onDragEnd = async ({ active, over }: DragEndEvent) => {
    setActiveDragId(null)
    if (!over) return
    const activeKey = String(active.id)
    const entity = entities.find((item) => item.key === activeKey)
    if (!entity) return
    const dest = resolveDropDestination(String(over.id))
    if (!dest) return
    const current = destination(entity)
    if (dest === current) return
    const [entityType, entityId] = activeKey.split(':') as ['member' | 'applicant', string]
    const next = assignmentsRef.current.filter((item) => !(item.entityType === entityType && item.entityId === entityId))
    if (dest !== entity.fallback) {
      next.push({
        entityType,
        entityId,
        destination: dest,
        position: next.filter((item) => item.destination === dest).length,
        name: entity.name,
        fromCircleId: entity.fallback,
      })
    }
    await persistPlan(next)
  }
  const originLabel = (fallback: string) => {
    if (fallback === 'applicants' || fallback === 'unassigned') return 'Applicants'
    return clubNames.get(fallback) || fallback
  }
  const activeEntity = activeDragId ? entities.find((entity) => entity.key === activeDragId) : null
  const renderLane = (lane: { id: string; title: string }) => {
    const cards = entities
      .filter((entity) => destination(entity) === lane.id)
      .sort((a, b) => {
        const aMoved = destination(a) !== a.fallback ? 1 : 0
        const bMoved = destination(b) !== b.fallback ? 1 : 0
        if (aMoved !== bMoved) return bMoved - aMoved
        return b.sortValue - a.sortValue
      })
    const movedCount = cards.filter((entity) => destination(entity) !== entity.fallback).length
    return <Lane key={lane.id} id={lane.id} title={lane.title} count={cards.length} movedCount={movedCount}>
      {cards.map((entity) => {
        const moved = destination(entity) !== entity.fallback
        const originClass = originTone(entity.fallback, clubNames.get(entity.fallback))
        return <DraggableCard
          key={entity.key}
          id={entity.key}
          name={entity.name}
          meta={entity.meta}
          umaId={entity.umaId}
          kind={entity.kind}
          moved={moved}
          fromLabel={moved ? originLabel(entity.fallback) : null}
          originClass={originClass}
        />
      })}
    </Lane>
  }
  return <section className="planner">
    <div className="planner-heading">
      <div>
        <p className="eyebrow">Draft assignments</p>
        <h2>Transfer planner</h2>
        <p>Moves are planning records only and do not change the game. Highlighted cards have been reassigned.</p>
      </div>
      <div className="planner-actions">
        <span className="move-summary">{movedEntities.length} planned move{movedEntities.length === 1 ? '' : 's'}</span>
        <button className="primary" onClick={async () => { await api.confirmPlan(); await reload() }}>Confirm plan</button>
      </div>
    </div>
    <DndContext onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={onDragCancel}>
      <div className="lanes staff-lanes-top">{topLanes.map(renderLane)}</div>
      <div className="lanes staff-lanes-bottom">{bottomLanes.map(renderLane)}</div>
      <DragOverlay dropAnimation={null}>
        {activeEntity ? (
          <DragCardOverlay
            name={activeEntity.name}
            meta={activeEntity.meta}
            umaId={activeEntity.umaId}
            kind={activeEntity.kind}
            moved={destination(activeEntity) !== activeEntity.fallback}
            fromLabel={destination(activeEntity) !== activeEntity.fallback ? originLabel(activeEntity.fallback) : null}
            originClass={originTone(activeEntity.fallback, clubNames.get(activeEntity.fallback))}
          />
        ) : null}
      </DragOverlay>
    </DndContext>
  </section>
}

function Publisher() {
  const [preview, setPreview] = useState<{ previous: unknown; next: unknown } | null>(null)
  const [message, setMessage] = useState('')
  const load = () => api.preview().then(setPreview).catch((error) => setMessage(error.message))
  useEffect(() => { void load() }, [])
  return <section className="panel publish-panel">
    <div className="section-heading"><div><p className="eyebrow">Sanitized publication</p><h2>Exact public input</h2></div>
      <div className="button-row"><button onClick={load}>Refresh preview</button><button className="primary" onClick={async () => {
        if (!confirm('Publish this sanitized data?')) return
        try { const result = await api.publish(); setMessage(`Published to ${result.destination}`); await load() } catch (error) { setMessage((error as Error).message) }
      }}>Publish</button></div>
    </div>
    <p>Only the next JSON object is published. Private notes, Discord data, credentials, plans, and local paths are rejected server-side.</p>
    {message && <p className="notice">{message}</p>}
    <div className="json-grid"><div><h3>Previously published</h3><pre>{JSON.stringify(preview?.previous, null, 2)}</pre></div><div><h3>Next publication</h3><pre>{JSON.stringify(preview?.next, null, 2)}</pre></div></div>
  </section>
}

function LocalWorkspace() {
  const [tab, setTab] = useState<'overview' | 'applicants' | 'planner' | 'settings' | 'publish'>('overview')
  const [state, setState] = useState<DashboardState | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const reload = async () => { try { setState(await api.state()); setError('') } catch (reason) { setError((reason as Error).message) } }
  useEffect(() => { void reload() }, [])
  if (!state) return <main className="center-message"><h1>Local workspace</h1><p>{error || 'Starting local database…'}</p></main>
  return <main className="shell local-shell">
    <Header><div className="button-row"><Freshness date={state.clubs.map((club) => club.syncedAt).filter(Boolean).sort().at(-1)} /><button className="primary" disabled={busy} onClick={async () => {
      setBusy(true); try {
        const next = await api.sync()
        setState(next)
        setError(next.syncErrors?.length
          ? next.syncErrors.map((item) => `${item.id}: ${item.error}`).join(' · ')
          : '')
      } catch (reason) { setError((reason as Error).message) } finally { setBusy(false) }
    }}>{busy ? 'Refreshing…' : 'Refresh data'}</button></div></Header>
    {error && <p className="notice error">{error}</p>}
    <nav className="tabs" aria-label="Workspace sections">{(['overview', 'applicants', 'planner', 'settings', 'publish'] as const).map((item) => <button key={item} className={tab === item ? 'active' : ''} onClick={() => setTab(item)}>{item}</button>)}</nav>
    {tab === 'overview' && <><section className="summary-grid"><article><span>Clubs</span><strong>{state.clubs.length}</strong></article><article><span>Members</span><strong>{state.members.length}</strong></article><article><span>Applicants</span><strong>{state.applicants.length}</strong></article><article><span>Plan status</span><strong className="text-value">{state.board?.status || 'draft'}</strong></article></section><ClubSummary clubs={state.clubs.map((club) => ({ ...club, members: state.members.filter((member) => member.circleId === club.circleId) }))} /><MemberTable clubs={state.clubs} members={state.members} assignments={state.assignments} /></>}
    {tab === 'applicants' && <ApplicantManager state={state} reload={reload} />}
    {tab === 'planner' && <Planner state={state} reload={reload} />}
    {tab === 'settings' && <ClubSettings state={state} reload={reload} />}
    {tab === 'publish' && <Publisher />}
  </main>
}

export default function App() {
  // Never ship the SQLite local UI to Vercel/production, even if
  // VITE_LOCAL_WORKSPACE was accidentally set in the host env.
  if (import.meta.env.PROD) return <OnlineApp />
  if (import.meta.env.VITE_PUBLIC_ONLY === 'true') {
    return <PublicDashboard navigate={() => undefined} />
  }
  if (import.meta.env.MODE === 'workspace' || import.meta.env.VITE_LOCAL_WORKSPACE === 'true') {
    return <LocalWorkspace />
  }
  return <OnlineApp />
}

function TenantLanding() {
  const [tenants, setTenants] = useState<Array<{ guildId: string; slug: string; siteName: string }>>([])
  const [error, setError] = useState('')
  useEffect(() => {
    api.publicTenants()
      .then((payload) => setTenants(payload.tenants || []))
      .catch((reason) => setError(reason instanceof Error ? reason.message : String(reason)))
  }, [])
  return <main className="center-message">
    <h1>Tazuna club dashboards</h1>
    <p>Premium servers open their dashboard from <code>/club dashboard</code> in Discord, or pick a network below.</p>
    <p><a href="/help">How to use Tazuna: every command, explained</a></p>
    {error && <p className="notice error">{error}</p>}
    <div className="button-row" style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
      {tenants.map((tenant) => (
        <a key={tenant.guildId} className="primary button-link" href={`/g/${tenant.slug || tenant.guildId}`}>
          {tenant.siteName}
        </a>
      ))}
    </div>
  </main>
}

function OnlineApp() {
  const { path, navigate } = usePath()
  if (path === '/admin' || path.startsWith('/admin/')) return <AdminApp path={path} navigate={navigate} />
  if (path === '/gamba' || path.startsWith('/gamba/') || path.startsWith('/gamba?')) return <PaddockApp path={path} navigate={navigate} />
  if (path === '/help' || path.startsWith('/help?') || path.startsWith('/help/')) return <HelpApp />
  const rest = tenantFromPath(path) ? restPath(path) : path
  if (!tenantFromPath(path) && (path === '/' || path === '/g' || path === '/g/')) return <TenantLanding />
  if (rest.startsWith('/staff')) return <StaffPage />
  return <PublicSite path={rest} navigate={navigate} />
}
