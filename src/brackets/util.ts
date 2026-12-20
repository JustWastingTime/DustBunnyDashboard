import type { BracketStatus } from './api'

export const BRACKETS_ROOT = '/gamba/brackets'

export type Nav = (to: string) => void

export const SIZES = [4, 8, 16]
export const MATCHES_FOR = (size: number) => 2 * size - 2

export function errorText(reason: unknown, fallback: string) {
  return reason instanceof Error ? reason.message : fallback
}

export function when(iso: string | null) {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export function statusText(status: BracketStatus) {
  if (status === 'open') return 'Picks open'
  if (status === 'locked') return 'Live'
  return 'Finished'
}

export function useLink(navigate: Nav) {
  return (href: string) => (event: { preventDefault: () => void }) => {
    event.preventDefault()
    navigate(href)
  }
}
