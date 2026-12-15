import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { ClubMedal, TenureBadge, TourneyBadge, TrainerBadges } from './types'

// Trainer badges drawn as sewn-on patches: a felt sash with one patch per tenure milestone, one
// per medal colour and a rosette per tourney played (gold/silver/bronze for a top 3 team, teal for
// taking part). Same art as the bot's /profile image (TazunaDiscordBot scripts/badgeImage.js). What each patch is shows in a tooltip on hover, focus or tap.

const monthLabel = (year: number, month: number) =>
  new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' })

type Palette = { edge: string; fabric: string; ink: string; band: string }

// Tenure patches get a new colour at each milestone; past three years they cycle.
const TENURE_PALETTES: Palette[] = [
  { edge: '#5fa77c', fabric: '#d8f0df', ink: '#3f8a5f', band: '#4f9a6c' }, // 3M sprout
  { edge: '#5b9fcf', fabric: '#dbeefa', ink: '#3b7fb0', band: '#4a8fc2' }, // 6M flower
  { edge: '#9a7bc8', fabric: '#ece3f8', ink: '#7a5bb0', band: '#8a6bbd' }, // 9M horseshoe
  { edge: '#e07a9a', fabric: '#ffe2ec', ink: '#c95479', band: '#d9668a' }, // 1Y star
  { edge: '#d9a326', fabric: '#fff1c7', ink: '#b07e0c', band: '#c8921a' }, // 2Y+ crown
  { edge: '#3f8f95', fabric: '#d6f0f0', ink: '#2c7076', band: '#378188' },
  { edge: '#c2643d', fabric: '#fbe3d6', ink: '#a24b26', band: '#b5582f' },
]

const MEDAL_PALETTES: Record<ClubMedal['place'], Palette> = {
  1: { edge: '#c9971a', fabric: '#ffe9a8', ink: '#a87908', band: '#bf8c12' },
  2: { edge: '#8e9aa6', fabric: '#eef2f5', ink: '#6f7c88', band: '#808d99' },
  3: { edge: '#b06b3a', fabric: '#f8dcc6', ink: '#94532a', band: '#a5612f' },
}

const MEDAL_TEXT: Record<ClubMedal['place'], { name: string; band: string; blurb: string }> = {
  1: { name: 'Gold', band: '1st', blurb: 'Most fans in the club that month' },
  2: { name: 'Silver', band: '2nd', blurb: 'Second most fans in the club that month' },
  3: { name: 'Bronze', band: '3rd', blurb: 'Third most fans in the club that month' },
}

const TOURNEY_PALETTE: Palette = { edge: '#3f8f95', fabric: '#d6f0f0', ink: '#2c7076', band: '#378188' }

const f2 = (n: number) => Number(n.toFixed(2))

/** Scalloped rosette edge around (32, 30). */
function rosettePath(n = 16, inner = 24, outer = 30.5) {
  const pt = (r: number, a: number) => `${f2(32 + Math.cos(a) * r)} ${f2(30 + Math.sin(a) * r)}`
  let d = `M${pt(inner, -Math.PI / 2)}`
  for (let i = 0; i < n; i += 1) {
    const a0 = -Math.PI / 2 + (i * 2 * Math.PI) / n
    const a1 = a0 + (2 * Math.PI) / n
    d += ` Q${pt(outer, (a0 + a1) / 2)} ${pt(inner, a1)}`
  }
  return `${d}Z`
}
const ROSETTE = rosettePath()
const ROSETTE_TAILS = 'M24 44 17 62.5l4.6-2.2 2.6 4L31 46zM40 44l7 18.5-4.6-2.2-2.6 4L33 46z'

