import { isTrackId } from '../beat/beat.js'
import { createInputController } from './inputController.js'
import { isAudioBlockedError } from '../audio/audioEngine.js'

/** Shared preview command: future hardware uses the same handleTap as the pad. */
export function createTapPreviewController({ audio, onFeedback, onAudioState, onTap = () => {} }) {
  let disposed = false
  let generation = 0
  let reportedStatus

  function reportAudioState(state) {
    reportedStatus = state.status
    onAudioState(state)
  }

  async function activateAudio() {
    if (disposed) return false
    reportAudioState({ status: 'starting', error: '' })
    try {
      // Calling initialize before awaiting preserves the browser user gesture.
      await audio.initialize()
      if (disposed) return false
      reportAudioState({ status: 'ready', error: '' })
      return true
    } catch (error) {
      if (!disposed) reportAudioState({
        status: 'error',
        error: isAudioBlockedError(error)
          ? error.message
          : 'Sound could not start. Check your browser audio settings and connection, then tap again to retry.',
      })
      return false
    }
  }

  function play(track) {
    try {
      audio.trigger(track)
      return true
    } catch {
      if (!disposed) reportAudioState({ status: 'error', error: 'Sound could not play. Tap again to retry.' })
      return false
    }
  }

  // Live-input fast path: once audio is running and loaded, start the sample in the
  // same task as the gesture. Awaiting initialize() here would add a context.resume()
  // round trip (about 10-30 ms) and two UI state updates to every tap.
  // A slot whose newly chosen sound is still loading is not ready, so the tap waits for it.
  function playNowIfReady(track) {
    if (!audio.isReady?.(track)) return false
    if (play(track) && reportedStatus !== 'ready') reportAudioState({ status: 'ready', error: '' })
    return true
  }

  const input = createInputController({
    async onTap(tap) {
      if (disposed) return
      const run = generation
      // Capture synchronously, before loading/resume or preview scheduling.
      onTap(tap)
      onFeedback(tap)
      if (playNowIfReady(tap.track)) return
      if (!await activateAudio() || disposed || run !== generation) return
      play(tap.track)
    },
  })

  /** Audition one sample. Never recorded: skips onTap and onFeedback, touches no beat or selection. */
  async function previewTrack(track) {
    if (!isTrackId(track)) throw new TypeError('Unknown drum track.')
    if (disposed) return
    if (playNowIfReady(track)) return
    const run = generation
    if (!await activateAudio() || disposed || run !== generation) return
    play(track)
  }

  return Object.freeze({
    handleTap: input.handleTap,
    previewTrack,
    activateAudio,
    // Audio loading may continue, but no tap accepted before Stop can sound.
    stop() { generation += 1 },
    dispose() {
      generation += 1
      disposed = true
      audio.dispose()
    },
  })
}
