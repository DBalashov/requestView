import PostalMime from 'postal-mime'
import type { Address, Email, Header } from 'postal-mime'
import { EMAIL_METHOD } from '../shared/api'
import type { RequestHeader } from '../shared/api'
import type { CapturedRequest } from './capture'

type IncomingEmail = Pick<ForwardableEmailMessage, 'from' | 'to' | 'raw'>

export async function captureEmail(message: IncomingEmail): Promise<CapturedRequest> {
  const body = await new Response(message.raw).arrayBuffer()
  const parsed = await parseHeaders(new Uint8Array(body))

  return {
    id: crypto.randomUUID(),
    method: EMAIL_METHOD,
    url: message.to,
    ip: null,
    receivedAt: Date.now(),
    size: body.byteLength,
    origin: { httpProtocol: null, city: null, region: null, country: null, organization: null },
    headers: markCloudflareHeaders(parsed?.headers ?? []),
    email: {
      from: formatAddress(parsed?.from) || message.from,
      envelopeFrom: message.from,
      subject: parsed?.subject ?? '',
    },
    body,
  }
}

/**
 * Только заголовки: разбор всего письма с вложениями может не уложиться в лимит CPU бесплатного
 * тарифа, поэтому тело разбирает браузер. `null`, если письмо превышает пределы парсера: оно
 * всё равно сохраняется, исходник виден.
 */
async function parseHeaders(raw: Uint8Array): Promise<Email | null> {
  try {
    return await PostalMime.parse(raw.subarray(0, findHeadersEnd(raw)))
  } catch {
    return null
  }
}

/** Заголовки заканчиваются пустой строкой. Переводы строк бывают и `\r\n`, и `\n`. */
function findHeadersEnd(raw: Uint8Array): number {
  const LF = 10
  const CR = 13
  for (let i = raw.indexOf(LF); i !== -1; i = raw.indexOf(LF, i + 1)) {
    const next = raw[i + 1] === CR ? i + 2 : i + 1
    if (raw[next] === LF) return next + 1
  }
  return raw.length
}

/** `Alice <alice@example.com>`; пустая строка, если адреса нет. */
function formatAddress(from: Address | undefined): string {
  if (!from?.address) return from?.name ?? ''
  return from.name ? `${from.name} <${from.address}>` : from.address
}

const CLOUDFLARE_HEADER = /^(x-)?cf-|\bmx\.cloudflare\.net\b|\bcloudflare-email\.(net|com)\b/i

/**
 * Cloudflare дописывает свои заголовки перед присланными, каждый по одному разу. Поэтому
 * похожий заголовок ниже или повторный - уже от отправителя: так подделывают результаты
 * проверки SPF и DKIM.
 */
function markCloudflareHeaders(headers: Header[]): RequestHeader[] {
  const seen = new Set<string>()
  let addedByCloudflare = true
  return headers.map(({ key, originalKey, value }) => {
    addedByCloudflare &&= !seen.has(key) && CLOUDFLARE_HEADER.test(`${key}: ${value}`)
    seen.add(key)
    return { name: originalKey, value, addedByCloudflare }
  })
}
