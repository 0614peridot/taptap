import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { beatGeneratorPlugin } from './server/beatGenerator.js'

export default defineConfig(({ mode }) => {
  // Empty prefix loads ANTHROPIC_API_KEY from .env.local into this server-side config only.
  // It is never added to `define` or given a VITE_ prefix, so it stays out of the client bundle.
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), beatGeneratorPlugin({ getApiKey: () => env.ANTHROPIC_API_KEY?.trim() || '' })],
  }
})
