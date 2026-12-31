import { computed, onScopeDispose, readonly, shallowRef } from 'vue'
import type { SessionEvent } from '../../shared/api'
import { DEFAULT_RESPONSE } from '../../shared/response'
import type { ResponseSettings } from '../../shared/response'
import {
  deleteRequest,
  fetchEmailAddress,
  fetchRequests,
  fetchResponseSettings,
  NotFoundError,
  saveResponseSettings,
} from '../api'
import { applyEvent } from '../session-state'
import type { SessionState } from '../session-state'
import { useSessionSocket } from './useSessionSocket'

export type SessionStatus = 'loading' | 'ready' | 'not-found' | 'error'

/** Почтовый адрес сессии, а также список запросов и настройки ответа, которые обновляются сами. */
export function useSession(sessionId: string) {
  const status = shallowRef<SessionStatus>('loading')
  const state = shallowRef<SessionState>({ requests: [], response: DEFAULT_RESPONSE })
  const emailAddress = shallowRef('')

  let loading: AbortController | undefined
  /** Случилось, пока грузилась сессия: в её снимок могло не попасть. */
  let eventsWhileLoading: SessionEvent[] = []
  let saving: Promise<void> = Promise.resolve()

  const socket = useSessionSocket(sessionId, { onOpen: load, onEvent: handleEvent })

  function handleEvent(event: SessionEvent) {
    if (loading) eventsWhileLoading.push(event)
    state.value = applyEvent(state.value, event)
  }

  async function load() {
    loading?.abort()
    const controller = new AbortController()
    loading = controller
    eventsWhileLoading = []

    try {
      const [requests, response, address] = await Promise.all([
        fetchRequests(sessionId, controller.signal),
        fetchResponseSettings(sessionId, controller.signal),
        // Адрес не меняется, при переподключении он уже известен.
        emailAddress.value || fetchEmailAddress(sessionId, controller.signal),
      ])
      if (controller.signal.aborted) return
      emailAddress.value = address
      state.value = eventsWhileLoading.reduce(applyEvent, { requests, response })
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

  // Обе операции бросают ошибку, если сервер их не выполнил. События от сервера они
  // не ждут: WebSocket может быть сейчас отключён.

  async function remove(requestId: string) {
    await deleteRequest(sessionId, requestId)
    handleEvent({ type: 'request-deleted', requestId })
  }

  function saveResponse(response: ResponseSettings): Promise<void> {
    // По очереди: иначе более раннее сохранение могло бы дойти последним.
    const save = async () => {
      await saveResponseSettings(sessionId, response)
      handleEvent({ type: 'response-changed', response })
    }
    saving = saving.then(save, save)
    return saving
  }

  onScopeDispose(() => loading?.abort())

  load()

  return {
    status: readonly(status),
    requests: computed(() => state.value.requests),
    response: computed(() => state.value.response),
    emailAddress: readonly(emailAddress),
    retry,
    remove,
    saveResponse,
  }
}
