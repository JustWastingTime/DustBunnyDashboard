import type { HelpAudience, HelpCatalog, HelpCategory, HelpEntry } from './api'

export type InlinePart = { kind: 'text' | 'bold' | 'code'; text: string }

/** Splits Discord-style text into plain, **bold** and `code` runs. */
export function parseInline(text: string): InlinePart[] {
  const parts: InlinePart[] = []
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*)/g
  let last = 0
  for (const match of text.matchAll(pattern)) {
    const at = match.index ?? 0
    if (at > last) parts.push({ kind: 'text', text: text.slice(last, at) })
    const token = match[0]
    parts.push(token.startsWith('`')
      ? { kind: 'code', text: token.slice(1, -1) }
      : { kind: 'bold', text: token.slice(2, -2) })
    last = at + token.length
  }
  if (last < text.length) parts.push({ kind: 'text', text: text.slice(last) })
  return parts
}

function haystack(entry: HelpEntry) {
  return [
    entry.path,
    entry.summary,
    entry.details,
    ...entry.options.map((option) => `${option.name} ${option.description} ${option.choices.join(' ')}`),
  ].join(' ').toLowerCase()
}

/** Categories of one audience, keeping only commands that match every word of the search. */
export function filterCategories(audience: HelpAudience, query: string): HelpCategory[] {
  const words = query.trim().toLowerCase().replace(/^\//, '').split(/\s+/).filter(Boolean)
  if (words.length === 0) return audience.categories
  return audience.categories
    .map((category) => ({
      ...category,
      commands: category.commands.filter((entry) => {
        const text = haystack(entry)
        return words.every((word) => text.includes(word))
      }),
    }))
    .filter((category) => category.commands.length > 0)
}

/** Which audience holds a command, for links like /help#club-registerclub. */
export function audienceForAnchor(catalog: HelpCatalog, anchor: string): HelpAudience['id'] | null {
  const wanted = anchor.replace(/^#/, '')
  if (!wanted) return null
  for (const audience of catalog.audiences) {
    if (audience.categories.some((category) => category.id === wanted || category.commands.some((entry) => entry.anchor === wanted))) {
      return audience.id
    }
  }
  return null
}

export function countCommands(audience: HelpAudience) {
  return audience.categories.reduce((sum, category) => sum + category.commands.length, 0)
}
