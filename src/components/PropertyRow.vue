<script setup lang="ts">
/** Строка «имя - значение» внутри <dl>. */
const { label } = defineProps<{ label: string; mono?: boolean }>()
</script>

<template>
  <div class="row flex gap-3 px-2 py-1 line-height-3">
    <dt class="label flex-shrink-0 break-anywhere text-color-secondary" :class="{ mono }">
      {{ label }}
    </dt>
    <dd class="m-0 min-w-0 break-anywhere" :class="{ mono }"><slot /></dd>
  </div>
</template>

<style scoped>
.row:nth-child(odd) {
  background: var(--p-surface-50);
}

.label {
  width: 10rem;
}
</style>
