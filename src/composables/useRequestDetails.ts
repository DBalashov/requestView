import { readonly, shallowReadonly, shallowRef, toValue, watch } from 'vue'
import type { MaybeRefOrGetter } from 'vue'
import type { RequestDetails } from '../../shared/api'
import { fetchRequest, NotFoundError } from '../api'

export type DetailsStatus = 'loading' | 'ready' | 'not-found' | 'error'

/** Детали выбранного запроса. Пока грузится следующий, `details` хранит предыдущий. */
export function useRequestDetails(sessionId: string, requestId: MaybeRefOrGetter<string>) {
  const status = shallowRef<DetailsStatus>('loading')
  const details = shallowRef<RequestDetails>()
  const attempt = shallowRef(0)

  watch(
    [() => toValue(requestId), attempt],
    async ([id], _previous, onCleanup) => {
      const controller = new AbortController()
      onCleanup(() => controller.abort())
      status.value = 'loading'

      try {
        const loaded = await fetchRequest(sessionId, id, controller.signal)
        if (controller.signal.aborted) return
        details.value = loaded
        status.value = 'ready'
      } catch (error) {
        if (controller.signal.aborted) return
        status.value = error instanceof NotFoundError ? 'not-found' : 'error'
      }
    },
    { immediate: true },
  )

  return { status: readonly(status), details: shallowReadonly(details), retry: () => attempt.value++ }
}
