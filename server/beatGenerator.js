import { getSoundCatalogForPrompt, SOUND_CATALOG } from '../src/audio/soundLibrary.js'
import { normalizeGeneratedBeat } from '../src/beat/generatedBeat.js'
import { assertValidBeat, getTrackIds, MAX_BPM, MAX_EXTRA_TRACKS, MIN_BPM, STEPS_PER_BAR, TRACK_IDS } from '../src/beat/beat.js'
import { BeatGenerationError, readEnv } from './generationError.js'
import { createAnthropicProvider } from './providers/anthropic.js'
import { createUmgptProvider } from './providers/umgpt.js'

export { MODEL, mapAnthropicError } from './providers/anthropic.js'
export { DEFAULT_UMGPT_BASE_URL, DEFAULT_UMGPT_MODEL, mapUmgptError } from './providers/umgpt.js'

/**
 * Server-side beat generation core (Phase B). Runs only on the server (Vite dev/preview
 * middleware or the Vercel function), so API keys never reach the browser bundle and are
 * never logged.
 *
 * Flow: prompt -> provider (Anthropic Claude or U-M GPT Toolkit, structured JSON output)
 * -> clamp BPM -> normalizeGeneratedBeat -> assertValidBeat -> canonical beat JSON.
 * The prompt, schema, validation, limits and middleware here are shared by both providers;
 * provider-specific request and error code lives in ./providers/.
 */

export const MAX_PROMPT_LENGTH = 300
export const ROUTE = '/api/generate-beat'
const MAX_BODY_BYTES = 8 * 1024

const SOUND_IDS = SOUND_CATALOG.map(({ id }) => id)

/**
 * JSON schema for structured outputs, shared by both providers. It is also valid for
 * OpenAI strict mode: every object lists all properties as required and sets
 * additionalProperties: false, and no unsupported keywords are used. Numeric, string-length and array-length constraints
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

/** Explicit AI_PROVIDER values. Unset or empty means auto-pick. */
export const PROVIDER_IDS = Object.freeze(['anthropic', 'umgpt'])

export const MISSING_KEY_MESSAGE = 'The AI beat assistant is not set up. Add ANTHROPIC_API_KEY (Anthropic Claude) or UMGPT_API_KEY (U-M GPT Toolkit). Running locally: put the key in .env.local and restart the dev server. Hosted (e.g. Vercel): add it to the project\'s environment variables and redeploy.'

function hasVars(env, provider) {
  return provider.requiredVars.every((name) => readEnv(env, name))
}

/**
 * Picks the provider for one request. AI_PROVIDER=anthropic|umgpt forces one; otherwise
 * Anthropic if ANTHROPIC_API_KEY is set, else U-M GPT if its required vars are set, else
 * a clear missing_key 503. Never reveals values, only variable names.
 */
export function selectProvider(env, providers) {
  const requested = readEnv(env, 'AI_PROVIDER').toLowerCase()
  if (requested) {
    const provider = providers[requested]
    if (!provider) {
      throw new BeatGenerationError(503, 'bad_config', `AI_PROVIDER must be "anthropic" or "umgpt" (or left empty to auto-pick), not "${requested.slice(0, 40)}".`)
    }
    const missing = provider.requiredVars.filter((name) => !readEnv(env, name))
    if (missing.length) {
      throw new BeatGenerationError(503, 'missing_key', `AI_PROVIDER is set to ${requested}, but ${missing.join(' and ')} ${missing.length > 1 ? 'are' : 'is'} missing. Add ${missing.length > 1 ? 'them' : 'it'} to .env.local (local) or your host's environment variables (hosted), then restart or redeploy.`)
    }
    return provider
  }
  if (hasVars(env, providers.anthropic)) return providers.anthropic
  if (hasVars(env, providers.umgpt)) return providers.umgpt
  throw new BeatGenerationError(503, 'missing_key', MISSING_KEY_MESSAGE)
}

/**
 * Creates the generator. Env is read per request so a missing key gives a clear error
 * instead of crashing the server. `getEnv` returns the server-side env object (process.env
 * or Vite's loadEnv result). `getApiKey` is the older Anthropic-only form, kept for callers
 * and tests. `createClient` (Anthropic) and `createUmgptClient` are injectable for tests.
 */
export function createBeatGenerator({ getEnv, getApiKey, createClient, createUmgptClient, now = () => Date.now() }) {
  const readEnvObject = getEnv ?? (() => ({ ANTHROPIC_API_KEY: getApiKey?.() ?? '' }))
  const providers = {
    anthropic: createAnthropicProvider(createClient ? { createClient } : {}),
    umgpt: createUmgptProvider(createUmgptClient ? { createClient: createUmgptClient } : {}),
  }

  async function generate(prompt) {
    const started = now()
    let provider = null
    try {
      if (typeof prompt !== 'string' || !prompt.trim()) throw new BeatGenerationError(400, 'invalid_prompt', 'Describe the beat you want first.')
      if (prompt.length > MAX_PROMPT_LENGTH) throw new BeatGenerationError(400, 'invalid_prompt', `Keep the description under ${MAX_PROMPT_LENGTH} characters.`)

      const env = readEnvObject() ?? {}
      provider = selectProvider(env, providers)
      const { text, model } = await provider.complete({
        env, systemPrompt: SYSTEM_PROMPT, schema: buildBeatSchema(), userMessage: `Make a beat for: ${prompt.trim()}`,
      })

      let output
      try {
        output = JSON.parse(text)
      } catch {
        throw new BeatGenerationError(502, 'invalid_output', `${provider.label} returned an unreadable beat. Your current beat was not changed. Try again.`)
      }
      const result = validateModelOutput(output)
      if (!result.ok) {
        throw new BeatGenerationError(502, 'invalid_output', `${provider.label} returned an invalid beat (${result.errors.join(' ')}). Your current beat was not changed.`)
      }
      return {
        status: 200,
        body: {
          ok: true,
          beat: result.beat,
          explanation: typeof output.explanation === 'string' ? output.explanation.trim().slice(0, 400) : '',
          warnings: result.warnings,
          model,
          provider: provider.id,
          providerLabel: provider.label,
          latencyMs: now() - started,
        },
      }
    } catch (error) {
      const mapped = error instanceof BeatGenerationError
        ? error
        : provider ? provider.mapError(error) : new BeatGenerationError(500, 'internal', 'Something went wrong while generating the beat.')
      if (mapped.code === 'internal') console.error('[beat-generator] unexpected error:', error?.name ?? 'Error')
      else if (!['invalid_prompt', 'missing_key', 'bad_config'].includes(mapped.code)) console.warn(`[beat-generator] ${provider?.id ?? 'none'} ${mapped.code} (${mapped.status})`)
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
export function beatGeneratorPlugin({ getEnv, getApiKey }) {
  const middleware = createGenerateBeatMiddleware(createBeatGenerator({ getEnv, getApiKey }))
  return {
    name: 'tap-beat-generator',
    configureServer(server) { server.middlewares.use(ROUTE, middleware) },
    configurePreviewServer(server) { server.middlewares.use(ROUTE, middleware) },
  }
}
