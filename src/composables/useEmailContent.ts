import { readonly, shallowReadonly, shallowRef, toValue, watch } from 'vue'
import type { MaybeRefOrGetter } from 'vue'
import { parseEmail } from '../email'
import type { EmailContent } from '../email'

export type EmailContentStatus = 'loading' | 'ready' | 'error'

/** Разобранное письмо. Пока разбирается следующее, `content` хранит предыдущее. */
export function useEmailContent(rawBase64: MaybeRefOrGetter<string>) {
  const status = shallowRef<EmailContentStatus>('loading')
  const content = shallowRef<EmailContent>()

  watch(
    () => toValue(rawBase64),
    async (raw, _previous, onCleanup) => {
      let outdated = false
      onCleanup(() => (outdated = true))

      try {
        const parsed = await parseEmail(raw)
        if (outdated) return
        content.value = parsed
        status.value = 'ready'
      } catch {
        if (outdated) return
        content.value = undefined
        status.value = 'error'
      }
    },
    { immediate: true },
  )

  return { status: readonly(status), content: shallowReadonly(content) }
}
