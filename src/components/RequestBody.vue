<script setup lang="ts">
import Checkbox from 'primevue/checkbox'
import Message from 'primevue/message'
import { computed, shallowRef } from 'vue'
import type { RequestDetails } from '../../shared/api'
import { decodeBody } from '../body'
import { formatJson } from '../json'
import type { JsonToken } from '../json'
import CopyButton from './CopyButton.vue'

const { request } = defineProps<{ request: RequestDetails }>()

/** Каждый токен - отдельный элемент страницы, на десятках тысяч браузер начинает тормозить. */
const MAX_HIGHLIGHTED_TOKENS = 20_000

const formatsJson = shallowRef(true)
const wrapsLines = shallowRef(true)

const body = computed(() =>
  decodeBody(
    request.bodyBase64,
    request.headers.find(({ name }) => name === 'content-type')?.value,
  ),
)

const tokens = computed<JsonToken[]>(() => {
  const { text, isBinary } = body.value
  const json = formatsJson.value && !isBinary ? formatJson(text) : null
  if (!json) return [{ type: 'plain', text }]
  if (json.length <= MAX_HIGHLIGHTED_TOKENS) return json
  return [{ type: 'plain', text: json.map((token) => token.text).join('') }]
})
</script>

<template>
  <p v-if="!request.size" class="m-0 text-color-secondary">The body is empty.</p>

  <template v-else>
    <div class="flex flex-wrap align-items-center justify-content-end gap-3 mb-2">
      <label class="flex align-items-center gap-2 cursor-pointer">
        <Checkbox v-model="formatsJson" binary />Format JSON
      </label>
      <label class="flex align-items-center gap-2 cursor-pointer">
        <Checkbox v-model="wrapsLines" binary />Word-Wrap
      </label>
      <CopyButton :text="body.text" />
    </div>

    <Message v-if="body.isBinary" class="mb-2" severity="info">
      This body isn't text, so it is shown as Base64.
    </Message>

    <pre
      class="body mono m-0 p-3 border-1 surface-border border-round line-height-3"
      :class="{ wrapped: wrapsLines }"
    ><span v-for="(token, index) in tokens" :key="index" :class="token.type">{{ token.text }}</span></pre>
  </template>
</template>

<style scoped>
.body {
  overflow-x: auto;
  background: var(--p-surface-50);
}

.wrapped {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.key {
  color: var(--p-blue-700);
}

.string {
  color: var(--p-green-700);
}

.number {
  color: var(--p-orange-700);
}

.literal {
  color: var(--p-purple-700);
}
</style>
