<script setup lang="ts">
import { computed } from 'vue'
import { sessionEmailAddress } from '../../shared/routes'
import CopyButton from './CopyButton.vue'

const { sessionId } = defineProps<{ sessionId: string }>()

const url = computed(() => `${location.origin}/${sessionId}`)
const email = computed(() => sessionEmailAddress(sessionId))
</script>

<template>
  <h1 class="mt-0 mb-3 text-2xl font-normal">Your unique URL</h1>
  <div class="flex flex-wrap align-items-center gap-2">
    <code class="mono break-anywhere surface-100 border-round px-3 py-2">{{ url }}</code>
    <CopyButton :text="url" />
  </div>
  <p class="mb-0 text-color-secondary">
    Send a POST request to this URL and it will appear in the list.
  </p>

  <h2 class="mt-5 mb-3 text-2xl font-normal">Your unique email address</h2>
  <div class="flex flex-wrap align-items-center gap-2">
    <code class="mono break-anywhere surface-100 border-round px-3 py-2">{{ email }}</code>
    <CopyButton :text="email" />
  </div>
  <p class="mb-0 text-color-secondary">Emails sent to this address appear in the same list.</p>
</template>
