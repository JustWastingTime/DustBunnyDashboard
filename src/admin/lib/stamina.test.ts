import { describe, expect, it } from 'vitest'
import { DEFAULT_STAMINA, formatStamina, healLabel, healList, staminaKey, staminaParams } from './stamina'

describe('stamina settings', () => {
  it('sends stats, and ground and heals only when set', () => {
    expect(staminaParams(DEFAULT_STAMINA)).toEqual({ speed: '1600', power: '1300', guts: '800', wit: '1200', mood: 'great', apt: 'A' })
    const params = staminaParams({ ...DEFAULT_STAMINA, ground: 'soft', golds: 2, whites: 1 })
    expect(params.ground).toBe('soft')
    expect(params.heals).toBe('gold,gold,white')
  })

  it('lists heals and names them', () => {
    const settings = { ...DEFAULT_STAMINA, golds: 1, uniques: 1, whites: 2 }
    expect(healList(settings)).toEqual(['gold', 'unique', 'white', 'white'])
    expect(healLabel(settings)).toBe('1 gold + 1 unique + 2 white')
    expect(healLabel(DEFAULT_STAMINA)).toBe('')
  })

  it('keys change with the settings', () => {
    expect(staminaKey(DEFAULT_STAMINA)).not.toBe(staminaKey({ ...DEFAULT_STAMINA, guts: 700 }))
  })

  it('formats like /map', () => {
    expect(formatStamina(0)).toBe('Any')
    expect(formatStamina(713)).toBe('720')
    expect(formatStamina(1250)).toBe('1250')
    expect(formatStamina(2100)).toBe('2000+')
  })
})
