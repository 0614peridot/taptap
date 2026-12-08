import test from 'node:test'
import assert from 'node:assert/strict'
import { createAudioEngine } from '../src/audio/audioEngine.js'
import { createTapPreviewController } from '../src/input/tapPreviewController.js'
import { createTrackpadAdapter } from '../src/input/trackpadAdapter.js'
import { createSequencerController } from '../src/beat/sequencerController.js'
import { createBeat } from '../src/beat/beat.js'
import { shouldShowRecordingHint } from '../src/input/recordingHint.js'

// Fake Tone: buffers load or fail on demand; each Player reports hits by sound file name.
function fakeTone() {
  const calls = { starts: 0, buffers: [], players: [], hits: [], stops: [], disposed: 0, volumes: [], routes: [] }
  const context = { state: 'running', sampleRate: 44_100 }
  const nameOf = (url) => url.split('/').pop().replace('.wav', '')
  const tone = {
    start: async () => { calls.starts += 1 },
    getContext: () => context,
    immediate: () => 4.25,
    Volume: class { constructor(db) { this.db = db } toDestination() { calls.routes.push({ from: this, to: 'destination' }); return this } dispose() {} },
    ToneAudioBuffer: class {
      constructor(url, onload, onerror) {
        Object.assign(this, { url, onload, onerror, settled: false })
        calls.buffers.push(this)
      }
      load() { this.settled = true; this.onload(this) }
      fail() { this.settled = true; this.onerror(new Error('Sample failed')) }
      dispose() { calls.disposed += 1 }
    },
    Player: class {
      constructor(buffer) {
        const name = nameOf(buffer.url)
        this.buffer = buffer
        this.volume = { set value(db) { calls.volumes.push({ track: name, db }) } }
        this.start = (time) => calls.hits.push({ track: name, time })
        calls.players.push(this)
      }
      connect(node) { calls.routes.push({ from: this, to: node }); return this }
      stop(time) { calls.stops.push(time) }
      dispose() { calls.disposed += 1 }
    },
  }
  // Settle microtasks so the engine creates (or swaps) buffers after each step.
  const flush = async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve() }
  const pending = () => calls.buffers.filter((buffer) => !buffer.settled)
  const loadAll = async () => { await flush(); for (const buffer of pending()) buffer.load(); await flush() }
  return { tone, calls, context, flush, pending, loadAll }
}

test('audio starts in the gesture, shares sample loading and uses the immediate audio clock', async () => {
  const { tone, calls, loadAll } = fakeTone()
  const audio = createAudioEngine({ tone })
  const first = audio.initialize()
  const second = audio.initialize()
  assert.equal(calls.starts, 2, 'resume is requested synchronously for each gesture')
  await loadAll()
  assert.equal(calls.buffers.length, 4, 'the two gestures share one load per assigned sound')
  await Promise.all([first, second])
  assert.deepEqual(calls.volumes, [
    { track: 'kick', db: -3 }, { track: 'snare', db: -6 }, { track: 'hihat', db: -12 }, { track: 'clap', db: -9 },
  ])
  assert.match(calls.buffers[0].url, /sounds\/kits\/starter\/kick\.wav$/)
  for (const track of ['kick', 'snare', 'hihat', 'clap']) audio.trigger(track)
  audio.trigger('kick')
  audio.trigger('kick', 10)
  assert.deepEqual(calls.hits, [
    { track: 'kick', time: 4.25 }, { track: 'snare', time: 4.25 },
    { track: 'hihat', time: 4.25 }, { track: 'clap', time: 4.25 },
    { track: 'kick', time: 4.25 + 1 / 44_100 },
    { track: 'kick', time: 10 },
  ])
  assert.throws(() => audio.trigger('tom'), /Unknown drum/)
  audio.dispose()
  assert.equal(calls.disposed, 8, 'four voices and four buffers are released')
})

