import { onScopeDispose, readonly, shallowRef } from 'vue'
import { MAX_REQUESTS } from '../../shared/api'
import type { RequestSummary } from '../../shared/api'
import { fetchRequests, NotFoundError } from '../api'
import { useSessionSocket } from './useSessionSocket'

export type SessionStatus = 'loading' | 'ready' | 'not-found' | 'error'

/** Список запросов сессии, который обновляется сам. */
export function useSession(sessionId: string) {
  const status = shallowRef<SessionStatus>('loading')
  const requests = shallowRef<readonly RequestSummary[]>([])

  let loading: AbortController | undefined
  /** Пришло по WebSocket, пока грузился список: в его снимок могло не попасть. */
  let arrivedWhileLoading: RequestSummary[] = []

  const socket = useSessionSocket(sessionId, {
    onOpen: load,
    onEvent({ request }) {
      if (loading) arrivedWhileLoading.push(request)
      add(request)
    },
  })

  function add(request: RequestSummary) {
    if (requests.value.some(({ id }) => id === request.id)) return
    requests.value = [request, ...requests.value].slice(0, MAX_REQUESTS)
  }

  async function load() {
    loading?.abort()
    const controller = new AbortController()
    loading = controller
    arrivedWhileLoading = []

    try {
      const loaded = await fetchRequests(sessionId, controller.signal)
      if (controller.signal.aborted) return
      requests.value = loaded
      arrivedWhileLoading.forEach(add)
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

  onScopeDispose(() => loading?.abort())

  load()

  return { status: readonly(status), requests: readonly(requests), retry }
}
