<script setup lang="ts">
/** Моноширинный блок с содержимым запроса или письма. */
const { wraps } = defineProps<{ wraps: boolean }>()
</script>

<template>
  <pre
    class="code mono m-0 p-3 border-1 surface-border border-round line-height-3"
    :class="{ wrapped: wraps }"
  ><slot /></pre>
</template>

<style scoped>
.code {
  overflow-x: auto;
  background: var(--p-surface-50);
}

.wrapped {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
