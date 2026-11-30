export type RaceOption = { id: string; name: string; grade: string; date: string }

// A few catalog rows store the grade as a bare number ("3"); show those as "G3".
export function displayGrade(grade: string) {
  const value = String(grade || '').trim().toUpperCase()
  return /^\d$/.test(value) ? `G${value}` : value
}

function normalize(text: string) {
  return String(text || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

// Matches every typed word against the race name, grade and date, so "tenno autumn",
// "g1 classic" and "arima senior" all work. Name hits rank above grade or date hits,
// and ties keep the catalog's calendar order.
export function searchRaces(races: RaceOption[], query: string, limit = 60) {
  const tokens = normalize(query).split(' ').filter(Boolean)
  if (!tokens.length) return races.slice(0, limit)
  const phrase = tokens.join(' ')
  const scored: Array<{ race: RaceOption; score: number; index: number }> = []
  races.forEach((race, index) => {
    const name = normalize(race.name)
    const haystack = `${name} ${normalize(displayGrade(race.grade))} ${normalize(race.date)}`
    if (!tokens.every((token) => haystack.includes(token))) return
    const words = name.split(' ')
    let score = 4
    if (name.startsWith(phrase)) score = 0
    else if (words.some((word) => word.startsWith(tokens[0]))) score = 1
    else if (name.includes(tokens[0])) score = 2
    else if (tokens.some((token) => name.includes(token))) score = 3
    scored.push({ race, score, index })
  })
  scored.sort((a, b) => a.score - b.score || a.index - b.index)
  return scored.slice(0, limit).map((item) => item.race)
}
