import type { ApiError, ApiErrorCode, RequestDetails, SessionEmail } from '../shared/api'
import { parseApiPath, parseSessionPath } from '../shared/routes'
import type { ApiRoute } from '../shared/routes'
import { forbidsBody, isJson, isResponseStatus } from '../shared/response'
import type { ResponseSettings } from '../shared/response'
import { captureRequest, MAX_BODY_BYTES, readBody } from './capture'
import type { IncomingRequest } from './capture'
import { captureEmail } from './email'
import { claimMailbox, findSessionByEmail, getEmailAddress } from './mailbox'

export { Mailbox } from './mailbox'
export { Session } from './session'

// В ответах API лежат чужие данные, в том числе пароли и токены.
const NO_STORE = { 'Cache-Control': 'no-store' }

const UNKNOWN_ADDRESS = 'Address does not exist'

const API_METHODS: Record<ApiRoute['kind'], readonly string[]> = {
  ws: ['GET'],
  list: ['GET'],
  request: ['GET', 'DELETE'],
  response: ['GET', 'PUT'],
  email: ['GET'],
}

export default {
  async fetch(request, env): Promise<Response> {
    if (request.method === 'GET' && isPlainHttp(request)) return redirectToHttps(request)

    const { pathname } = new URL(request.url)

    if (pathname === '/') {
      return request.method === 'GET' ? createSession(env) : methodNotAllowed('GET')
    }

    const sessionId = parseSessionPath(pathname)
    if (sessionId) {
      if (request.method === 'GET') return servePage(request, env)
      if (request.method === 'POST') return receive(request, env, sessionId)
      return methodNotAllowed('GET, POST')
    }

    if (pathname.startsWith('/api/')) {
      const route = parseApiPath(pathname)
      if (!route) return apiError('not_found', 404)

      const methods = API_METHODS[route.kind]
      return methods.includes(request.method)
        ? handleApi(route, request, env)
        : methodNotAllowed(methods.join(', '))
    }

    return env.ASSETS.fetch(request)
  },

  /**
   * Отклонённое письмо отправителю вернёт его сервер. Ошибку здесь не ловим: на неё Cloudflare
   * отвечает временным отказом, и письмо придёт ещё раз.
   */
  async email(message, env): Promise<void> {
    const sessionId = await findSessionByEmail(message.to, env)
    if (!sessionId) return message.setReject(UNKNOWN_ADDRESS)
    if (message.rawSize > MAX_BODY_BYTES) return message.setReject('Message is too large')

    const saved = await env.SESSIONS.getByName(sessionId).capture(await captureEmail(message))
    if (!saved) message.setReject(UNKNOWN_ADDRESS)
  },
} satisfies ExportedHandler<Env>

/** Заголовок ставит Cloudflare. Локально его нет, поэтому разработка по http не ломается. */
function isPlainHttp(request: IncomingRequest): boolean {
  return request.headers.get('X-Forwarded-Proto') === 'http'
}

function redirectToHttps(request: IncomingRequest): Response {
  const url = new URL(request.url)
  url.protocol = 'https:'
  return Response.redirect(url.href, 301)
}

async function createSession(env: Env): Promise<Response> {
  let sessionId: string
  do sessionId = crypto.randomUUID()
  while (!(await claimMailbox(sessionId, env)))

  await env.SESSIONS.getByName(sessionId).create()
  return new Response(null, { status: 302, headers: { Location: `/${sessionId}`, ...NO_STORE } })
}

/** Отдаёт index.html; существует ли сессия, страница узнаёт через API. */
async function servePage(request: IncomingRequest, env: Env): Promise<Response> {
  const page = await env.ASSETS.fetch(new Request(new URL('/', request.url), request))
  const response = new Response(page.body, page)
  // GUID в адресе - единственный ключ доступа: не отдаём его ни сайтам по ссылкам, ни поисковикам.
  response.headers.set('Referrer-Policy', 'no-referrer')
  response.headers.set('X-Robots-Tag', 'noindex')
  return response
}

async function receive(request: IncomingRequest, env: Env, sessionId: string): Promise<Response> {
  const captured = await captureRequest(request)
  if (!captured) return new Response(null, { status: 413 })

  const response = await env.SESSIONS.getByName(sessionId).capture(captured)
  return response ? replyToSender(response) : new Response(null, { status: 404 })
}

function replyToSender({ status, body }: ResponseSettings): Response {
  if (forbidsBody(status) || !isJson(body)) return new Response(null, { status })
  // Текст уходит как введён: JSON.stringify исказил бы большие числа.
  return new Response(body, { status, headers: { 'Content-Type': 'application/json' } })
}

async function handleApi(route: ApiRoute, request: IncomingRequest, env: Env): Promise<Response> {
  const session = env.SESSIONS.getByName(route.sessionId)

  switch (route.kind) {
    case 'ws':
      if (request.headers.get('Upgrade') !== 'websocket') return apiError('upgrade_required', 426)
      return session.fetch(request)

    case 'list': {
      const requests = await session.list()
      return requests
        ? Response.json(requests, { headers: NO_STORE })
        : apiError('session_not_found', 404)
    }

    case 'response': {
      if (request.method === 'PUT') return changeResponse(route.sessionId, request, env)

      const response = await session.getResponse()
      return response
        ? Response.json(response, { headers: NO_STORE })
        : apiError('session_not_found', 404)
    }

    case 'email': {
      if (!(await session.exists())) return apiError('session_not_found', 404)

      const address = await getEmailAddress(route.sessionId, env)
      return Response.json({ address } satisfies SessionEmail, { headers: NO_STORE })
    }

    case 'request': {
      if (request.method === 'DELETE') return deleteRequest(route, env)

      const captured = await session.get(route.requestId)
      if (!captured) return apiError('request_not_found', 404)

      const { body, ...rest } = captured
      const details: RequestDetails = { ...rest, bodyBase64: new Uint8Array(body).toBase64() }
      return Response.json(details, { headers: NO_STORE })
    }
  }
}

async function deleteRequest(
  { sessionId, requestId }: Extract<ApiRoute, { kind: 'request' }>,
  env: Env,
): Promise<Response> {
  const deleted = await env.SESSIONS.getByName(sessionId).remove(requestId)
  return deleted ? new Response(null, { status: 204 }) : apiError('request_not_found', 404)
}

async function changeResponse(
  sessionId: string,
  request: IncomingRequest,
  env: Env,
): Promise<Response> {
  const body = await readBody(request)
  if (!body) return apiError('too_large', 413)

  const response = parseResponseSettings(new TextDecoder().decode(body))
  if (!response) return apiError('invalid_response', 400)

  const saved = await env.SESSIONS.getByName(sessionId).setResponse(response)
  return saved ? new Response(null, { status: 204 }) : apiError('session_not_found', 404)
}

function parseResponseSettings(source: string): ResponseSettings | null {
  if (!isJson(source)) return null
  const settings = JSON.parse(source) as Partial<ResponseSettings> | null
  if (!isResponseStatus(settings?.status) || typeof settings.body !== 'string') return null
  return { status: settings.status, body: settings.body }
}

function apiError(error: ApiErrorCode, status: number): Response {
  return Response.json({ error } satisfies ApiError, { status, headers: NO_STORE })
}

function methodNotAllowed(allow: string): Response {
  return new Response(null, { status: 405, headers: { Allow: allow } })
}
