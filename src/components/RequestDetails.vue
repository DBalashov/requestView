<script setup lang="ts">
import Accordion from 'primevue/accordion'
import AccordionContent from 'primevue/accordioncontent'
import AccordionHeader from 'primevue/accordionheader'
import AccordionPanel from 'primevue/accordionpanel'
import Button from 'primevue/button'
import Message from 'primevue/message'
import { computed } from 'vue'
import { useRequestDetails } from '../composables/useRequestDetails'
import EmailBody from './EmailBody.vue'
import RequestBody from './RequestBody.vue'
import RequestOverview from './RequestOverview.vue'

const { sessionId, requestId } = defineProps<{ sessionId: string; requestId: string }>()

const { status, details, retry } = useRequestDetails(sessionId, () => requestId)

const kind = computed(() => (details.value?.email ? 'Email' : 'Request'))

const SECTIONS = ['overview', 'content']
</script>

<template>
  <div v-if="status === 'not-found'" class="p-4">
    <Message severity="warn">This request is no longer stored: newer ones have replaced it.</Message>
  </div>

  <div v-else-if="status === 'error'" class="p-4">
    <Message severity="error">Couldn't load the request.</Message>
    <Button class="mt-3" label="Try again" @click="retry" />
  </div>

  <!-- Пока грузится следующий запрос, предыдущий виден, но неактивен: так переключение не мигает. -->
  <Accordion
    v-else-if="details"
    :value="SECTIONS"
    multiple
    :class="{ 'opacity-50 pointer-events-none': status === 'loading' }"
    :aria-busy="status === 'loading'"
  >
    <AccordionPanel value="overview">
      <AccordionHeader class="flex-row-reverse justify-content-end gap-2">
        {{ kind }} Details &amp; Headers
      </AccordionHeader>
      <AccordionContent><RequestOverview :request="details" /></AccordionContent>
    </AccordionPanel>
    <AccordionPanel value="content">
      <AccordionHeader class="flex-row-reverse justify-content-end gap-2">
        {{ kind }} Content
      </AccordionHeader>
      <AccordionContent>
        <EmailBody v-if="details.email" :request="details" />
        <RequestBody v-else :request="details" />
      </AccordionContent>
    </AccordionPanel>
  </Accordion>
</template>
