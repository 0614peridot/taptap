import { getBeatSounds, getTrackIds, isCoreTrackId, isTrackId, TRACK_IDS } from '../beat/beat.js'
import { getSound } from './soundLibrary.js'

/**
 * Single source of truth for resolving sounds to files and gains. Live playback
 * (audioEngine.js) and WAV export (beatExporter.js) both call getSlotSoundCandidates(),
 * so a slot always plays the same file at the same gain in both; components never name paths.
 *
 * Each slot plays the library sound assigned in `beat.sounds` (see soundLibrary.js).
 * If that file cannot load, the slot falls back to the procedural kit's sample for its
 * track. Kits live under public/sounds/kits/<kit>/<track>.wav and always provide the
 * four core track IDs; an extra track falls back to the core kit sample closest to its
 * sound's category (see getFallbackTrack).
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
 * four core tracks (peaks added linearly) is about 1.6; -6 dB keeps that below 0.82 (about -1.7 dBFS).
 *
 * With extra tracks (up to 8 rows) the same -6 dB is kept so adding a row never changes the
 * loudness of the others. Measured: the starter kit plus the four default extra-track sounds
 * (cowbell, low tom, high tom, conga) all hitting on one step peak at about -1.6 dBFS, below
 * 0 dBFS. Limit: stacking many loud low-end sounds on the same step (for example 6-8 kicks
 * or 808s) can exceed 0 dBFS. Export then hard-clamps samples at full scale (no wrap-around)
 * and live playback clips in the browser.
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

// Procedural kit sample used when an extra track's library sound cannot load.
const CATEGORY_FALLBACK_TRACK = Object.freeze({
  kick: 'kick', snare: 'snare', hat: 'hihat', clap: 'clap', perc: 'hihat', acid: 'clap', industrial: 'snare', melodic: 'clap',
})

/** The core track whose procedural sample backs up `track`: itself for core tracks, by sound category for extras. */
export function getFallbackTrack(track, soundId) {
  if (isCoreTrackId(track)) return track
  return CATEGORY_FALLBACK_TRACK[getSound(soundId).category] ?? 'clap'
}

/**
 * Ordered load candidates for one slot: the assigned library sound, then the procedural
 * fallback for the slot's track. Each candidate is { key, soundId, url, gainDb }.
 * Live playback and export both use this, so they resolve the same file and gain.
 */
export function getSlotSoundCandidates(track, soundId, baseUrl = import.meta.env?.BASE_URL ?? '/') {
  if (!isTrackId(track)) throw new TypeError('Unknown drum track.')
  const sound = getSound(soundId)
  const fallback = getFallbackTrack(track, sound.id)
  return [
    Object.freeze({ key: sound.id, soundId: sound.id, url: resolveSoundUrl(sound.id, baseUrl), gainDb: sound.gainDb }),
    Object.freeze({ key: fallbackKey(fallback), soundId: null, url: resolveKitUrls(FALLBACK_KIT_ID, baseUrl)[fallback], gainDb: TRACK_GAIN_DB[fallback] }),
  ]
}

/** Candidates for every slot of a beat (core and extra), keyed by track: { kick: [...], ..., 'extra-1': [...] }. */
export function resolveBeatSoundCandidates(beat, baseUrl = import.meta.env?.BASE_URL ?? '/') {
  const sounds = getBeatSounds(beat)
  return Object.fromEntries(getTrackIds(beat).map((track) => [track, getSlotSoundCandidates(track, sounds[track], baseUrl)]))
}
