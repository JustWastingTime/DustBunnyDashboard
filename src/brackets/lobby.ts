// Lobby brackets (4-player lobbies, double elimination, ULC2 layout). The bot's
// scripts/lobbyBrackets.js owns the rules; this mirrors just enough to show
// who sits where and to make picks and enter results in the browser.

export type LobbySlot =
  | { type: 'team'; teamId: string }
  | { type: 'place'; matchId: string; place: number }

export type LobbyState = 'waiting' | 'open' | 'locked' | 'done'

export type LobbyMatch = {
  id: string
  number: number
  side: 'upper' | 'lower' | 'final'
  round: number
  roundId: string
  index: number
  label: string
  slots: LobbySlot[]
  slotLabels: string[]
  advance: number
  state: LobbyState
  points: number
  carrots: number
}

export type LobbyRound = {
  id: string
  label: string
  short: string
  side: 'upper' | 'lower' | 'final'
  col: number
  sets: number
  note: string
  advance: number
  locksAt: string | null
  locked: boolean
}

/** Lobby id -> finishing order (1st first). */
export type LobbyResults = Record<string, string[]>
/** Lobby id -> the players picked to move on. */
export type LobbyPicks = Record<string, string[]>

export type LobbyShape = { matches: LobbyMatch[] }

export const PLACE_WORDS = ['1st', '2nd', '3rd', '4th']

export function lobbyPlayers(bracket: LobbyShape, results: LobbyResults, lobbyId: string): Array<string | null> {
  const lobby = bracket.matches.find((match) => match.id === lobbyId)
  if (!lobby) return []
  return lobby.slots.map((slot) => {
    if (slot.type === 'team') return slot.teamId || null
    return results[slot.matchId]?.[slot.place - 1] || null
  })
}

/** How many places a result must list: the movers, plus every place a later lobby takes. */
export function placesNeeded(bracket: LobbyShape, lobbyId: string) {
  const lobby = bracket.matches.find((match) => match.id === lobbyId)
  let needed = lobby?.advance || 1
  for (const match of bracket.matches) {
    for (const slot of match.slots) {
      if (slot.type === 'place' && slot.matchId === lobbyId) needed = Math.max(needed, slot.place)
    }
  }
  return needed
}

/** Tap a player in an open lobby: on, off, or (when full) swap out the oldest pick. */
export function togglePick(picks: LobbyPicks, lobbyId: string, playerId: string, advance: number): LobbyPicks {
  const current = picks[lobbyId] || []
  let next: string[]
  if (current.includes(playerId)) next = current.filter((id) => id !== playerId)
  else if (current.length < advance) next = [...current, playerId]
  else next = [...current.slice(1), playerId]
  const out = { ...picks }
  if (next.length) out[lobbyId] = next
  else delete out[lobbyId]
  return out
}

/** Where a slot's player comes from: straight in, from the upper side, or from the lower side. */
export function slotOrigin(bracket: LobbyShape, slot: LobbySlot): 'seed' | 'upper' | 'lower' {
  if (slot.type === 'team') return 'seed'
  const source = bracket.matches.find((match) => match.id === slot.matchId)
  return source?.side === 'lower' ? 'lower' : 'upper'
}

/** Group lobbies into on-screen columns per side. Each round is one column. */
export function lobbyColumns<R extends { id: string; side: string; col: number }>(rounds: R[], matches: LobbyMatch[]) {
  const side = (which: string) => rounds
    .filter((round) => round.side === which)
    .sort((a, b) => a.col - b.col)
    .map((round) => ({ round, lobbies: matches.filter((match) => match.roundId === round.id).sort((a, b) => a.index - b.index) }))
  return { upper: side('upper'), lower: side('lower'), final: side('final') }
}

export function slotValue(slot: LobbySlot) {
  return slot.type === 'team' ? `team:${slot.teamId}` : `place:${slot.matchId}:${slot.place}`
}

/** Every source a lobby slot could take in the editor: the seeds, and each place of every earlier lobby. */
export function slotChoices(
  bracket: { matches: LobbyMatch[]; rounds: LobbyRound[]; teams: Array<{ id: string; seed: number }> },
  lobby: LobbyMatch,
) {
  const out: Array<{ value: string; label: string }> = []
  for (const team of bracket.teams) out.push({ value: `team:${team.id}`, label: `Seed ${team.seed}` })
  const earlier = bracket.matches.filter((match) => match.number < lobby.number).sort((a, b) => a.number - b.number)
  for (const source of earlier) {
    const round = bracket.rounds.find((item) => item.id === source.roundId)
    const many = bracket.matches.filter((match) => match.roundId === source.roundId).length > 1
    for (let place = 1; place <= source.slots.length; place += 1) {
      out.push({ value: `place:${source.id}:${place}`, label: `${PLACE_WORDS[place - 1]} ${round?.short || source.roundId}${many ? ` L${source.index}` : ''}` })
    }
  }
  return out
}
