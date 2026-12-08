import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { assertValidBeat, createBeat, TRACK_IDS } from '../src/beat/beat.js'
import { createStarterBeat, STARTER_BPM } from '../src/beat/starterPreset.js'
import { createSequencerController } from '../src/beat/sequencerController.js'
import {
  ACTIVE_KIT_ID, FALLBACK_KIT_ID, getKitLoadOrder, KITS, MASTER_GAIN_DB, resolveKitUrls, SAMPLE_URLS, TRACK_GAIN_DB,
} from '../src/audio/samples.js'
import { EXPORT_DURATIONS_SECONDS, EXPORT_SAMPLE_RATE, renderBeatToWav } from '../src/audio/beatExporter.js'
import { measure, parseWav, toMono } from '../scripts/starter-kit-lib.mjs'

const MAX_SECONDS = { kick: 0.8, snare: 0.5, hihat: 0.2, clap: 0.5 }
const kitUrl = (kit, track) => new URL(`../public/sounds/kits/${kit}/${track}.wav`, import.meta.url)

test('starter kit WAVs are valid mono 44.1 kHz 16-bit PCM with RIFF/WAVE headers', async () => {
  for (const track of TRACK_IDS) {
    const wav = await readFile(kitUrl('starter', track))
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
    assert.equal(wav.toString('ascii', 8, 12), 'WAVE')
    assert.equal(wav.toString('ascii', 12, 16), 'fmt ')
    assert.equal(wav.readUInt16LE(20), 1)
    assert.equal(wav.readUInt16LE(22), 1)
    assert.equal(wav.readUInt32LE(24), 44_100)
    assert.equal(wav.readUInt16LE(34), 16)
    assert.equal(wav.toString('ascii', 36, 40), 'data')
    assert.equal(wav.readUInt32LE(40), wav.length - 44)
    assert.equal(wav.readUInt32LE(4), wav.length - 8)
  }
})

test('starter kit samples are non-silent, distinct, short, clean-start, DC-free and unclipped', async () => {
  const seen = new Set()
  for (const track of TRACK_IDS) {
    const buffer = await readFile(kitUrl('starter', track))
    seen.add(buffer.toString('base64'))
    const mono = toMono(parseWav(buffer))
    const m = measure(mono)
    assert.ok(Number.isFinite(m.peakDb) && m.peakDb > -20, `${track} must be audible`)
    assert.ok(m.durationMs <= MAX_SECONDS[track] * 1000, `${track} duration ${m.durationMs} ms`)
    assert.ok(m.leadingSilenceMs <= 2, `${track} leading silence ${m.leadingSilenceMs} ms`)
    assert.ok(Math.abs(m.dcOffset) <= 0.0005, `${track} DC ${m.dcOffset}`)
    assert.ok(m.peakDb <= -0.85 && m.peakDb >= -1.5, `${track} peak ${m.peakDb} dBFS`)
    assert.equal(m.clippedSamples, 0)
  }
  assert.equal(seen.size, 4)
})

test('manifest has exactly the canonical track IDs for every kit and resolves base paths', () => {
  assert.deepEqual(Object.keys(SAMPLE_URLS), TRACK_IDS)
  assert.deepEqual(Object.keys(TRACK_GAIN_DB), TRACK_IDS)
  assert.deepEqual(TRACK_GAIN_DB, { kick: -3, snare: -6, hihat: -12, clap: -9 })
  assert.equal(ACTIVE_KIT_ID, 'starter')
  for (const kit of Object.keys(KITS)) assert.deepEqual(Object.keys(resolveKitUrls(kit)), TRACK_IDS)
  assert.equal(resolveKitUrls('starter', '/').kick, '/sounds/kits/starter/kick.wav')
  assert.equal(resolveKitUrls('starter', '/beatmaker/').hihat, '/beatmaker/sounds/kits/starter/hihat.wav')
  assert.equal(resolveKitUrls('procedural', '/a').clap, '/a/sounds/kits/procedural/clap.wav')
  assert.deepEqual(getKitLoadOrder('starter', 'procedural'), ['starter', 'procedural'])
  assert.deepEqual(getKitLoadOrder('procedural', 'procedural'), ['procedural'])
  assert.equal(FALLBACK_KIT_ID, 'procedural')
  assert.throws(() => resolveKitUrls('missing'), RangeError)
})

