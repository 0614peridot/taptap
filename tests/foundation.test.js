import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createBeat, isValidBeat, TRACK_IDS } from '../src/beat/beat.js'
import { createInputController } from '../src/input/inputController.js'
import { createTrackpadAdapter } from '../src/input/trackpadAdapter.js'
import { getBarDurationMs, getStepDurationMs } from '../src/quantization/timing.js'
import { createAudioEngine } from '../src/audio/audioEngine.js'
import { SAMPLE_URLS } from '../src/audio/samples.js'

test('audio factory is safe before user interaction and maps all canonical samples', async () => {
  assert.deepEqual(Object.keys(SAMPLE_URLS), TRACK_IDS)
  const engine = createAudioEngine()
  assert.throws(() => engine.trigger('kick'), /Initialize audio/)
  engine.dispose()
  await assert.rejects(engine.initialize(), /disposed/)
})

test('beat creation produces independent four-track Boolean arrays', () => {
  const first = createBeat()
  const second = createBeat()
  assert.equal(isValidBeat(first), true)
  assert.equal(first.bpm, 120)
  first.tracks.kick[0] = true
  assert.equal(first.tracks.snare[0], false)
  assert.equal(second.tracks.kick[0], false)
})

test('validation rejects noncanonical track, timing, and step data', () => {
  const changes = [
    (beat) => { beat.tracks.kick.pop() },
    (beat) => { beat.tracks.snare[0] = 1 },
    (beat) => { delete beat.tracks.clap },
    (beat) => { beat.tracks.extra = Array(16).fill(false) },
    (beat) => { beat.tracks.hihat = Array(16) },
    (beat) => { beat.bpm = 59 },
    (beat) => { beat.bpm = 181 },
    (beat) => { beat.bpm = 120.5 },
    (beat) => { beat.timeSignature = [3, 4] },
    (beat) => { beat.stepsPerBar = 32 },
  ]
  for (const change of changes) {
    const beat = createBeat()
    change(beat)
    assert.equal(isValidBeat(beat), false)
  }
  assert.throws(() => createBeat({ bpm: 200 }), TypeError)
})

test('browser and future adapters share one tap command and monotonic clock', () => {
  const received = []
  const input = createInputController({ onTap: (tap) => received.push(tap), now: () => 1234 })
  const browser = createTrackpadAdapter({ input, getSelectedTrack: () => 'kick' })
  browser.onPointerDown({ isPrimary: true, button: 0 })
  browser.onPointerDown({ isPrimary: false, button: 0 })
  browser.onPointerDown({ isPrimary: true, button: 2 })
  input.handleTap({ track: 'snare', source: 'test-hardware', timestampMs: 1250 })
  assert.deepEqual(received, [
    { type: 'tap', track: 'kick', source: 'browser-pointer', timestampMs: 1234 },
    { type: 'tap', track: 'snare', source: 'test-hardware', timestampMs: 1250 },
  ])
  assert.throws(() => input.handleTap({ track: 'tom', source: 'test' }), TypeError)
  assert.throws(() => input.handleTap({ track: 'kick', source: 'test', timestampMs: NaN }), TypeError)
})

test('timing preserves a four-beat bar across the supported tempo range', () => {
  assert.equal(getStepDurationMs(120), 125)
  assert.equal(getBarDurationMs(120), 2000)
  assert.equal(getBarDurationMs(60), 4000)
  assert.equal(getBarDurationMs(180), 60_000 / 180 * 4)
  assert.throws(() => getStepDurationMs(0), RangeError)
})

test('all four packaged samples contain non-silent mono PCM audio', async () => {
  const contents = []
  for (const track of TRACK_IDS) {
    const wav = await readFile(new URL(`../public/sounds/${track}.wav`, import.meta.url))
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
    assert.equal(wav.toString('ascii', 8, 12), 'WAVE')
    assert.equal(wav.readUInt16LE(20), 1)
    assert.equal(wav.readUInt16LE(22), 1)
    assert.equal(wav.readUInt32LE(24), 44_100)
    assert.equal(wav.readUInt16LE(34), 16)
    assert.equal(wav.readUInt32LE(40), wav.length - 44)
    assert.ok(wav.subarray(44).some((byte) => byte !== 0))
    contents.push(wav.toString('base64'))
  }
  assert.equal(new Set(contents).size, 4)
})
