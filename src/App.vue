<script setup lang="ts">
import Button from 'primevue/button'
import Message from 'primevue/message'
import Toast from 'primevue/toast'
import { useToast } from 'primevue/usetoast'
import { nextTick, shallowRef, useTemplateRef } from 'vue'
import type { ResponseSettings } from '../shared/response'
import { parseSessionPath } from '../shared/routes'
import RequestDetails from './components/RequestDetails.vue'
import RequestList from './components/RequestList.vue'
import ResponseForm from './components/ResponseForm.vue'
import SessionAddresses from './components/SessionAddresses.vue'
import { useSession } from './composables/useSession'

const sessionId = parseSessionPath(location.pathname)
if (!sessionId) throw new Error('The page must be opened at /{guid}')

const { status, requests, response, emailAddress, retry, remove, saveResponse } =
  useSession(sessionId)
const toast = useToast()

const selectedId = shallowRef<string | null>(null)
const mainRef = useTemplateRef('main')

async function select(requestId: string) {
  selectedId.value = requestId
  await nextTick()
  mainRef.value?.scrollTo({ top: 0 })
  // На узком экране детали идут под списком: без прокрутки клик выглядел бы безответным.
  mainRef.value?.scrollIntoView()
}

async function removeRequest(requestId: string) {
  try {
    await remove(requestId)
    if (selectedId.value === requestId) selectedId.value = null
  } catch {
    showError("Couldn't delete the request")
  }
}

async function changeResponse(settings: ResponseSettings) {
  try {
    await saveResponse(settings)
  } catch {
    showError("Couldn't save the response")
  }
}

function showError(summary: string) {
  toast.add({ severity: 'error', summary, life: 4_000 })
}
</script>

<template>
  <Toast />

  <div v-if="status === 'ready'" class="flex flex-column md:flex-row md:h-screen">
    <aside
      class="flex flex-column surface-50 surface-border border-bottom-1 md:border-bottom-none md:border-right-1 md:w-25rem md:flex-shrink-0"
      aria-label="Requests"
    >
      <div class="flex-1 min-h-0 overflow-y-auto">
        <RequestList
          :requests="requests"
          :selected-id="selectedId"
          @select="select"
          @remove="removeRequest"
        />
      </div>
      <ResponseForm :response="response" @save="changeResponse" />
    </aside>
    <main ref="main" class="flex-1 min-w-0 md:overflow-y-auto">
      <RequestDetails v-if="selectedId" :session-id="sessionId" :request-id="selectedId" />
      <div v-else class="p-4">
        <SessionAddresses :session-id="sessionId" :email-address="emailAddress" />
      </div>
    </main>
  </div>

  <main v-else-if="status === 'not-found'" class="p-4">
    <h1 class="mt-0 text-2xl font-normal">Session not found</h1>
    <p>This link doesn't lead to an existing session. <a href="/">Create a new one</a></p>
  </main>

  <main v-else-if="status === 'error'" class="p-4">
    <Message severity="error">Couldn't load the requests.</Message>
    <Button class="mt-3" label="Try again" @click="retry" />
  </main>
</template>
