/** Чем сессия отвечает на входящие запросы. */
export interface ResponseSettings {
  status: number
  /** Текст в том виде, как его ввели: он может быть пустым или невалидным JSON. */
  body: string
}

export const DEFAULT_RESPONSE: ResponseSettings = { status: 200, body: '' }

export const MIN_STATUS = 200
export const MAX_STATUS = 599

/** Коды 1xx не подходят: это не окончательный ответ, и Worker не может его отправить. */
export function isResponseStatus(status: unknown): status is number {
  return Number.isInteger(status) && Number(status) >= MIN_STATUS && Number(status) <= MAX_STATUS
}

/** С этими кодами тело в HTTP запрещено. */
export function forbidsBody(status: number): boolean {
  return status === 204 || status === 205 || status === 304
}

export function isJson(source: string): boolean {
  try {
    JSON.parse(source)
    return true
  } catch {
    return false
  }
}
