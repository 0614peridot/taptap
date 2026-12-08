import { DEFAULT_TRACK_SOUNDS, isSoundId, SOUNDS } from '../audio/soundLibrary.js'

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
/**
 * The four core tracks. They are always present, keep these IDs, and are the slots that
 * hardware input (planned for Week 3) maps to. `TRACK_IDS` keeps its original meaning:
 * the core IDs only.
 */
export const TRACK_IDS = Object.freeze(TRACKS.map(({ id }) => id))
export const CORE_TRACK_IDS = TRACK_IDS

/**
 * Extra tracks: up to four user-added, browser-only rows on top of the core four
 * (8 rows in total). Each has a stable ID `extra-<n>`, a 16-step Boolean row in
 * `beat.tracks[id]` and a library sound in `beat.sounds[id]`. Their order is the order
 * of `beat.extraTracks` (the order they were added); beats saved without the field have
 * no extra tracks. Hardware keeps addressing the core tracks only.
 */
export const MAX_TRACKS = 8
export const MAX_EXTRA_TRACKS = MAX_TRACKS - TRACK_IDS.length
const EXTRA_TRACK_PATTERN = /^extra-[1-9]\d{0,5}$/

export function isCoreTrackId(value) {
  return TRACK_IDS.includes(value)
}

/** Syntactic check: an extra-track ID such as `extra-1`. Whether a beat has it is hasTrack(). */
export function isExtraTrackId(value) {
  return typeof value === 'string' && EXTRA_TRACK_PATTERN.test(value)
}

/**
 * True for a core track ID or a well-formed extra-track ID. Commands that act on a beat
 * also check that the beat has the track (hasTrack).
 */
export function isTrackId(value) {
  return isCoreTrackId(value) || isExtraTrackId(value)
}

/** Extra-track IDs of a beat in their deterministic order ([] for older beats). */
export function getExtraTrackIds(beat) {
  return Array.isArray(beat?.extraTracks) ? [...beat.extraTracks] : []
}

/** Every track of a beat in display and playback order: the core four, then the extras. */
export function getTrackIds(beat) {
  return [...TRACK_IDS, ...getExtraTrackIds(beat)]
}

export function hasTrack(beat, track) {
  return isCoreTrackId(track) || (isExtraTrackId(track) && getExtraTrackIds(beat).includes(track))
}

export function isValidBpm(value) {
  return Number.isInteger(value) && value >= MIN_BPM && value <= MAX_BPM
}

/** Default slot -> sound assignment (the starter kit). Keys are the canonical track IDs. */
export function createDefaultSounds() {
  return Object.fromEntries(TRACK_IDS.map((track) => [track, DEFAULT_TRACK_SOUNDS[track]]))
}

/** Used for an extra track whose sound is missing (normalizeBeat) and when every candidate is taken. */
export const DEFAULT_EXTRA_TRACK_SOUND = 'perc-cowbell'

// Default sounds for a new extra track, in order of preference: percussion first, then
// melodic layers, then the rest of the library.
const EXTRA_SOUND_PREFERENCE = Object.freeze([
  ...SOUNDS.filter(({ category }) => category === 'perc'),
  ...SOUNDS.filter(({ category }) => category === 'melodic'),
  ...SOUNDS.filter(({ category }) => category !== 'perc' && category !== 'melodic'),
].map(({ id }) => id))

/**
 * Sound assignment of a beat (every track, core and extra). Beats saved before `sounds`
 * existed get the default core sounds; an extra track without a sound gets DEFAULT_EXTRA_TRACK_SOUND.
 */
export function getBeatSounds(beat) {
  const sounds = { ...createDefaultSounds(), ...(beat?.sounds ?? {}) }
  for (const track of getExtraTrackIds(beat)) sounds[track] ??= DEFAULT_EXTRA_TRACK_SOUND
  return sounds
}

/** A sensible sound for a new extra track: the first percussion (then melodic) sound not already used. */
export function pickExtraTrackSound(beat) {
  const used = new Set(Object.values(getBeatSounds(beat)))
  return EXTRA_SOUND_PREFERENCE.find((id) => !used.has(id)) ?? DEFAULT_EXTRA_TRACK_SOUND
}

// `extraTracks` is optional for backward compatibility: up to four unique extra-track IDs.
function isValidExtraTracks(extraTracks) {
  if (extraTracks === undefined) return true
  if (!Array.isArray(extraTracks) || extraTracks.length > MAX_EXTRA_TRACKS) return false
  return extraTracks.every(isExtraTrackId) && new Set(extraTracks).size === extraTracks.length
}

// `sounds` is optional for backward compatibility; when present it must assign a
// library sound ID to exactly the beat's tracks (the four core slots plus any extras).
function isValidSounds(sounds, trackIds) {
  if (sounds === undefined) return true
  if (!sounds || typeof sounds !== 'object' || Array.isArray(sounds)) return false
  if (Object.keys(sounds).length !== trackIds.length) return false
  return trackIds.every((track) => Object.hasOwn(sounds, track) && isSoundId(sounds[track]))
}

