import type { RequestDetails, RequestSummary } from '../shared/api'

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

export function openSessionSocket(sessionId: string): WebSocket {
  return new WebSocket(`/api/sessions/${sessionId}/ws`)
}

async function getJson<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal })
  if (response.status === 404) throw new NotFoundError()
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}
