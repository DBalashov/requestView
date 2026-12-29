import { MAX_REQUESTS } from '../shared/api'
import type { RequestSummary, SessionEvent } from '../shared/api'

/** Список после события. Повторное событие ничего не меняет. */
export function applyEvent(
  requests: readonly RequestSummary[],
  event: SessionEvent,
): readonly RequestSummary[] {
  if (event.type === 'request-deleted') {
    return requests.filter(({ id }) => id !== event.requestId)
  }
  if (requests.some(({ id }) => id === event.request.id)) return requests
  return [event.request, ...requests].slice(0, MAX_REQUESTS)
}
