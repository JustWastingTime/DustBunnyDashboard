import { describe, expect, it } from 'vitest'
import { SKILL_CATEGORIES, skillIcon } from './icons'

describe('skillIcon', () => {
  it('uses the evolved icon for evolved categories', () => {
    expect(skillIcon('evoflow')).toBe('https://media.gametora.com/umamusume/skills/icon/20056.png')
    expect(skillIcon('evofocus')).toBe('https://media.gametora.com/umamusume/skills/icon/20066.png')
    expect(skillIcon('evorecoverydebuff')).toBe('https://media.gametora.com/umamusume/skills/icon/30056.png')
  })

  it('keeps the base icon for other categories', () => {
    expect(skillIcon('flow')).toMatch(/utx_ico_skill_20051\.png$/)
    expect(skillIcon('goldenflow')).toMatch(/utx_ico_skill_20051\.png$/)
  })

  it('lists every evolved category in the editor', () => {
    const values = SKILL_CATEGORIES.map((item) => item.value)
    for (const category of ['evoflow', 'evofocus', 'evovelocity', 'evoaccel', 'evorecovery', 'evoacceldebuff']) {
      expect(values).toContain(category)
    }
  })
})
