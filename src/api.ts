import type { RequestDetails, RequestSummary, SessionEmail } from '../shared/api'
import type { ResponseSettings } from '../shared/response'

export class NotFoundError extends Error {}

export function fetchRequests(sessionId: string, signal: AbortSignal): Promise<RequestSummary[]> {
  return getJson(`/api/sessions/${sessionId}/requests`, signal)
}

export function fetchRequest(
  sessionId: string,
  requestId: string,
  signal: AbortSignal,
): Promise<RequestDetails> {
  return getJson(`/api/sessions/${sessionId}/requests/${requestId}`, signal)
}

export function fetchResponseSettings(
  sessionId: string,
  signal: AbortSignal,
): Promise<ResponseSettings> {
  return getJson(`/api/sessions/${sessionId}/response`, signal)
}

export async function fetchEmailAddress(sessionId: string, signal: AbortSignal): Promise<string> {
  const { address } = await getJson<SessionEmail>(`/api/sessions/${sessionId}/email`, signal)
  return address
}

export async function saveResponseSettings(
  sessionId: string,
  settings: ResponseSettings,
): Promise<void> {
  const response = await fetch(`/api/sessions/${sessionId}/response`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
}

export async function deleteRequest(sessionId: string, requestId: string): Promise<void> {
  const response = await fetch(`/api/sessions/${sessionId}/requests/${requestId}`, {
    method: 'DELETE',
  })
  // 404 - запроса уже нет: удалили в другой вкладке или вытеснили новые.
  if (!response.ok && response.status !== 404) throw new Error(`HTTP ${response.status}`)
}

export function openSessionSocket(sessionId: string): WebSocket {
  return new WebSocket(`/api/sessions/${sessionId}/ws`)
}

async function getJson<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal })
  if (response.status === 404) throw new NotFoundError()
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}
