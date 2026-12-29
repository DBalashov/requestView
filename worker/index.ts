import type { ApiError, ApiErrorCode, RequestDetails } from '../shared/api'
import { parseApiPath, parseSessionPath } from '../shared/routes'
import type { ApiRoute } from '../shared/routes'
import { captureRequest } from './capture'
import type { IncomingRequest } from './capture'

export { Session } from './session'

// В ответах API лежат чужие данные, в том числе пароли и токены.
const NO_STORE = { 'Cache-Control': 'no-store' }

export default {
  async fetch(request, env): Promise<Response> {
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
      return request.method === 'GET' ? handleApi(route, request, env) : methodNotAllowed('GET')
    }

    return env.ASSETS.fetch(request)
  },
} satisfies ExportedHandler<Env>

async function createSession(env: Env): Promise<Response> {
  const sessionId = crypto.randomUUID()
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

  const saved = await env.SESSIONS.getByName(sessionId).capture(captured)
  return new Response(null, { status: saved ? 200 : 404 })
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

    case 'request': {
      const captured = await session.get(route.requestId)
      if (!captured) return apiError('request_not_found', 404)

      const { body, ...rest } = captured
      const details: RequestDetails = { ...rest, bodyBase64: new Uint8Array(body).toBase64() }
      return Response.json(details, { headers: NO_STORE })
    }
  }
}

function apiError(error: ApiErrorCode, status: number): Response {
  return Response.json({ error } satisfies ApiError, { status, headers: NO_STORE })
}

function methodNotAllowed(allow: string): Response {
  return new Response(null, { status: 405, headers: { Allow: allow } })
}
