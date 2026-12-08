import { hasTrack } from './beat.js'
import { quantizeTaps } from '../quantization/timing.js'

/** A take is isolated until completion; Stop never mutates the existing beat. */
export function createRecordingController({ scheduler, sequencer, onState }) {
  let generation = 0
  let take = null
  let disposed = false

  function stop() {
    generation += 1
    take = null
    scheduler.stop()
    onState({ status: 'idle', beat: null })
  }

  async function record(track) {
    if (disposed || take) return
    if (!hasTrack(sequencer.getBeat(), track)) throw new TypeError('Unknown drum track.')
    sequencer.stop()
    const run = ++generation
    const bpm = sequencer.getBeat().bpm
    take = { track, bpm, timestamps: [], window: null }
    const valid = () => !disposed && run === generation && take !== null
    onState({ status: 'count-in', beat: null })
    await scheduler.start({
      bpm,
      onWindow(window) { if (valid()) take.window = window },
      onProgress(state) { if (valid()) onState(state) },
      onComplete() {
        if (!valid() || !take.window) return
        const completed = take
        take = null
        generation += 1
        sequencer.replaceTrack(completed.track, quantizeTaps(completed.timestamps, completed.window.barStartMs, bpm))
        onState({ status: 'ready', beat: null })
      },
      onError() { if (valid()) stop() },
    })
  }

  return Object.freeze({
    record,
    stop,
    isActive: () => take !== null,
    captureTap(tap) {
      if (!take?.window || tap.track !== take.track) return false
      const { barStartMs, barEndMs } = take.window
      if (tap.timestampMs < barStartMs || tap.timestampMs >= barEndMs) return false
      take.timestamps.push(tap.timestampMs)
      return true
    },
    dispose() { stop(); disposed = true; scheduler.dispose() },
  })
}
