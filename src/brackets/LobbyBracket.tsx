// Lobby brackets in the Paddock's Brackets tab: 4-player lobbies, top of each
// lobby moves on, double elimination (Uma Legends Cup 2 layout). A separate
// format from the 1v1 brackets in BracketView/logic; nothing here touches them.
import { useEffect, useMemo, useState } from 'react'
import { bracketApi, loginHref, type BracketDetail, type BracketInput, type Entry, type LobbyBracket, type PickStatus, type TourneyOption } from './api'
import { PLACE_WORDS, lobbyColumns, lobbyPlayers, slotChoices, slotOrigin, slotValue, togglePick, type LobbyMatch, type LobbyPicks, type LobbyRound } from './lobby'
import { FormatPicker, ScoreStrip, Standings } from './shared'
import { BRACKETS_ROOT, errorText, statusText, useLink, when, type Nav } from './util'

const STATE_TEXT: Record<LobbyMatch['state'], string> = {
  waiting: 'Waiting',
  open: 'Picks open',
  locked: 'Playing',
  done: 'Done',
}

const MARK: Partial<Record<PickStatus, { text: string; label: string }>> = {
  correct: { text: '✓', label: 'Moved on' },
  partial: { text: '✓', label: 'Moved on' },
  wrong: { text: '✗', label: 'Did not move on' },
}

