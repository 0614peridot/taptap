import OpenAI from 'openai'
import { BeatGenerationError, readEnv } from '../generationError.js'

/**
 * Provider B: the University of Michigan "U-M GPT Toolkit" API gateway.
 *
 * Per the official ITS examples (github.com/umich-ai-resources/ITS-Examples) the gateway is
 * OpenAI-compatible: the standard `OpenAI` client with `apiKey` + `baseURL` (sent as
 * `Authorization: Bearer <key>`), no Azure api-version and no organization header. The
 * Responses API is the recommended endpoint and supports strict JSON-schema output
 * (`text.format.type = "json_schema"`). Every reply is still validated strictly afterwards.
 *
 * Env (server-side only):
 *   UMGPT_API_KEY   "API Key" from the Toolkit key page (required, the only per-user value)
 *   UMGPT_BASE_URL  "Gateway Base URL" (optional, default DEFAULT_UMGPT_BASE_URL, the gateway
 *                   address ITS publishes at its.umich.edu/computing/ai/gpt-toolkit-in-depth)
 *   UMGPT_MODEL     gateway model name (optional, default DEFAULT_UMGPT_MODEL)
 */
export const DEFAULT_UMGPT_BASE_URL = 'https://api.toolkit.umgpt.umich.edu/v1'
export const DEFAULT_UMGPT_MODEL = 'gpt-5.5'
const MAX_OUTPUT_TOKENS = 16000
const SCHEMA_NAME = 'tap_beat'
const KEY_HINT = 'UMGPT_API_KEY in .env.local (or your host\'s environment variables) and restart the server'

function isContentFilter(error) {
  const code = String(error?.code ?? error?.error?.code ?? '').toLowerCase()
  return code.includes('content_filter') || code.includes('content_policy')
}

function apiDetail(error) {
  const message = error?.error?.message ?? error?.error?.error?.message
  return typeof message === 'string' && message ? `: ${message.slice(0, 200)}` : ''
}

/** Maps typed OpenAI SDK errors to the same user-facing codes as the Claude path. Never includes the key. */
export function mapUmgptError(error) {
  if (error instanceof BeatGenerationError) return error
  if (error instanceof OpenAI.AuthenticationError) {
    return new BeatGenerationError(401, 'auth', `U-M GPT Toolkit API key invalid or expired. Check ${KEY_HINT}.`)
  }
  if (error instanceof OpenAI.PermissionDeniedError) {
    return new BeatGenerationError(403, 'permission', 'This U-M GPT Toolkit key is not allowed to use this model. Check UMGPT_MODEL.')
  }
  if (error instanceof OpenAI.RateLimitError) {
    return new BeatGenerationError(429, 'rate_limit', 'Rate limited (or the key\'s monthly quota is used up). Try again in a moment.')
  }
  if (error instanceof OpenAI.APIConnectionError) {
    return new BeatGenerationError(502, 'connection', 'Could not reach the U-M GPT Toolkit. Check your internet connection and UMGPT_BASE_URL.')
  }
  if (error instanceof OpenAI.APIError && isContentFilter(error)) {
    return new BeatGenerationError(422, 'refusal', 'U-M GPT declined this request. Try describing the beat differently, for example by genre, tempo or mood.')
  }
  if (error instanceof OpenAI.APIError) {
    if (error.status === 402) {
      return new BeatGenerationError(402, 'billing', 'Billing or quota problem on the U-M GPT Toolkit key. Check the key in the Toolkit portal.')
    }
    if (error instanceof OpenAI.InternalServerError || error.status === 503) {
      return new BeatGenerationError(503, 'overloaded', 'U-M GPT is busy right now. Try again in a moment.')
    }
    if (error instanceof OpenAI.NotFoundError) {
      return new BeatGenerationError(502, 'bad_request', 'The U-M GPT Toolkit did not find this model or route. Check UMGPT_MODEL and UMGPT_BASE_URL.')
    }
    if (error instanceof OpenAI.BadRequestError || error instanceof OpenAI.UnprocessableEntityError) {
      return new BeatGenerationError(502, 'bad_request', `The U-M GPT Toolkit rejected the request${apiDetail(error)}`)
    }
    return new BeatGenerationError(502, 'api_error', `U-M GPT Toolkit error (${error.status ?? 'unknown'}). Try again.`)
  }
  return new BeatGenerationError(500, 'internal', 'Something went wrong while generating the beat.')
}

function responseText(response) {
  if (typeof response?.output_text === 'string' && response.output_text) return response.output_text
  return (response?.output ?? [])
    .filter((item) => item?.type === 'message')
    .flatMap((item) => item.content ?? [])
    .filter((part) => part?.type === 'output_text')
    .map((part) => part.text)
    .join('')
}

function hasRefusal(response) {
  return (response?.output ?? []).some((item) => item?.type === 'message' && (item.content ?? []).some((part) => part?.type === 'refusal'))
}

export function createUmgptProvider({
  createClient = ({ apiKey, baseURL }) => new OpenAI({ apiKey, baseURL, timeout: 90_000, maxRetries: 2 }),
} = {}) {
  let client = null
  let clientConfig = ''

  function getClient(apiKey, baseURL) {
    const config = `${baseURL}\n${apiKey}`
    if (!client || clientConfig !== config) {
      client = createClient({ apiKey, baseURL })
      clientConfig = config
    }
    return client
  }

  return {
    id: 'umgpt',
    label: 'U-M GPT',
    requiredVars: ['UMGPT_API_KEY'],
    mapError: mapUmgptError,

    /** Returns { text, model } or throws. */
    async complete({ env, systemPrompt, schema, userMessage }) {
      const baseURL = (readEnv(env, 'UMGPT_BASE_URL') || DEFAULT_UMGPT_BASE_URL).replace(/\/+$/, '')
      if (!/^https?:\/\//i.test(baseURL)) {
        throw new BeatGenerationError(503, 'bad_config', `UMGPT_BASE_URL must be the "Gateway Base URL" from your U-M GPT Toolkit key page (it starts with https://), or empty for the default ${DEFAULT_UMGPT_BASE_URL}.`)
      }
      const model = readEnv(env, 'UMGPT_MODEL') || DEFAULT_UMGPT_MODEL
      const response = await getClient(readEnv(env, 'UMGPT_API_KEY'), baseURL).responses.create({
        model,
        instructions: systemPrompt,
        input: userMessage,
        max_output_tokens: MAX_OUTPUT_TOKENS,
        text: { format: { type: 'json_schema', name: SCHEMA_NAME, schema, strict: true } },
      })
      if (hasRefusal(response) || response?.incomplete_details?.reason === 'content_filter') {
        throw new BeatGenerationError(422, 'refusal', 'U-M GPT declined this request. Try describing the beat differently, for example by genre, tempo or mood.')
      }
      if (response?.status === 'incomplete') {
        throw new BeatGenerationError(502, 'incomplete', 'The reply was cut off before the beat was complete. Try again.')
      }
      if (response?.status === 'failed') {
        throw new BeatGenerationError(502, 'api_error', 'U-M GPT Toolkit error (the response failed). Try again.')
      }
      return { text: responseText(response), model: response?.model || model }
    },
  }
}
