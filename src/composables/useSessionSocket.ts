import { onScopeDispose } from 'vue'
import type { SessionEvent } from '../../shared/api'
import { openSessionSocket } from '../api'

const MIN_RETRY_MS = 1_000
const MAX_RETRY_MS = 30_000

interface SessionSocketHandlers {
  /** Каждое подключение, включая повторные: события за время обрыва потеряны. */
  onOpen: () => void
  onEvent: (event: SessionEvent) => void
}

/** WebSocket сессии с переподключением. Закрывается вместе с владельцем. */
export function useSessionSocket(sessionId: string, { onOpen, onEvent }: SessionSocketHandlers) {
  let socket: WebSocket | undefined
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let retryDelay = MIN_RETRY_MS
  let active = false

  function open() {
    socket = openSessionSocket(sessionId)
    socket.onopen = () => {
      retryDelay = MIN_RETRY_MS
      onOpen()
    }
    socket.onmessage = ({ data }) => onEvent(JSON.parse(data))
    socket.onclose = () => {
      if (!active) return
      retryTimer = setTimeout(open, retryDelay)
      retryDelay = Math.min(retryDelay * 2, MAX_RETRY_MS)
    }
  }

  function connect() {
    if (active) return
    active = true
    open()
  }

  function disconnect() {
    active = false
    clearTimeout(retryTimer)
    socket?.close()
  }

  onScopeDispose(disconnect)

  return { connect, disconnect }
}
