import { MAX_REQUESTS } from '../shared/api'
import type { RequestSummary, SessionEvent } from '../shared/api'
import type { ResponseSettings } from '../shared/response'

export interface SessionState {
  /** Новые сверху. */
  requests: readonly RequestSummary[]
  response: ResponseSettings
}

/** Состояние после события. Повторное событие ничего не меняет. */
export function applyEvent(state: SessionState, event: SessionEvent): SessionState {
  switch (event.type) {
    case 'request-captured': {
      if (state.requests.some(({ id }) => id === event.request.id)) return state
      return { ...state, requests: [event.request, ...state.requests].slice(0, MAX_REQUESTS) }
    }
    case 'request-deleted':
      return { ...state, requests: state.requests.filter(({ id }) => id !== event.requestId) }
    case 'response-changed':
      return { ...state, response: event.response }
  }
}
