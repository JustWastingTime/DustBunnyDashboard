import { describe, expect, it } from 'vitest'
import { displayGrade, searchRaces, type RaceOption } from './raceSearch'

const races: RaceOption[] = [
  { id: 'hopeful stakes december 2 year 1', name: 'Hopeful Stakes', grade: 'G1', date: 'Junior Year - Late December' },
  { id: 'kisaragi sho february 1 year 2', name: 'Kisaragi Sho', grade: 'G3', date: 'Classic Year - Early February' },
  { id: 'tenno sho (autumn) october 2 year 2', name: 'Tenno Sho (Autumn)', grade: 'G1', date: 'Classic Year - Late October' },
  { id: 'arima kinen december 2 year 2', name: 'Arima Kinen', grade: 'G1', date: 'Classic Year - Late December' },
  { id: 'tenno sho spring april 2 year 3', name: 'Tenno Sho (Spring)', grade: 'G1', date: 'Senior Year - Late April' },
  { id: 'tenno sho (autumn) october 2 year 3', name: 'Tenno Sho (Autumn)', grade: 'G1', date: 'Senior Year - Late October' },
  { id: 'arima kinen december 2 year 3', name: 'Arima Kinen', grade: 'G1', date: 'Senior Year - Late December' },
  { id: 'fukushima kinen april 1 year 3', name: 'Fukushima Kinen', grade: '3', date: 'Senior Year - Early April' },
]

const ids = (query: string) => searchRaces(races, query).map((race) => race.id)

describe('race search', () => {
  it('lists every race in calendar order with no query', () => {
    expect(ids('')).toEqual(races.map((race) => race.id))
  })

  it('finds a race from part of its name', () => {
    expect(ids('arima')).toEqual(['arima kinen december 2 year 2', 'arima kinen december 2 year 3'])
  })

  it('ignores brackets and case', () => {
    expect(ids('TENNO SHO AUTUMN')).toEqual(['tenno sho (autumn) october 2 year 2', 'tenno sho (autumn) october 2 year 3'])
  })

  it('narrows by year or grade words', () => {
    expect(ids('arima senior')).toEqual(['arima kinen december 2 year 3'])
    expect(ids('g3')).toEqual(['kisaragi sho february 1 year 2', 'fukushima kinen april 1 year 3'])
  })

  it('ranks name matches above date matches', () => {
    expect(ids('ki')[0]).toBe('kisaragi sho february 1 year 2')
  })

  it('shows bare-number grades as G grades', () => {
    expect(displayGrade('3')).toBe('G3')
    expect(displayGrade('g1')).toBe('G1')
    expect(displayGrade('EX')).toBe('EX')
  })
})