/** Laurel sprigs with the place number (top 3), or a little race flag (took part). */
function tourneyIcon(place: TourneyBadge['place'], color: string): ReactNode {
  if (!place) {
    return <g fill={color}>
      <rect x="25" y="16" width="2.4" height="21" rx="1.2" />
      <path d="M27.4 17.5h12.6l-3.2 4.6 3.2 4.6H27.4z" />
      <path d="M30.5 17.5h3.1v3.1h-3.1zM33.6 20.6h3.1v3h-3.1zM30.5 23.6h3.1v3.1h-3.1z" fill="#fff" opacity=".75" />
    </g>
  }
  const leaves = [0, 1, 2, 3].flatMap((i) => {
    const deg = 118 + i * 30
    const r = (deg * Math.PI) / 180
    const x = f2(32 + Math.cos(r) * 12.5)
    const y = f2(27 + Math.sin(r) * 12.5)
    const tilt = deg + 25
    return [
      <ellipse key={`l${i}`} cx={x} cy={y} rx="1.6" ry="3.3" transform={`rotate(${tilt} ${x} ${y})`} />,
      <ellipse key={`r${i}`} cx={f2(64 - x)} cy={y} rx="1.6" ry="3.3" transform={`rotate(${-tilt} ${f2(64 - x)} ${y})`} />,
    ]
  })
  return <g fill={color}>
    {leaves}
    <text x="32" y="33" textAnchor="middle" fontSize="15" fontWeight="900">{place}</text>
  </g>
}

function tenureIcon(months: number, color: string): ReactNode {
  if (months === 3) {
    // Sprout
    return <g fill={color}>
      <rect x="30.8" y="25" width="2.4" height="13" rx="1.2" />
      <path d="M32 30c-6.5 0-9.5-4.6-9.5-9 5.5 0 9.5 3.6 9.5 9z" />
      <path d="M32 27.5c0-5.6 3.4-9.5 9.5-9.5 0 5.6-3.7 9.5-9.5 9.5z" />
    </g>
  }
  if (months === 6) {
    // Five-petal flower
    const petals = [0, 72, 144, 216, 288].map((deg) => {
      const r = (deg - 90) * Math.PI / 180
      return <circle key={deg} cx={32 + Math.cos(r) * 6.2} cy={28 + Math.sin(r) * 6.2} r="4.6" fill={color} />
    })
    return <g>{petals}<circle cx="32" cy="28" r="3.6" fill="#ffd45c" stroke="#fff" strokeWidth="1" /></g>
  }
  if (months === 9) {
    // Lucky horseshoe
    return <g>
      <path d="M24.5 18.5v9.5a7.5 7.5 0 0 0 15 0v-9.5" fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" />
      {[[24.5, 21], [24.5, 26.5], [39.5, 21], [39.5, 26.5]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="0.9" fill="#fff" />)}
    </g>
  }
  if (months === 12) {
    // Star
    const points = Array.from({ length: 10 }, (_, i) => {
      const r = (i * 36 - 90) * Math.PI / 180
      const len = i % 2 ? 5 : 11.5
      return `${(32 + Math.cos(r) * len).toFixed(2)},${(28.5 + Math.sin(r) * len).toFixed(2)}`
    }).join(' ')
    return <polygon points={points} fill={color} stroke="#fff" strokeWidth="1" strokeLinejoin="round" />
  }
  // Crown for every full year after the first
  return <g>
    <path d="M20.5 35l1.6-13.5 5.6 6 4.3-9 4.3 9 5.6-6L43.5 35z" fill={color} stroke="#fff" strokeWidth="1" strokeLinejoin="round" />
    <circle cx="22.1" cy="21.2" r="1.6" fill={color} />
    <circle cx="32" cy="18.2" r="1.6" fill={color} />
    <circle cx="41.9" cy="21.2" r="1.6" fill={color} />
  </g>
}

function trophyIcon(color: string) {
  return <g fill={color}>
    <path d="M24.5 17h15v6.5a7.5 7.5 0 0 1-15 0z" />
    <path d="M24.5 19h-3.2a3.8 3.8 0 0 0 4.2 5.8M39.5 19h3.2a3.8 3.8 0 0 1-4.2 5.8" fill="none" stroke={color} strokeWidth="1.8" />
    <rect x="30.4" y="30" width="3.2" height="4.5" />
    <rect x="26" y="34" width="12" height="3.2" rx="1" />
    <path d="M29.5 20.5l1.6 1.4-.5 2.1 1.4-1 1.4 1-.5-2.1 1.6-1.4h-2l-.5-1.9-.5 1.9z" fill="#fff" opacity=".85" />
  </g>
}

