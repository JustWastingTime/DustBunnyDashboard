import { describe, expect, it } from 'vitest'
import type { HelpAudience, HelpCatalog, HelpEntry } from './api'
import { audienceForAnchor, filterCategories, parseInline } from './logic'

const entry = (path: string, summary: string, extra: Partial<HelpEntry> = {}): HelpEntry => ({
  path,
  anchor: path.replace(/ /g, '-'),
  name: `/${path}`,
  summary,
  usage: `/${path}`,
  details: '',
  examples: [`/${path}`],
  premium: false,
  staff: false,
  where: 'Servers only',
  audience: 'member',
  category: 'lookups',
  options: [],
  ...extra,
})

const players: HelpAudience = {
  id: 'member',
  label: 'Players',
  emoji: '👤',
  blurb: '',
  gettingStarted: [],
  categories: [
    { id: 'lookups', label: 'Game lookups', emoji: '🔎', commands: [
      entry('uma', 'Lookup a horse'),
      entry('cm', 'Lookup a champion\'s meet', { details: 'Takes the name or its number.' }),
    ] },
    { id: 'trainer', label: 'Trainer and club', emoji: '🏇', commands: [entry('club leaderboard', 'Show a club monthly fans leaderboard')] },
  ],
}
const staff: HelpAudience = {
  ...players,
  id: 'staff',
  categories: [{ id: 'setup', label: 'Club setup', emoji: '🏁', commands: [entry('club registerclub', 'Link a club', { audience: 'staff' })] }],
}
const catalog: HelpCatalog = { audiences: [players, staff] }

describe('parseInline', () => {
  it('splits bold and code out of Discord text', () => {
    expect(parseInline('Run `/register` with **your** ID')).toEqual([
      { kind: 'text', text: 'Run ' },
      { kind: 'code', text: '/register' },
      { kind: 'text', text: ' with ' },
      { kind: 'bold', text: 'your' },
      { kind: 'text', text: ' ID' },
    ])
  })

  it('leaves plain text alone', () => {
    expect(parseInline('no marks here')).toEqual([{ kind: 'text', text: 'no marks here' }])
  })
})

describe('filterCategories', () => {
  it('returns everything for an empty search', () => {
    expect(filterCategories(players, '  ')).toBe(players.categories)
  })

  it('matches names, summaries and details, with or without the slash', () => {
    expect(filterCategories(players, '/club').flatMap((c) => c.commands.map((e) => e.path))).toEqual(['club leaderboard'])
    expect(filterCategories(players, 'number').flatMap((c) => c.commands.map((e) => e.path))).toEqual(['cm'])
  })

  it('needs every word to match and drops empty categories', () => {
    const result = filterCategories(players, 'lookup horse')
    expect(result).toHaveLength(1)
    expect(result[0].commands.map((e) => e.path)).toEqual(['uma'])
  })
})

describe('audienceForAnchor', () => {
  it('finds which guide holds a linked command', () => {
    expect(audienceForAnchor(catalog, '#club-registerclub')).toBe('staff')
    expect(audienceForAnchor(catalog, 'cm')).toBe('member')
    expect(audienceForAnchor(catalog, '#trainer')).toBe('member')
    expect(audienceForAnchor(catalog, '#nope')).toBeNull()
  })
})
