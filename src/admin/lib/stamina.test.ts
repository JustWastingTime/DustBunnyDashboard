import { describe, expect, it } from 'vitest'
import { DEFAULT_STAMINA, formatStamina, formatStaminaRange, staminaKey, staminaParams } from './stamina'

describe('stamina settings', () => {
  it('sends stats, and ground and heal only when set', () => {
    expect(staminaParams(DEFAULT_STAMINA)).toEqual({ speed: '1500', power: '1300', guts: '800', wit: '1200', mood: 'great', apt: 'S' })
    const params = staminaParams({ ...DEFAULT_STAMINA, ground: 'soft', heal: 7 })
    expect(params.ground).toBe('soft')
    expect(params.heal).toBe('7')
  })

  it('keys change with the settings', () => {
    expect(staminaKey(DEFAULT_STAMINA)).not.toBe(staminaKey({ ...DEFAULT_STAMINA, guts: 700 }))
    expect(staminaKey(DEFAULT_STAMINA)).not.toBe(staminaKey({ ...DEFAULT_STAMINA, heal: 5.5 }))
  })

  it('formats like /map', () => {
    expect(formatStamina(0)).toBe('Any')
    expect(formatStamina(713)).toBe('720')
    expect(formatStamina(1250)).toBe('1250')
    expect(formatStamina(2100)).toBe('2000+')
    expect(formatStaminaRange(793, 846)).toBe('800~850')
    expect(formatStaminaRange(801, 806)).toBe('810')
    expect(formatStaminaRange(0, 0)).toBe('Any')
    expect(formatStaminaRange(1900, 2100)).toBe('1900~2000+')
  })
})
