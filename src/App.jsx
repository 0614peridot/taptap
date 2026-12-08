import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { getPresetList } from './beat/presets.js'
import { createBeat, getBeatSounds, getExtraTrackIds, getTrackIds, hasTrack, isCoreTrackId, MAX_BPM, MAX_TRACKS, MIN_BPM, TRACKS } from './beat/beat.js'
import { getTrackColor } from './ui/trackColors.js'
import { getSound } from './audio/soundLibrary.js'
import { SoundPicker } from './ui/SoundPicker.jsx'
import { PromptPanel } from './ui/PromptPanel.jsx'
import { createBeatPromptController } from './ai/generateBeatClient.js'
import { createAudioEngine } from './audio/audioEngine.js'
import { createPlaybackScheduler } from './audio/playbackScheduler.js'
import { createRecordingScheduler } from './audio/recordingScheduler.js'
import { createSequencerController } from './beat/sequencerController.js'
import { createRecordingController } from './beat/recordingController.js'
import { createTapPreviewController } from './input/tapPreviewController.js'
import { createTrackpadAdapter } from './input/trackpadAdapter.js'
import { createPreviewButtonAdapter } from './input/previewButtonAdapter.js'
import { shouldShowRecordingHint } from './input/recordingHint.js'
import {
  createExportFilename,
  downloadWavBlob,
  EXPORT_DURATIONS_SECONDS,
  hasActiveSteps,
  renderBeatToWav,
} from './audio/beatExporter.js'

const PRESETS = getPresetList()
const CORE_LABELS = Object.fromEntries(TRACKS.map(({ id, label }) => [id, label]))

// Row display names come from each slot's sound; a repeated sound gets its row number
// so every step button keeps a unique accessible name. Covers core and extra tracks.
function getRowNames(beat) {
  const sounds = getBeatSounds(beat)
  const ids = getTrackIds(beat)
  const labels = ids.map((id) => getSound(sounds[id]).label)
  return Object.fromEntries(ids.map((id, index) => [id,
    labels.filter((label) => label === labels[index]).length > 1 ? `${labels[index]} (row ${index + 1})` : labels[index]]))
}

