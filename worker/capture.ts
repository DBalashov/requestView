import type { RequestDetails, RequestHeader } from '../shared/api'

export const MAX_BODY_BYTES = 1024 * 1024

/** Запрос в том виде, в котором его хранит сессия: тело ещё байтами. */
export type CapturedRequest = Omit<RequestDetails, 'bodyBase64'> & { body: ArrayBuffer }

export type IncomingRequest = Request<unknown, IncomingRequestCfProperties>

/** `null`, если тело больше `MAX_BODY_BYTES`. */
export async function captureRequest(request: IncomingRequest): Promise<CapturedRequest | null> {
  const body = await readBody(request)
  if (!body) return null

  const { cf } = request
  return {
    id: crypto.randomUUID(),
    method: request.method,
    url: request.url,
    ip: request.headers.get('cf-connecting-ip'),
    receivedAt: Date.now(),
    size: body.byteLength,
    origin: {
      httpProtocol: cf?.httpProtocol ?? null,
      city: cf?.city ?? null,
      region: cf?.region ?? null,
      country: cf?.country ?? null,
      organization: cf?.asOrganization ?? null,
    },
    headers: readHeaders(request),
    email: null,
    body,
  }
}

function readHeaders({ headers, cf }: IncomingRequest): RequestHeader[] {
  return [...headers].map(([name, value]) => {
    // Cloudflare подменяет accept-encoding. Присланное значение лежит в cf, а если его там нет,
    // отправитель этот заголовок не присылал.
    if (name === 'accept-encoding') {
      const sent = cf?.clientAcceptEncoding
      return { name, value: sent ?? value, addedByCloudflare: sent === undefined }
    }
    return { name, value, addedByCloudflare: isCloudflareHeader(name) }
  })
}

const CLOUDFLARE_HEADERS = new Set([
  // Приходит даже с запросами по HTTP/2, где этого заголовка не бывает.
  'connection',
  'x-forwarded-proto',
  'x-real-ip',
])

function isCloudflareHeader(name: string): boolean {
  return name.startsWith('cf-') || CLOUDFLARE_HEADERS.has(name)
}

/** `null`, если тело больше `MAX_BODY_BYTES`. */
export async function readBody(request: IncomingRequest): Promise<ArrayBuffer | null> {
  if (!request.body) return new ArrayBuffer(0)

  // Слишком большое тело всё равно дочитываем, только не храним: если ответить раньше,
  // отправитель вместо 413 часто получает обрыв соединения.
  let chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of request.body as ReadableStream<Uint8Array>) {
    size += chunk.byteLength
    if (size > MAX_BODY_BYTES) chunks = []
    else chunks.push(chunk)
  }
  if (size > MAX_BODY_BYTES) return null

  const body = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    body.set(chunk, offset)
    offset += chunk.byteLength
  }
  return body.buffer
}
