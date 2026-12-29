<script setup lang="ts">
import Tag from 'primevue/tag'
import { MAX_REQUESTS } from '../../shared/api'
import type { RequestSummary } from '../../shared/api'
import { formatDate, formatShortId, formatSize } from '../format'

const { requests, selectedId } = defineProps<{
  requests: readonly RequestSummary[]
  selectedId: string | null
}>()

const emit = defineEmits<{ select: [requestId: string] }>()
</script>

<template>
  <h2 class="m-0 p-3 text-sm font-semibold text-color-secondary">
    INBOX ({{ requests.length }}/{{ MAX_REQUESTS }})
  </h2>

  <p v-if="!requests.length" class="m-0 p-3 text-color-secondary" role="status">
    <i class="pi pi-spin pi-spinner mr-2" aria-hidden="true" />Waiting for the first request
  </p>

  <!-- Не Listbox: он снимает выбор повторным кликом, а фокус привязывает к номеру строки,
       и новый запрос сдвигал бы его на соседний. -->
  <ul v-else class="m-0 p-0 list-none">
    <li v-for="request in requests" :key="request.id" class="border-top-1 surface-border">
      <button
        type="button"
        class="item w-full p-3 border-none text-left line-height-3 cursor-pointer"
        :aria-current="request.id === selectedId"
        @click="emit('select', request.id)"
      >
        <span class="flex align-items-center gap-2">
          <Tag :value="request.method" severity="info" />
          <span>{{ formatShortId(request.id) }}</span>
        </span>
        <span
          class="block white-space-nowrap overflow-hidden text-overflow-ellipsis"
          :title="request.ip ?? undefined"
        >
          {{ request.ip ?? 'Unknown address' }}
        </span>
        <span class="secondary flex gap-3 text-sm">
          <span>{{ formatDate(request.receivedAt) }}</span>
          <span>{{ formatSize(request.size) }}</span>
        </span>
      </button>
    </li>
  </ul>
</template>

<style scoped>
.item {
  font: inherit;
  color: inherit;
  background: none;
}

.item:hover {
  background: var(--p-content-hover-background);
}

.item:focus-visible {
  outline: 2px solid var(--p-primary-color);
  outline-offset: -2px;
}

.item .secondary {
  color: var(--p-text-muted-color);
}

.item[aria-current='true'] {
  background: var(--p-primary-600);
  color: var(--p-primary-contrast-color);
}

.item[aria-current='true']:focus-visible {
  outline-color: var(--p-primary-contrast-color);
}

.item[aria-current='true'] .secondary {
  color: inherit;
}
</style>
