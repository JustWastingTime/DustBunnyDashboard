// The guide comes from the bot (GET /api/public/commands), which builds it from
// its live command list, so this page always matches what Discord shows.

export type HelpOption = {
  name: string
  description: string
  required: boolean
  type: string
  choices: string[]
  min?: number
  max?: number
}

export type HelpEntry = {
  path: string
  anchor: string
  name: string
  summary: string
  usage: string
  details: string
  examples: string[]
  premium: boolean
  staff: boolean
  where: string
  audience: 'member' | 'staff'
  category: string
  options: HelpOption[]
}

export type HelpCategory = { id: string; label: string; emoji: string; commands: HelpEntry[] }

export type HelpAudience = {
  id: 'member' | 'staff'
  label: string
  emoji: string
  blurb: string
  gettingStarted: string[]
  categories: HelpCategory[]
}

export type HelpCatalog = { audiences: HelpAudience[] }

export async function fetchHelpCatalog(): Promise<HelpCatalog> {
  const response = await fetch('/api/public/commands')
  if (!response.ok) throw new Error(`The guide could not load (${response.status}).`)
  return response.json() as Promise<HelpCatalog>
}