/** A round embroidered patch (tenure) or a shield (medals) with a stitched edge and a ribbon band. */
function PatchArt({ shape, palette, icon, band, locked = false }: {
  shape: 'round' | 'shield' | 'rosette'
  palette: Palette
  icon: ReactNode
  band: string
  locked?: boolean
}) {
  const outline = shape === 'round'
    ? <circle cx="32" cy="32" r="29" />
    : shape === 'rosette'
      ? <path d={ROSETTE} />
      : <path d="M32 3.5 56 11v20.5C56 46 45.5 55.5 32 60.5 18.5 55.5 8 46 8 31.5V11z" />
  const stitch = shape === 'round'
    ? <circle cx="32" cy="32" r="24.5" />
    : shape === 'rosette'
      ? <circle cx="32" cy="30" r="19.5" />
      : <path d="M32 8.6 51.2 14.6v16.9C51.2 43.4 42.9 51.4 32 55.6 21.1 51.4 12.8 43.4 12.8 31.5V14.6z" />
  return <svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true" className={locked ? 'patch-art locked' : 'patch-art'}>
    {shape === 'rosette' ? <path d={ROSETTE_TAILS} fill={palette.band} stroke={palette.edge} strokeWidth="1.2" strokeLinejoin="round" /> : null}
    <g fill={palette.fabric} stroke={palette.edge} strokeWidth={shape === 'rosette' ? 3.5 : 5}>{outline}</g>
    <g fill="none" stroke="#fff" strokeOpacity=".9" strokeWidth="1.3" strokeDasharray="2.6 2.2" strokeLinecap="round">{stitch}</g>
    {icon}
    <g>
      <path d="M14 41.5h36l-2.5 5 2.5 5H14l2.5-5z" fill={palette.band} />
      <text x="32" y="49.6" textAnchor="middle" fontSize="8.4" fontWeight="900" fill="#fff" letterSpacing=".4">{band}</text>
    </g>
  </svg>
}

function Patch({ id, open, onToggle, tilt, label, tip, children }: {
  id: string
  open: boolean
  onToggle: (id: string) => void
  tilt: number
  label: string
  tip: ReactNode
  children: ReactNode
}) {
  const tipRef = useRef<HTMLSpanElement | null>(null)
  const [shift, setShift] = useState(0)
  // Keeps the tooltip inside the profile card: patches at either end of a row nudge it inward.
  const place = () => {
    const tip = tipRef.current
    const bounds = tip?.closest('.mini-profile')?.getBoundingClientRect()
    if (!tip || !bounds) return
    const slot = tip.parentElement!.getBoundingClientRect()
    const half = tip.offsetWidth / 2
    const centre = slot.left + slot.width / 2
    const pad = 10
    setShift(Math.round(Math.min(0, bounds.right - pad - (centre + half)) + Math.max(0, bounds.left + pad - (centre - half))))
  }
  return <li
    className="patch-slot"
    style={{ ['--tilt' as string]: `${tilt}deg`, ['--tip-shift' as string]: `${shift}px` }}
    onPointerEnter={place}
    onFocus={place}
  >
    <button
      type="button"
      className={`patch${open ? ' open' : ''}`}
      aria-label={label}
      aria-expanded={open}
      onClick={(event) => { event.stopPropagation(); onToggle(id) }}
    >
      {children}
    </button>
    <span className="patch-tip" role="tooltip" ref={tipRef}>{tip}</span>
  </li>
}

const TILTS = [-6, 4, -3, 6, -5, 3, -4, 5]

