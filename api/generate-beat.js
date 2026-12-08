import { createBeatGenerator, createGenerateBeatMiddleware } from '../server/beatGenerator.js'

/**
 * Vercel Node serverless function for POST /api/generate-beat.
 * Thin adapter over the same generator and middleware the Vite dev/preview server uses,
 * so validation, model, error mapping and request limits stay in one place.
 * ANTHROPIC_API_KEY is read per request from the Vercel environment and never logged.
 */
const generateBeat = createGenerateBeatMiddleware(
  createBeatGenerator({ getApiKey: () => process.env.ANTHROPIC_API_KEY?.trim() || '' }),
)

export default async function handler(req, res) {
  await generateBeat(req, res)
}
