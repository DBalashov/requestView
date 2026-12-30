<script setup lang="ts">
import InputText from 'primevue/inputtext'
import Textarea from 'primevue/textarea'
import { computed, onScopeDispose, shallowRef, watch } from 'vue'
import { forbidsBody, isJson, isResponseStatus, MAX_STATUS, MIN_STATUS } from '../../shared/response'
import type { ResponseSettings } from '../../shared/response'

const SAVE_DELAY_MS = 400

/** `response` - то, что сохранено на сервере. */
const { response } = defineProps<{ response: ResponseSettings }>()
const emit = defineEmits<{ save: [response: ResponseSettings] }>()

const status = shallowRef(String(response.status))
const body = shallowRef(response.body)

const isStatusValid = computed(() => isResponseStatus(Number(status.value)))
const isBodyValid = computed(() => !body.value.trim() || isJson(body.value))

const hint = computed(() => {
  if (!isStatusValid.value) return `Enter a code from ${MIN_STATUS} to ${MAX_STATUS}.`
  if (!isBodyValid.value) return 'Invalid JSON: the response body will be empty.'
  if (body.value.trim() && forbidsBody(Number(status.value))) {
    return `HTTP doesn't allow a body with ${status.value}: it will be empty.`
  }
  return null
})

let saveTimer: ReturnType<typeof setTimeout> | undefined

function save() {
  clearTimeout(saveTimer)
  const draft = {
    // Недопустимый код не сохраняем, но JSON из-за него терять не должны.
    status: isStatusValid.value ? Number(status.value) : response.status,
    body: body.value,
  }
  if (draft.status !== response.status || draft.body !== response.body) emit('save', draft)
}

function scheduleSave() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(save, SAVE_DELAY_MS)
}

watch(
  () => response,
  (saved, previous) => {
    // Изменили в другой вкладке. Поле с несохранённым вводом не трогаем, второе обновляем.
    if (status.value === String(previous.status)) status.value = String(saved.status)
    if (body.value === previous.body) body.value = saved.body
  },
)

onScopeDispose(() => clearTimeout(saveTimer))
</script>

<template>
  <form class="p-3 border-top-1 surface-border" @submit.prevent="save">
    <label class="block mb-1 text-sm text-color-secondary" for="response-status">
      Response status code
    </label>
    <InputText
      id="response-status"
      v-model="status"
      type="number"
      :min="MIN_STATUS"
      :max="MAX_STATUS"
      :invalid="!isStatusValid"
      aria-describedby="response-hint"
      fluid
      @update:model-value="scheduleSave"
      @blur="save"
    />

    <label class="block mt-2 mb-1 text-sm text-color-secondary" for="response-body">
      Response JSON (optional)
    </label>
    <Textarea
      id="response-body"
      v-model="body"
      class="json mono block"
      rows="4"
      spellcheck="false"
      :invalid="!isBodyValid"
      aria-describedby="response-hint"
      fluid
      @update:model-value="scheduleSave"
      @blur="save"
    />

    <p id="response-hint" class="hint m-0 text-sm" :class="{ 'mt-1': hint }" role="status">
      {{ hint }}
    </p>
  </form>
</template>

<style scoped>
.json {
  max-height: 50vh;
  resize: vertical;
}

.hint {
  color: var(--p-red-600);
}
</style>
