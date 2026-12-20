import type { BracketDetail, Entry } from './api'
import { BRACKETS_ROOT, useLink, type Nav } from './util'

export function ScoreStrip({ entry, total }: { entry: Entry; total?: number }) {
  return <dl className="bx-score">
    <div><dt>Points</dt><dd>{entry.points}</dd></div>
    <div><dt>Correct</dt><dd>{entry.correct}{total != null && <small> / {total}</small>}</dd></div>
    <div><dt>Still possible</dt><dd>{entry.maxPoints}<small> pts</small></dd></div>
    <div><dt>Carrots won</dt><dd>{entry.carrots.toLocaleString('en-US')}<small> 🥕</small></dd></div>
  </dl>
}

export function Standings({ data, navigate }: { data: BracketDetail; navigate: Nav }) {
  const { bracket, standings, viewer } = data
  const link = useLink(navigate)
  const open = bracket.status === 'open'
  const teamName = (id: string | null) => bracket.teams.find((team) => team.id === id)?.name || '—'
  if (!standings.length) return <p className="bx-empty">Nobody has filled out this bracket yet.</p>
  return <div className="bx-standings">
    {open && <p className="bx-note">Everyone's picks stay hidden until the bracket locks.</p>}
    <table>
      <thead>
        <tr>
          <th scope="col">#</th>
          <th scope="col">Player</th>
          <th scope="col" className="bx-n">Points</th>
          <th scope="col" className="bx-n hide-sm">Correct</th>
          <th scope="col" className="bx-n hide-sm">Possible</th>
          <th scope="col" className="bx-n">Carrots</th>
          <th scope="col" className="hide-sm">{open ? 'Picked' : 'Champion pick'}</th>
        </tr>
      </thead>
      <tbody>
        {standings.map((row) => {
          const me = row.discordId === viewer.discordId
          const href = `${BRACKETS_ROOT}/${bracket.id}/player/${row.discordId}`
          const canOpen = !open || me
          return <tr key={row.discordId} className={me ? 'me' : ''}>
            <td>{row.rank}</td>
            <td>{canOpen ? <a href={href} onClick={link(href)}>{row.name}</a> : row.name}{me && <span className="bx-you">you</span>}</td>
            <td className="bx-n strong">{row.points}</td>
            <td className="bx-n hide-sm">{row.correct}</td>
            <td className="bx-n hide-sm">{row.maxPoints}</td>
            <td className="bx-n">{row.carrots.toLocaleString('en-US')}</td>
            <td className="hide-sm">{open ? `${row.picked} of ${bracket.matchCount}` : teamName(row.champion)}</td>
          </tr>
        })}
      </tbody>
    </table>
  </div>
}

export function FormatPicker({ value, onChange }: { value: 'double' | 'lobby'; onChange: (format: 'double' | 'lobby') => void }) {
  return <label className="bx-field">
    <span>Format</span>
    <select value={value} onChange={(event) => onChange(event.target.value as 'double' | 'lobby')}>
      <option value="double">1v1 matches · double elimination (4, 8 or 16 teams)</option>
      <option value="lobby">4-player lobbies · double elimination (ULC2, 32 players)</option>
    </select>
  </label>
}
