import {
  addBeatTrack, createEmptySteps, getExtraTrackIds, hasTrack, isCoreTrackId, MAX_EXTRA_TRACKS, normalizeBeat,
  removeBeatTrack, replaceBeatTrack, setBeatBpm, setBeatTrackSound, toggleBeatStep,
} from './beat.js'
import { createPresetBeat } from './presets.js'

/**
 * Browser controls and future hardware controls share these beat commands.
 * Editing commands are ignored while a recording take is active (isEditingLocked).
 * Beats without `sounds` (older saves) are normalized to the default sounds.
 *
 * Track commands accept the four core track IDs and the beat's extra-track IDs
 * (`extra-<n>`, browser-only for now). Hardware adapters address the core tracks only.
 */
export function createSequencerController({ initialBeat, scheduler, onBeatChange, isEditingLocked = () => false, onStop = () => {} }) {
  let beat = normalizeBeat(initialBeat)
  scheduler.setBeat(beat)

  function update(nextBeat) {
    beat = nextBeat
    scheduler.setBeat(beat)
    onBeatChange(beat)
  }

  return Object.freeze({
    getBeat: () => beat,
    toggleStep: (track, index) => { if (!isEditingLocked()) update(toggleBeatStep(beat, track, index)) },
    setBpm: (bpm) => { if (!isEditingLocked()) update(setBeatBpm(beat, bpm)) },
    clearTrack: (track) => { if (!isEditingLocked()) update(replaceBeatTrack(beat, track, createEmptySteps())) },
    replaceTrack: (track, steps) => update(replaceBeatTrack(beat, track, steps)),
    // Replaces the whole beat (BPM, sounds and steps) through the same validated path as other edits.
    loadBeat: (nextBeat) => { if (!isEditingLocked()) update(normalizeBeat(nextBeat)) },
    // Loads a preset by ID (see presets.js). Unknown IDs throw a RangeError.
    loadPreset: (presetId) => { if (!isEditingLocked()) update(createPresetBeat(presetId)) },
    // Assigns a library sound to one slot; works while stopped or playing (the engine swaps it in once loaded).
    setTrackSound: (track, soundId) => { if (!isEditingLocked()) update(setBeatTrackSound(beat, track, soundId)) },
    /**
     * Adds an empty extra track (default sound: an unused percussion sound) and returns its
     * ID, or null while recording or when the beat already has the maximum of 8 tracks.
     * An unknown sound ID throws a RangeError.
     */
    addTrack(soundId) {
      if (isEditingLocked() || getExtraTrackIds(beat).length >= MAX_EXTRA_TRACKS) return null
      const { beat: next, trackId } = addBeatTrack(beat, soundId)
      update(next)
      return trackId
    },
    /** Removes an extra track; returns true when removed. Core tracks are never removed (false). */
    removeTrack(track) {
      if (isEditingLocked() || isCoreTrackId(track) || !hasTrack(beat, track)) return false
      update(removeBeatTrack(beat, track))
      return true
    },
    play: () => { if (!isEditingLocked()) return scheduler.play() },
    // Solo preview of one track's row (toggle). Locked while recording, like other edits.
    previewTrackPattern: (track) => { if (!isEditingLocked()) return scheduler.previewTrackPattern(track) },
    stop() { onStop(); scheduler.stop() },
    dispose: () => scheduler.dispose(),
  })
}
