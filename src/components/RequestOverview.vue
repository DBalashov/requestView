<script setup lang="ts">
import Tag from 'primevue/tag'
import { computed } from 'vue'
import type { RequestDetails } from '../../shared/api'
import { formatDate, formatLocation, formatSize } from '../format'
import PropertyRow from './PropertyRow.vue'
import RelativeDate from './RelativeDate.vue'

const { request } = defineProps<{ request: RequestDetails }>()

const location = computed(() => formatLocation(request.origin))
const senderHeaders = computed(() => request.headers.filter((h) => !h.addedByCloudflare))
const cloudflareHeaders = computed(() => request.headers.filter((h) => h.addedByCloudflare))
</script>

<template>
  <div class="columns">
    <div>
      <div class="flex align-items-start gap-2 px-2 pb-2">
        <Tag :value="request.method" severity="info" />
        <code class="mono break-anywhere line-height-3">{{ request.url }}</code>
      </div>
      <dl class="m-0">
        <template v-if="request.email">
          <PropertyRow label="From">{{ request.email.from || 'Unknown sender' }}</PropertyRow>
          <PropertyRow label="Envelope from">
            {{ request.email.envelopeFrom || 'Empty' }}
          </PropertyRow>
          <PropertyRow label="Subject">{{ request.email.subject || 'No subject' }}</PropertyRow>
        </template>
        <template v-else>
          <PropertyRow label="Host">
            <span class="mono">{{ request.ip ?? 'Unknown address' }}</span>
            <span v-if="request.origin.httpProtocol" class="ml-3">
              {{ request.origin.httpProtocol }}
            </span>
          </PropertyRow>
          <PropertyRow label="Location">
            {{ location ?? 'Unknown' }}
            <div v-if="request.origin.organization">{{ request.origin.organization }}</div>
          </PropertyRow>
        </template>
        <PropertyRow label="Date">
          {{ formatDate(request.receivedAt) }}
          (<RelativeDate :timestamp="request.receivedAt" />)
        </PropertyRow>
        <PropertyRow label="Size">{{ formatSize(request.size) }}</PropertyRow>
        <PropertyRow label="ID">{{ request.id }}</PropertyRow>
      </dl>
    </div>

    <div>
      <h3 class="m-0 px-2 pb-2 text-base font-semibold">Headers</h3>
      <dl class="m-0">
        <!-- Имена могут повторяться, а список после загрузки не меняется. -->
        <PropertyRow v-for="(header, index) in senderHeaders" :key="index" :label="header.name" mono>
          {{ header.value }}
        </PropertyRow>
      </dl>
      <template v-if="cloudflareHeaders.length">
        <h3 class="mt-3 mb-0 px-2 pb-2 text-base font-semibold">Added by Cloudflare</h3>
        <dl class="m-0">
          <PropertyRow
            v-for="(header, index) in cloudflareHeaders"
            :key="index"
            :label="header.name"
            mono
          >
            {{ header.value }}
          </PropertyRow>
        </dl>
      </template>
    </div>
  </div>
</template>

<style scoped>
/* Колонки зависят от места в основной области, а не от ширины окна: слева ещё список. */
.columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 28rem), 1fr));
  gap: 1.5rem;
}
</style>
