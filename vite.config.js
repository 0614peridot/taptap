import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { beatGeneratorPlugin } from './server/beatGenerator.js'

export default defineConfig(({ mode }) => {
  // Empty prefix loads the AI provider settings (AI_PROVIDER, ANTHROPIC_API_KEY, UMGPT_*) from
  // .env.local into this server-side config only. They are never added to `define` or given a
  // VITE_ prefix, so they stay out of the client bundle.
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), beatGeneratorPlugin({ getEnv: () => env })],
  }
})
