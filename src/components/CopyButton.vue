<script setup lang="ts">
import Button from 'primevue/button'
import { onScopeDispose, shallowRef } from 'vue'

const { text } = defineProps<{ text: string }>()

const label = shallowRef('Copy')
let resetTimer: ReturnType<typeof setTimeout> | undefined

async function copy() {
  try {
    await navigator.clipboard.writeText(text)
    label.value = 'Copied'
  } catch {
    label.value = 'Failed'
  }
  clearTimeout(resetTimer)
  resetTimer = setTimeout(() => (label.value = 'Copy'), 2_000)
}

onScopeDispose(() => clearTimeout(resetTimer))
</script>

<template>
  <Button class="w-7rem" :label="label" icon="pi pi-copy" severity="secondary" @click="copy" />
</template>
