<script setup lang="ts">
import { computed, onScopeDispose, shallowRef } from 'vue'
import { formatRelativeDate } from '../format'

const { timestamp } = defineProps<{ timestamp: number }>()

const now = shallowRef(Date.now())
const timer = setInterval(() => (now.value = Date.now()), 1_000)
onScopeDispose(() => clearInterval(timer))

const text = computed(() => formatRelativeDate(timestamp, now.value))
</script>

<template>
  <span>{{ text }}</span>
</template>
