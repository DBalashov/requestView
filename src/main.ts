import 'primeflex/primeflex.css'
import 'primeicons/primeicons.css'
import './assets/main.css'

import PrimeVue from 'primevue/config'
import ToastService from 'primevue/toastservice'
import { createApp } from 'vue'
import App from './App.vue'
import { preset } from './theme'

createApp(App)
  .use(PrimeVue, { theme: { preset, options: { darkModeSelector: false } } })
  .use(ToastService)
  .mount('#app')
