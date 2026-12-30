<script setup lang="ts">
import Tag from 'primevue/tag'
import { MAX_REQUESTS } from '../../shared/api'
import type { RequestSummary } from '../../shared/api'
import { useToday } from '../composables/useToday'
import { formatListDate, formatShortId, formatSize } from '../format'

const { requests, selectedId } = defineProps<{
  requests: readonly RequestSummary[]
  selectedId: string | null
}>()

const emit = defineEmits<{ select: [requestId: string]; remove: [requestId: string] }>()

const today = useToday()

function senderOf({ ip, email }: RequestSummary): string {
  return email ? email.from || 'Unknown sender' : (ip ?? 'Unknown address')
}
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
    <li v-for="request in requests" :key="request.id" class="row relative border-top-1 surface-border">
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
          :title="senderOf(request)"
        >
          {{ senderOf(request) }}
        </span>
        <span
          v-if="request.email"
          class="block white-space-nowrap overflow-hidden text-overflow-ellipsis"
          :title="request.email.subject"
        >
          {{ request.email.subject || 'No subject' }}
        </span>
        <span class="secondary flex gap-3 text-sm">
          <span>{{ formatListDate(request.receivedAt, today) }}</span>
          <span>{{ formatSize(request.size) }}</span>
        </span>
      </button>
      <button
        type="button"
        class="remove absolute top-0 right-0 m-2 p-2 border-none cursor-pointer"
        :aria-label="`Delete request ${formatShortId(request.id)}`"
        title="Delete"
        @click="emit('remove', request.id)"
      >
        <i class="pi pi-times block" aria-hidden="true" />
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

.remove {
  color: var(--p-text-muted-color);
  background: none;
  opacity: 0;
}

.row:hover .remove,
.remove:focus-visible {
  opacity: 1;
}

.remove:hover {
  color: var(--p-red-600);
}

.remove:focus-visible {
  outline: 2px solid currentcolor;
  outline-offset: -2px;
}

.item[aria-current='true'] + .remove {
  color: var(--p-primary-contrast-color);
}

/* На сенсорных экранах наведения нет, и скрытый крестик был бы недоступен. */
@media (hover: none) {
  .remove {
    opacity: 1;
  }
}
</style>
