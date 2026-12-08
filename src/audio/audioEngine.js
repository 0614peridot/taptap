import * as Tone from 'tone'
import { createDefaultSounds, isCoreTrackId, isTrackId } from '../beat/beat.js'
import { getSlotSoundCandidates, MASTER_GAIN_DB } from './samples.js'
import { isSoundId } from './soundLibrary.js'
import { diag } from './diagnostics.js'

/** Shown when the browser keeps the audio context suspended after a user gesture. */
export const AUDIO_BLOCKED_MESSAGE =
  'Sound is blocked by the browser. Click again. In Safari, open Safari > Settings for This Website and set Auto-Play to Allow All Auto-Play.'

export class AudioBlockedError extends Error {
  constructor() {
    super(AUDIO_BLOCKED_MESSAGE)
    this.name = 'AudioBlockedError'
  }
}

export const isAudioBlockedError = (error) => error instanceof AudioBlockedError

// Safari can leave resume() pending (for example while the context is "interrupted").
// Never wait forever: check the state after a short grace period and report it.
function settleWithin(promise, ms) {
  let timer
  return Promise.race([
    Promise.resolve(promise).finally(() => clearTimeout(timer)),
    new Promise((resolve) => { timer = setTimeout(resolve, ms) }),
  ])
}

/**
 * Lazy audio boundary: creating the engine never starts audio or loads samples.
 *
 * Each canonical slot (track) plays the library sound assigned to it (setTrackSounds).
 * Sounds load on demand: initialize() preloads the assigned ones; assigning a new sound
 * after initialization loads it in the background. Until the new sound is loaded, the
 * slot keeps playing its previous sound, so switching during playback never leaves a
 * gap or adds a hit. A sound that fails to load falls back to the procedural kit sample
 * for that slot.
 *
 * Decoded buffers are shared per sound; each slot gets its own Tone.Player per sound, so
 * two slots using the same sound on the same step are two independent voices (as in export).
 * All voices feed a shared master volume.
 *
 * Slots are the four core tracks plus any extra tracks (`extra-<n>`) assigned through
 * setTrackSounds. retainTracks(trackIds) forgets extra tracks that were removed from the beat.
 * An extra track added after initialization loads in the background; until it is loaded,
 * scheduled hits on it are skipped (never thrown), and isReady(track) is false so a tap waits.
 */
