import test from 'node:test'
import assert from 'node:assert/strict'
import { createBeat, toggleBeatStep } from '../src/beat/beat.js'
import { createSequencerController } from '../src/beat/sequencerController.js'
import { createRecordingController } from '../src/beat/recordingController.js'
import { createRecordingScheduler } from '../src/audio/recordingScheduler.js'
import { createTapPreviewController } from '../src/input/tapPreviewController.js'
import { getBarDurationMs, getStepDurationMs, quantizeTaps } from '../src/quantization/timing.js'

function schedulerHarness({ initialize = async () => {} } = {}) {
  let audioTime = 10
  let id = 0
  const timers = new Map()
  const states = []
  const cues = []
  const audioStates = []
  let disposals = 0
  let window
  let completions = 0
  let errors = 0
  const context = {
    lookAhead: 0.1,
    setTimeout(callback, delay) { timers.set(++id, { callback, due: audioTime + delay }); return id },
    clearTimeout(timer) { timers.delete(timer) },
  }
  const scheduler = createRecordingScheduler({
    audio: { initialize },
    now: () => 1000 + (audioTime - 10) * 1000,
    tone: {
      immediate: () => audioTime,
      now: () => audioTime + 0.1,
      getContext: () => context,
      Synth: class {
        toDestination() { return this }
        triggerAttackRelease(note, duration, time) { cues.push({ note, duration, time }) }
        dispose() { disposals += 1 }
      },
    },
    onAudioState: (state) => audioStates.push(state),
  })
  const start = (bpm = 120) => scheduler.start({
    bpm,
    onWindow: (value) => { window = value },
    onProgress: (state) => states.push(state),
    onComplete: () => { completions += 1 },
    onError: () => { errors += 1 },
  })
  function advance(time) {
    audioTime = time
    for (const [timerId, { callback, due }] of [...timers]) {
      if (due <= audioTime + 1e-9) { timers.delete(timerId); callback() }
    }
  }
  return { scheduler, start, advance, timers, states, cues, audioStates,
    get window() { return window }, get completions() { return completions },
    get disposals() { return disposals }, get errors() { return errors } }
}

function controllerHarness() {
  let beat = toggleBeatStep(createBeat(), 'kick', 2)
  beat = toggleBeatStep(beat, 'snare', 3)
  beat = toggleBeatStep(beat, 'hihat', 7)
  beat = toggleBeatStep(beat, 'clap', 15)
  const states = []
  const runs = []
  let recorder
  let plays = 0
  const sequencer = createSequencerController({
    initialBeat: beat,
    scheduler: { setBeat() {}, stop() {}, play() { plays += 1 }, dispose() {} },
    onBeatChange: (next) => { beat = next },
    isEditingLocked: () => recorder?.isActive() ?? false,
  })
  recorder = createRecordingController({
    sequencer,
    scheduler: { start(run) { runs.push(run) }, stop() {}, dispose() {} },
    onState: (state) => states.push(state),
  })
  return { sequencer, recorder, states, runs, get beat() { return beat }, get plays() { return plays } }
}

test('quantization uses half-open capture, nearest steps, midpoint rounding, and duplicate collapse at every tempo', () => {
  for (const bpm of [60, 120, 180]) {
    const duration = getStepDurationMs(bpm)
    const start = 1000
    const end = start + getBarDurationMs(bpm)
    const steps = quantizeTaps([
      start - 0.001, start, start + duration * 0.49,
      start + duration * 0.5, start + duration * 0.51,
      start + duration * 15.5, end - 0.001, end, end + 0.001, NaN,
    ], start, bpm)
    assert.deepEqual(steps.flatMap((active, index) => active ? [index] : []), [0, 1, 15])
    assert.equal(steps.length, 16)
    assert.deepEqual(quantizeTaps([start - 1, end], start, bpm), Array(16).fill(false))
  }
})

