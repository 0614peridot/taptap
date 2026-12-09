import { normalizeGeneratedBeat } from '../beat/generatedBeat.js'
import { assertValidBeat } from '../beat/beat.js'

export const GENERATE_BEAT_ENDPOINT = '/api/generate-beat'

/**
 * POSTs { prompt } to the local server route and re-validates the returned beat.
 * Resolves to { ok: true, beat, explanation, warnings, latencyMs, providerLabel } or { ok: false, error }.
 * Never throws. The API key lives only on the server.
 */
export async function requestGeneratedBeat(prompt, { fetchImpl = globalThis.fetch, signal } = {}) {
  let response
  try {
    response = await fetchImpl(GENERATE_BEAT_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt }),
      signal,
    })
  } catch {
    return { ok: false, error: 'Could not reach the beat assistant. It needs `npm run dev` or `npm run preview`.' }
  }
  let payload
  try {
    payload = await response.json()
  } catch {
    return { ok: false, error: response.status === 404
      ? 'The beat assistant is only available with `npm run dev` or `npm run preview`.'
      : `The beat assistant returned an unexpected response (${response.status}).` }
  }
  if (!response.ok || !payload?.ok) {
    return { ok: false, error: typeof payload?.error === 'string' ? payload.error : `Beat generation failed (${response.status}).` }
  }
  const result = normalizeGeneratedBeat(payload.beat, { id: 'ai-beat' })
  if (!result.ok) return { ok: false, error: `The generated beat was invalid (${result.errors.join(' ')}). Your beat was not changed.` }
  try {
    assertValidBeat(result.beat)
  } catch (error) {
    return { ok: false, error: `The generated beat was invalid (${error.message}). Your beat was not changed.` }
  }
  return {
    ok: true,
    beat: result.beat,
    explanation: typeof payload.explanation === 'string' ? payload.explanation : '',
    warnings: [...(payload.warnings ?? []), ...result.warnings],
    latencyMs: payload.latencyMs ?? null,
    // Display-only name of the server's AI provider, e.g. "Claude" or "U-M GPT".
    providerLabel: typeof payload.providerLabel === 'string' ? payload.providerLabel.slice(0, 40) : '',
  }
}

/**
 * Prompt -> beat flow on top of the shared sequencer command boundary. Beats load only
 * through sequencer.loadBeat, so the recording lock applies exactly as for presets.
 * Like loadPreset, loading does not stop playback.
 */
export function createBeatPromptController({ sequencer, isRecording, request = requestGeneratedBeat }) {
  let inFlight = false
  const recordingError = { ok: false, error: 'Finish or stop recording before generating a beat.' }

  function loadBeat(beat) {
    if (isRecording()) return recordingError
    sequencer.loadBeat(beat)
    // loadBeat ignores the command when editing is locked; a valid beat is stored as is.
    return sequencer.getBeat() === beat
      ? { ok: true }
      : { ok: false, error: 'The beat could not be loaded.' }
  }

  async function generate(prompt) {
    if (isRecording()) return recordingError
    if (inFlight) return { ok: false, error: 'A beat is already being generated.' }
    if (typeof prompt !== 'string' || !prompt.trim()) return { ok: false, error: 'Describe the beat you want first.' }
    inFlight = true
    try {
      const result = await request(prompt.trim())
      if (!result.ok) return result
      const loaded = loadBeat(result.beat)
      if (!loaded.ok) return { ok: false, error: loaded.error }
      return result
    } finally {
      inFlight = false
    }
  }

  return Object.freeze({ generate, loadBeat, isBusy: () => inFlight })
}