export function TrainerPatches({ badges }: { badges: TrainerBadges }) {
  const [openId, setOpenId] = useState<string | null>(null)
  const sash = useRef<HTMLUListElement | null>(null)

  useEffect(() => {
    if (!openId) return
    const close = (event: MouseEvent) => {
      if (!sash.current?.contains(event.target as Node)) setOpenId(null)
    }
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [openId])

  const toggle = (id: string) => setOpenId((current) => (current === id ? null : id))
  const medalGroups = ([1, 2, 3] as const)
    .map((place) => ({ place, medals: badges.medals.filter((medal) => medal.place === place) }))
    .filter((group) => group.medals.length)

  const tenurePalette = (index: number) => (index < 5 ? TENURE_PALETTES[index] : TENURE_PALETTES[4 + ((index - 4) % 3)])
  let slot = 0
  const nextTilt = () => TILTS[slot++ % TILTS.length]

  const tenurePatch = (badge: TenureBadge, index: number, locked = false, monthsToGo = 0) => {
    const palette = locked ? { edge: '#c9bcc2', fabric: '#f4eef0', ink: '#b9aab1', band: '#bdb0b6' } : tenurePalette(index)
    const id = locked ? 'next' : badge.id
    return <Patch
      key={id}
      id={id}
      open={openId === id}
      onToggle={toggle}
      tilt={nextTilt()}
      label={locked ? `Next badge: ${badge.label}` : `${badge.label} in the network`}
      tip={locked
        ? <><strong>{badge.label}</strong><span>{monthsToGo} more month{monthsToGo === 1 ? '' : 's'} to go</span></>
        : <><strong>{badge.label}</strong><span>{badge.months} months in the network’s clubs</span></>}
    >
      <PatchArt shape="round" palette={palette} icon={tenureIcon(badge.months, palette.ink)} band={badge.short} locked={locked} />
    </Patch>
  }

  return <div className="mini-profile-badges">
    <h3 className="mini-profile-sub">Badges</h3>
    <ul className="patch-sash" ref={sash} aria-label="Badges">
      {badges.tenure.map((badge, index) => tenurePatch(badge, index))}
      {medalGroups.map(({ place, medals }) => {
        const id = `medal-${place}`
        const text = MEDAL_TEXT[place]
        return <Patch
          key={id}
          id={id}
          open={openId === id}
          onToggle={toggle}
          tilt={nextTilt()}
          label={`${text.name} medal${medals.length > 1 ? ` ×${medals.length}` : ''}`}
          tip={<>
            <strong>{text.name}{medals.length > 1 ? ` ×${medals.length}` : ''}</strong>
            <span>{text.blurb}</span>
            <span className="patch-tip-list">
              {medals.slice(0, 8).map((medal) => (
                <span key={`${medal.circleId}-${medal.year}-${medal.month}`}>{monthLabel(medal.year, medal.month)} · {medal.circleName}</span>
              ))}
              {medals.length > 8 ? <span>and {medals.length - 8} more</span> : null}
            </span>
          </>}
        >
          <PatchArt shape="shield" palette={MEDAL_PALETTES[place]} icon={trophyIcon(MEDAL_PALETTES[place].ink)} band={text.band} />
          {medals.length > 1 ? <span className={`patch-count ${text.name.toLowerCase()}`}>×{medals.length}</span> : null}
        </Patch>
      })}
      {(badges.tourneys || []).map((badge) => {
        const id = `tourney-${badge.tourneyId}`
        const palette = badge.place ? MEDAL_PALETTES[badge.place] : TOURNEY_PALETTE
        const what = badge.place ? `${MEDAL_TEXT[badge.place].band} place` : 'Took part'
        return <Patch
          key={id}
          id={id}
          open={openId === id}
          onToggle={toggle}
          tilt={nextTilt()}
          label={`${badge.name}: ${what}`}
          tip={<>
            <strong>{badge.name}</strong>
            <span>{what} with {badge.team}</span>
            {badge.endedAt ? <span>{new Date(badge.endedAt * 1000).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}</span> : null}
          </>}
        >
          <PatchArt shape="rosette" palette={palette} icon={tourneyIcon(badge.place, palette.ink)} band={badge.short || 'CUP'} />
        </Patch>
      })}
      {badges.nextTenure ? tenurePatch(badges.nextTenure, badges.tenure.length, true, badges.nextTenure.monthsToGo) : null}
    </ul>
    {!badges.tenure.length && !badges.medals.length && !badges.tourneys?.length
      ? <p className="medal-empty">No badges yet. They come with time in the network, top 3 finishes in a club and tourneys.</p>
      : null}
    {badges.medalsPending ? <p className="medal-empty">Still checking older months for medals. Reopen in a minute for the rest.</p> : null}
  </div>
}
