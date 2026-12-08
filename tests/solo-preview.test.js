import test from 'node:test'
import assert from 'node:assert/strict'
import { createBeat, setBeatBpm, toggleBeatStep } from '../src/beat/beat.js'
import { createPlaybackScheduler } from '../src/audio/playbackScheduler.js'
import { createSequencerController } from '../src/beat/sequencerController.js'
import { createRecordingController } from '../src/beat/recordingController.js'
import { AudioBlockedError, createAudioEngine } from '../src/audio/audioEngine.js'
import { createPreviewButtonAdapter } from '../src/input/previewButtonAdapter.js'

function harness() {
  const events = new Map()
  const draws = []
  const hits = []
  const states = []
  const audioStates = []
  const calls = { starts: 0, stopTimes: [], stopAll: 0, initialize: 0 }
  let id = 0
  const transport = {
    bpm: { value: 0 }, position: 0, loop: undefined,
    scheduleRepeat(callback, interval, start) {
      assert.equal(interval, '16n', 'solo preview reuses the sixteenth-note step clock')
      assert.equal(start, 0)
      events.set(++id, callback)
      return id
    },
    clear: (eventId) => events.delete(eventId),
    start() { calls.starts += 1 },
    stop(time) { calls.stopTimes.push(time) },
  }
  const scheduler = createPlaybackScheduler({
    audio: {
      initialize: async () => { calls.initialize += 1 },
      trigger: (track, time) => hits.push({ track, time }),
      stopAll: () => { calls.stopAll += 1 },
    },
    tone: {
      getTransport: () => transport,
      getDraw: () => ({ schedule: (callback, time) => draws.push({ callback, time }) }),
      immediate: () => 10,
    },
    onState: (state) => states.push(state),
    onAudioState: (state) => audioStates.push(state),
  })
  const tick = (time) => [...events.values()].at(-1)(time)
  const flushDraws = () => draws.splice(0).forEach(({ callback }) => callback())
  return { scheduler, transport, events, draws, hits, states, audioStates, calls, tick, flushDraws }
}

function patternBeat() {
  let beat = createBeat()
  for (const step of [0, 4, 8, 12]) beat = toggleBeatStep(beat, 'kick', step)
  for (const step of [2, 10]) beat = toggleBeatStep(beat, 'snare', step)
  beat = toggleBeatStep(beat, 'hihat', 0)
  return beat
}

test('solo preview plays only the chosen row for one bar at the beat tempo, then stops itself', async () => {
  const h = harness()
  const beat = setBeatBpm(patternBeat(), 90)
  const before = JSON.stringify(beat)
  h.scheduler.setBeat(beat)
  await h.scheduler.previewTrackPattern('kick')
  assert.equal(h.transport.loop, false, 'one bar, no loop')
  assert.equal(h.transport.bpm.value, 90)
  assert.equal(h.calls.starts, 1)
  assert.deepEqual(h.states.at(-1), { status: 'playing', step: 0, soloTrack: 'kick' })
  // At 90 BPM a sixteenth note lasts 60 / 90 / 4 seconds; the transport supplies these times.
  const stepSeconds = 60 / 90 / 4
  for (let step = 0; step <= 16; step += 1) h.tick(20 + step * stepSeconds)
  assert.deepEqual(h.hits, [0, 4, 8, 12].map((step) => ({ track: 'kick', time: 20 + step * stepSeconds })),
    'only kick steps sound, on the step clock')
  assert.equal(h.events.size, 0, 'the repeat is cleared after one bar')
  assert.equal(h.calls.stopTimes.at(-1), 20 + 16 * stepSeconds, 'the transport stops at the end of the bar')
  assert.equal(h.calls.stopAll, 0, 'the last hit is allowed to ring out')
  h.flushDraws()
  assert.deepEqual(h.states.at(-1), { status: 'idle', step: 0 })
  assert.equal(JSON.stringify(beat), before, 'the beat is never mutated')
  // A later solo restarts cleanly after the natural finish.
  await h.scheduler.previewTrackPattern('snare')
  h.tick(30)
  h.tick(30.125)
  h.tick(30.25)
  assert.deepEqual(h.hits.slice(4), [{ track: 'snare', time: 30.25 }])
})

test('clicking the playing track again stops it; another track switches the solo', async () => {
  const h = harness()
  h.scheduler.setBeat(patternBeat())
  await h.scheduler.previewTrackPattern('kick')
  await h.scheduler.previewTrackPattern('kick')
  assert.equal(h.calls.stopAll, 1)
  assert.equal(h.events.size, 0)
  assert.deepEqual(h.states.at(-1), { status: 'idle', step: 0 })

  await h.scheduler.previewTrackPattern('kick')
  await h.scheduler.previewTrackPattern('snare')
  assert.equal(h.events.size, 1, 'only the new solo is scheduled')
  assert.deepEqual(h.states.at(-1), { status: 'playing', step: 0, soloTrack: 'snare' })
  h.tick(20)
  h.tick(20.125)
  h.tick(20.25)
  assert.deepEqual(h.hits, [{ track: 'snare', time: 20.25 }])
})

