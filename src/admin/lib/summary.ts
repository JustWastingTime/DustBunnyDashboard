/** Joins the non-empty bits of a collapsed card's summary, e.g. "4 aliases · review". */
export function hintOf(parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(' · ') || 'Empty'
}

export function plural(count: number, one: string, many = `${one}s`) {
  return count > 0 && `${count} ${count === 1 ? one : many}`
}