function shortDay(iso: string | null) {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`
}

// ---------------------------------------------------------------------------
// Board

type BoardProps = {
  bracket: LobbyBracket
  /** Highlight these picks (a player's), with marks once results are in. */
  picks?: LobbyPicks
  status?: Record<string, PickStatus>
  /** Tap a player in an open lobby to pick them. */
  onPick?: (lobby: LobbyMatch, playerId: string) => void
  /** Owner entering results: the order tapped so far per lobby, and the tap. */
  entering?: { drafts: Record<string, string[]>; onPlace: (lobby: LobbyMatch, playerId: string) => void; onClear: (lobby: LobbyMatch) => void; busy: boolean }
  /** Owner round controls under each round header. */
  roundFooter?: (round: LobbyRound) => React.ReactNode
  /** Show only these lobbies (the "open now" list). */
  only?: (lobby: LobbyMatch) => boolean
}

export function LobbyBoard(props: BoardProps) {
  const { bracket, only } = props
  const cols = useMemo(() => lobbyColumns(bracket.rounds, bracket.matches), [bracket])
  const filter = (list: typeof cols.upper) => list
    .map((col) => ({ ...col, lobbies: only ? col.lobbies.filter(only) : col.lobbies }))
    .filter((col) => col.lobbies.length)

  if (only) {
    const lobbies = bracket.matches.filter(only).sort((a, b) => a.number - b.number)
    return <div className="lx-open-grid">
      {lobbies.map((lobby) => {
        const round = bracket.rounds.find((item) => item.id === lobby.roundId)
        return <LobbyCard key={lobby.id} lobby={lobby} title={`${round?.label || ''} · ${lobby.label}`} {...props} />
      })}
    </div>
  }

  const upper = filter([...cols.upper, ...cols.final])
  const lower = filter(cols.lower)
  return <div className="bx-scroll">
    <div className="lx-board">
      <LobbySection title="Upper bracket" hint="Top 2 move right. Bottom 2 drop to the lower bracket." cols={upper} {...props} />
      <LobbySection title="Lower bracket" hint="Top 2 move right. Bottom 2 are out." cols={lower} lower {...props} />
    </div>
  </div>
}

function LobbySection({ title, hint, cols, lower, ...props }: BoardProps & {
  title: string
  hint: string
  lower?: boolean
  cols: Array<{ round: LobbyRound; lobbies: LobbyMatch[] }>
}) {
  return <section className={lower ? 'lx-section lower' : 'lx-section'}>
    <header className="bx-section-head">
      <h3>{title}</h3>
      <p>{hint}</p>
    </header>
    <div className="lx-cols">
      {cols.map(({ round, lobbies }) => (
        <div key={round.id} className={['lx-col', lobbies.length > 4 ? 'wide' : '', round.side].filter(Boolean).join(' ')}>
          <div className="lx-round">
            <div className="lx-round-top">
              <h4>{round.label}</h4>
              {round.locksAt && <span>{shortDay(round.locksAt)}</span>}
            </div>
            <p className="lx-round-sets">{plural(round.sets, 'set')}{round.locked ? ' · picks locked' : ''}</p>
            {round.note && <p className="lx-round-note">{round.note}</p>}
            {props.roundFooter?.(round)}
          </div>
          <div className="lx-lobbies">
            {lobbies.map((lobby) => <LobbyCard key={lobby.id} lobby={lobby} title={lobby.label} {...props} />)}
          </div>
        </div>
      ))}
    </div>
  </section>
}

function LobbyCard({ lobby, title, bracket, picks, status, onPick, entering }: BoardProps & { lobby: LobbyMatch; title: string }) {
  const teamById = new Map(bracket.teams.map((team) => [team.id, team]))
  const players = lobbyPlayers(bracket, bracket.results, lobby.id)
  const order = bracket.results[lobby.id] || null
  const mine = picks?.[lobby.id] || []
  const draft = entering?.drafts[lobby.id] || []
  const canEnter = Boolean(entering && !order && players.every(Boolean))
  const canPick = Boolean(onPick && lobby.state === 'open')
  const mark = status?.[lobby.id] ? MARK[status[lobby.id]] : undefined

  // Rows in slot order; once played, in finishing order.
  const rows = lobby.slots.map((slot, index) => ({ slot, index, player: players[index] }))
  if (order) rows.sort((a, b) => rank(order, a.player) - rank(order, b.player))

  return <article className={['lx-lobby', lobby.side === 'final' ? 'final' : '', `is-${lobby.state}`, status?.[lobby.id] ? `pick-${status[lobby.id]}` : ''].filter(Boolean).join(' ')}>
    <header>
      <span className="lx-lobby-name">{title}</span>
      <span className={`lx-state ${lobby.state}`}>{canPick ? `Pick ${lobby.advance}` : STATE_TEXT[lobby.state]}</span>
    </header>
    {rows.map(({ slot, index, player }) => {
      const team = player ? teamById.get(player) : null
      const place = order && player ? order.indexOf(player) : -1
      const moved = place >= 0 && place < lobby.advance
      const picked = Boolean(player && mine.includes(player))
      const tapped = player ? draft.indexOf(player) : -1
      const origin = slotOrigin(bracket, slot)
      const clickable = Boolean(player && ((canPick && onPick) || (canEnter && tapped < 0 && !entering?.busy)))
      const className = [
        'lx-row',
        `from-${lobby.side === 'lower' && origin === 'upper' ? 'drop' : origin === 'lower' ? 'lower' : 'upper'}`,
        moved ? 'moved' : '',
        order && !moved ? 'out' : '',
        picked ? 'picked' : '',
        tapped >= 0 ? 'tapped' : '',
        !team ? 'empty' : '',
        clickable ? 'clickable' : '',
      ].filter(Boolean).join(' ')
      const label = team ? team.name : lobby.slotLabels[index] || 'TBD'
      const content = <>
        <span className="lx-place">{place >= 0 ? PLACE_WORDS[place] : tapped >= 0 ? PLACE_WORDS[tapped] : team ? team.seed : ''}</span>
        <span className="lx-name" title={team ? `${team.name} · ${lobby.slotLabels[index]}` : undefined}>{label}</span>
        {picked && (order && mark
          ? <span className={`lx-mark ${moved ? 'hit' : 'miss'}`} aria-label={moved ? 'Your pick moved on' : 'Your pick did not move on'}>{moved ? '✓' : '✗'}</span>
          : <span className="lx-mark" aria-label="Your pick">★</span>)}
      </>
      const onClick = () => {
        if (!player) return
        if (canPick && onPick) onPick(lobby, player)
        else if (canEnter && entering) entering.onPlace(lobby, player)
      }
      return clickable
        ? <button key={index} type="button" className={className} aria-pressed={canPick ? picked : undefined} onClick={onClick}>{content}</button>
        : <div key={index} className={className}>{content}</div>
    })}
    <footer>
      <span>{lobby.points} {lobby.points === 1 ? 'pt' : 'pts'} each{lobby.carrots ? ` · ${lobby.carrots.toLocaleString('en-US')} 🥕` : ''}</span>
      {entering && order && <button type="button" className="bx-clear" disabled={entering.busy} onClick={() => entering.onClear(lobby)}>Clear</button>}
      {entering && !order && draft.length > 0 && <button type="button" className="bx-clear" disabled={entering.busy} onClick={() => entering.onClear(lobby)}>Start over</button>}
      {!entering && mine.length > 0 && !order && <span className="lx-mine">Your pick</span>}
    </footer>
  </article>
}

function rank(order: string[], player: string | null) {
  const at = player ? order.indexOf(player) : -1
  return at < 0 ? 99 : at
}

// ---------------------------------------------------------------------------
// Detail page

export function LobbyDetail({ data, setData, navigate, tab }: {
  data: BracketDetail
  setData: (next: BracketDetail) => void
  navigate: Nav
  tab: string
}) {
  const bracket = data.bracket as unknown as LobbyBracket
  const { viewer, mine, standings } = data
  const saved = (mine?.picks || {}) as LobbyPicks
  const [draft, setDraft] = useState<LobbyPicks>(saved)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [note, setNote] = useState('')
  const [entering, setEntering] = useState(false)
  const [drafts, setDrafts] = useState<Record<string, string[]>>({})
  const link = useLink(navigate)

  useEffect(() => {
    if (!dirty) setDraft((mine?.picks || {}) as LobbyPicks)
  }, [mine, dirty])

  useEffect(() => {
    if (!note) return
    const id = window.setTimeout(() => setNote(''), 3200)
    return () => window.clearTimeout(id)
  }, [note])

  const base = `${BRACKETS_ROOT}/${bracket.id}`
  const current = tab === 'live' || tab === 'standings' ? tab : 'picks'
  const openLobbies = bracket.matches.filter((lobby) => lobby.state === 'open')
  const pickedOpen = openLobbies.filter((lobby) => (draft[lobby.id] || []).length === lobby.advance).length
  const teamName = (id: string | null | undefined) => bracket.teams.find((team) => team.id === id)?.name || ''
  const roundName = (lobby: LobbyMatch) => `${bracket.rounds.find((round) => round.id === lobby.roundId)?.label || ''} ${lobby.label}`.trim()

  const run = async (work: () => Promise<void>, fallback: string) => {
    setBusy(true)
    setProblem('')
    try {
      await work()
    } catch (reason) {
      setProblem(errorText(reason, fallback))
    } finally {
      setBusy(false)
    }
  }

  const savePicks = () => run(async () => {
    const next = await bracketApi.savePicks(bracket.id, draft)
    setData(next)
    setDraft((next.mine?.picks || {}) as LobbyPicks)
    setDirty(false)
    setNote(pickedOpen === openLobbies.length ? 'Picks saved. Good luck!' : `Saved. ${pickedOpen} of ${openLobbies.length} open lobbies picked.`)
  }, 'Your picks did not save.')

  const pick = (lobby: LobbyMatch, playerId: string) => {
    setDraft((prev) => togglePick(prev, lobby.id, playerId, lobby.advance))
    setDirty(true)
  }

  const sendResult = (lobby: LobbyMatch, order: string[] | null) => run(async () => {
    const next = await bracketApi.lobbyResult(bracket.id, lobby.id, order)
    setData(next)
    setDrafts((prev) => {
      const out = { ...prev }
      delete out[lobby.id]
      return out
    })
    const extra = next.changed.length > 1 ? ` ${plural(next.changed.length - 1, 'later result')} cleared too.` : ''
    setNote(order ? `${roundName(lobby)}: ${teamName(order[0])} wins.${extra}` : `${roundName(lobby)} cleared.${extra}`)
  }, 'That result did not save.')

  const onPlace = (lobby: LobbyMatch, playerId: string) => {
    const players = lobbyPlayers(bracket, bracket.results, lobby.id).filter(Boolean) as string[]
    const order = [...(drafts[lobby.id] || []), playerId]
    // The last player left takes the last place by themselves.
    if (order.length === players.length - 1) order.push(players.find((id) => !order.includes(id))!)
    if (order.length >= players.length) {
      void sendResult(lobby, order)
      return
    }
    setDrafts((prev) => ({ ...prev, [lobby.id]: order }))
  }

  const onClear = (lobby: LobbyMatch) => {
    if (bracket.results[lobby.id]) void sendResult(lobby, null)
    else setDrafts((prev) => {
      const out = { ...prev }
      delete out[lobby.id]
      return out
    })
  }

  const roundFooter = (round: LobbyRound) => {
    if (!entering || !viewer.owner) return null
    return <button
      type="button"
      className="lx-round-lock"
      disabled={busy}
      onClick={() => void run(async () => {
        const next = await bracketApi.lockRound(bracket.id, round.id, !round.locked)
        setData(next)
        setNote(round.locked ? `${round.label} picks reopened.` : `${round.label} picks locked.`)
      }, 'That did not work.')}
    >{round.locked ? 'Reopen picks' : 'Lock picks'}</button>
  }

  const tabs = [
    { id: 'picks', label: openLobbies.length ? `Make your picks (${openLobbies.length})` : 'My picks' },
    { id: 'live', label: 'Live bracket' },
    { id: 'standings', label: `Standings (${standings.length})` },
  ]
  const nextOpen = bracket.matches.find((lobby) => lobby.state === 'waiting')

  return <div className="bx-page wide">
    <a className="bx-back" href={BRACKETS_ROOT} onClick={link(BRACKETS_ROOT)}>← All brackets</a>
    <div className="bx-title-row">
      <div>
        <div className="bx-title-pills">
          <span className="bx-free-tag">Free pick'em</span>
          <span className={`bx-pill ${bracket.status}`}>{statusText(bracket.status)}</span>
          <span className="bx-pill plain">4-player lobbies · {bracket.teamCount} players</span>
          {bracket.tourney && <span className="bx-pill plain">🏆 {bracket.tourney.name}</span>}
        </div>
        <h1>{bracket.name}</h1>
        <p className="bx-lede">
          {bracket.champion
            ? <>Champion: <strong>{bracket.champion.name}</strong>. </>
            : openLobbies.length
              ? <>{plural(openLobbies.length, 'lobby', 'lobbies')} open for picks{bracket.locksAt ? <>, locking {when(bracket.locksAt)}</> : ''}. </>
              : <>{bracket.resultCount} of {bracket.matchCount} lobbies played. </>}
          Pick who finishes top 2 in each lobby once its players are known. Every pick that moves on scores.
        </p>
      </div>
      {viewer.owner && <div className="bx-owner">
        <span className="bx-owner-tag">Owner</span>
        <a className="bx-btn" href={`${base}/edit`} onClick={link(`${base}/edit`)}>Edit</a>
        <button
          type="button"
          className={entering ? 'bx-btn primary' : 'bx-btn'}
          onClick={() => { setEntering((value) => !value); setDrafts({}); navigate(`${base}/live`) }}
        >{entering ? 'Done entering results' : 'Enter results'}</button>
      </div>}
    </div>

    <nav className="bx-tabs" aria-label="Bracket views">
      {tabs.map((item) => (
        <a
          key={item.id}
          href={item.id === 'picks' ? base : `${base}/${item.id}`}
          aria-current={current === item.id ? 'page' : undefined}
          onClick={link(item.id === 'picks' ? base : `${base}/${item.id}`)}
        >{item.label}</a>
      ))}
    </nav>

    {problem && <p className="bx-problem">{problem}</p>}

    {current === 'picks' && <>
      {!viewer.loggedIn && <div className="bx-callout">
        <p><strong>Log in to make picks.</strong> It's free. Each lobby takes picks once its players are known.</p>
        <a className="bx-btn primary" href={loginHref(base)}>Log in with Discord</a>
      </div>}
      {viewer.loggedIn && mine && <ScoreStrip entry={mine} />}
      {viewer.loggedIn && openLobbies.length > 0 && <>
        <div className="bx-callout">
          <p><strong>Open now.</strong> Tap the {openLobbies.some((lobby) => lobby.advance === 1) ? 'players' : 'two players'} you think finish on top in each lobby. You can change them until the round locks.</p>
        </div>
        <LobbyBoard bracket={bracket} picks={draft} onPick={pick} only={(lobby) => lobby.state === 'open'} />
      </>}
      {viewer.loggedIn && !openLobbies.length && !bracket.champion && <div className="bx-callout">
        <p>No lobby is open for picks right now. {nextOpen ? 'The next lobbies open as soon as the results before them are in.' : ''}</p>
      </div>}
      {viewer.loggedIn && <>
        <h2 className="lx-subhead">Your picks so far</h2>
        <LobbyBoard bracket={bracket} picks={draft} status={mine?.status} onPick={pick} />
      </>}
      {viewer.loggedIn && openLobbies.length > 0 && <div className="bx-savebar" role="region" aria-label="Save picks">
        <div className="bx-progress">
          <span className="bx-progress-bar"><span style={{ width: `${(pickedOpen / openLobbies.length) * 100}%` }} /></span>
          <span><strong>{pickedOpen}</strong> of {plural(openLobbies.length, 'open lobby', 'open lobbies')} picked</span>
        </div>
        <div className="bx-savebar-actions">
          {dirty && <button type="button" className="bx-btn ghost" disabled={busy} onClick={() => { setDraft(saved); setDirty(false) }}>Undo changes</button>}
          <button type="button" className="bx-btn primary" disabled={busy || !dirty} onClick={() => void savePicks()}>
            {busy ? 'Saving' : dirty ? 'Save picks' : mine ? 'Saved' : 'Pick to start'}
          </button>
        </div>
      </div>}
    </>}

    {current === 'live' && <>
      {entering && viewer.owner
        ? <div className="bx-callout owner">
          <p><strong>Entering results.</strong> Tap players in finishing order, 1st first. The last one fills in by itself and the result saves. Players move to their next lobbies, and carrots are paid right away (taken back if you clear a result).</p>
        </div>
        : <div className="bx-callout"><p>The real tournament. Lobbies fill in as results come in.</p></div>}
      <LobbyBoard
        bracket={bracket}
        entering={entering && viewer.owner ? { drafts, onPlace, onClear, busy } : undefined}
        roundFooter={roundFooter}
      />
    </>}

    {current === 'standings' && <Standings data={data} navigate={navigate} />}

    <div className={note ? 'bx-toast show' : 'bx-toast'} role="status">{note}</div>
  </div>
}

export function LobbyPlayerBoard({ data, entry }: { data: BracketDetail; entry: Entry }) {
  const bracket = data.bracket as unknown as LobbyBracket
  return <>
    <ScoreStrip entry={entry} />
    <p className="bx-note">Picks show here once each lobby locks.</p>
    <LobbyBoard bracket={bracket} picks={entry.picks as LobbyPicks} status={entry.status} />
  </>
}

// ---------------------------------------------------------------------------
// Owner editor

const ULC_PLAYERS = 32

function toLocalInput(iso: string | null) {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** The ULC2 rounds, for a new bracket before the bot builds it. */
const NEW_ROUNDS: Array<Pick<LobbyRound, 'id' | 'label' | 'note'> & { points: number; lobbies: number; advance: number }> = [
  { id: 'r1', label: 'Round 1', note: 'Top 2 to UB1, bottom 2 to LB1', points: 1, lobbies: 8, advance: 2 },
  { id: 'lb1', label: 'LB1', note: 'Top 2 to LB2, bottom 2 out', points: 1, lobbies: 4, advance: 2 },
  { id: 'ub1', label: 'UB1', note: 'Top 2 to UB2, bottom 2 to LB2', points: 1, lobbies: 4, advance: 2 },
  { id: 'lb2', label: 'LB2', note: 'Top 2 to LB3, bottom 2 out', points: 1, lobbies: 4, advance: 2 },
  { id: 'lb3', label: 'LB3', note: 'Top 2 to LB4, bottom 2 out', points: 1, lobbies: 2, advance: 2 },
  { id: 'ub2', label: 'UB2', note: 'Top 2 to UBF, bottom 2 to LB4', points: 2, lobbies: 2, advance: 2 },
  { id: 'lb4', label: 'LB4', note: 'Top 2 to LB5, bottom 2 out', points: 2, lobbies: 2, advance: 2 },
  { id: 'lb5', label: 'LB5', note: 'Top 2 to LBF, bottom 2 out', points: 2, lobbies: 1, advance: 2 },
  { id: 'ubf', label: 'UBF', note: 'Top 2 to GF, bottom 2 to LBF', points: 2, lobbies: 1, advance: 2 },
  { id: 'lbf', label: 'LBF', note: 'Top 2 to GF, bottom 2 out', points: 2, lobbies: 1, advance: 2 },
  { id: 'gf', label: 'GF', note: 'Most points wins the tournament', points: 5, lobbies: 1, advance: 1 },
]

type RoundForm = { id: string; label: string; note: string; locksAt: string; points: number; carrots: number; lobbies: number; advance: number }

export function LobbyEditPage({ navigate, existing, onFormat }: {
  navigate: Nav
  existing: BracketDetail | null
  onFormat?: (format: 'double' | 'lobby') => void
}) {
  const current = existing ? existing.bracket as unknown as LobbyBracket : null
  const [name, setName] = useState(current?.name || '')
  const [players, setPlayers] = useState<string[]>(current ? current.teams.map((team) => team.name) : Array.from({ length: ULC_PLAYERS }, (_, i) => `Player ${i + 1}`))
  const [tourneyId, setTourneyId] = useState(current?.tourneyId || '')
  const [tourneys, setTourneys] = useState<TourneyOption[]>([])
  const [rounds, setRounds] = useState<RoundForm[]>(() => current
    ? current.rounds.map((round) => {
      const lobbies = current.matches.filter((match) => match.roundId === round.id)
      return { id: round.id, label: round.label, note: round.note, locksAt: toLocalInput(round.locksAt), points: lobbies[0]?.points ?? 1, carrots: lobbies[0]?.carrots ?? 0, lobbies: lobbies.length, advance: round.advance }
    })
    : NEW_ROUNDS.map((round) => ({ ...round, locksAt: '', carrots: 0 })))
  const [slots, setSlots] = useState<Record<string, string[]>>(() => current
    ? Object.fromEntries(current.matches.map((lobby) => [lobby.id, lobby.slots.map(slotValue)]))
    : {})
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [fillNote, setFillNote] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const link = useLink(navigate)

  useEffect(() => {
    bracketApi.tourneys().then((payload) => setTourneys(payload.tourneys)).catch(() => setTourneys([]))
  }, [])

  const tourney = tourneys.find((item) => item.id === tourneyId) || null

  const fillFromTourney = () => {
    if (!tourney) return
    const names = tourney.players.length >= ULC_PLAYERS ? tourney.players : tourney.teams
    const filled: string[] = []
    if (names.length) setPlayers((prev) => prev.map((value, i) => {
      if (names[i]) filled.push(names[i])
      return names[i] || value
    }))
    let dated = 0
    setRounds((prev) => prev.map((round) => {
      const stage = tourney.stages.find((item) => item.label.trim().toLowerCase() === round.label.toLowerCase()
        || (round.id === 'r1' && /^round\s*1$/i.test(item.label.trim())))
      if (!stage) return round
      dated += 1
      return { ...round, locksAt: toLocalInput(new Date(stage.start * 1000).toISOString()) }
    }))
    setFillNote(`Filled ${plural(Math.min(names.length, ULC_PLAYERS), 'player')} and ${plural(dated, 'lock time')} from ${tourney.name}. Check the seed order.`)
  }

  const submit = async (event: { preventDefault: () => void }) => {
    event.preventDefault()
    setBusy(true)
    setProblem('')
    const byRound = (pick: (round: RoundForm) => number) => {
      const out: Record<string, number> = {}
      const lobbyIds = current ? current.matches.map((lobby) => ({ id: lobby.id, roundId: lobby.roundId })) : NEW_ROUNDS.flatMap((round) => Array.from({ length: round.lobbies }, (_, i) => ({ id: `${round.id}-${i + 1}`, roundId: round.id })))
      for (const lobby of lobbyIds) {
        const round = rounds.find((item) => item.id === lobby.roundId)
        if (round) out[lobby.id] = pick(round)
      }
      return out
    }
    const input: BracketInput = {
      name,
      format: 'lobby',
      teams: players,
      tourneyId: tourneyId || null,
      rounds: rounds.map((round) => ({ id: round.id, note: round.note, locksAt: round.locksAt ? new Date(round.locksAt).toISOString() : null })),
      points: byRound((round) => round.points),
      carrots: byRound((round) => round.carrots),
      ...(current ? { slots } : {}),
    }
    try {
      const saved = current ? await bracketApi.update(current.id, input) : await bracketApi.create(input)
      navigate(`${BRACKETS_ROOT}/${saved.bracket.id}`)
    } catch (reason) {
      setProblem(errorText(reason, 'The bracket did not save.'))
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!current) return
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    setBusy(true)
    try {
      await bracketApi.remove(current.id)
      navigate(BRACKETS_ROOT)
    } catch (reason) {
      setProblem(errorText(reason, 'That did not delete.'))
      setBusy(false)
    }
  }

  const setRound = (id: string, change: Partial<RoundForm>) => setRounds((prev) => prev.map((round) => (round.id === id ? { ...round, ...change } : round)))
  const back = current ? `${BRACKETS_ROOT}/${current.id}` : BRACKETS_ROOT

  return <div className="bx-page">
    <a className="bx-back" href={back} onClick={link(back)}>← Back</a>
    <h1>{current ? 'Edit lobby bracket' : 'New bracket'}</h1>
    <p className="bx-lede">32 players in lobbies of 4, double elimination, laid out like Uma Legends Cup 2. Seeds 1, 16, 17 and 32 share Round 1 lobby 1, and so on. Nothing is posted to Discord.</p>
    <form className="bx-form" onSubmit={(event) => void submit(event)}>
      {onFormat && <FormatPicker value="lobby" onChange={onFormat} />}
      <label className="bx-field">
        <span>Name</span>
        <input value={name} maxLength={60} required onChange={(event) => setName(event.target.value)} placeholder="Uma Legends Cup 2" />
      </label>
      <div className="bx-field-row">
        <label className="bx-field">
          <span>Tourney <small>(optional, adds a Bracket button to /tourney)</small></span>
          <select value={tourneyId} onChange={(event) => setTourneyId(event.target.value)}>
            <option value="">Not linked</option>
            {tourneys.map((item) => <option key={item.id} value={item.id}>{item.name}{item.finished ? ' (finished)' : ''}</option>)}
          </select>
        </label>
        <div className="bx-field">
          <span>&nbsp;</span>
          <button type="button" className="bx-btn" disabled={!tourney} onClick={fillFromTourney}>Fill players and lock times from tourney</button>
        </div>
      </div>
      {fillNote && <p className="bx-note">{fillNote}</p>}

      <fieldset className="bx-teams lx-players">
        <legend>Players in seed order</legend>
        {players.map((player, index) => (
          <label key={index}>
            <span className="bx-seed">{index + 1}</span>
            <input
              value={player}
              maxLength={40}
              required
              aria-label={`Seed ${index + 1}`}
              onChange={(event) => setPlayers((prev) => prev.map((value, i) => (i === index ? event.target.value : value)))}
            />
          </label>
        ))}
      </fieldset>

      <fieldset className="bx-payouts">
        <legend>Rounds</legend>
        <p className="bx-note">Picks for a round lock at its time (or when you lock them by hand). Points and carrots are per picked player who moves on.</p>
        <table className="lx-rounds">
          <thead><tr><th>Round</th><th>Picks lock</th><th>Note</th><th>Points</th><th>Carrots</th></tr></thead>
          <tbody>
            {rounds.map((round) => (
              <tr key={round.id}>
                <td><strong>{round.label}</strong><br /><small>{plural(round.lobbies, 'lobby', 'lobbies')} · top {round.advance}</small></td>
                <td><input type="datetime-local" aria-label={`${round.label} picks lock`} value={round.locksAt} onChange={(event) => setRound(round.id, { locksAt: event.target.value })} /></td>
                <td><input aria-label={`${round.label} note`} maxLength={80} value={round.note} onChange={(event) => setRound(round.id, { note: event.target.value })} /></td>
                <td><input type="number" min={0} max={100} aria-label={`${round.label} points`} value={round.points} onChange={(event) => setRound(round.id, { points: Number(event.target.value) })} /></td>
                <td><input type="number" min={0} max={10000} aria-label={`${round.label} carrots`} value={round.carrots} onChange={(event) => setRound(round.id, { carrots: Number(event.target.value) })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </fieldset>

      {current && <details className="lx-slots">
        <summary>Lobby slots <small>(fix who goes where, if the layout differs from the tournament's)</small></summary>
        <p className="bx-note">Each slot takes a seed or a place from an earlier lobby. Results and picks that no longer fit are cleared when you save.</p>
        {current.rounds.map((round) => (
          <div key={round.id} className="lx-slot-round">
            <h4>{round.label}</h4>
            {current.matches.filter((lobby) => lobby.roundId === round.id).map((lobby) => {
              const choices = slotChoices(current, lobby)
              return <div key={lobby.id} className="lx-slot-lobby">
                <span>{lobby.label}</span>
                {(slots[lobby.id] || []).map((value, i) => (
                  <select
                    key={i}
                    aria-label={`${round.label} ${lobby.label} slot ${i + 1}`}
                    value={value}
                    onChange={(event) => setSlots((prev) => ({ ...prev, [lobby.id]: prev[lobby.id].map((item, n) => (n === i ? event.target.value : item)) }))}
                  >
                    {choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
                  </select>
                ))}
              </div>
            })}
          </div>
        ))}
      </details>}

      {problem && <p className="bx-problem">{problem}</p>}
      <div className="bx-form-actions">
        {current && <button type="button" className="bx-btn danger" disabled={busy} onClick={() => void remove()}>{confirmDelete ? 'Click again to delete' : 'Delete bracket'}</button>}
        <button type="submit" className="bx-btn primary" disabled={busy}>{busy ? 'Saving' : current ? 'Save changes' : 'Create bracket'}</button>
      </div>
    </form>
  </div>
}
