import Anthropic from '@anthropic-ai/sdk'
import { BeatGenerationError, readEnv } from '../generationError.js'

/**
 * Provider A: Anthropic Claude. Request shape, fallback beta and error messages are the
 * original beat assistant behavior and must stay unchanged.
 */
export const MODEL = 'claude-opus-5-5'
const FALLBACK_BETA = 'server-side-fallback-2026-07-01'

/** Maps typed SDK errors to user-facing messages. Never includes the key. */
export function mapAnthropicError(error) {
  if (error instanceof BeatGenerationError) return error
  if (error instanceof Anthropic.AuthenticationError) {
    return new BeatGenerationError(401, 'auth', 'API key invalid. Check ANTHROPIC_API_KEY in .env.local and restart the server.')
  }
  if (error instanceof Anthropic.PermissionDeniedError) {
    return new BeatGenerationError(403, 'permission', 'This API key is not allowed to use Claude Opus 5.5.')
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new BeatGenerationError(429, 'rate_limit', 'Rate limited. Try again in a moment.')
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return new BeatGenerationError(502, 'connection', 'Could not reach the Claude API. Check your internet connection.')
  }
  if (error instanceof Anthropic.APIError) {
    if (error.status === 402 || error.type === 'billing_error') {
      return new BeatGenerationError(402, 'billing', 'Billing problem on the Anthropic account. Add credits in the Anthropic Console.')
    }
    if (error.status === 529 || error.type === 'overloaded_error' || error instanceof Anthropic.InternalServerError) {
      return new BeatGenerationError(503, 'overloaded', 'Claude is busy right now. Try again in a moment.')
    }
    if (error instanceof Anthropic.BadRequestError) {
      const detail = error.apiMessage ? `: ${error.apiMessage}` : ''
      return new BeatGenerationError(502, 'bad_request', `The Claude API rejected the request${detail}`)
    }
    return new BeatGenerationError(502, 'api_error', `Claude API error (${error.status ?? 'unknown'}). Try again.`)
  }
  return new BeatGenerationError(500, 'internal', 'Something went wrong while generating the beat.')
}

export function createAnthropicProvider({ createClient = (apiKey) => new Anthropic({ apiKey, timeout: 90_000 }) } = {}) {
  let client = null
  let clientKey = null

  function getClient(apiKey) {
    if (!client || clientKey !== apiKey) {
      client = createClient(apiKey)
      clientKey = apiKey
    }
    return client
  }

  return {
    id: 'anthropic',
    label: 'Claude',
    requiredVars: ['ANTHROPIC_API_KEY'],
    mapError: mapAnthropicError,

    /** Returns { text, model } or throws. */
    async complete({ env, systemPrompt, schema, userMessage }) {
      const response = await getClient(readEnv(env, 'ANTHROPIC_API_KEY')).beta.messages.create({
        model: MODEL,
        max_tokens: 4000,
        betas: [FALLBACK_BETA],
        fallbacks: 'default',
        system: [{ type: 'text', text: systemPrompt, cache_control: { type: 'ephemeral' } }],
        output_config: { effort: 'low', format: { type: 'json_schema', schema } },
        messages: [{ role: 'user', content: userMessage }],
      })
      if (response.stop_reason === 'refusal') {
        throw new BeatGenerationError(422, 'refusal', 'Claude declined this request. Try describing the beat differently, for example by genre, tempo or mood.')
      }
      if (response.stop_reason === 'max_tokens') {
        throw new BeatGenerationError(502, 'incomplete', 'The reply was cut off before the beat was complete. Try again.')
      }
      const text = response.content.filter((block) => block.type === 'text').map((block) => block.text).join('')
      return { text, model: response.model }
    },
  }
}