test('audio activation and loading failures reject and allow the next gesture to retry', async () => {
  const { tone, calls, context, flush, pending, loadAll } = fakeTone()
  const audio = createAudioEngine({ tone })
  context.state = 'suspended'
  await assert.rejects(audio.initialize(), /Sound is blocked.*Auto-Play/)
  assert.equal(calls.buffers.length, 0)
  context.state = 'running'
  const failedLoad = audio.initialize()
  await flush()
  for (const buffer of pending()) buffer.fail()
  await flush()
  // Each failed sound falls back to its slot's procedural sample before the load is rejected.
  const fallbacks = pending()
  assert.deepEqual(fallbacks.map((buffer) => buffer.url.replace(/^.*\/kits\//, '')),
    ['procedural/kick.wav', 'procedural/snare.wav', 'procedural/hihat.wav', 'procedural/clap.wav'])
  for (const buffer of fallbacks) buffer.fail()
  await assert.rejects(failedLoad, /Sample failed/)
  assert.equal(audio.isReady(), false)
  assert.throws(() => audio.trigger('clap'), /Initialize audio/)
  const retry = audio.initialize()
  await loadAll()
  await retry
  audio.trigger('clap')
  assert.deepEqual(calls.hits, [{ track: 'clap', time: 4.25 }])
})

test('audio Stop cancels current and lookahead voices at the immediate clock and resets preview timing', async () => {
  const { tone, calls, loadAll } = fakeTone()
  const audio = createAudioEngine({ tone })
  audio.stopAll()
  const loading = audio.initialize()
  await loadAll()
  await loading
  audio.trigger('kick')
  audio.trigger('kick')
  audio.trigger('snare', 5)
  audio.stopAll()
  assert.equal(calls.stops.length, calls.players.length, 'every voice is stopped')
  assert.ok(calls.stops.every((time) => time === 4.25))
  audio.trigger('kick')
  assert.equal(calls.hits.at(-1).time, 4.25)
})

test('pointer lifecycle prevents duplicate, secondary and extra-button hits without debouncing rapid taps', async () => {
  const hits = []
  const feedback = []
  const states = []
  const browserEffects = []
  let selectedTrack = 'kick'
  const preview = createTapPreviewController({
    audio: { initialize: async () => {}, trigger: (track) => hits.push(track), dispose() {} },
    onFeedback: (tap) => feedback.push(tap.track), onAudioState: (state) => states.push(state),
  })
  const pad = createTrackpadAdapter({ input: preview, getSelectedTrack: () => selectedTrack })
  const event = {
    pointerId: 1,
    isPrimary: true,
    button: 0,
    preventDefault: () => browserEffects.push('prevent-default'),
    currentTarget: {
      focus: () => browserEffects.push('focus'),
      setPointerCapture: (pointerId) => browserEffects.push(`capture-${pointerId}`),
    },
  }
  const first = pad.onPointerDown(event)
  assert.deepEqual(feedback, ['kick'], 'visual feedback precedes asynchronous audio activation')
  assert.deepEqual(browserEffects, ['prevent-default', 'focus', 'capture-1'], 'the pointer gesture remains owned by the focused pad')
  pad.onPointerDown(event)
  assert.equal(browserEffects.length, 3, 'a held pointer cannot re-run browser side effects')
  pad.onPointerDown({ ...event, isPrimary: false, pointerId: 2 })
  pad.onPointerDown({ ...event, button: 2 })
  assert.equal(pad.onClick, undefined, 'no duplicate compatibility-click path')
  pad.onPointerUp(event)
  selectedTrack = 'snare'
  const second = pad.onPointerDown(event)
  pad.onPointerCancel(event)
  selectedTrack = 'hihat'
  const third = pad.onPointerDown(event)
  pad.onLostPointerCapture(event)
  selectedTrack = 'clap'
  const fourth = pad.onPointerDown(event)
  selectedTrack = 'kick'
  await Promise.all([first, second, third, fourth])
  assert.deepEqual(hits, ['kick', 'snare', 'hihat', 'clap'], 'selection is captured at tap time')
  assert.deepEqual(feedback, hits)
  assert.equal(states.at(-1).status, 'ready')
})

test('keyboard tap fallback ignores repeats and other keys', async () => {
  const taps = []
  const pad = createTrackpadAdapter({ input: { handleTap: (tap) => taps.push(tap) }, getSelectedTrack: () => 'kick' })
  const event = { key: ' ', repeat: false, preventDefault() {} }
  pad.onKeyDown(event)
  pad.onKeyDown({ ...event, repeat: true })
  pad.onKeyDown({ ...event, key: 'Enter' })
  pad.onKeyDown({ ...event, key: 'x' })
  assert.equal(taps.length, 2)
  assert.ok(taps.every((tap) => tap.source === 'browser-keyboard'))
})

test('failed activation shows a readable error, plays nothing, and a later tap recovers', async () => {
  const states = []
  const hits = []
  let rejectAudio = true
  const preview = createTapPreviewController({
    audio: {
      initialize: async () => { if (rejectAudio) throw new Error('blocked') },
      trigger: (track) => hits.push(track), dispose() {},
    },
    onFeedback() {}, onAudioState: (state) => states.push(state),
  })
  await preview.handleTap({ track: 'kick', source: 'test' })
  assert.deepEqual(hits, [])
  assert.match(states.at(-1).error, /Sound could not start.*retry/)
  rejectAudio = false
  await preview.handleTap({ track: 'snare', source: 'future-hardware' })
  assert.deepEqual(hits, ['snare'])
  assert.deepEqual(states.at(-1), { status: 'ready', error: '' })
})

test('disposal suppresses pending preview playback and stale UI updates', async () => {
  let resolveActivation
  const states = []
  let hits = 0
  let disposals = 0
  const preview = createTapPreviewController({
    audio: {
      initialize: () => new Promise((resolve) => { resolveActivation = resolve }),
      trigger: () => { hits += 1 }, dispose: () => { disposals += 1 },
    },
    onFeedback() {}, onAudioState: (state) => states.push(state),
  })
  const pending = preview.handleTap({ track: 'kick', source: 'test' })
  preview.dispose()
  resolveActivation()
  await pending
  assert.equal(hits, 0)
  assert.equal(disposals, 1)
  assert.equal(states.length, 1)
})

test('shared Stop cancels pending tap previews across audio loading and permits later taps', async () => {
  const activations = []
  const hits = []
  const preview = createTapPreviewController({
    audio: {
      initialize: () => new Promise((resolve) => activations.push(resolve)),
      trigger: (track) => hits.push(track), dispose() {},
    },
    onFeedback() {}, onAudioState() {},
  })
  let stops = 0
  const sequencer = createSequencerController({
    initialBeat: createBeat(), onBeatChange() {}, onStop: () => preview.stop(),
    scheduler: { setBeat() {}, stop() { stops += 1 }, dispose() {} },
  })
  const first = preview.handleTap({ track: 'kick', source: 'browser-pointer' })
  const second = preview.handleTap({ track: 'snare', source: 'future-hardware' })
  sequencer.stop()
  const afterStop = preview.handleTap({ track: 'clap', source: 'browser-keyboard' })
  activations[0]()
  activations[1]()
  await Promise.all([first, second])
  assert.equal(stops, 1)
  assert.deepEqual(hits, [], 'resolving pre-Stop loading cannot produce a hit')
  activations[2]()
  await afterStop
  assert.deepEqual(hits, ['clap'], 'a new tap after Stop remains available')
})

test('recording hint includes disabled controls but excludes pad and enabled Stop', () => {
  const target = ({ pad = false, enabledButton = false } = {}) => ({
    closest(selector) {
      if (selector === '.tap-pad') return pad ? {} : null
      if (selector === 'button:not(:disabled)') return enabledButton ? {} : null
      assert.fail(`Unexpected hint selector: ${selector}`)
    },
  })
  assert.equal(shouldShowRecordingHint('recording', target({ pad: true })), false)
  assert.equal(shouldShowRecordingHint('recording', target({ enabledButton: true })), false)
  assert.equal(shouldShowRecordingHint('recording', target()), true, 'disabled step/track controls and surrounding content give guidance')
  for (const status of ['idle', 'count-in', 'ready']) {
    assert.equal(shouldShowRecordingHint(status, target()), false)
  }
})

test('audio engine falls back to the procedural sample for a slot whose sound fails to load', async () => {
  const { tone, calls, flush, pending, loadAll } = fakeTone()
  const audio = createAudioEngine({ tone })
  const loading = audio.initialize()
  await flush()
  pending().find((buffer) => buffer.url.endsWith('starter/snare.wav')).fail()
  await loadAll()
  await loading
  assert.deepEqual(audio.getActiveSounds(), {
    kick: 'starter-kick', snare: 'fallback:snare', hihat: 'starter-hihat', clap: 'starter-clap',
  })
  assert.equal(audio.isReady('snare'), true)
  audio.trigger('snare')
  assert.equal(calls.hits.at(-1).track, 'snare')
  assert.ok(calls.players.some((player) => player.buffer.url.endsWith('procedural/snare.wav')))
})

test('previewTrack plays the right sample without capture, feedback, beat or selection changes', async () => {
  const env = fakeTone()
  const { tone, calls } = env
  const audio = createAudioEngine({ tone })
  const taps = []
  const feedback = []
  const states = []
  const beat = createBeat()
  const before = JSON.stringify(beat)
  const preview = createTapPreviewController({
    audio, onTap: (tap) => taps.push(tap), onFeedback: (tap) => feedback.push(tap), onAudioState: (s) => states.push(s),
  })
  const pendingPreview = preview.previewTrack('snare')
  await env.loadAll()
  await pendingPreview
  assert.deepEqual(calls.hits.map((hit) => hit.track), ['snare'])
  assert.deepEqual(taps, [])
  assert.deepEqual(feedback, [])
  assert.equal(JSON.stringify(beat), before)
  assert.equal(states.at(-1).status, 'ready')
  await assert.rejects(preview.previewTrack('tom'), /Unknown drum/)
  preview.dispose()
})

test('engine routes players through the master volume to the destination and reports readiness', async () => {
  const env = fakeTone()
  const { tone, calls, context } = env
  const audio = createAudioEngine({ tone })
  assert.equal(audio.isReady(), false, 'not ready before a gesture initializes audio')
  const loading = audio.initialize()
  await env.flush()
  assert.equal(audio.isReady(), false, 'not ready while samples load')
  await env.loadAll()
  await loading
  const master = calls.routes.find((route) => route.to === 'destination')?.from
  assert.ok(master, 'master volume is connected to the destination')
  assert.equal(master.db, -6)
  assert.ok(calls.routes.some((route) => route.from === calls.players[0] && route.to === master), 'players feed the master volume')
  assert.equal(audio.isReady(), true)
  context.state = 'suspended'
  assert.equal(audio.isReady(), false, 'a suspended context needs the async resume path')
  context.state = 'running'
  audio.dispose()
  assert.equal(audio.isReady(), false)
})

test('ready audio starts Tap Pad and preview hits synchronously, without a resume round trip', async () => {
  const env = fakeTone()
  const { tone, calls } = env
  const audio = createAudioEngine({ tone })
  const states = []
  const taps = []
  const preview = createTapPreviewController({
    audio, onTap: (tap) => taps.push(tap), onFeedback() {}, onAudioState: (s) => states.push(s.status),
  })
  // First gesture: audio is not ready, so preview waits for activation before triggering.
  const first = preview.previewTrack('kick')
  assert.deepEqual(calls.hits, [], 'no trigger before audio is activated and loaded')
  await env.loadAll()
  await first
  assert.deepEqual(calls.hits.map((hit) => hit.track), ['kick'])
  const startsAfterActivation = calls.starts
  const statesAfterActivation = states.length

  // Later gestures: the sample starts in the same task as the event, at the immediate clock.
  void preview.previewTrack('snare')
  void preview.handleTap({ track: 'clap', source: 'test', timestampMs: 1 })
  assert.deepEqual(calls.hits.slice(1), [{ track: 'snare', time: 4.25 }, { track: 'clap', time: 4.25 }])
  assert.equal(calls.starts, startsAfterActivation, 'no Tone.start()/resume per tap once running')
  assert.equal(states.length, statesAfterActivation, 'no UI audio-state churn per tap')
  assert.deepEqual(taps.map((tap) => tap.track), ['clap'], 'Tap Pad still captures; preview does not')
  preview.dispose()
})
