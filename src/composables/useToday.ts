import { onScopeDispose, readonly, shallowRef } from 'vue'
import { startOfDay } from '../format'

/** Начало текущих суток. Меняется в полночь, даже если вкладку не перезагружали. */
export function useToday() {
  const today = shallowRef(startOfDay(Date.now()))
  const timer = setInterval(() => (today.value = startOfDay(Date.now())), 1_000)
  onScopeDispose(() => clearInterval(timer))
  return readonly(today)
}
