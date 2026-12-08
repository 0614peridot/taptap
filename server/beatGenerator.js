import Anthropic from '@anthropic-ai/sdk'
import { getSoundCatalogForPrompt, SOUND_CATALOG } from '../src/audio/soundLibrary.js'
import { normalizeGeneratedBeat } from '../src/beat/generatedBeat.js'
import { assertValidBeat, getTrackIds, MAX_BPM, MAX_EXTRA_TRACKS, MIN_BPM, STEPS_PER_BAR, TRACK_IDS } from '../src/beat/beat.js'

/**
 * Server-side beat generation (Phase B). Runs only inside the Vite dev/preview server,
 * so ANTHROPIC_API_KEY never reaches the browser bundle. The key is never logged.
 *
 * Flow: prompt -> Claude (structured JSON output) -> clamp BPM -> normalizeGeneratedBeat
 * -> assertValidBeat -> canonical beat JSON for the client.
 */

export const MODEL = 'claude-opus-5-5'
export const MAX_PROMPT_LENGTH = 300
export const ROUTE = '/api/generate-beat'
const FALLBACK_BETA = 'server-side-fallback-2026-07-01'
const MAX_BODY_BYTES = 8 * 1024

const SOUND_IDS = SOUND_CATALOG.map(({ id }) => id)

/**
 * JSON schema for structured outputs. Numeric, string-length and array-length constraints
 * are not supported by structured outputs, so the BPM range, the 16-step row length and
 * the maximum of four extra tracks are stated in descriptions and enforced afterwards
 * (BPM clamping, extra rows beyond four dropped with a warning, normalizeGeneratedBeat).
 */
export function buildBeatSchema() {
  const slotObject = (valueSchema) => ({
    type: 'object',
    properties: Object.fromEntries(TRACK_IDS.map((track) => [track, valueSchema])),
    required: [...TRACK_IDS],
    additionalProperties: false,
  })
  const row = {
    type: 'string',
    description: `Exactly ${STEPS_PER_BAR} steps written as four groups of four separated by "|", X = hit, . = rest. Example: "X...|X...|X...|X..."`,
  }
  return {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'Short evocative beat name, 1-4 words.' },
      bpm: { type: 'integer', description: `Tempo as an integer from ${MIN_BPM} to ${MAX_BPM}.` },
      sounds: slotObject({ type: 'string', enum: SOUND_IDS }),
      pattern: slotObject(row),
      extraTracks: {
        type: 'array',
        description: `Optional extra rows on top of the four core slots: 0 to ${MAX_EXTRA_TRACKS} items (never more than ${MAX_EXTRA_TRACKS}). Use an empty array when the four core rows are enough.`,
        items: {
          type: 'object',
          properties: { sound: { type: 'string', enum: SOUND_IDS }, pattern: row },
          required: ['sound', 'pattern'],
          additionalProperties: false,
        },
      },
      explanation: { type: 'string', description: 'One or two short sentences on the groove and sound choices.' },
    },
    required: ['name', 'bpm', 'sounds', 'pattern', 'extraTracks', 'explanation'],
    additionalProperties: false,
  }
}

