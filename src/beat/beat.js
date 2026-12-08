import { DEFAULT_TRACK_SOUNDS, isSoundId } from '../audio/soundLibrary.js'

export const STEPS_PER_BAR = 16
export const DEFAULT_BPM = 120
export const MIN_BPM = 60
export const MAX_BPM = 180
export const TRACKS = Object.freeze([
  Object.freeze({ id: 'kick', label: 'Kick' }),
  Object.freeze({ id: 'snare', label: 'Snare' }),
  Object.freeze({ id: 'hihat', label: 'Hi-hat' }),
  Object.freeze({ id: 'clap', label: 'Clap' }),
])
export const TRACK_IDS = Object.freeze(TRACKS.map(({ id }) => id))

export function isTrackId(value) {
  return TRACK_IDS.includes(value)
}

export function isValidBpm(value) {
  return Number.isInteger(value) && value >= MIN_BPM && value <= MAX_BPM
}

/** Default slot -> sound assignment (the starter kit). Keys are the canonical track IDs. */
export function createDefaultSounds() {
  return Object.fromEntries(TRACK_IDS.map((track) => [track, DEFAULT_TRACK_SOUNDS[track]]))
}

/** Sound assignment of a beat; beats saved before `sounds` existed get the defaults. */
export function getBeatSounds(beat) {
  return { ...createDefaultSounds(), ...(beat?.sounds ?? {}) }
}

// `sounds` is optional for backward compatibility; when present it must assign a
// library sound ID to exactly the four canonical slots.
function isValidSounds(sounds) {
  if (sounds === undefined) return true
  if (!sounds || typeof sounds !== 'object' || Array.isArray(sounds)) return false
  if (Object.keys(sounds).length !== TRACK_IDS.length) return false
  return TRACK_IDS.every((track) => Object.hasOwn(sounds, track) && isSoundId(sounds[track]))
}

export function createEmptySteps() {
  return Array(STEPS_PER_BAR).fill(false)
}

// Week 1's Boolean schema is canonical inside the app; API conversion is separate.
// `sounds` maps each canonical slot (track ID) to a library sound; the slot identity never changes.
export function createBeat({ id = 'local-draft', name = 'Untitled Beat', bpm = DEFAULT_BPM, sounds = {} } = {}) {
  const beat = {
    id,
    name,
    bpm,
    timeSignature: [4, 4],
    stepsPerBar: STEPS_PER_BAR,
    tracks: Object.fromEntries(TRACK_IDS.map((track) => [track, createEmptySteps()])),
    sounds: { ...createDefaultSounds(), ...sounds },
  }
  assertValidBeat(beat)
  return beat
}

export function isValidBeat(beat) {
  if (!beat || typeof beat !== 'object' || Array.isArray(beat)) return false
  if (typeof beat.id !== 'string' || !beat.id.trim()) return false
  if (typeof beat.name !== 'string' || !beat.name.trim()) return false
  if (!isValidBpm(beat.bpm) || beat.stepsPerBar !== STEPS_PER_BAR) return false
  if (!Array.isArray(beat.timeSignature) || beat.timeSignature.length !== 2
    || beat.timeSignature[0] !== 4 || beat.timeSignature[1] !== 4) return false
  if (!beat.tracks || typeof beat.tracks !== 'object' || Array.isArray(beat.tracks)) return false
  if (Object.keys(beat.tracks).length !== TRACK_IDS.length) return false
  if (!isValidSounds(beat.sounds)) return false
  return TRACK_IDS.every((track) => {
    const steps = beat.tracks[track]
    return Object.hasOwn(beat.tracks, track) && Array.isArray(steps)
      && steps.length === STEPS_PER_BAR
      && Array.from(steps).every((step) => typeof step === 'boolean')
  })
}

export function assertValidBeat(beat) {
  if (!isValidBeat(beat)) {
    throw new TypeError('Expected a 4/4 beat at 60–180 BPM with four tracks of 16 Boolean steps and library sound IDs.')
  }
  return beat
}

/**
 * Returns a validated beat with a complete `sounds` assignment. A beat that already has
 * one is returned as is; older beats without `sounds` (or with some slots missing) get a
 * shallow copy with the default sound for those slots. Unknown sound IDs or
 * non-canonical data still throw.
 */
export function normalizeBeat(beat) {
  if (!beat || typeof beat !== 'object' || Array.isArray(beat)) return assertValidBeat(beat)
  if (beat.sounds !== undefined && isValidSounds(beat.sounds)) return assertValidBeat(beat)
  return assertValidBeat({ ...beat, sounds: getBeatSounds(beat) })
}

/** Assign a library sound to one slot. The slot (track ID) and its steps are unchanged. */
export function setBeatTrackSound(beat, track, soundId) {
  assertValidBeat(beat)
  if (!isTrackId(track)) throw new TypeError('Unknown drum track.')
  if (!isSoundId(soundId)) throw new RangeError(`Unknown sound: ${soundId}`)
  return { ...beat, sounds: { ...getBeatSounds(beat), [track]: soundId } }
}

export function toggleBeatStep(beat, track, index) {
  assertValidBeat(beat)
  if (!isTrackId(track)) throw new TypeError('Unknown drum track.')
  if (!Number.isInteger(index) || index < 0 || index >= STEPS_PER_BAR) {
    throw new RangeError('Step must be an integer from 0 to 15.')
  }
  return {
    ...beat,
    tracks: {
      ...beat.tracks,
      [track]: beat.tracks[track].map((active, step) => step === index ? !active : active),
    },
  }
}

export function setBeatBpm(beat, bpm) {
  assertValidBeat(beat)
  if (!isValidBpm(bpm)) throw new RangeError('BPM must be an integer from 60 to 180.')
  return { ...beat, bpm }
}

export function replaceBeatTrack(beat, track, steps) {
  assertValidBeat(beat)
  if (!isTrackId(track)) throw new TypeError('Unknown drum track.')
  return assertValidBeat({ ...beat, tracks: { ...beat.tracks, [track]: [...steps] } })
}
