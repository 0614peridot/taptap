import { isExtraTrackId, isValidBpm, MAX_BPM, MAX_EXTRA_TRACKS, MIN_BPM, normalizeBeat, STEPS_PER_BAR, TRACK_IDS } from './beat.js'
import { DEFAULT_TRACK_SOUNDS, isSoundId } from '../audio/soundLibrary.js'

/**
 * Boundary for beats produced outside the app (e.g. the Phase B Claude chat).
 *
 * Expected shape (a JSON string or an already-parsed object):
 *   {
 *     "name": "Acid Sunrise",
 *     "bpm": 126,
 *     "sounds": { "kick": "kick-house", "snare": "clap-big", "hihat": "hat-open", "clap": "acid-stab-c" },
 *     "tracks": { "kick": "X...X...X...X...", "snare": [false, ...], "hihat": [0, 1, ...], "clap": "XX.X..X.X.XX..X." },
 *     "extraTracks": [{ "sound": "perc-conga", "pattern": "..X...X...X..XX." }]
 *   }
 * Slots are the four core track IDs (all required in the result; missing ones get defaults).
 * `extraTracks` is optional: up to four extra rows of { sound, pattern }, which become
 * extra tracks `extra-1`...`extra-4` in that order (more than four is an error). Each row
 * (core or extra) may be a 16-character 'X'/'.' string, or 16 Booleans, or 16 zeros/ones.
 * Sound IDs must come from getSoundCatalogForPrompt() in src/audio/soundLibrary.js.
 * An already canonical beat (as the server returns it: `extraTracks` is a list of IDs whose
 * sounds and rows sit in `sounds` / `tracks`) is accepted too. The result always replaces
 * the extras of the current beat (a beat without `extraTracks` has none).
 *
 * Lenient where it is safe (a missing slot sound or row gets the default / an empty row,
 * a fractional BPM is rounded) and strict where guessing would be wrong (unknown sound
 * IDs, BPM outside the supported range, malformed rows, unknown slots).
 *
 * Returns { ok: true, beat, warnings } with a canonical beat ready for
 * sequencer.loadBeat(beat), or { ok: false, errors } with readable messages that can
 * be sent back to the model for a retry. Never throws.
 */