export const SYSTEM_PROMPT = `You design one-bar drum and groove patterns for TAP, a browser beat maker.

## The instrument
- The beat always has 4 core rows ("slots") named kick, snare, hihat and clap. By convention they hold a kick-like sound, a snare-like sound, a hat-like sound and a clap/accent sound, but ANY library sound may go in ANY slot (for example an acid stab or a piano chord in the clap slot, or a metal hit in the snare slot). The same sound may be used in more than one slot.
- Optionally add up to ${MAX_EXTRA_TRACKS} extra rows in "extraTracks" (each { sound, pattern }), for 8 rows at most. Use them when the genre benefits from more layers: a melodic or bass layer (chords, plucks, acid line, sub bass), a second percussion layer (congas, shaker, clave, cowbell, toms), or a few different pitched acid stabs for a richer line. Keep the core rows for the main kick, snare/backbeat, hats and accent. For simple or sparse requests, return an empty extraTracks array. Never return more than ${MAX_EXTRA_TRACKS} extra rows.
- One bar of 4/4 at sixteenth-note resolution: ${STEPS_PER_BAR} steps per row. Steps 1, 5, 9 and 13 are the four quarter-note beats; steps 3, 7, 11, 15 are the offbeat eighths ("and"s).
- The bar loops. Tempo range: ${MIN_BPM}-${MAX_BPM} BPM (half-time feels are fine for genres usually faster or slower than that range).
- Every sound is a fixed-pitch one-shot. All acid and melodic sounds are tuned to C minor, so any of them fit together.

## Sound library (use only these IDs)
${getSoundCatalogForPrompt()}

## Genre guidance (typical BPM and groove)
- Techno: 125-135. Four-on-the-floor kick (steps 1,5,9,13), offbeat open or closed hats (3,7,11,15), clap or snare on 5 and 13, sparse percussion.
- Industrial techno: 128-140. Distorted or rumble kick on every beat, metal hits/clanks or crushed snare as off-grid accents, noise bursts sparingly, relentless and mechanical.
- House / deep house: 118-126. Four-on-the-floor house kick, clap on 5 and 13, offbeat open hat, optional house chord stab or shaker 16ths.
- Acid house: 120-130. Four-on-the-floor kick, offbeat hats, and a syncopated 303 line using the acid stabs (mix notes across slots, e.g. acid-stab-c plus acid-squelch-c accents).
- Disco / nu-disco: 115-125. Four-on-the-floor, open hat offbeats, clap on 5 and 13.
- Hip-hop / boom bap: 85-95. Punchy kick on 1 and around 8-11 with swing-like syncopation, fat snare on 5 and 13, steady 8th hats.
- Lo-fi hip-hop: 70-90. Dusty kick and snare, laid-back sparse pattern, rimshot or finger snap, electric piano or piano chord hits.
- Trap: 130-150 written as half-time (snare/clap only on step 9), 808 kick with syncopated hits, dense tick-hat 16ths or rolls.
- Drum and bass / breakbeat: 160-180. Two-step: kick on 1 and 11, tight snare on 5 and 13, busy hats; breakbeat 120-140 with broken kicks.
- Reggaeton / dembow: 88-100. Kick on 1,5,9,13 and the snare/rim on 4, 7, 12, 15.
- Afro / Latin percussion: 100-120. Congas, clave and cowbell in interlocking syncopation.
- Synthwave / electro: 100-120. Straight kick and snare, gated feel, synth pluck or bell accents.

## How to answer
- Pick sounds whose descriptions fit the request's genre, mood and instruments. Honour explicit requests (a named instrument, BPM or mood) when the library allows; otherwise choose the closest match.
- Write musical, genre-appropriate patterns. Every row must have at least one hit, and the beat should groove when looped: not every step filled, not random.
- Each pattern row (core and extra) is exactly 16 characters of X or ., written as four groups of four separated by "|" (e.g. "X...|X...|X...|X..."). Every extra row must have at least one hit.
- Several loud low-end sounds (kicks, 808s, sub bass) hitting on the same step can clip; avoid stacking more than two of them on one step.
- If the request is vague or not about music, still return a tasteful beat that best fits it.
- name: 1-4 words. explanation: one or two short sentences, plain language.`

/** Turn "X...|X..." strings into the shape normalizeGeneratedBeat expects, clamp BPM. */
export function toGeneratedBeatInput(output) {
  const warnings = []
  let bpm = output?.bpm
  if (typeof bpm === 'number' && Number.isFinite(bpm)) {
    const clamped = Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)))
    if (clamped !== bpm) warnings.push(`BPM ${bpm} adjusted to ${clamped} (supported range ${MIN_BPM}-${MAX_BPM}).`)
    bpm = clamped
  }
  // Structured outputs cannot cap the array length, so extra rows beyond the maximum are dropped here.
  let extraTracks = output?.extraTracks ?? []
  if (Array.isArray(extraTracks) && extraTracks.length > MAX_EXTRA_TRACKS) {
    warnings.push(`Only the first ${MAX_EXTRA_TRACKS} of ${extraTracks.length} extra tracks were kept.`)
    extraTracks = extraTracks.slice(0, MAX_EXTRA_TRACKS)
  }
  return { input: { name: output?.name, bpm, sounds: output?.sounds, tracks: output?.pattern, extraTracks }, warnings }
}

/** Validate a model output object. Returns { ok, beat, warnings } or { ok: false, errors }. */
export function validateModelOutput(output) {
  if (!output || typeof output !== 'object' || Array.isArray(output)) return { ok: false, errors: ['The response is not a JSON object.'] }
  const { input, warnings } = toGeneratedBeatInput(output)
  const result = normalizeGeneratedBeat(input, { id: 'ai-beat' })
  if (!result.ok) return result
  try {
    assertValidBeat(result.beat)
  } catch (error) {
    return { ok: false, errors: [error.message] }
  }
  if (getTrackIds(result.beat).every((track) => !result.beat.tracks[track].some(Boolean))) {
    return { ok: false, errors: ['The generated pattern is empty.'] }
  }
  return { ok: true, beat: result.beat, warnings: [...warnings, ...result.warnings] }
}

class BeatGenerationError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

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

