import { onScopeDispose, readonly, shallowRef } from 'vue'
import type { RequestSummary, SessionEvent } from '../../shared/api'
import { deleteRequest, fetchRequests, NotFoundError } from '../api'
import { applyEvent } from '../requests'
import { useSessionSocket } from './useSessionSocket'

export type SessionStatus = 'loading' | 'ready' | 'not-found' | 'error'

/** Список запросов сессии, который обновляется сам. */
export function useSession(sessionId: string) {
  const status = shallowRef<SessionStatus>('loading')
  const requests = shallowRef<readonly RequestSummary[]>([])

  let loading: AbortController | undefined
  /** Случилось, пока грузился список: в его снимок могло не попасть. */
  let eventsWhileLoading: SessionEvent[] = []

  const socket = useSessionSocket(sessionId, { onOpen: load, onEvent: handleEvent })

  function handleEvent(event: SessionEvent) {
    if (loading) eventsWhileLoading.push(event)
    requests.value = applyEvent(requests.value, event)
  }

  async function load() {
    loading?.abort()
    const controller = new AbortController()
    loading = controller
    eventsWhileLoading = []

    try {
      const loaded = await fetchRequests(sessionId, controller.signal)
      if (controller.signal.aborted) return
      requests.value = eventsWhileLoading.reduce(applyEvent, loaded as readonly RequestSummary[])
      status.value = 'ready'
      socket.connect()
    } catch (error) {
      if (controller.signal.aborted) return
      if (error instanceof NotFoundError) {
        status.value = 'not-found'
        socket.disconnect()
      } else if (status.value === 'loading') {
        // Уже показанный список не прячем: его обновит следующее подключение.
        status.value = 'error'
      }
    } finally {
      if (loading === controller) loading = undefined
    }
  }

  function retry() {
    status.value = 'loading'
    load()
  }

  /** Бросает ошибку, если сервер не удалил запрос. */
  async function remove(requestId: string) {
    await deleteRequest(sessionId, requestId)
    // Не ждём события: WebSocket может быть сейчас отключён.
    handleEvent({ type: 'request-deleted', requestId })
  }

  onScopeDispose(() => loading?.abort())

  load()

  return { status: readonly(status), requests: readonly(requests), retry, remove }
}
