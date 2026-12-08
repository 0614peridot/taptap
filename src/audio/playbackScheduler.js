import * as Tone from 'tone'
import { assertValidBeat, getBeatSounds, getTrackIds, hasTrack, isTrackId, STEPS_PER_BAR } from '../beat/beat.js'
import { isAudioBlockedError } from './audioEngine.js'
import { diag } from './diagnostics.js'

/**
 * One audio-clock transport for all tracks; React only receives display state.
 * Two exclusive modes share it: the looping full beat (play) and a one-bar solo
 * preview of a single track (previewTrackPattern). Starting either stops the other.
 */
export function createPlaybackScheduler({ audio, onState, onAudioState, tone = Tone }) {
  let beat
  let transport
  let repeatId
  let generation = 0
  let status = 'idle'
  let soloTrack = null
  let disposed = false

  // Beat-mode state stays { status, step }; solo-mode state adds the soloed track.
  function publish(nextStatus, step = 0) {
    status = nextStatus
    if (nextStatus === 'idle') soloTrack = null
    onState(soloTrack ? { status, step, soloTrack } : { status, step })
  }

  // Every beat change (edit, preset, sound swap, added or removed track) also syncs the slot
  // sounds to the engine, which loads new sounds in the background and swaps them in once ready.
  // Removing the track that is being soloed stops the solo preview.
  function setBeat(nextBeat) {
    beat = assertValidBeat(nextBeat)
    audio.setTrackSounds?.(getBeatSounds(beat))
    audio.retainTracks?.(getTrackIds(beat))
    if (transport) transport.bpm.value = beat.bpm
    if (soloTrack && status !== 'idle' && !hasTrack(beat, soloTrack)) stop()
  }

  // Cancels the transport, including a stop still pending from a finished solo bar.
  function haltTransport() {
    if (!transport) return
    transport.stop(tone.immediate())
    if (repeatId !== undefined) transport.clear(repeatId)
    repeatId = undefined
    transport.position = 0
  }

  // Shared run setup: audio activation is requested synchronously, before any await,
  // so the browser (notably Safari) still sees the user gesture.
  async function startRun({ loop, track, errorMessage }) {
    const run = ++generation
    soloTrack = track ?? null
    publish('starting')
    onAudioState({ status: 'starting', error: '' })
    try {
      await audio.initialize()
      if (disposed || run !== generation) return
      onAudioState({ status: 'ready', error: '' })
      haltTransport()
      transport ??= tone.getTransport()
      transport.timeSignature = 4
      transport.bpm.value = beat.bpm
      transport.loop = loop
      transport.loopStart = 0
      transport.loopEnd = '1m'
      transport.position = 0
      let nextStep = 0
      repeatId = transport.scheduleRepeat((time) => {
        if (disposed || run !== generation) return
        if (!loop && nextStep >= STEPS_PER_BAR) {
          finishSolo(time)
          return
        }
        const step = nextStep
        nextStep = (nextStep + 1) % (loop ? STEPS_PER_BAR : STEPS_PER_BAR + 1)
        // The beat is read at each step, so added or removed tracks take effect on the next step.
        for (const id of track ? [track] : getTrackIds(beat)) {
          if (beat.tracks[id]?.[step]) {
            if (track) diag('solo step', { track, step, time })
            audio.trigger(id, time)
          }
        }
        // Transport callbacks run ahead of the audible hit. Draw follows its clock.
        tone.getDraw().schedule(() => {
          if (!disposed && run === generation) publish('playing', step)
        }, time)
      }, '16n', 0)
      publish('playing')
      transport.start(undefined, 0)
    } catch (error) {
      if (disposed || run !== generation) return
      stop()
      onAudioState({ status: 'error', error: isAudioBlockedError(error) ? error.message : errorMessage })
    }
  }

  // Natural end of a solo bar: let the last hit ring out (no stopAll) and return to idle.
  function finishSolo(time) {
    const finished = ++generation
    transport.stop(time)
    if (repeatId !== undefined) transport.clear(repeatId)
    repeatId = undefined
    status = 'idle'
    tone.getDraw().schedule(() => {
      if (!disposed && finished === generation) publish('idle')
    }, time)
  }

  async function play() {
    if (disposed || (status !== 'idle' && !soloTrack)) return
    assertValidBeat(beat)
    if (soloTrack) stop()
    return startRun({ loop: true, errorMessage: 'Playback could not start. Press Play to retry.' })
  }

  /**
   * Solo preview: play one bar of a single track's row at the current BPM, then stop.
   * Calling it again for the same track while it plays stops it; another track switches.
   * Stops full-beat playback first. An empty row falls back to one immediate hit.
   * Never changes the beat.
   */
  async function previewTrackPattern(track) {
    if (!isTrackId(track) || (beat && !hasTrack(beat, track))) throw new TypeError('Unknown drum track.')
    if (disposed) return
    assertValidBeat(beat)
    diag('previewTrackPattern', { track, status, soloTrack, bpm: beat.bpm })
    if (soloTrack === track && status !== 'idle') {
      stop()
      return
    }
    if (status !== 'idle') stop()
    if (!beat.tracks[track].some(Boolean)) {
      const run = ++generation
      onAudioState({ status: 'starting', error: '' })
      try {
        await audio.initialize()
        if (disposed || run !== generation) return
        onAudioState({ status: 'ready', error: '' })
        audio.trigger(track)
      } catch (error) {
        if (disposed || run !== generation) return
        onAudioState({ status: 'error', error: isAudioBlockedError(error) ? error.message : 'Sound could not play. Click again to retry.' })
      }
      return
    }
    return startRun({ loop: false, track, errorMessage: 'Preview could not start. Click again to retry.' })
  }

  function stop() {
    if (disposed) return
    generation += 1
    haltTransport()
    audio.stopAll()
    // Old Draw callbacks are guarded by generation, including after a restart.
    publish('idle')
  }

  function dispose() {
    if (disposed) return
    stop()
    disposed = true
  }

  return Object.freeze({ setBeat, play, previewTrackPattern, stop, dispose })
}