test('audio scheduler gives four cues and exactly four beats of capture from its explicit audio start', async () => {
  for (const bpm of [60, 120, 180]) {
    const h = schedulerHarness()
    await h.start(bpm)
    const bar = getBarDurationMs(bpm)
    assert.ok(Math.abs(h.window.barStartMs - (1100 + bar)) < 1e-8)
    assert.ok(Math.abs(h.window.barEndMs - h.window.barStartMs - bar) < 1e-8)
    assert.equal(h.cues.length, 4)
    assert.deepEqual(h.cues.map(({ time }) => time), [0, 1, 2, 3].map((n) => 10.1 + n * bar / 4000))
    for (let n = 0; n < 8; n += 1) {
      h.advance(10.1 + n * bar / 4000 + 1e-10)
      assert.deepEqual(h.states.at(-1), n < 4
        ? { status: 'count-in', beat: 4 - n } : { status: 'recording', beat: n - 3 })
      assert.equal(h.completions, 0)
    }
    h.advance(10.1 + bar / 500 - 0.000001)
    assert.equal(h.completions, 0)
    h.advance(10.1 + bar / 500 + 1e-10)
    assert.equal(h.completions, 1)
    assert.equal(h.disposals, 1)
    assert.equal(h.timers.size, 0)
  }
})

test('delayed visual callbacks derive phase from audio time and never lengthen capture', async () => {
  const h = schedulerHarness()
  await h.start()
  h.advance(13.65)
  assert.deepEqual(h.states.at(-1), { status: 'recording', beat: 4 })
  assert.ok(Math.abs(h.window.barStartMs - 3100) < 1e-8)
  assert.equal(h.window.barEndMs, 5100)
  h.advance(20)
  assert.equal(h.completions, 1)
})

test('Stop cancels queued tones, timers, pending activation and stale callbacks after restart', async () => {
  const activations = []
  const h = schedulerHarness({ initialize: () => new Promise((resolve) => activations.push(resolve)) })
  const first = h.start()
  h.scheduler.stop()
  const second = h.start()
  activations[0]()
  await first
  assert.equal(h.cues.length, 0)
  activations[1]()
  await second
  const oldCallback = [...h.timers.values()][0].callback
  h.scheduler.stop()
  assert.equal(h.disposals, 1)
  assert.equal(h.timers.size, 0)
  oldCallback()
  assert.equal(h.timers.size, 0)
  assert.equal(h.completions, 0)
  h.scheduler.dispose()
})

test('scheduler audio errors report retry and do not create a window or complete a take', async () => {
  const h = schedulerHarness({ initialize: async () => { throw new Error('blocked') } })
  await h.start()
  assert.equal(h.window, undefined)
  assert.equal(h.errors, 1)
  assert.equal(h.completions, 0)
  assert.match(h.audioStates.at(-1).error, /Recording could not start.*retry/)
})

test('Idle → Count-in → Recording → Ready replaces only the armed track, even before visual state catches up', async () => {
  const h = controllerHarness()
  const before = h.beat
  await h.recorder.record('snare')
  await h.recorder.record('clap')
  assert.equal(h.runs.length, 1)
  assert.deepEqual(h.states.at(-1), { status: 'count-in', beat: null })
  const run = h.runs[0]
  run.onWindow({ barStartMs: 3000, barEndMs: 5000 })
  const tap = (timestampMs, track = 'snare') => h.recorder.captureTap({ track, timestampMs })
  assert.equal(tap(2999), false)
  assert.equal(tap(3000), true)
  assert.equal(tap(3001), true)
  assert.equal(tap(3501), true)
  assert.equal(tap(4000, 'kick'), false)
  assert.equal(tap(4999), true)
  assert.equal(tap(5000), false)
  run.onProgress({ status: 'recording', beat: 1 })
  assert.equal(h.beat, before, 'no partial writes during a take')
  run.onComplete()
  assert.deepEqual(h.beat.tracks.snare.flatMap((on, i) => on ? [i] : []), [0, 4, 15])
  for (const track of ['kick', 'hihat', 'clap']) assert.equal(h.beat.tracks[track], before.tracks[track])
  assert.equal(before.tracks.snare[3], true)
  assert.equal(h.recorder.isActive(), false)
  assert.deepEqual(h.states.at(-1), { status: 'ready', beat: null })
  const completed = h.beat
  run.onComplete()
  assert.equal(h.beat, completed)
})

