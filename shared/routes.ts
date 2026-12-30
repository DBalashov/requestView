const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'

const SESSION_PATH = new RegExp(`^/(${UUID})/?$`, 'i')

/** GUID сессии из пути вида `/{guid}`; `null`, если путь другой. */
export function parseSessionPath(pathname: string): string | null {
  return SESSION_PATH.exec(pathname)?.[1]?.toLowerCase() ?? null
}

/** Почта этого поддомена приходит в Worker через catch-all: см. «Письма» в CLAUDE.md. */
const EMAIL_DOMAIN = 'wh.sapp.gratis'

export function sessionEmailAddress(sessionId: string): string {
  return `${sessionId}@${EMAIL_DOMAIN}`
}

const EMAIL_ADDRESS = new RegExp(`^(${UUID})@[^@]+$`, 'i')

/**
 * GUID сессии из адреса вида `{guid}@домен`; `null`, если адрес другой.
 * Домен не важен: какая почта сюда приходит, решают правила Email Routing.
 */
export function parseSessionEmailAddress(address: string): string | null {
  return EMAIL_ADDRESS.exec(address)?.[1]?.toLowerCase() ?? null
}

const API_PATH = new RegExp(`^/api/sessions/(${UUID})/(?:(ws|response)|requests(?:/(${UUID}))?)$`, 'i')

export type ApiRoute =
  | { kind: 'list'; sessionId: string }
  | { kind: 'request'; sessionId: string; requestId: string }
  | { kind: 'ws'; sessionId: string }
  | { kind: 'response'; sessionId: string }

export function parseApiPath(pathname: string): ApiRoute | null {
  const [, session, resource, request] = API_PATH.exec(pathname) ?? []
  if (!session) return null

  const sessionId = session.toLowerCase()
  if (resource) return { kind: resource.toLowerCase() as 'ws' | 'response', sessionId }
  if (request) return { kind: 'request', sessionId, requestId: request.toLowerCase() }
  return { kind: 'list', sessionId }
}
