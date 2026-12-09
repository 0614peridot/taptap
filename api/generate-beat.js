import { createBeatGenerator, createGenerateBeatMiddleware } from '../server/beatGenerator.js'

/**
 * Vercel Node serverless function for POST /api/generate-beat.
 * Thin adapter over the same generator and middleware the Vite dev/preview server uses,
 * so provider selection, validation, error mapping and request limits stay in one place.
 * AI_PROVIDER, ANTHROPIC_API_KEY and UMGPT_* are read per request from the Vercel
 * environment (process.env) and never logged.
 */
const generateBeat = createGenerateBeatMiddleware(createBeatGenerator({ getEnv: () => process.env }))

export default async function handler(req, res) {
  await generateBeat(req, res)
}