export function normalizeGeneratedBeat(input, { id = 'generated-beat' } = {}) {
  const errors = []
  const warnings = []
  let data = input
  if (typeof input === 'string') {
    try {
      data = JSON.parse(input)
    } catch {
      return { ok: false, errors: ['The beat is not valid JSON.'] }
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, errors: ['The beat must be a JSON object.'] }
  }

  const name = typeof data.name === 'string' && data.name.trim() ? data.name.trim().slice(0, 60) : 'Generated Beat'
  if (name === 'Generated Beat' && data.name !== undefined) warnings.push('Missing or invalid name; used "Generated Beat".')

  let bpm = data.bpm
  if (typeof bpm === 'number' && Number.isFinite(bpm) && !Number.isInteger(bpm)) {
    bpm = Math.round(bpm)
    warnings.push(`BPM rounded to ${bpm}.`)
  }
  if (!isValidBpm(bpm)) errors.push(`bpm must be an integer from ${MIN_BPM} to ${MAX_BPM}.`)

  // Canonical form: extraTracks lists extra-track IDs; convert them to { sound, pattern } rows.
  let rawExtras = data.extraTracks ?? []
  const canonicalExtras = Array.isArray(rawExtras) && rawExtras.length > 0 && rawExtras.every((entry) => typeof entry === 'string')
    ? rawExtras.filter(isExtraTrackId)
    : []
  if (canonicalExtras.length) {
    if (canonicalExtras.length !== rawExtras.length) errors.push('extraTracks IDs must look like "extra-1".')
    rawExtras = canonicalExtras.map((trackId) => ({ sound: data.sounds?.[trackId], pattern: data.tracks?.[trackId] }))
  }
  const isSlotKey = (key) => TRACK_IDS.includes(key) || canonicalExtras.includes(key)

  const sounds = {}
  const rawSounds = data.sounds ?? {}
  if (typeof rawSounds !== 'object' || Array.isArray(rawSounds)) errors.push('sounds must be an object keyed by slot.')
  else {
    for (const key of Object.keys(rawSounds)) {
      if (!isSlotKey(key)) errors.push(`Unknown slot "${key}" in sounds; use ${TRACK_IDS.join(', ')}.`)
    }
    for (const track of TRACK_IDS) {
      const soundId = rawSounds[track]
      if (soundId === undefined) {
        sounds[track] = DEFAULT_TRACK_SOUNDS[track]
        warnings.push(`No sound for ${track}; used ${DEFAULT_TRACK_SOUNDS[track]}.`)
      } else if (isSoundId(soundId)) sounds[track] = soundId
      else errors.push(`Unknown sound ID "${soundId}" for ${track}.`)
    }
  }

  const tracks = {}
  const rawTracks = data.tracks ?? {}
  if (typeof rawTracks !== 'object' || Array.isArray(rawTracks)) errors.push('tracks must be an object keyed by slot.')
  else {
    for (const key of Object.keys(rawTracks)) {
      if (!isSlotKey(key)) errors.push(`Unknown slot "${key}" in tracks; use ${TRACK_IDS.join(', ')}.`)
    }
    for (const track of TRACK_IDS) {
      const row = rawTracks[track]
      if (row === undefined) {
        tracks[track] = Array(STEPS_PER_BAR).fill(false)
        warnings.push(`No steps for ${track}; left it empty.`)
        continue
      }
      const steps = parseRow(row)
      if (steps) tracks[track] = steps
      else errors.push(`${track} must have exactly ${STEPS_PER_BAR} steps ('X'/'.' string, Booleans, or 0/1).`)
    }
  }

  const extraTracks = []
  if (!Array.isArray(rawExtras)) errors.push('extraTracks must be an array of { sound, pattern }.')
  else if (rawExtras.length > MAX_EXTRA_TRACKS) errors.push(`extraTracks can have at most ${MAX_EXTRA_TRACKS} rows (got ${rawExtras.length}).`)
  else {
    rawExtras.forEach((extra, index) => {
      const label = `extraTracks[${index}]`
      if (!extra || typeof extra !== 'object' || Array.isArray(extra)) {
        errors.push(`${label} must be an object with sound and pattern.`)
        return
      }
      const trackId = `extra-${index + 1}`
      if (!isSoundId(extra.sound)) errors.push(`Unknown sound ID "${extra.sound}" for ${label}.`)
      const steps = parseRow(extra.pattern ?? extra.steps)
      if (!steps) errors.push(`${label} must have exactly ${STEPS_PER_BAR} steps ('X'/'.' string, Booleans, or 0/1).`)
      if (isSoundId(extra.sound) && steps) {
        sounds[trackId] = extra.sound
        tracks[trackId] = steps
        extraTracks.push(trackId)
      }
    })
  }

  if (errors.length) return { ok: false, errors }
  try {
    const beat = normalizeBeat({ id, name, bpm, timeSignature: [4, 4], stepsPerBar: STEPS_PER_BAR, tracks, sounds, extraTracks })
    return { ok: true, beat, warnings }
  } catch (error) {
    return { ok: false, errors: [error instanceof Error ? error.message : 'Invalid beat.'] }
  }
}

function parseRow(row) {
  if (typeof row === 'string') {
    const compact = row.replace(/[\s|]/g, '')
    if (compact.length !== STEPS_PER_BAR || /[^Xx.\-]/.test(compact)) return null
    return Array.from(compact, (cell) => cell === 'X' || cell === 'x')
  }
  if (!Array.isArray(row) || row.length !== STEPS_PER_BAR) return null
  if (row.every((step) => typeof step === 'boolean')) return [...row]
  if (row.every((step) => step === 0 || step === 1)) return row.map((step) => step === 1)
  return null
}
