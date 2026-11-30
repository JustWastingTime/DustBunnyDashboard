import { describe, expect, it } from 'vitest'
import { hintOf, plural } from './summary'

describe('collapsed card hints', () => {
  it('counts with the right word', () => {
    expect(plural(0, 'alias', 'aliases')).toBe(false)
    expect(plural(1, 'alias', 'aliases')).toBe('1 alias')
    expect(plural(4, 'alias', 'aliases')).toBe('4 aliases')
    expect(plural(2, 'secret')).toBe('2 secrets')
  })

  it('joins only the parts that have something', () => {
    expect(hintOf([plural(3, 'alias', 'aliases'), '', 'review', plural(0, 'secret')])).toBe('3 aliases · review')
    expect(hintOf([false, '', null])).toBe('Empty')
  })
})