test('an empty row falls back to one immediate hit without starting the transport', async () => {
  const h = harness()
  h.scheduler.setBeat(patternBeat())
  await h.scheduler.previewTrackPattern('clap')
  assert.deepEqual(h.hits, [{ track: 'clap', time: undefined }])
  assert.equal(h.calls.starts, 0)
  assert.equal(h.events.size, 0)
  assert.equal(h.calls.initialize, 1, 'audio is still unlocked from the gesture')
})

test('main Play stops a solo; a solo stops main playback first', async () => {
  const h = harness()
  h.scheduler.setBeat(patternBeat())
  await h.scheduler.previewTrackPattern('kick')
  await h.scheduler.play()
  assert.equal(h.transport.loop, true)
  assert.equal(h.events.size, 1)
  assert.deepEqual(h.states.at(-1), { status: 'playing', step: 0 })
  h.tick(20)
  assert.deepEqual(h.hits.map(({ track }) => track), ['kick', 'hihat'], 'full beat, all tracks')

  await h.scheduler.previewTrackPattern('snare')
  assert.equal(h.calls.stopAll, 2, 'main playback was stopped first')
  assert.equal(h.transport.loop, false)
  assert.deepEqual(h.states.at(-1), { status: 'playing', step: 0, soloTrack: 'snare' })
})

test('Record stops a solo, and solo is locked while recording; the beat and selection stay unchanged', async () => {
  const h = harness()
  const beat = patternBeat()
  const sequencer = createSequencerController({
    initialBeat: beat, scheduler: h.scheduler, onBeatChange: () => assert.fail('solo must not change the beat'),
    isEditingLocked: () => recorder.isActive(),
  })
  const recorder = createRecordingController({
    scheduler: { start: () => new Promise(() => {}), stop() {}, dispose() {} },
    sequencer,
    onState() {},
  })
  await sequencer.previewTrackPattern('kick')
  assert.equal(h.states.at(-1).soloTrack, 'kick')
  void recorder.record('snare')
  assert.deepEqual(h.states.at(-1), { status: 'idle', step: 0 })
  assert.equal(h.events.size, 0)
  const starts = h.calls.starts
  await sequencer.previewTrackPattern('kick')
  assert.equal(h.calls.starts, starts, 'no solo during count-in or recording')
  assert.equal(sequencer.getBeat(), beat)
})

test('engine reports a blocked context instead of waiting forever, and the next gesture retries', async () => {
  const context = { state: 'suspended', sampleRate: 44_100 }
  let starts = 0
  const buffers = []
  const tone = {
    start: () => { starts += 1; return new Promise(() => {}) }, // Safari can leave resume() pending
    getContext: () => context,
    immediate: () => 1,
    Volume: class { toDestination() { return this } dispose() {} },
    ToneAudioBuffer: class { constructor(url, onload) { this.onload = onload; buffers.push(this) } dispose() {} },
    Player: class { constructor() { this.volume = {} } connect() { return this } start() {} stop() {} dispose() {} },
  }
  const audio = createAudioEngine({ tone, resumeTimeoutMs: 5 })
  const first = audio.initialize()
  assert.equal(starts, 1, 'resume is requested synchronously inside the gesture')
  await assert.rejects(first, AudioBlockedError)
  assert.equal(audio.isReady(), false)

  audio.unlock()
  assert.equal(starts, 2, 'a later click re-requests resume synchronously')
  context.state = 'running'
  audio.unlock()
  assert.equal(starts, 2, 'no resume once running')
  tone.start = () => { starts += 1; return Promise.resolve() }
  const retry = audio.initialize()
  for (let i = 0; i < 4; i += 1) await Promise.resolve()
  assert.equal(buffers.length, 4, 'sounds load only after the context runs')
  for (const buffer of buffers) buffer.onload(buffer)
  await retry
  assert.equal(audio.isReady(), true)
})

test('preview buttons fire on pointer press once, keyboard clicks fire, and the press click only unlocks', () => {
  const fired = []
  let unlocks = 0
  const adapter = createPreviewButtonAdapter({
    previewTrackPattern: (track) => fired.push(track),
    unlockAudio: () => { unlocks += 1 },
  })
  adapter.onPointerDown({ isPrimary: true, button: 0, pointerType: 'mouse' }, 'kick')
  assert.deepEqual(fired, ['kick'], 'fires synchronously on press')
  adapter.onClick({ detail: 1 }, 'kick')
  assert.deepEqual(fired, ['kick'], 'the click after a press never fires twice')
  assert.equal(unlocks, 1)
  adapter.onPointerDown({ isPrimary: true, button: 2, pointerType: 'mouse' }, 'snare')
  adapter.onPointerDown({ isPrimary: false, button: 0, pointerType: 'touch' }, 'snare')
  assert.deepEqual(fired, ['kick'], 'secondary buttons and extra touches are ignored')
  adapter.onClick({ detail: 0 }, 'clap')
  assert.deepEqual(fired, ['kick', 'clap'], 'Enter/Space clicks (detail 0) fire')
})
