import type { ResponseSettings } from './response'

/** Сколько последних запросов хранит сессия. */
export const MAX_REQUESTS = 50

/** Метка письма на месте HTTP-метода. */
export const EMAIL_METHOD = 'EMAIL'

/** Кто и о чём написал. Значения указал отправитель, они могут быть поддельными. */
export interface EmailSummary {
  /** Из заголовка From: `Alice <alice@example.com>`. */
  from: string
  /** Адрес из SMTP-конверта. У уведомлений о недоставке он пустой. */
  envelopeFrom: string
  subject: string
}

export interface RequestSummary {
  id: string
  /** HTTP-метод, а у письма - `EMAIL_METHOD`. */
  method: string
  /** У письма `null`: Cloudflare не сообщает адрес отправителя. */
  ip: string | null
  /** Unix-время в миллисекундах. */
  receivedAt: number
  /** Размер тела в байтах, а у письма - всего исходника. */
  size: number
  /** Есть только у письма. */
  email: EmailSummary | null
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
  /** Куда пришёл запрос: URL, а у письма - адрес получателя. */
  url: string
  origin: RequestOrigin
  headers: RequestHeader[]
  /** Тело, а у письма весь исходник. В base64: данные могут быть бинарными или не в UTF-8. */
  bodyBase64: string
}

/** Почтовый адрес сессии. */
export interface SessionEmail {
  address: string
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
