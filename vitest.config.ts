import { cloudflareTest } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      {
        // Тесты Worker идут в настоящем workerd с Durable Object.
        plugins: [cloudflareTest({ wrangler: { configPath: './wrangler.jsonc' } })],
        test: { name: 'worker', include: ['worker/**/*.test.ts'] },
      },
      {
        test: { name: 'app', include: ['src/**/*.test.ts'] },
      },
    ],
  },
})