/**
 * Creates the generator. `getApiKey` is read per request so a missing key gives a clear
 * error instead of crashing the server. `createClient` is injectable for tests.
 */
export function createBeatGenerator({ getApiKey, createClient = (apiKey) => new Anthropic({ apiKey, timeout: 90_000 }), now = () => Date.now() }) {
  let client = null
  let clientKey = null

  function getClient() {
    const apiKey = getApiKey()
    if (!apiKey) {
      throw new BeatGenerationError(503, 'missing_key', 'The AI beat assistant is not set up: add ANTHROPIC_API_KEY to .env.local and restart the dev server.')
    }
    if (!client || clientKey !== apiKey) {
      client = createClient(apiKey)
      clientKey = apiKey
    }
    return client
  }

  async function generate(prompt) {
    const started = now()
    try {
      if (typeof prompt !== 'string' || !prompt.trim()) throw new BeatGenerationError(400, 'invalid_prompt', 'Describe the beat you want first.')
      if (prompt.length > MAX_PROMPT_LENGTH) throw new BeatGenerationError(400, 'invalid_prompt', `Keep the description under ${MAX_PROMPT_LENGTH} characters.`)

      const response = await getClient().beta.messages.create({
        model: MODEL,
        max_tokens: 4000,
        betas: [FALLBACK_BETA],
        fallbacks: 'default',
        system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
        output_config: { effort: 'low', format: { type: 'json_schema', schema: buildBeatSchema() } },
        messages: [{ role: 'user', content: `Make a beat for: ${prompt.trim()}` }],
      })

      if (response.stop_reason === 'refusal') {
        throw new BeatGenerationError(422, 'refusal', 'Claude declined this request. Try describing the beat differently, for example by genre, tempo or mood.')
      }
      if (response.stop_reason === 'max_tokens') {
        throw new BeatGenerationError(502, 'incomplete', 'The reply was cut off before the beat was complete. Try again.')
      }
      const text = response.content.filter((block) => block.type === 'text').map((block) => block.text).join('')
      let output
      try {
        output = JSON.parse(text)
      } catch {
        throw new BeatGenerationError(502, 'invalid_output', 'Claude returned an unreadable beat. Your current beat was not changed. Try again.')
      }
      const result = validateModelOutput(output)
      if (!result.ok) {
        throw new BeatGenerationError(502, 'invalid_output', `Claude returned an invalid beat (${result.errors.join(' ')}). Your current beat was not changed.`)
      }
      return {
        status: 200,
        body: {
          ok: true,
          beat: result.beat,
          explanation: typeof output.explanation === 'string' ? output.explanation.trim().slice(0, 400) : '',
          warnings: result.warnings,
          model: response.model,
          latencyMs: now() - started,
        },
      }
    } catch (error) {
      const mapped = mapAnthropicError(error)
      if (mapped.code === 'internal') console.error('[beat-generator] unexpected error:', error?.name ?? 'Error')
      else if (!['invalid_prompt', 'missing_key'].includes(mapped.code)) console.warn(`[beat-generator] ${mapped.code} (${mapped.status})`)
      return { status: mapped.status, body: { ok: false, code: mapped.code, error: mapped.message } }
    }
  }

  return { generate }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new BeatGenerationError(413, 'too_large', 'Request is too large.'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'))
      } catch {
        reject(new BeatGenerationError(400, 'invalid_json', 'Request body must be JSON.'))
      }
    })
    req.on('error', reject)
  })
}

function sendJson(res, status, body) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}

/** Connect-style middleware for POST /api/generate-beat. */
export function createGenerateBeatMiddleware(generator) {
  return async function generateBeatMiddleware(req, res) {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST')
      sendJson(res, 405, { ok: false, code: 'method', error: 'Use POST.' })
      return
    }
    let body
    try {
      body = await readJsonBody(req)
    } catch (error) {
      const mapped = error instanceof BeatGenerationError ? error : new BeatGenerationError(400, 'invalid_json', 'Request body must be JSON.')
      sendJson(res, mapped.status, { ok: false, code: mapped.code, error: mapped.message })
      return
    }
    const { status, body: payload } = await generator.generate(body?.prompt)
    sendJson(res, status, payload)
  }
}

/** Vite plugin: serves POST /api/generate-beat in both `vite` (dev) and `vite preview`. */
export function beatGeneratorPlugin({ getApiKey }) {
  const middleware = createGenerateBeatMiddleware(createBeatGenerator({ getApiKey }))
  return {
    name: 'tap-beat-generator',
    configureServer(server) { server.middlewares.use(ROUTE, middleware) },
    configurePreviewServer(server) { server.middlewares.use(ROUTE, middleware) },
  }
}