export function createAudioEngine({ tone = Tone, resumeTimeoutMs = 1500 } = {}) {
  let master
  let started = false
  let disposed = false
  const buffers = new Map() // sound key -> { buffer, gainDb }
  const loads = new Map() // sound key -> pending load promise
  const desired = createDefaultSounds() // track -> assigned sound ID
  const resolved = {} // track -> { soundId, key }: the assignment the slot's active voice was chosen for
  const voices = new Map() // `${track}|${key}` -> Tone.Player (kept so ringing hits never cut off)
  const lastPreviewTimes = new Map()

  // Call directly from a user gesture, including when a suspended context resumes.
  // Safari only honours resume() inside the gesture, so it runs before the first await.
  async function initialize() {
    if (disposed) throw new Error('Audio engine has been disposed.')
    diag('initialize: context state before resume', tone.getContext().state)
    const resumed = tone.start()
    // An already-running context resolves at once; only a pending resume needs the timeout.
    if (tone.getContext().state === 'running') await resumed
    else await settleWithin(resumed, resumeTimeoutMs)
    if (disposed) throw new Error('Audio engine has been disposed.')
    const state = tone.getContext().state
    diag('initialize: context state after resume', state)
    if (state !== 'running') throw new AudioBlockedError()
    // Per-voice gain feeds a shared master volume that leaves headroom for stacked hits.
    master ??= new tone.Volume(MASTER_GAIN_DB).toDestination()
    started = true
    // Resolves once every slot plays its currently assigned sound (or that slot's fallback).
    await Promise.all(Object.keys(desired).map((track) => ensureSlot(track)))
    if (disposed) throw new Error('Audio engine has been disposed.')
  }

  function loadBuffer({ key, url, gainDb }) {
    if (buffers.has(key)) return Promise.resolve()
    if (!loads.has(key)) {
      const pending = new Promise((resolve, reject) => {
        const buffer = new tone.ToneAudioBuffer(url, () => resolve(buffer), (error) => {
          buffer.dispose?.()
          reject(error ?? new Error(`Could not load ${url}`))
        })
      }).then((buffer) => {
        if (disposed) buffer.dispose?.()
        else buffers.set(key, { buffer, gainDb })
      }).finally(() => loads.delete(key))
      loads.set(key, pending)
    }
    return loads.get(key)
  }

  function voiceFor(track, key) {
    const id = `${track}|${key}`
    if (!voices.has(id)) {
      const { buffer, gainDb } = buffers.get(key)
      const player = new tone.Player(buffer).connect(master)
      player.volume.value = gainDb
      voices.set(id, player)
    }
    return voices.get(id)
  }

  function activate(track, soundId, key) {
    voiceFor(track, key)
    resolved[track] = { soundId, key }
    if (key !== soundId) diag('slot fell back to procedural sample', { track, soundId })
  }

  // Load the slot's assigned sound (or its fallback) and switch the slot to it, unless the
  // assignment changed meanwhile. Rejects only when the fallback also fails.
  async function ensureSlot(track) {
    const soundId = desired[track]
    if (resolved[track]?.soundId === soundId) return
    let lastError
    for (const candidate of getSlotSoundCandidates(track, soundId)) {
      try {
        await loadBuffer(candidate)
        if (!disposed && desired[track] === soundId) activate(track, soundId, candidate.key)
        return
      } catch (error) {
        lastError = error
      }
    }
    throw lastError
  }

  /**
   * Assign sounds to slots ({ track: soundId }, partial allowed). Before initialization
   * this only records the choice; afterwards it loads new sounds in the background.
   * A failed background load is reported by the next initialize() (isReady stays false).
   */
  function setTrackSounds(sounds) {
    if (disposed) return
    for (const [track, soundId] of Object.entries(sounds ?? {})) {
      if (!isTrackId(track)) throw new TypeError('Unknown drum track.')
      if (!isSoundId(soundId)) throw new RangeError(`Unknown sound: ${soundId}`)
      if (desired[track] === soundId) continue
      desired[track] = soundId
      if (!started) continue
      if (buffers.has(soundId)) activate(track, soundId, soundId)
      else void ensureSlot(track).catch((error) => diag('background sound load failed', { track, soundId, error: String(error) }))
    }
  }

  /**
   * Forget extra tracks that are no longer in the beat (core tracks always stay). Their
   * voices are kept until dispose, so a hit that is still ringing is never cut off.
   */
  function retainTracks(trackIds) {
    const keep = new Set(trackIds)
    for (const track of Object.keys(desired)) {
      if (isCoreTrackId(track) || keep.has(track)) continue
      delete desired[track]
      delete resolved[track]
    }
  }

  // Audio scheduling uses Tone's clock in seconds; input timestamps use milliseconds.
  // Plays the slot's active voice: the assigned sound, or the previous one while it loads.
  // An extra track whose first sound is still loading after initialization is skipped.
  function trigger(track, audioTimeSeconds) {
    if (!isTrackId(track)) throw new TypeError('Unknown drum track.')
    const key = resolved[track]?.key
    if (started && !disposed && key === undefined && !isCoreTrackId(track) && desired[track] !== undefined) {
      diag('extra track still loading; hit skipped', { track })
      return
    }
    if (disposed || key === undefined) throw new Error('Initialize audio before triggering a sample.')
    const id = `${track}|${key}`
    const voice = voices.get(id)
    let time = audioTimeSeconds
    if (time === undefined) {
      // Several taps may finish loading within one audio-clock tick. Tone requires
      // strictly increasing starts on a voice, so separate those by one sample.
      const sampleDuration = 1 / tone.getContext().sampleRate
      time = Math.max(tone.immediate(), (lastPreviewTimes.get(id) ?? -Infinity) + sampleDuration)
      lastPreviewTimes.set(id, time)
      diag('trigger (immediate)', { track, sound: key, time, now: tone.immediate(), state: tone.getContext().state })
    }
    voice.start(time)
  }

  // Synchronous unlock for a gesture that does not play a sound itself (e.g. the click after a press).
  function unlock() {
    if (disposed || tone.getContext().state === 'running') return
    diag('unlock: resume requested from gesture', tone.getContext().state)
    void Promise.resolve(tone.start()).catch(() => {})
  }

  // True when a one-shot can start synchronously: no resume round trip or loading is needed.
  // With a track, that slot's assigned sound (or its fallback) must be loaded; a slot still
  // playing its previous sound while the new one loads is not ready, so a tap waits for the
  // new sound instead of silently playing the old one. Without a track, every slot must be ready.
  function isReady(track) {
    if (disposed || tone.getContext().state !== 'running') return false
    const slotReady = (id) => desired[id] !== undefined && resolved[id] !== undefined && resolved[id].soundId === desired[id]
    return track === undefined ? Object.keys(desired).every(slotReady) : isTrackId(track) && slotReady(track)
  }

  function dispose() {
    disposed = true
    for (const voice of voices.values()) voice.dispose()
    voices.clear()
    for (const { buffer } of buffers.values()) buffer.dispose?.()
    buffers.clear()
    master?.dispose()
  }

  // Cancel both sounding voices and starts already queued by Tone's lookahead.
  function stopAll() {
    const time = tone.immediate()
    for (const voice of voices.values()) voice.stop(time)
    lastPreviewTimes.clear()
  }

  return Object.freeze({
    initialize,
    isReady,
    unlock,
    trigger,
    stopAll,
    dispose,
    setTrackSounds,
    retainTracks,
    /** track -> key of the sound each slot plays now (a sound ID, or `fallback:<track>`). */
    getActiveSounds: () => Object.fromEntries(Object.entries(resolved).map(([track, { key }]) => [track, key])),
  })
}
