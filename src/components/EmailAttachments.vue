<script setup lang="ts">
import Button from 'primevue/button'
import type { EmailAttachment } from '../email'
import { formatSize } from '../format'

const { attachments } = defineProps<{ attachments: readonly EmailAttachment[] }>()

function download({ name, content }: EmailAttachment) {
  // Не исходный тип: иначе браузер мог бы открыть чужой HTML или SVG как страницу нашего домена.
  const url = URL.createObjectURL(new Blob([content], { type: 'application/octet-stream' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <section>
    <h3 class="m-0 mb-2 text-base font-semibold">Attachments</h3>
    <ul class="m-0 p-0 list-none">
      <!-- Имена могут повторяться, а список после разбора не меняется. -->
      <li
        v-for="(attachment, index) in attachments"
        :key="index"
        class="flex align-items-center gap-3 py-1"
      >
        <Button
          icon="pi pi-download"
          severity="secondary"
          size="small"
          :aria-label="`Download ${attachment.name}`"
          title="Download"
          @click="download(attachment)"
        />
        <span class="min-w-0 break-anywhere">{{ attachment.name }}</span>
        <span class="min-w-0 break-anywhere text-sm text-color-secondary">
          {{ attachment.type }}, {{ formatSize(attachment.content.byteLength) }}
        </span>
      </li>
    </ul>
  </section>
</template>
