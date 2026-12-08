import { getBeatSounds, TRACK_IDS } from '../beat/beat.js'
import { getSound } from './soundLibrary.js'

/**
 * Single source of truth for resolving sounds to files and gains. Live playback
 * (audioEngine.js) and WAV export (beatExporter.js) both call getSlotSoundCandidates(),
 * so a slot always plays the same file at the same gain in both; components never name paths.
 *
 * Each slot plays the library sound assigned in `beat.sounds` (see soundLibrary.js).
 * If that file cannot load, the slot falls back to the procedural kit's sample for its
 * track. Kits live under public/sounds/kits/<kit>/<track>.wav and always provide the
 * four canonical track IDs.
 */
export const KITS = Object.freeze({
  starter: Object.freeze({ id: 'starter', label: 'Starter kit', directory: 'sounds/kits/starter/' }),
  procedural: Object.freeze({ id: 'procedural', label: 'Procedural kit', directory: 'sounds/kits/procedural/' }),
})

/** The kit the default (`starter-*`) library sounds come from. */
export const ACTIVE_KIT_ID = 'starter'

/** Used automatically when the active kit fails to load. */
export const FALLBACK_KIT_ID = 'procedural'

/** Per-track mix gain in dB for the kits (used by the procedural fallback). Library sounds carry their own gain. */
export const TRACK_GAIN_DB = Object.freeze({ kick: -3, snare: -6, hihat: -12, clap: -9 })

/**
 * Master headroom in dB. Processed samples peak near -0.9 dBFS, so the worst-case sum of all
 * four tracks (peaks added linearly) is about 1.6; -6 dB keeps that below 0.82 (about -1.7 dBFS).
 */
export const MASTER_GAIN_DB = -6

export const dbToGain = (db) => 10 ** (db / 20)

function normalizeBase(baseUrl) {
  return baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
}

/** Build track -> URL for a kit, honoring Vite's `base` setting. */
export function resolveKitUrls(kitId, baseUrl = import.meta.env?.BASE_URL ?? '/') {
  const kit = KITS[kitId]
  if (!kit) throw new RangeError(`Unknown drum kit: ${kitId}`)
  const root = `${normalizeBase(baseUrl)}${kit.directory}`
  return Object.freeze(Object.fromEntries(TRACK_IDS.map((track) => [track, `${root}${track}.wav`])))
}

/** Kit IDs to try in order: the active kit, then the fallback (deduplicated). */
export function getKitLoadOrder(activeKitId = ACTIVE_KIT_ID, fallbackKitId = FALLBACK_KIT_ID) {
  return activeKitId === fallbackKitId ? [activeKitId] : [activeKitId, fallbackKitId]
}

export function getTrackGain(track) {
  return dbToGain(TRACK_GAIN_DB[track])
}

export const SAMPLE_URLS = resolveKitUrls(ACTIVE_KIT_ID)

/** URL of a library sound, honoring Vite's `base` setting. */
export function resolveSoundUrl(soundId, baseUrl = import.meta.env?.BASE_URL ?? '/') {
  return `${normalizeBase(baseUrl)}${getSound(soundId).file}`
}

/** Key used to cache a slot's fallback voice (never a library sound ID). */
export const fallbackKey = (track) => `fallback:${track}`

/**
 * Ordered load candidates for one slot: the assigned library sound, then the procedural
 * fallback for the slot's track. Each candidate is { key, soundId, url, gainDb }.
 * Live playback and export both use this, so they resolve the same file and gain.
 */
export function getSlotSoundCandidates(track, soundId, baseUrl = import.meta.env?.BASE_URL ?? '/') {
  if (!TRACK_IDS.includes(track)) throw new TypeError('Unknown drum track.')
  const sound = getSound(soundId)
  return [
    Object.freeze({ key: sound.id, soundId: sound.id, url: resolveSoundUrl(sound.id, baseUrl), gainDb: sound.gainDb }),
    Object.freeze({ key: fallbackKey(track), soundId: null, url: resolveKitUrls(FALLBACK_KIT_ID, baseUrl)[track], gainDb: TRACK_GAIN_DB[track] }),
  ]
}

/** Candidates for every slot of a beat, keyed by track: { kick: [...], snare: [...], ... }. */
export function resolveBeatSoundCandidates(beat, baseUrl = import.meta.env?.BASE_URL ?? '/') {
  const sounds = getBeatSounds(beat)
  return Object.fromEntries(TRACK_IDS.map((track) => [track, getSlotSoundCandidates(track, sounds[track], baseUrl)]))
}
