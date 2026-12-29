import type { RequestOrigin } from '../shared/api'

/** `12/29/2026, 21:28:39` */
export function formatDate(timestamp: number): string {
  // Не hour12: false - с ним полночь выводится как 24:00.
  return new Date(timestamp).toLocaleString('en-US', { hourCycle: 'h23' })
}

/** Начало суток по часам пользователя. */
export function startOfDay(timestamp: number): number {
  return new Date(timestamp).setHours(0, 0, 0, 0)
}

/** Для списка: `21:28:39`, а если запрос пришёл не сегодня - `21:28:39, 12/28/2026`. */
export function formatListDate(timestamp: number, today: number): string {
  const date = new Date(timestamp)
  const time = date.toLocaleTimeString('en-US', { hourCycle: 'h23' })
  return startOfDay(timestamp) === today ? time : `${time}, ${date.toLocaleDateString('en-US')}`
}

const RELATIVE_UNITS = [
  ['day', 86_400_000],
  ['hour', 3_600_000],
  ['minute', 60_000],
  ['second', 1_000],
] as const

const relativeTime = new Intl.RelativeTimeFormat('en-US', { numeric: 'auto' })

export function formatRelativeDate(timestamp: number, now: number): string {
  // Часы браузера могут отставать от серверных, но запрос не приходит из будущего.
  const elapsed = Math.max(0, now - timestamp)
  const [unit, duration] = RELATIVE_UNITS.find(([, ms]) => elapsed >= ms) ?? ['second', 1_000]
  return relativeTime.format(-Math.floor(elapsed / duration), unit)
}

export function formatSize(bytes: number): string {
  return `${bytes.toLocaleString('en-US')} ${bytes === 1 ? 'byte' : 'bytes'}`
}

/** Короткий id для списка: `#33fc8`. */
export function formatShortId(id: string): string {
  return `#${id.slice(0, 5)}`
}

/** `Milan, Lombardy, Italy`; `null`, если о месте ничего не известно. */
export function formatLocation({ city, region, country }: RequestOrigin): string | null {
  const parts = [city, region, country && formatCountry(country)].filter(Boolean)
  return parts.length ? parts.join(', ') : null
}

const countryNames = new Intl.DisplayNames('en-US', { type: 'region' })

function formatCountry(code: string): string {
  try {
    return countryNames.of(code) ?? code
  } catch {
    // Cloudflare отдаёт и не-страны, например T1 для Tor.
    return code
  }
}
