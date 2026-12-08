import { useEffect, useState } from 'react'
import { api } from './api'
import { site } from './site'
import type { TrainerMiniProfile } from './types'
import { TrainerPatches } from './TrainerPatches'

const monthLabel = (year: number, month: number) =>
  new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' })

function formatYm(value: string | null | undefined) {
  if (!value) return '—'
  const [year, month] = value.split('-').map(Number)
  if (!year || !month) return value
  return monthLabel(year, month)
}

function formatDay(value: string | null | undefined) {
  if (!value) return ''
  const [year, month, day] = value.split('-').map(Number)
  if (!year || !month || !day) return value
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
}

function pastNameRange(from: string | null, until: string | null) {
  if (from && until) return from === until ? formatDay(until) : `${formatDay(from)} – ${formatDay(until)}`
  if (until) return `until ${formatDay(until)}`
  return from ? `from ${formatDay(from)}` : ''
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
  const pastNames = profile?.pastNames || []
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
          {pastNames.length ? (
            <div>
              <h3 className="mini-profile-sub">Past names</h3>
              <ul className="mini-profile-stints mini-profile-names">
                {pastNames.map((past, index) => (
                  <li key={`${past.ign}-${index}`}>
                    <strong>{past.ign}</strong>
                    <span>{pastNameRange(past.from, past.until)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {profile.badges ? <TrainerPatches badges={profile.badges} /> : null}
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