export function createEmptySteps() {
  return Array(STEPS_PER_BAR).fill(false)
}

// Week 1's Boolean schema is canonical inside the app; API conversion is separate.
// `sounds` maps each slot (track ID) to a library sound; the slot identity never changes.
// New beats start with the four core tracks and no extra tracks.
export function createBeat({ id = 'local-draft', name = 'Untitled Beat', bpm = DEFAULT_BPM, sounds = {} } = {}) {
  const beat = {
    id,
    name,
    bpm,
    timeSignature: [4, 4],
    stepsPerBar: STEPS_PER_BAR,
    tracks: Object.fromEntries(TRACK_IDS.map((track) => [track, createEmptySteps()])),
    sounds: { ...createDefaultSounds(), ...sounds },
    extraTracks: [],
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
  if (!isValidExtraTracks(beat.extraTracks)) return false
  const trackIds = getTrackIds(beat)
  if (Object.keys(beat.tracks).length !== trackIds.length) return false
  if (!isValidSounds(beat.sounds, trackIds)) return false
  return trackIds.every((track) => {
    const steps = beat.tracks[track]
    return Object.hasOwn(beat.tracks, track) && Array.isArray(steps)
      && steps.length === STEPS_PER_BAR
      && Array.from(steps).every((step) => typeof step === 'boolean')
  })
}

export function assertValidBeat(beat) {
  if (!isValidBeat(beat)) {
    throw new TypeError('Expected a 4/4 beat at 60–180 BPM with the four core tracks (plus up to four extra tracks) of 16 Boolean steps and library sound IDs.')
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
  if (beat.sounds !== undefined && isValidExtraTracks(beat.extraTracks) && isValidSounds(beat.sounds, getTrackIds(beat))) {
    return assertValidBeat(beat)
  }
  return assertValidBeat({ ...beat, sounds: getBeatSounds(beat) })
}

function assertBeatTrack(beat, track) {
  if (!hasTrack(beat, track)) throw new TypeError('Unknown drum track.')
}

/** Assign a library sound to one slot. The slot (track ID) and its steps are unchanged. */
export function setBeatTrackSound(beat, track, soundId) {
  assertValidBeat(beat)
  assertBeatTrack(beat, track)
  if (!isSoundId(soundId)) throw new RangeError(`Unknown sound: ${soundId}`)
  return { ...beat, sounds: { ...getBeatSounds(beat), [track]: soundId } }
}

export function toggleBeatStep(beat, track, index) {
  assertValidBeat(beat)
  assertBeatTrack(beat, track)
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
  assertBeatTrack(beat, track)
  return assertValidBeat({ ...beat, tracks: { ...beat.tracks, [track]: [...steps] } })
}

/** The ID the next added extra track gets: one above the highest extra ID currently in the beat, so a removed ID is not handed out again while higher ones remain. */
export function nextExtraTrackId(beat) {
  const highest = Math.max(0, ...getExtraTrackIds(beat).map((id) => Number(id.slice('extra-'.length))))
  return `extra-${highest + 1}`
}

/**
 * Append an empty extra track with `soundId` (default: pickExtraTrackSound). Returns
 * { beat, trackId }. Throws a RangeError at MAX_TRACKS or for an unknown sound.
 */
export function addBeatTrack(beat, soundId) {
  assertValidBeat(beat)
  const extras = getExtraTrackIds(beat)
  if (extras.length >= MAX_EXTRA_TRACKS) throw new RangeError(`A beat can have at most ${MAX_TRACKS} tracks.`)
  const sound = soundId ?? pickExtraTrackSound(beat)
  if (!isSoundId(sound)) throw new RangeError(`Unknown sound: ${sound}`)
  const trackId = nextExtraTrackId(beat)
  const next = assertValidBeat({
    ...beat,
    tracks: { ...beat.tracks, [trackId]: createEmptySteps() },
    sounds: { ...getBeatSounds(beat), [trackId]: sound },
    extraTracks: [...extras, trackId],
  })
  return { beat: next, trackId }
}

/** Remove an extra track (its steps and sound). Core tracks cannot be removed. */
export function removeBeatTrack(beat, track) {
  assertValidBeat(beat)
  if (isCoreTrackId(track)) throw new TypeError('Core tracks cannot be removed.')
  assertBeatTrack(beat, track)
  const { [track]: _steps, ...tracks } = beat.tracks
  const { [track]: _sound, ...sounds } = getBeatSounds(beat)
  return assertValidBeat({ ...beat, tracks, sounds, extraTracks: getExtraTrackIds(beat).filter((id) => id !== track) })
}
