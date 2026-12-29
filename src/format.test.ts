import { describe, expect, it } from 'vitest'
import type { RequestOrigin } from '../shared/api'
import { formatLocation, formatRelativeDate } from './format'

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
