import test from 'node:test'
import assert from 'node:assert/strict'
import { createBeat, toggleBeatStep } from '../src/beat/beat.js'
import {
  createExportFilename,
  createExportSchedule,
  downloadWavBlob,
  encodeAudioBufferAsWav,
  EXPORT_SAMPLE_RATE,
  hasActiveSteps,
  renderBeatToWav,
} from '../src/audio/beatExporter.js'

test('export schedule repeats the canonical pattern at the current BPM and stops at the exact boundary', () => {
  let beat = toggleBeatStep(createBeat({ bpm: 120 }), 'kick', 0)
  beat = toggleBeatStep(beat, 'snare', 4)
  const events = createExportSchedule(beat, 15)
  assert.deepEqual(events.slice(0, 4), [
    { track: 'kick', timeSeconds: 0 },
    { track: 'snare', timeSeconds: 0.5 },
    { track: 'kick', timeSeconds: 2 },
    { track: 'snare', timeSeconds: 2.5 },
  ])
  assert.equal(events.filter(({ track }) => track === 'kick').length, 8)
  assert.equal(events.filter(({ track }) => track === 'snare').length, 8)
  assert.ok(events.every(({ timeSeconds }) => timeSeconds < 15))
  assert.equal(hasActiveSteps(beat), true)
  assert.equal(hasActiveSteps(createBeat()), false)
  assert.throws(() => createExportSchedule(beat, 10), /15, 30, or 60/)
})

test('WAV encoding writes stereo 16-bit PCM headers, interleaved samples and exact frame length', () => {
  const channels = [new Float32Array([-1, 0, 1]), new Float32Array([0.5, -0.5, 0])]
  const wav = encodeAudioBufferAsWav({
    numberOfChannels: 2,
    length: 3,
    sampleRate: EXPORT_SAMPLE_RATE,
    getChannelData: (channel) => channels[channel],
  })
  const bytes = new Uint8Array(wav)
  const view = new DataView(wav)
  assert.equal(new TextDecoder().decode(bytes.subarray(0, 4)), 'RIFF')
  assert.equal(new TextDecoder().decode(bytes.subarray(8, 12)), 'WAVE')
  assert.equal(view.getUint16(20, true), 1)
  assert.equal(view.getUint16(22, true), 2)
  assert.equal(view.getUint32(24, true), EXPORT_SAMPLE_RATE)
  assert.equal(view.getUint16(34, true), 16)
  assert.equal(view.getUint32(40, true), 12)
  assert.equal(wav.byteLength, 56)
  assert.equal(view.getInt16(44, true), -32_768)
  assert.equal(view.getInt16(46, true), 16_383)
  assert.equal(view.getInt16(48, true), 0)
  assert.equal(view.getInt16(50, true), -16_384)
  assert.equal(view.getInt16(52, true), 32_767)
})

test('offline export renders exact 15, 30, and 60-second WAVs across the BPM range', async () => {
  const calls = { contexts: [], starts: [], fetches: [] }
  class FakeOfflineAudioContext {
    constructor(channels, length, sampleRate) {
      this.numberOfChannels = channels
      this.length = length
      this.sampleRate = sampleRate
      this.destination = {}
      calls.contexts.push({ channels, length, sampleRate })
    }
    async decodeAudioData(encoded) { return { encoded } }
    createGain() {
      return { gain: { value: 1 }, connect() {} }
    }
    createBufferSource() {
      const source = {
        connect: () => {},
        start: (time) => calls.starts.push({ time, buffer: source.buffer }),
        stop() {},
      }
      return source
    }
    async startRendering() {
      const silent = new Float32Array(this.length)
      return {
        numberOfChannels: this.numberOfChannels,
        length: this.length,
        sampleRate: this.sampleRate,
        getChannelData: () => silent,
      }
    }
  }
  const cases = [
    { durationSeconds: 15, bpm: 60, expectedStarts: 4 },
    { durationSeconds: 30, bpm: 120, expectedStarts: 15 },
    { durationSeconds: 60, bpm: 180, expectedStarts: 45 },
  ]
  for (const { durationSeconds, bpm, expectedStarts } of cases) {
    const beat = toggleBeatStep(createBeat({ bpm }), 'kick', 0)
    const startsBefore = calls.starts.length
    const fetchesBefore = calls.fetches.length
    const blob = await renderBeatToWav({
      beat,
      durationSeconds,
      OfflineAudioContextClass: FakeOfflineAudioContext,
      fetchImpl: async (url) => {
        calls.fetches.push(url)
        return { ok: true, arrayBuffer: async () => new ArrayBuffer(1) }
      },
    })
    assert.deepEqual(calls.contexts.at(-1), {
      channels: 2,
      length: durationSeconds * EXPORT_SAMPLE_RATE,
      sampleRate: EXPORT_SAMPLE_RATE,
    })
    assert.equal(calls.fetches.length - fetchesBefore, 4)
    assert.equal(calls.starts.length - startsBefore, expectedStarts)
    assert.equal(blob.type, 'audio/wav')
    assert.equal(blob.size, 44 + durationSeconds * EXPORT_SAMPLE_RATE * 2 * 2)
  }
})

test('export rejects an empty beat and produces a safe informative filename', async () => {
  const beat = createBeat({ name: '  My First Beat!  ', bpm: 92 })
  await assert.rejects(renderBeatToWav({ beat, durationSeconds: 15 }), /Add at least one note/)
  assert.equal(createExportFilename(beat, 30), 'my-first-beat-92bpm-30s.wav')
  assert.throws(() => createExportFilename(beat, 45), /15, 30, or 60/)
})

test('download helper clicks a temporary named link and releases its object URL', () => {
  const calls = []
  const anchor = {
    click: () => calls.push('click'),
    remove: () => calls.push('remove'),
  }
  const documentRef = {
    createElement: (tag) => { assert.equal(tag, 'a'); return anchor },
    body: { append: (element) => { assert.equal(element, anchor); calls.push('append') } },
  }
  const urlApi = {
    createObjectURL: () => { calls.push('create'); return 'blob:test' },
    revokeObjectURL: (url) => { assert.equal(url, 'blob:test'); calls.push('revoke') },
  }
  const deferred = []
  downloadWavBlob(new Blob(), 'beat.wav', { documentRef, urlApi, defer: (callback) => deferred.push(callback) })
  assert.equal(anchor.href, 'blob:test')
  assert.equal(anchor.download, 'beat.wav')
  assert.deepEqual(calls, ['create', 'append', 'click', 'remove'])
  assert.equal(deferred.length, 1)
  deferred[0]()
  assert.deepEqual(calls, ['create', 'append', 'click', 'remove', 'revoke'])
})
