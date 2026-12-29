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
    body,
  }
}

function readHeaders({ headers, cf }: IncomingRequest): RequestHeader[] {
  return [...headers].map(([name, value]) => ({
    name,
    // Cloudflare подменяет accept-encoding, настоящее значение лежит в cf.
    value: name === 'accept-encoding' ? (cf?.clientAcceptEncoding ?? value) : value,
    addedByCloudflare: isCloudflareHeader(name),
  }))
}

function isCloudflareHeader(name: string): boolean {
  return name.startsWith('cf-') || name === 'x-forwarded-proto' || name === 'x-real-ip'
}

async function readBody(request: IncomingRequest): Promise<ArrayBuffer | null> {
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