test('count-in and recording cancellation preserve the pattern and stale runs cannot mutate a later take', async () => {
  const h = controllerHarness()
  const original = h.beat
  for (const phase of ['count-in', 'recording']) {
    await h.recorder.record('kick')
    const old = h.runs.at(-1)
    old.onWindow({ barStartMs: 3000, barEndMs: 5000 })
    old.onProgress({ status: phase, beat: 1 })
    h.recorder.captureTap({ track: 'kick', timestampMs: 3000 })
    h.recorder.stop()
    assert.equal(h.beat, original)
    assert.equal(h.states.at(-1).status, 'idle')
    await h.recorder.record('clap')
    old.onComplete()
    old.onError()
    old.onProgress({ status: 'recording', beat: 4 })
    assert.equal(h.beat, original)
    assert.equal(h.recorder.isActive(), true)
    assert.equal(h.states.at(-1).status, 'count-in')
    h.recorder.stop()
  }
})

test('editing, clear, playback and tempo lock in both capture phases; clear after cancellation affects one track', async () => {
  const h = controllerHarness()
  const original = h.beat
  await h.recorder.record('kick')
  for (const phase of ['count-in', 'recording']) {
    h.runs[0].onProgress({ status: phase, beat: 1 })
    h.sequencer.toggleStep('snare', 0)
    h.sequencer.clearTrack('hihat')
    h.sequencer.setBpm(90)
    h.sequencer.play()
    assert.equal(h.beat, original)
    assert.equal(h.plays, 0)
  }
  h.recorder.stop()
  h.sequencer.clearTrack('hihat')
  assert.ok(h.beat.tracks.hihat.every((step) => !step))
  for (const track of ['kick', 'snare', 'clap']) assert.equal(h.beat.tracks[track], original.tracks[track])
  h.sequencer.toggleStep('snare', 0)
  h.sequencer.setBpm(90)
  h.sequencer.play()
  assert.equal(h.beat.bpm, 90)
  assert.equal(h.beat.tracks.snare[0], true)
  assert.equal(h.plays, 1)
})

test('a silent completed take clears its armed track; disposal invalidates pending work', async () => {
  const h = controllerHarness()
  await h.recorder.record('kick')
  const run = h.runs[0]
  run.onWindow({ barStartMs: 3000, barEndMs: 5000 })
  run.onComplete()
  assert.ok(h.beat.tracks.kick.every((step) => !step))
  await h.recorder.record('snare')
  const last = h.runs[1]
  const before = h.beat
  h.recorder.dispose()
  last.onWindow({ barStartMs: 3000, barEndMs: 5000 })
  last.onComplete()
  assert.equal(h.beat, before)
  await h.recorder.record('clap')
  assert.equal(h.runs.length, 2)
})

test('shared hardware-ready handleTap captures original performance timestamp before asynchronous preview', async () => {
  const calls = []
  let resolve
  const preview = createTapPreviewController({
    audio: { initialize: () => new Promise((done) => { resolve = done }), trigger: (track) => calls.push(track), dispose() {} },
    onTap: (tap) => calls.push(tap), onFeedback() {}, onAudioState() {},
  })
  const pending = preview.handleTap({ track: 'clap', source: 'future-adapter', timestampMs: 4321 })
  assert.equal(calls[0].timestampMs, 4321)
  assert.equal(calls[0].source, 'future-adapter')
  assert.equal(calls.length, 1)
  resolve()
  await pending
  assert.equal(calls[1], 'clap')
})
