export const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'

const SESSION_PATH = new RegExp(`^/(${UUID})/?$`, 'i')

/** GUID сессии из пути вида `/{guid}`; `null`, если путь другой. */
export function parseSessionPath(pathname: string): string | null {
  return SESSION_PATH.exec(pathname)?.[1]?.toLowerCase() ?? null
}

const API_PATH = new RegExp(
  `^/api/sessions/(${UUID})/(?:(ws|response|email)|requests(?:/(${UUID}))?)$`,
  'i',
)

export type ApiRoute =
  | { kind: 'list'; sessionId: string }
  | { kind: 'request'; sessionId: string; requestId: string }
  | { kind: 'ws'; sessionId: string }
  | { kind: 'response'; sessionId: string }
  | { kind: 'email'; sessionId: string }

export function parseApiPath(pathname: string): ApiRoute | null {
  const [, session, resource, request] = API_PATH.exec(pathname) ?? []
  if (!session) return null

  const sessionId = session.toLowerCase()
  if (resource) return { kind: resource.toLowerCase() as 'ws' | 'response' | 'email', sessionId }
  if (request) return { kind: 'request', sessionId, requestId: request.toLowerCase() }
  return { kind: 'list', sessionId }
}
