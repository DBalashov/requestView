<script setup lang="ts">
import Checkbox from 'primevue/checkbox'
import Message from 'primevue/message'
import SelectButton from 'primevue/selectbutton'
import { computed, shallowRef } from 'vue'
import type { RequestDetails } from '../../shared/api'
import { decodeBody } from '../body'
import { useEmailContent } from '../composables/useEmailContent'
import CodeBlock from './CodeBlock.vue'
import CopyButton from './CopyButton.vue'
import EmailAttachments from './EmailAttachments.vue'

const { request } = defineProps<{ request: RequestDetails }>()

const { status, content } = useEmailContent(() => request.bodyBase64)

const source = computed(() => decodeBody(request.bodyBase64, undefined))

interface View {
  name: 'Text' | 'HTML' | 'Source'
  text: string
}

/** HTML - тоже только исходником: письмо от неизвестного отправителя нельзя показывать страницей. */
const views = computed<View[]>(() => {
  const { text = null, html = null } = content.value ?? {}
  const result: View[] = []
  if (text !== null) result.push({ name: 'Text', text })
  if (html !== null) result.push({ name: 'HTML', text: html })
  result.push({ name: 'Source', text: source.value.text })
  return result
})

/** Выбор сохраняется при переходе между письмами, даже если в каком-то такой части нет. */
const preferredView = shallowRef<View['name']>('Text')
const view = computed(
  () => views.value.find(({ name }) => name === preferredView.value) ?? views.value[0]!,
)

const wrapsLines = shallowRef(true)
</script>

<template>
  <template v-if="status !== 'loading'">
    <Message v-if="status === 'error'" class="mb-2" severity="warn">
      This email couldn't be parsed, so only its source is shown.
    </Message>

    <EmailAttachments
      v-if="content?.attachments.length"
      class="mb-3"
      :attachments="content.attachments"
    />

    <div class="flex flex-wrap align-items-center justify-content-end gap-3 mb-2">
      <SelectButton
        class="mr-auto"
        :model-value="view.name"
        :options="views"
        option-label="name"
        option-value="name"
        :allow-empty="false"
        aria-label="Part of the email"
        @update:model-value="preferredView = $event"
      />
      <label class="flex align-items-center gap-2 cursor-pointer">
        <Checkbox v-model="wrapsLines" binary />Word-Wrap
      </label>
      <CopyButton :text="view.text" />
    </div>

    <Message v-if="view.name === 'Source' && source.isBinary" class="mb-2" severity="info">
      This source isn't in UTF-8, so it is shown as Base64.
    </Message>

    <CodeBlock :wraps="wrapsLines">{{ view.text }}</CodeBlock>
  </template>
</template>
