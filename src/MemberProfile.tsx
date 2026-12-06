import { useEffect, useState } from 'react'
import { api } from './api'
import { site } from './site'
import type { ClubMedal, TrainerBadges, TrainerMiniProfile } from './types'

const monthLabel = (year: number, month: number) =>
  new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' })

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })

function formatYm(value: string | null | undefined) {
  if (!value) return '—'
  const [year, month] = value.split('-').map(Number)
  if (!year || !month) return value
  return monthLabel(year, month)
}

function CloseIcon() {
  return <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
    <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" />
  </svg>
}

function ExternalIcon() {
  return <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
    <path d="M9.5 2.5h4v4M13.5 2.5 7.5 8.5M11.5 9.5v3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </svg>
}

const MEDAL_ORDER: Array<ClubMedal['place']> = [1, 2, 3]
const MEDAL_KEY = { 1: 'gold', 2: 'silver', 3: 'bronze' } as const

const MEDALS_SHOWN = 6

function Badges({ badges }: { badges: TrainerBadges }) {
  const [showAll, setShowAll] = useState(false)
  const shown = showAll ? badges.medals : badges.medals.slice(0, MEDALS_SHOWN)
  const counts = MEDAL_ORDER.map((place) => ({ place, count: badges.medals.filter((m) => m.place === place).length }))
  return <div className="mini-profile-badges">
    <h3 className="mini-profile-sub">Badges</h3>
    <ul className="tenure-badges" aria-label="Tenure badges">
      {badges.tenure.map((badge) => (
        <li key={badge.id} className="tenure-badge" title={`${badge.label} in the network`}>
          <span className="tenure-badge-seal">{badge.short}</span>
          <span className="tenure-badge-label">{badge.label}</span>
        </li>
      ))}
      {badges.nextTenure ? (
        <li className="tenure-badge locked" title={`${badges.nextTenure.label}: ${badges.nextTenure.monthsToGo} more month${badges.nextTenure.monthsToGo === 1 ? '' : 's'}`}>
          <span className="tenure-badge-seal">{badges.nextTenure.short}</span>
          <span className="tenure-badge-label">in {badges.nextTenure.monthsToGo} mo</span>
        </li>
      ) : null}
    </ul>

    <div className="medal-tally" aria-label="Club medals">
      {counts.map(({ place, count }) => (
        <span key={place} className={`medal-count ${MEDAL_KEY[place]}${count ? '' : ' none'}`}>
          <span className="medal-coin" aria-hidden="true">{place}</span>
          <span><strong>{count}</strong> {MEDAL_KEY[place]}</span>
        </span>
      ))}
    </div>
    {badges.medals.length ? (
      <ul className="medal-list">
        {shown.map((medal) => (
          <li key={`${medal.circleId}-${medal.year}-${medal.month}`} className={MEDAL_KEY[medal.place]}>
            <span className="medal-coin" aria-hidden="true">{medal.place}</span>
            <span className="medal-what">
              <strong>{medal.medal} · {monthLabel(medal.year, medal.month)}</strong>
              <span>{medal.circleName} · {compact.format(medal.fans)} fans</span>
            </span>
          </li>
        ))}
      </ul>
    ) : (
      <p className="medal-empty">No club medals yet. The top 3 fan earners in a club each month get gold, silver and bronze.</p>
    )}
    {badges.medals.length > MEDALS_SHOWN ? (
      <button type="button" className="medal-more" onClick={() => setShowAll((value) => !value)}>
        {showAll ? 'Show fewer' : `Show all ${badges.medals.length} medals`}
      </button>
    ) : null}
    {badges.medalsPending ? <p className="medal-empty">Still checking older months on uma.moe. Reopen in a minute for the rest.</p> : null}
  </div>
}

export function MemberProfileModal({
  umaId,
  onClose,
}: {
  umaId: string
  onClose: () => void
}) {
  const [profile, setProfile] = useState<TrainerMiniProfile | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    setProfile(null)
    setError('')
    api.staffMemberProfile(umaId)
      .then((payload) => { if (!cancelled) setProfile(payload) })
      .catch((reason) => { if (!cancelled) setError((reason as Error).message) })
    return () => { cancelled = true }
  }, [umaId])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const stints = profile?.stints || []
  const months = profile?.networkMonths
  const tenure = months == null
    ? '—'
    : `${months} month${months === 1 ? '' : 's'}${profile?.historyIncomplete ? '+' : ''}`

  return <div className="modal-backdrop" role="presentation" onClick={onClose}>
    <section className="panel mini-profile" role="dialog" aria-modal="true" aria-labelledby="mini-profile-title" onClick={(event) => event.stopPropagation()}>
      <div className="mini-profile-head">
        <div>
          <p className="eyebrow">Trainer profile</p>
          <h2 id="mini-profile-title">
            <span>{profile?.ign || 'Loading…'}</span>
            {profile?.umaMoeUrl ? (
              <a className="mini-profile-out" href={profile.umaMoeUrl} target="_blank" rel="noreferrer" title="Open uma.moe profile" aria-label="Open uma.moe profile">
                <ExternalIcon />
              </a>
            ) : null}
          </h2>
          <p className="muted">{umaId}</p>
        </div>
        <button type="button" className="mini-profile-close" onClick={onClose} aria-label="Close" title="Close">
          <CloseIcon />
        </button>
      </div>
      {error && <p className="notice error">{error}</p>}
      {!profile && !error ? <p className="muted">Loading uma.moe club history…</p> : null}
      {profile ? (
        <>
          <p className={`plan-status ${profile.status === 'current' ? 'plan-move' : 'plan-kick'}`}>
            {profile.status === 'current'
              ? `Current · ${profile.currentClubName || `${site.networkName} network`}`
              : profile.status === 'former'
                ? `Former · last ${profile.lastClubName || `${site.networkName} club`}`
                : 'No months in a registered club'}
          </p>
          <dl className="mini-profile-meta">
            <div title={profile.historyIncomplete ? profile.historyNote || undefined : undefined}>
              <dt>Network tenure</dt><dd>{tenure}</dd>
            </div>
            <div><dt>Since</dt><dd>{formatYm(profile.firstNetworkMonth)}</dd></div>
            <div><dt>Discord</dt><dd className="mono">{profile.discordId || '—'}</dd></div>
          </dl>
          {profile.badges ? <Badges badges={profile.badges} /> : null}
          {stints.length ? (
            <div>
              <h3 className="mini-profile-sub">Club history</h3>
              <ul className="mini-profile-stints">
                {stints.map((stint, index) => (
                  <li key={`${stint.circleId}-${index}`}>
                    <strong>{stint.circleName}</strong>
                    <span>
                      {monthLabel(stint.startYear, stint.startMonth)}
                      {' – '}
                      {profile.status === 'current' && index === stints.length - 1
                        ? 'present'
                        : monthLabel(stint.endYear, stint.endMonth)}
                      {` · ${stint.monthCount} mo`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  </div>
}
