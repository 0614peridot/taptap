import { createEmptySteps, normalizeBeat, replaceBeatTrack, setBeatBpm, setBeatTrackSound, toggleBeatStep } from './beat.js'
import { createPresetBeat } from './presets.js'

/**
 * Browser controls and future hardware controls share these beat commands.
 * Editing commands are ignored while a recording take is active (isEditingLocked).
 * Beats without `sounds` (older saves) are normalized to the default sounds.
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
    play: () => { if (!isEditingLocked()) return scheduler.play() },
    // Solo preview of one track's row (toggle). Locked while recording, like other edits.
    previewTrackPattern: (track) => { if (!isEditingLocked()) return scheduler.previewTrackPattern(track) },
    stop() { onStop(); scheduler.stop() },
    dispose: () => scheduler.dispose(),
  })
}
