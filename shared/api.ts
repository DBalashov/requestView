import type { ResponseSettings } from './response'

/** Сколько последних запросов хранит сессия. */
export const MAX_REQUESTS = 50

export interface RequestSummary {
  id: string
  method: string
  ip: string | null
  /** Unix-время в миллисекундах. */
  receivedAt: number
  /** Размер тела в байтах. */
  size: number
}

export interface RequestHeader {
  name: string
  value: string
  /** Заголовок добавил Cloudflare, отправитель его не присылал. */
  addedByCloudflare: boolean
}

/** Данные Cloudflare об отправителе. Локально часть полей пустая. */
export interface RequestOrigin {
  httpProtocol: string | null
  city: string | null
  region: string | null
  country: string | null
  organization: string | null
}

export interface RequestDetails extends RequestSummary {
  url: string
  origin: RequestOrigin
  headers: RequestHeader[]
  /** Тело в base64: оно может быть бинарным или не в UTF-8. */
  bodyBase64: string
}

/** Сообщение WebSocket. */
export type SessionEvent =
  | { type: 'request-captured'; request: RequestSummary }
  | { type: 'request-deleted'; requestId: string }
  | { type: 'response-changed'; response: ResponseSettings }

export type ApiErrorCode =
  | 'session_not_found'
  | 'request_not_found'
  | 'not_found'
  | 'upgrade_required'
  | 'invalid_response'
  | 'too_large'

export interface ApiError {
  error: ApiErrorCode
}
