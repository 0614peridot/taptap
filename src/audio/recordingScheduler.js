import * as Tone from 'tone'
import { getBarDurationMs } from '../quantization/timing.js'
import { isAudioBlockedError } from './audioEngine.js'

/** Audio-clock scheduling only. React rendering never defines the capture window. */
export function createRecordingScheduler({ audio, onAudioState, tone = Tone, now = () => performance.now() }) {
  let generation = 0
  let timer
  let metronome
  let disposed = false

  function stop() {
    generation += 1
    if (timer !== undefined) tone.getContext().clearTimeout(timer)
    timer = undefined
    // Disposing cancels the count-in tones already queued on the audio clock.
    metronome?.dispose()
    metronome = undefined
  }

  async function start({ bpm, onWindow, onProgress, onComplete, onError }) {
    if (disposed) return
    stop()
    const run = generation
    const valid = () => !disposed && run === generation
    onAudioState({ status: 'starting', error: '' })
    try {
      await audio.initialize()
      if (!valid()) return
      onAudioState({ status: 'ready', error: '' })
      const barSeconds = getBarDurationMs(bpm) / 1000
      const beatSeconds = barSeconds / 4
      // Sample both clocks together, then use an explicit future audio start.
      const performanceAnchor = now()
      const audioAnchor = tone.immediate()
      const countStart = tone.now()
      const barStart = countStart + barSeconds
      const barEnd = barStart + barSeconds
      const barStartMs = performanceAnchor + (barStart - audioAnchor) * 1000
      onWindow({
        barStartMs,
        barEndMs: barStartMs + getBarDurationMs(bpm),
      })
      metronome = new tone.Synth({
        oscillator: { type: 'sine' },
        envelope: { attack: 0.001, decay: 0.035, sustain: 0, release: 0.01 },
        volume: -12,
      }).toDestination()
      for (let beat = 0; beat < 4; beat += 1) {
        metronome.triggerAttackRelease(beat === 0 ? 'C6' : 'G5', 0.04, countStart + beat * beatSeconds)
      }
      function sync() {
        if (!valid()) return
        const current = tone.immediate()
        if (current >= barEnd) {
          stop()
          onComplete()
          return
        }
        const elapsedBeats = (current - countStart) / beatSeconds
        if (current >= barStart) onProgress({ status: 'recording', beat: Math.min(4, Math.floor(elapsedBeats - 4) + 1) })
        else onProgress({ status: 'count-in', beat: current < countStart ? null : 4 - Math.floor(elapsedBeats) })
        const nextBeat = Math.max(0, Math.floor(elapsedBeats) + 1)
        const nextBoundary = Math.min(barEnd, countStart + nextBeat * beatSeconds)
        // Tone context callbacks may run ahead by lookAhead. Always re-check the
        // immediate audio clock; delayed callbacks jump to the current phase.
        const context = tone.getContext()
        timer = context.setTimeout(sync, Math.max(0.005, nextBoundary - current))
      }
      sync()
    } catch (error) {
      if (!valid()) return
      stop()
      onAudioState({ status: 'error', error: isAudioBlockedError(error) ? error.message : 'Recording could not start. Press Record to retry.' })
      onError()
    }
  }

  return Object.freeze({ start, stop, dispose() { stop(); disposed = true } })
}
