import { describe, expect, it } from 'vitest'
import type { RequestOrigin } from '../shared/api'
import {
  formatDate,
  formatListDate,
  formatLocation,
  formatRelativeDate,
  startOfDay,
} from './format'

describe('formatDate', () => {
  it('показывает время в 24-часовом формате', () => {
    expect(formatDate(new Date(2026, 11, 29, 21, 28, 39).getTime())).toBe('12/29/2026, 21:28:39')
    expect(formatDate(new Date(2026, 11, 29, 0, 5, 9).getTime())).toBe('12/29/2026, 00:05:09')
  })
})

describe('formatListDate', () => {
  const today = startOfDay(new Date(2026, 11, 29, 12).getTime())

  it.each([
    ['начало сегодняшнего дня', new Date(2026, 11, 29, 0, 0, 0), '00:00:00'],
    ['конец сегодняшнего дня', new Date(2026, 11, 29, 23, 59, 59), '23:59:59'],
    ['секунда до полуночи', new Date(2026, 11, 28, 23, 59, 59), '23:59:59, 12/28/2026'],
    ['тот же день год назад', new Date(2025, 11, 29, 21, 28, 39), '21:28:39, 12/29/2025'],
  ])('%s', (_, date, expected) => {
    expect(formatListDate(date.getTime(), today)).toBe(expected)
  })
})

describe('formatRelativeDate', () => {
  const NOW = Date.UTC(2026, 0, 10)
  const SECOND = 1_000
  const DAY = 86_400_000

  it.each([
    [-5 * SECOND, 'now'],
    [0, 'now'],
    [59 * SECOND, '59 seconds ago'],
    [60 * SECOND, '1 minute ago'],
    [DAY - 1, '23 hours ago'],
    [3 * DAY, '3 days ago'],
  ])('%d мс назад: %s', (elapsed, expected) => {
    expect(formatRelativeDate(NOW - elapsed, NOW)).toBe(expected)
  })
})

describe('formatLocation', () => {
  const nowhere: RequestOrigin = {
    httpProtocol: null,
    city: null,
    region: null,
    country: null,
    organization: null,
  }

  it('собирает место из известных частей', () => {
    expect(formatLocation({ ...nowhere, city: 'Milan', region: 'Lombardy', country: 'IT' })).toBe(
      'Milan, Lombardy, Italy',
    )
    expect(formatLocation({ ...nowhere, country: 'IT' })).toBe('Italy')
    expect(formatLocation(nowhere)).toBeNull()
  })

  it('оставляет код, если это не страна', () => {
    expect(formatLocation({ ...nowhere, country: 'T1' })).toBe('T1')
  })
})