test('live playback and export both resolve the shared manifest (no hardcoded paths)', async () => {
  for (const file of ['audioEngine.js', 'beatExporter.js']) {
    const source = await readFile(new URL(`../src/audio/${file}`, import.meta.url), 'utf8')
    assert.match(source, /from '\.\/samples\.js'/)
    assert.match(source, /getSlotSoundCandidates|resolveBeatSoundCandidates/)
    assert.match(source, /MASTER_GAIN_DB/)
    assert.doesNotMatch(source, /sounds\//)
  }
  for (const file of ['../src/App.jsx']) {
    assert.doesNotMatch(await readFile(new URL(file, import.meta.url), 'utf8'), /sounds\//)
  }
})

test('starter preset is a valid canonical beat with the intended steps and empty createBeat', () => {
  const beat = createStarterBeat()
  assert.equal(assertValidBeat(beat), beat)
  assert.equal(beat.bpm, STARTER_BPM)
  assert.equal(beat.bpm, 92)
  const active = (track) => beat.tracks[track].flatMap((on, i) => (on ? [i + 1] : []))
  assert.deepEqual(active('kick'), [1, 4, 7, 11, 15])
  assert.deepEqual(active('snare'), [5, 13])
  assert.deepEqual(active('hihat'), [1, 3, 5, 7, 9, 11, 13, 15, 16])
  assert.deepEqual(active('clap'), [13])
  assert.notEqual(createStarterBeat().tracks, beat.tracks)
  assert.ok(TRACK_IDS.every((track) => createBeat().tracks[track].every((on) => on === false)))
})

test('preset loads through the sequencer command boundary and respects the recording lock', () => {
  const seen = []
  let locked = false
  const scheduler = { setBeat: (beat) => seen.push(beat), play() {}, stop() {}, dispose() {} }
  const changes = []
  const sequencer = createSequencerController({
    initialBeat: createBeat(), scheduler, onBeatChange: (beat) => changes.push(beat), isEditingLocked: () => locked,
  })
  locked = true
  sequencer.loadBeat(createStarterBeat())
  assert.equal(changes.length, 0)
  locked = false
  sequencer.loadBeat(createStarterBeat())
  assert.equal(changes.length, 1)
  assert.equal(sequencer.getBeat().bpm, 92)
  assert.equal(seen.at(-1), sequencer.getBeat())
  assert.throws(() => sequencer.loadBeat({ nope: true }), TypeError)
})

// Minimal offline context that mixes through the real gain graph so peaks can be measured.
function createMixingContext(files) {
  return class MixingContext {
    constructor(channels, length, sampleRate) {
      Object.assign(this, { numberOfChannels: channels, length, sampleRate })
      this.destination = { kind: 'destination' }
      this.sources = []
    }
    async decodeAudioData(encoded) {
      const mono = toMono(parseWav(Buffer.from(encoded)))
      return { data: Float32Array.from(mono) }
    }
    createGain() {
      const node = { gain: { value: 1 }, connect: (target) => { node.target = target } }
      return node
    }
    createBufferSource() {
      const node = {
        connect: (target) => { node.target = target },
        start: (time) => { node.time = time },
        stop: (time) => { node.stopTime = time },
      }
      this.sources.push(node)
      return node
    }
    async startRendering() {
      const out = new Float32Array(this.length)
      for (const source of this.sources) {
        let gain = 1
        for (let node = source.target; node && node !== this.destination; node = node.target) gain *= node.gain.value
        const offset = Math.round(source.time * this.sampleRate)
        const data = source.buffer.data
        const end = source.stopTime === undefined ? data.length : Math.round((source.stopTime - source.time) * this.sampleRate)
        for (let i = 0; i < Math.min(data.length, end) && offset + i < this.length; i += 1) out[offset + i] += data[i] * gain
      }
      return { numberOfChannels: 2, length: this.length, sampleRate: this.sampleRate, getChannelData: () => out }
    }
  }
}

const fileFetch = async (url) => {
  const path = decodeURIComponent(new URL(url, 'file:///repo/public/').pathname).replace(/^\//, '')
  const bytes = await readFile(new URL(`../public/${path}`, import.meta.url))
  return { ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }
}

function peakOfWavBlob(wav) {
  const view = new DataView(wav)
  let peak = 0
  for (let offset = 44; offset < wav.byteLength; offset += 2) peak = Math.max(peak, Math.abs(view.getInt16(offset, true)))
  return peak / 32768
}

test('kick, snare, clap and hi-hat on the same step leave headroom below 0 dBFS', async () => {
  const beat = createBeat({ bpm: 120 })
  for (const track of TRACK_IDS) beat.tracks[track][0] = true
  const blob = await renderBeatToWav({
    beat, durationSeconds: 15, fetchImpl: fileFetch, OfflineAudioContextClass: createMixingContext(),
  })
  const peak = peakOfWavBlob(await blob.arrayBuffer())
  assert.ok(peak > 0.05, 'render must contain audio')
  assert.ok(peak < 0.9, `peak ${peak} must leave headroom`)
  assert.ok(20 * Math.log10(peak) < -0.9)
  assert.equal(MASTER_GAIN_DB, -6)
})

test('starter-kit exports keep exact duration and valid WAV headers for 15, 30 and 60 seconds', async () => {
  for (const durationSeconds of EXPORT_DURATIONS_SECONDS) {
    const blob = await renderBeatToWav({
      beat: createStarterBeat(), durationSeconds, fetchImpl: fileFetch, OfflineAudioContextClass: createMixingContext(),
    })
    const wav = await blob.arrayBuffer()
    const view = new DataView(wav)
    const frames = durationSeconds * EXPORT_SAMPLE_RATE
    assert.equal(new TextDecoder().decode(new Uint8Array(wav, 0, 4)), 'RIFF')
    assert.equal(new TextDecoder().decode(new Uint8Array(wav, 8, 4)), 'WAVE')
    assert.equal(view.getUint16(20, true), 1)
    assert.equal(view.getUint16(22, true), 2)
    assert.equal(view.getUint32(24, true), EXPORT_SAMPLE_RATE)
    assert.equal(view.getUint16(34, true), 16)
    assert.equal(view.getUint32(40, true), frames * 4)
    assert.equal(wav.byteLength, 44 + frames * 4)
    assert.ok(peakOfWavBlob(wav) < 1)
  }
})

test('export falls back to the procedural kit when the starter kit cannot load', async () => {
  const requested = []
  const blob = await renderBeatToWav({
    beat: createStarterBeat(),
    durationSeconds: 15,
    OfflineAudioContextClass: createMixingContext(),
    fetchImpl: async (url) => {
      requested.push(url)
      if (url.includes('/kits/starter/')) return { ok: false }
      return fileFetch(url)
    },
  })
  assert.equal(blob.size, 44 + 15 * EXPORT_SAMPLE_RATE * 4)
  assert.ok(requested.some((url) => url.includes('/kits/procedural/')))
  await assert.rejects(renderBeatToWav({
    beat: createStarterBeat(), durationSeconds: 15, OfflineAudioContextClass: createMixingContext(),
    fetchImpl: async () => ({ ok: false }),
  }), /Could not load/)
})

test('procedural fallback kit is byte-identical to the original samples', async () => {
  for (const track of TRACK_IDS) {
    const original = await readFile(new URL(`../public/sounds/${track}.wav`, import.meta.url))
    assert.ok(original.equals(await readFile(kitUrl('procedural', track))))
  }
})