export default function App() {
  const [beat, setBeat] = useState(createBeat)
  const beatRef = useRef(beat)
  const [playback, setPlayback] = useState({ status: 'idle', step: 0 })
  const [recording, setRecording] = useState({ status: 'idle', beat: null })
  const [selectedTrack, setSelectedTrack] = useState('kick')
  const selectedTrackRef = useRef(selectedTrack)
  const controls = useRef(null)
  const [audioState, setAudioState] = useState({ status: 'idle', error: '' })
  const [feedback, setFeedback] = useState({ count: 0, track: 'kick' })
  const [recordingHint, setRecordingHint] = useState('')
  const [exportDuration, setExportDuration] = useState(EXPORT_DURATIONS_SECONDS[0])
  const [exportState, setExportState] = useState({ status: 'idle', message: '' })
  const [presetId, setPresetId] = useState(PRESETS[0].id)
  const exportInProgress = useRef(false)
  // Where keyboard focus goes after a track is added or removed (applied once the row renders).
  const [pendingFocus, setPendingFocus] = useState(null)
  const sequencerRef = useRef(null)

  // The selected track as commands see it: a removed extra track falls back to Kick at once.
  function currentTrack() {
    return hasTrack(beatRef.current, selectedTrackRef.current) ? selectedTrackRef.current : 'kick'
  }

  useEffect(() => {
    const audio = createAudioEngine()
    let recorder
    const preview = createTapPreviewController({
      audio,
      onTap: (tap) => recorder.captureTap(tap),
      onFeedback: (tap) => setFeedback((previous) => ({ count: previous.count + 1, track: tap.track })),
      onAudioState: setAudioState,
    })
    const sequencer = createSequencerController({
      initialBeat: beatRef.current,
      scheduler: createPlaybackScheduler({ audio, onState: setPlayback, onAudioState: setAudioState }),
      isEditingLocked: () => recorder?.isActive() ?? false,
      onStop: () => preview.stop(),
      onBeatChange: (nextBeat) => {
        beatRef.current = nextBeat
        setBeat(nextBeat)
      },
    })
    recorder = createRecordingController({
      scheduler: createRecordingScheduler({ audio, onAudioState: setAudioState }),
      sequencer,
      onState: setRecording,
    })
    controls.current = {
      preview,
      sequencer,
      recorder,
      // AI beats load through sequencer.loadBeat, so the recording lock applies as for presets.
      assistant: createBeatPromptController({ sequencer, isRecording: () => recorder.isActive() }),
      stop() { recorder.stop(); sequencer.stop() },
      pointer: createTrackpadAdapter({ input: preview, getSelectedTrack: () => currentTrack() }),
      previewButtons: createPreviewButtonAdapter({
        previewTrackPattern: (track) => sequencer.previewTrackPattern(track),
        unlockAudio: () => audio.unlock(),
      }),
    }
    return () => {
      controls.current = null
      recorder.dispose()
      sequencer.dispose()
      preview.dispose()
    }
  }, [])

  // A removed or replaced extra track (remove, preset, AI beat) can no longer be selected: fall back to a core track.
  const activeTrack = hasTrack(beat, selectedTrack) ? selectedTrack : 'kick'
  useEffect(() => {
    if (activeTrack !== selectedTrack) {
      selectedTrackRef.current = activeTrack
      setSelectedTrack(activeTrack)
    }
  }, [activeTrack, selectedTrack])

  useLayoutEffect(() => {
    if (!pendingFocus) return
    const root = sequencerRef.current
    const target = pendingFocus.track
      ? root?.querySelector(`tr[data-track="${pendingFocus.track}"] ${pendingFocus.selector}`)
      : root?.querySelector('.track-add')
    target?.focus()
    setPendingFocus(null)
  }, [pendingFocus, beat])

  // Adds an extra track through the shared command; focus moves to the new row's sound picker.
  function addTrack() {
    const current = controls.current
    if (!current || current.recorder.isActive()) return
    const trackId = current.sequencer.addTrack()
    if (trackId) setPendingFocus({ track: trackId, selector: '.sound-picker' })
  }

  // Removes an extra track. Focus moves to the next extra row's remove button, else the
  // previous one, else the Add track button. Removing the selected track selects Kick.
  function removeTrack(track) {
    const current = controls.current
    if (!current || current.recorder.isActive()) return
    const extras = getExtraTrackIds(beatRef.current)
    const index = extras.indexOf(track)
    const neighbour = extras[index + 1] ?? extras[index - 1]
    if (!current.sequencer.removeTrack(track)) return
    if (selectedTrackRef.current === track) {
      selectedTrackRef.current = 'kick'
      setSelectedTrack('kick')
    }
    setPendingFocus(neighbour ? { track: neighbour, selector: '.track-remove' } : { track: null })
  }

  function selectTrack(track) {
    if (controls.current?.recorder.isActive()) return
    selectedTrackRef.current = track
    setSelectedTrack(track)
    void controls.current?.preview.activateAudio()
  }

  // Assign a sound to a row through the shared command, then audition it when nothing plays.
  // The click is a user gesture, so audio can start and the new sound loads on demand.
  function chooseSound(track, soundId) {
    const current = controls.current
    if (!current || current.recorder.isActive()) return
    current.sequencer.setTrackSound(track, soundId)
    if (playback.status === 'idle') void current.preview.previewTrack(track)
  }

  async function downloadBeat() {
    if (exportInProgress.current || !hasActiveSteps(beat)) return
    exportInProgress.current = true
    setExportState({ status: 'rendering', message: `Rendering ${exportDuration} seconds of audio…` })
    try {
      const blob = await renderBeatToWav({ beat, durationSeconds: exportDuration })
      const filename = createExportFilename(beat, exportDuration)
      downloadWavBlob(blob, filename)
      setExportState({ status: 'success', message: `Downloaded ${filename}` })
    } catch (error) {
      setExportState({
        status: 'error',
        message: error instanceof Error ? error.message : 'The beat could not be downloaded. Please try again.',
      })
    } finally {
      exportInProgress.current = false
    }
  }

  const sounds = getBeatSounds(beat)
  const rowNames = getRowNames(beat)
  const trackIds = getTrackIds(beat)
  const atMaxTracks = trackIds.length >= MAX_TRACKS
  const selectedLabel = getSound(sounds[activeTrack]).label
  // The last tapped track may since have been removed.
  const lastTapLabel = sounds[feedback.track] ? getSound(sounds[feedback.track]).label : ''
  const isRecording = recording.status === 'count-in' || recording.status === 'recording'
  // The scheduler reports a soloed track while a one-track preview plays; that is not main playback.
  const soloTrack = playback.status !== 'idle' ? playback.soloTrack ?? null : null
  const isPlaying = playback.status !== 'idle' && !soloTrack
  const statusText = isRecording
    ? recording.status === 'count-in'
      ? recording.beat === null ? 'Count-in · preparing audio…' : `Count-in · ${recording.beat}`
      : `Recording · beat ${recording.beat} of 4`
    : isPlaying ? playback.status === 'starting' ? 'Playing · starting audio…' : 'Playing · one-bar loop'
      : recording.status === 'ready' ? 'Ready · recording complete' : 'Idle · ready to play or record'

  return (
    <main className="app" onPointerDownCapture={(event) => {
      if (shouldShowRecordingHint(recording.status, event.target)) {
        setRecordingHint('Tap inside the Tap Pad to add notes to this recording.')
      }
    }}>
      <header className="masthead">
        <div className="brand">
          <h1>TAP</h1>
        </div>
        <p className="intro">Choose a drum. <em>Record a rhythm.</em> Edit and replay.</p>
      </header>

      <section className="panel sequencer-panel" aria-labelledby="sequencer-title">
        <div className="panel-head">
          <div>
            <h2 id="sequencer-title">Your one-bar beat</h2>
            <p className="beat-name">{beat.name}</p>
          </div>
          <p className={`position-status ${isPlaying ? 'is-playing' : ''}`}>
            <span className="position-label">Step</span>
            <span className="position-value">
              <strong>{isPlaying ? playback.step + 1 : 1}</strong>
              <span className="position-total"> / {beat.stepsPerBar}</span>
            </span>
          </p>
        </div>

        <div className="transport-controls">
          <div className="transport-buttons">
            <button type="button" className="btn btn-primary" disabled={isRecording || isPlaying} onClick={() => void controls.current?.sequencer.play()}>
              <svg className="btn-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9.5-5.5z" /></svg>
              Play
            </button>
            <button type="button" className="btn" onClick={() => controls.current?.stop()}>
              <svg className="btn-icon" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="3" width="10" height="10" rx="1.5" /></svg>
              Stop
            </button>
            <button type="button" className={`btn btn-record ${isRecording ? 'is-live' : ''}`} disabled={isRecording} onClick={() => {
              setRecordingHint('')
              void controls.current?.recorder.record(currentTrack())
            }}>
              <svg className="btn-icon" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5" /></svg>
              Record
            </button>
          </div>
          <div className="bpm-control">
            <label htmlFor="bpm">BPM: {beat.bpm}</label>
            <span className="bpm-readout" aria-hidden="true">
              <span className="bpm-value">{beat.bpm}</span>
              <span className="bpm-unit">BPM</span>
            </span>
            <input id="bpm" type="range" min={MIN_BPM} max={MAX_BPM} step="1" value={beat.bpm} disabled={isRecording}
              style={{ '--fill': `${((beat.bpm - MIN_BPM) / (MAX_BPM - MIN_BPM)) * 100}%` }}
              onChange={(event) => controls.current?.sequencer.setBpm(Number(event.target.value))} />
          </div>
        </div>

        <div className="status-row">
          {/* The workflow status is announced to assistive tech only; the controls show it visually. */}
          <p className="workflow-status sr-only" role="status" aria-live="polite" aria-atomic="true">{statusText}</p>
          <div className="status-line">
            <div className="preset-picker">
              <label htmlFor="preset">Sample beat</label>
              <select id="preset" value={presetId} disabled={isRecording} onChange={(event) => setPresetId(event.target.value)}>
                {PRESETS.map(({ id, name, bpm }) => <option key={id} value={id}>{name} · {bpm} BPM</option>)}
              </select>
              <button type="button" className="btn btn-ghost" disabled={isRecording} onClick={() => controls.current?.sequencer.loadPreset(presetId)}>Load preset</button>
            </div>
          </div>
          <p className="recording-guide">Record gives four count-in beats, then captures four beats. Stop cancels the take. Track and tempo stay fixed during capture.</p>
        </div>

        <div className="sequencer-scroll" role="region" aria-label="Step sequencer" tabIndex="0" ref={sequencerRef}>
          <table className={`sequencer ${isRecording ? 'is-locked' : ''}`}>
            <caption>{isRecording ? 'Step editing is locked until this take finishes or is stopped.' : 'Toggle steps to edit. ● = note on; · = note off; ▼ = current playback step.'}</caption>
            <thead><tr><th scope="col" className="track-col">Track</th>{beat.tracks.kick.map((_, index) => (
              <th key={index} scope="col" className={isPlaying && playback.step === index ? 'current-step' : ''}>
                {isPlaying && playback.step === index ? <span className="playhead-mark">▼ </span> : ''}{index + 1}
              </th>
            ))}</tr></thead>
            <tbody>{trackIds.map((id, rowIndex) => (
              <tr key={id} data-track={id} data-color={getTrackColor(beat, id)} className={activeTrack === id ? 'selected-track' : ''}>
                <th scope="row">
                  <span className="track-name">
                    <button type="button" className={`track-preview ${soloTrack === id ? 'is-soloing' : ''}`}
                      aria-label={`Preview row ${rowIndex + 1}: ${rowNames[id]}`} aria-pressed={soloTrack === id} disabled={isRecording}
                      onPointerDown={(event) => { void controls.current?.previewButtons.onPointerDown(event, id) }}
                      onClick={(event) => { void controls.current?.previewButtons.onClick(event, id) }}>
                      <svg className="track-preview-icon" viewBox="0 0 10 10" aria-hidden="true" focusable="false">
                        {soloTrack === id ? <rect x="2.5" y="2.5" width="5" height="5" rx="0.8" /> : <path d="M3 1.8v6.4L8.2 5z" />}
                      </svg>
                    </button>
                    {activeTrack === id && <span className="track-check"><span aria-hidden="true">✓</span><span className="sr-only">Selected row</span></span>}
                    <SoundPicker soundId={sounds[id]} slotName={isCoreTrackId(id) ? `Row ${rowIndex + 1} (${CORE_LABELS[id]} slot)` : `Row ${rowIndex + 1} (extra track)`} disabled={isRecording}
                      onSelect={(soundId) => chooseSound(id, soundId)} />
                    {!isCoreTrackId(id) && (
                      <button type="button" className="track-remove" aria-label={`Remove ${rowNames[id]} track`} title={`Remove ${rowNames[id]} track`}
                        disabled={isRecording} onClick={() => removeTrack(id)}>
                        <svg viewBox="0 0 10 10" aria-hidden="true" focusable="false"><path d="M2.5 2.5l5 5M7.5 2.5l-5 5" /></svg>
                      </button>
                    )}
                  </span>
                </th>
                {beat.tracks[id].map((active, index) => (
                  <td key={index} className={(isPlaying || soloTrack === id) && playback.step === index ? 'current-step' : ''}>
                    <button type="button" className="step" aria-label={`${rowNames[id]} step ${index + 1}`} aria-pressed={active} disabled={isRecording}
                      onClick={() => controls.current?.sequencer.toggleStep(id, index)}><span className="step-glyph" aria-hidden="true">{active ? '●' : '·'}</span></button>
                  </td>
                ))}
              </tr>
            ))}</tbody>
            <tfoot>
              <tr>
                <td colSpan={beat.stepsPerBar + 1} className="track-add-cell">
                  <div className="track-add-row">
                    <button type="button" className="btn btn-ghost track-add" disabled={isRecording || atMaxTracks}
                      aria-describedby="track-add-hint" onClick={addTrack}>
                      <svg className="btn-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg>
                      Add track
                    </button>
                    <span id="track-add-hint" className="track-add-hint">
                      {atMaxTracks
                        ? `${MAX_TRACKS} of ${MAX_TRACKS} tracks · remove one to add another.`
                        : `${trackIds.length} of ${MAX_TRACKS} tracks · added rows play in the browser only.`}
                    </span>
                  </div>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* Source order (sequencer, chat, Tap Pad, download) is the mobile order; CSS grid areas
          place the chat in the left column on desktop. */}
      <PromptPanel disabled={isRecording}
        onGenerate={(prompt) => controls.current?.assistant.generate(prompt) ?? Promise.resolve({ ok: false, error: 'The app is still starting.' })}
        onLoadBeat={(nextBeat) => controls.current?.assistant.loadBeat(nextBeat) ?? { ok: false, error: 'The app is still starting.' }} />

      <section className="panel tap-panel" aria-labelledby="tap-title">
        <div className="panel-head">
          <div>
            <h2 id="tap-title">Tap your rhythm</h2>
          </div>
        </div>
        <div className="track-selector" role="group" aria-label="Select a row to tap">
          {trackIds.map((id) => (
            <button key={id} type="button" className="track-chip" data-track={id} data-color={getTrackColor(beat, id)} aria-pressed={activeTrack === id} disabled={isRecording} title={rowNames[id]} onClick={() => selectTrack(id)}>
              <span className="track-swatch" aria-hidden="true" />
              <span className="track-chip-label">{activeTrack === id ? '✓ ' : ''}{rowNames[id]}</span>
            </button>
          ))}
        </div>
        <div className="selected-controls">
          <p>Selected track: <strong>{selectedLabel}</strong></p>
          <button type="button" className="btn btn-quiet" disabled={isRecording} onClick={() => controls.current?.sequencer.clearTrack(currentTrack())}>Clear Selected Track</button>
        </div>
        <button
          type="button"
          className={`tap-pad ${recording.status === 'recording' ? 'recording-pad' : recording.status === 'count-in' ? 'count-in-pad' : ''}`}
          data-track={activeTrack}
          data-color={getTrackColor(beat, activeTrack)}
          aria-label={`Tap Pad: play ${selectedLabel}`}
          aria-describedby="pad-hint"
          onPointerDown={(event) => controls.current?.pointer.onPointerDown(event)}
          onPointerUp={(event) => controls.current?.pointer.onPointerUp(event)}
          onPointerCancel={(event) => controls.current?.pointer.onPointerCancel(event)}
          onLostPointerCapture={(event) => controls.current?.pointer.onLostPointerCapture(event)}
          onKeyDown={(event) => controls.current?.pointer.onKeyDown(event)}
        >
          <span className="pad-rings" aria-hidden="true" />
          {feedback.count > 0 && <span key={feedback.count} className="tap-flash" aria-hidden="true" />}
          <strong className="pad-eyebrow">Tap Pad</strong>
          <span className="pad-track">{selectedLabel}</span>
          <span className="pad-status">{recording.status === 'recording' ? `● Recording · beat ${recording.beat} of 4 · tap now` : recording.status === 'count-in' ? `Count-in · ${recording.beat ?? 'get ready'}` : 'Click or tap your trackpad here'}</span>
        </button>
        <p className="tap-feedback" aria-live="polite">
          {feedback.count ? <><span className="tap-count" aria-hidden="true">{feedback.count}</span> {lastTapLabel} tap registered · {feedback.count}</> : 'Ready for your first tap.'}
        </p>
        {isRecording && recordingHint && <p className="recording-hint" role="status">{recordingHint}</p>}
        <p className="audio-status" role="status">
          {audioState.status === 'idle' && 'Tap, select a track, or press Play or Record to enable sound.'}
          {audioState.status === 'starting' && 'Starting audio and loading drum sounds…'}
          {audioState.status === 'ready' && 'Audio ready.'}
        </p>
        {audioState.error && <p className="audio-error" role="alert">{audioState.error}</p>}
        <p className="pad-hint" id="pad-hint">Keep the cursor over the pad. Enable macOS Tap to Click or physically click. Focus the pad and press Space or Enter to tap with your keyboard.</p>
      </section>

      <section className="panel export-panel">
        <div className="export-controls" aria-labelledby="export-title">
          <div className="export-copy">
            <h3 id="export-title">Download this beat</h3>
            <p
              id="export-status"
              className={exportState.status === 'error' ? 'audio-error' : 'export-status'}
              role={exportState.status === 'error' ? 'alert' : 'status'}
              aria-live="polite"
            >
              {!hasActiveSteps(beat)
                ? 'Add at least one active step before downloading your beat.'
                : isRecording
                  ? 'Finish or stop recording before downloading.'
                  : exportState.message || 'Choose a length, then download an exact-duration WAV file.'}
            </p>
          </div>
          <div className="export-actions">
            <label htmlFor="export-duration">Length</label>
            <select
              id="export-duration"
              value={exportDuration}
              disabled={exportState.status === 'rendering'}
              onChange={(event) => {
                setExportDuration(Number(event.target.value))
                setExportState({ status: 'idle', message: '' })
              }}
            >
              {EXPORT_DURATIONS_SECONDS.map((seconds) => (
                <option key={seconds} value={seconds}>{seconds} seconds</option>
              ))}
            </select>
            <button
              type="button"
              disabled={!hasActiveSteps(beat) || isRecording || exportState.status === 'rendering'}
              aria-describedby="export-status"
              onClick={() => void downloadBeat()}
            >
              {exportState.status === 'rendering' ? 'Rendering WAV…' : 'Download Beat'}
            </button>
          </div>
        </div>
      </section>
    </main>
  )
}
