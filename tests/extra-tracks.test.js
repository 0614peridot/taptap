import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  addBeatTrack, assertValidBeat, createBeat, DEFAULT_EXTRA_TRACK_SOUND, getBeatSounds, getTrackIds, hasTrack,
  isCoreTrackId, isExtraTrackId, isTrackId, isValidBeat, MAX_EXTRA_TRACKS, MAX_TRACKS, normalizeBeat,
  pickExtraTrackSound, removeBeatTrack, replaceBeatTrack, setBeatTrackSound, toggleBeatStep, TRACK_IDS,
} from '../src/beat/beat.js'
import { createPresetBeat, PRESETS } from '../src/beat/presets.js'
import { createSequencerController } from '../src/beat/sequencerController.js'
import { createRecordingController } from '../src/beat/recordingController.js'
import { normalizeGeneratedBeat } from '../src/beat/generatedBeat.js'
import { createPlaybackScheduler } from '../src/audio/playbackScheduler.js'
import { createAudioEngine } from '../src/audio/audioEngine.js'
import { createExportSchedule, hasActiveSteps, renderBeatToWav } from '../src/audio/beatExporter.js'
import { getSlotSoundCandidates, MASTER_GAIN_DB, resolveBeatSoundCandidates } from '../src/audio/samples.js'
import { getSound } from '../src/audio/soundLibrary.js'
import { createInputController } from '../src/input/inputController.js'
import { toGeneratedBeatInput, validateModelOutput } from '../server/beatGenerator.js'
import { createBeatPromptController } from '../src/ai/generateBeatClient.js'
import { parseWav, toMono } from '../scripts/starter-kit-lib.mjs'

const row = (pattern) => Array.from(pattern, (cell) => cell === 'X')

function withExtras(count, beat = createBeat()) {
  let next = beat
  for (let i = 0; i < count; i += 1) next = addBeatTrack(next).beat
  return next
}

// ---------- Data model and validation ----------

test('track IDs: core tracks stay the hardware slots, extra IDs are well-formed and per beat', () => {
  assert.deepEqual(TRACK_IDS, ['kick', 'snare', 'hihat', 'clap'])
  assert.equal(MAX_TRACKS, 8)
  assert.equal(MAX_EXTRA_TRACKS, 4)
  for (const id of TRACK_IDS) assert.ok(isCoreTrackId(id) && isTrackId(id))
  for (const id of ['extra-1', 'extra-12']) assert.ok(isExtraTrackId(id) && isTrackId(id) && !isCoreTrackId(id))
  for (const id of ['extra-0', 'extra-', 'extra-01', 'tom', 'Extra-1', 1, null]) assert.equal(isTrackId(id), false, String(id))
  const beat = withExtras(1)
  assert.equal(hasTrack(beat, 'extra-1'), true)
  assert.equal(hasTrack(beat, 'extra-2'), false)
  assert.equal(hasTrack(beat, 'kick'), true)
})

test('validation accepts extras and stays backward compatible with four-track beats', () => {
  // New beats carry an empty extra list.
  assert.deepEqual(createBeat().extraTracks, [])
  // Older beats: no extraTracks field and even no sounds field are still valid.
  const legacy = createBeat()
  delete legacy.extraTracks
  assert.equal(isValidBeat(legacy), true)
  assert.deepEqual(getTrackIds(legacy), TRACK_IDS)
  delete legacy.sounds
  assert.equal(isValidBeat(legacy), true)
  assert.equal(normalizeBeat(legacy).sounds.kick, 'starter-kick')

  const beat = withExtras(4)
  assert.equal(isValidBeat(beat), true)
  assert.deepEqual(getTrackIds(beat), [...TRACK_IDS, 'extra-1', 'extra-2', 'extra-3', 'extra-4'])

  const invalid = [
    { ...beat, extraTracks: [...beat.extraTracks, 'extra-5'], tracks: { ...beat.tracks, 'extra-5': row('X'.repeat(16)) }, sounds: { ...beat.sounds, 'extra-5': 'perc-clave' } },
    { ...withExtras(1), extraTracks: ['extra-1', 'extra-1'] },
    { ...withExtras(1), extraTracks: ['tom'] },
    { ...withExtras(1), extraTracks: [] }, // tracks/sounds still hold extra-1
    { ...withExtras(1), tracks: { ...createBeat().tracks } }, // listed but has no row
    { ...withExtras(1), sounds: { ...createBeat().sounds } }, // sounds present but missing the extra
    { ...withExtras(1), sounds: { ...withExtras(1).sounds, 'extra-1': 'nope' } },
    { ...withExtras(1), tracks: { ...withExtras(1).tracks, 'extra-1': [true] } },
    { ...withExtras(1), extraTracks: 'extra-1' },
    { ...createBeat(), tracks: { ...createBeat().tracks, 'extra-1': row('X'.repeat(16)) } }, // unlisted row
  ]
  for (const candidate of invalid) assert.equal(isValidBeat(candidate), false, JSON.stringify(candidate.extraTracks))

  // normalizeBeat fills a missing extra sound with the default extra sound.
  const partial = withExtras(1)
  const { 'extra-1': _dropped, ...coreSounds } = partial.sounds
  assert.equal(normalizeBeat({ ...partial, sounds: coreSounds }).sounds['extra-1'], DEFAULT_EXTRA_TRACK_SOUND)
})

test('add/remove keep deterministic order, number new IDs above the highest, cap at 8 and protect core tracks', () => {
  let beat = createBeat()
  const added = []
  for (let i = 0; i < MAX_EXTRA_TRACKS; i += 1) {
    const result = addBeatTrack(beat)
    beat = result.beat
    added.push(result.trackId)
  }
  assert.deepEqual(added, ['extra-1', 'extra-2', 'extra-3', 'extra-4'])
  // Default sounds: unused percussion first, all distinct.
  assert.deepEqual(added.map((id) => beat.sounds[id]), ['perc-cowbell', 'perc-tom-low', 'perc-tom-high', 'perc-conga'])
  assert.throws(() => addBeatTrack(beat), RangeError)

  beat = removeBeatTrack(beat, 'extra-2')
  assert.deepEqual(beat.extraTracks, ['extra-1', 'extra-3', 'extra-4'])
  assert.equal(beat.tracks['extra-2'], undefined)
  assert.equal(beat.sounds['extra-2'], undefined)
  const again = addBeatTrack(beat, 'mel-bell')
  assert.equal(again.trackId, 'extra-5', 'a new ID is one above the highest existing extra ID')
  assert.deepEqual(again.beat.extraTracks, ['extra-1', 'extra-3', 'extra-4', 'extra-5'])
  assert.equal(again.beat.sounds['extra-5'], 'mel-bell')

  for (const core of TRACK_IDS) assert.throws(() => removeBeatTrack(beat, core), /Core tracks/)
  assert.throws(() => removeBeatTrack(beat, 'extra-2'), /Unknown drum track/)
  assert.throws(() => addBeatTrack(createBeat(), 'nope'), RangeError)

  // Existing edit helpers work on extras and reject tracks the beat does not have.
  let edited = toggleBeatStep(beat, 'extra-3', 4)
  assert.equal(edited.tracks['extra-3'][4], true)
  edited = setBeatTrackSound(edited, 'extra-3', 'perc-shaker')
  assert.equal(edited.sounds['extra-3'], 'perc-shaker')
  edited = replaceBeatTrack(edited, 'extra-3', Array(16).fill(false))
  assert.equal(edited.tracks['extra-3'].some(Boolean), false)
  assert.throws(() => toggleBeatStep(beat, 'extra-9', 0), /Unknown drum track/)
  assert.throws(() => setBeatTrackSound(beat, 'extra-9', 'perc-clave'), /Unknown drum track/)
})

test('pickExtraTrackSound skips sounds already used, then falls back to melodic sounds', () => {
  let beat = createBeat()
  for (const sound of ['perc-cowbell', 'perc-tom-low', 'perc-tom-high', 'perc-conga']) beat = addBeatTrack(beat, sound).beat
  beat = setBeatTrackSound(beat, 'kick', 'perc-shaker')
  beat = setBeatTrackSound(beat, 'snare', 'perc-clave')
  assert.equal(getSound(pickExtraTrackSound(beat)).category, 'melodic')
})

test('presets are still valid four-track beats with no extras', () => {
  for (const { id } of PRESETS) {
    const beat = assertValidBeat(createPresetBeat(id))
    assert.deepEqual(beat.extraTracks, [])
    assert.deepEqual(getTrackIds(beat), TRACK_IDS)
  }
})

// ---------- Commands ----------

function sequencerHarness(initialBeat = createBeat()) {
  let locked = false
  const scheduled = []
  const scheduler = {
    setBeat: (beat) => scheduled.push(beat), play() {}, stop() {}, dispose() {},
    previewTrackPattern: (track) => scheduled.push({ preview: track }),
  }
  const sequencer = createSequencerController({ initialBeat, scheduler, onBeatChange() {}, isEditingLocked: () => locked })
  return { sequencer, scheduled, lock: (value) => { locked = value } }
}

test('addTrack/removeTrack commands: limits, default sound, recording lock and core protection', () => {
  const { sequencer, lock } = sequencerHarness()
  assert.equal(sequencer.addTrack(), 'extra-1')
  assert.equal(sequencer.getBeat().sounds['extra-1'], 'perc-cowbell')
  assert.equal(sequencer.addTrack('mel-piano-chord'), 'extra-2')
  assert.equal(sequencer.getBeat().sounds['extra-2'], 'mel-piano-chord')
  assert.equal(sequencer.addTrack(), 'extra-3')
  assert.equal(sequencer.addTrack(), 'extra-4')
  assert.equal(sequencer.addTrack(), null, 'no ninth track')
  assert.equal(getTrackIds(sequencer.getBeat()).length, 8)
  assert.throws(() => sequencerHarness().sequencer.addTrack('nope'), RangeError)

  // Recording lock: nothing changes.
  lock(true)
  const before = sequencer.getBeat()
  assert.equal(sequencer.removeTrack('extra-1'), false)
  sequencer.toggleStep('extra-1', 0)
  sequencer.setTrackSound('extra-1', 'perc-clave')
  sequencer.clearTrack('extra-1')
  assert.equal(sequencer.getBeat(), before)
  lock(false)

  assert.equal(sequencer.removeTrack('kick'), false, 'core tracks cannot be removed')
  assert.equal(sequencer.removeTrack('extra-9'), false)
  assert.equal(sequencer.removeTrack('extra-1'), true)
  assert.deepEqual(sequencer.getBeat().extraTracks, ['extra-2', 'extra-3', 'extra-4'])
  lock(true)
  assert.equal(sequencer.addTrack(), null, 'adding is locked while recording')
  lock(false)
  assert.equal(sequencer.addTrack(), 'extra-5')
})

test('existing commands work for extra tracks and loading a beat replaces the extras', () => {
  const { sequencer, scheduled } = sequencerHarness()
  const id = sequencer.addTrack()
  sequencer.toggleStep(id, 3)
  assert.equal(sequencer.getBeat().tracks[id][3], true)
  sequencer.setTrackSound(id, 'perc-clave')
  assert.equal(sequencer.getBeat().sounds[id], 'perc-clave')
  assert.equal(scheduled.at(-1).sounds[id], 'perc-clave', 'the scheduler sees every change')
  sequencer.previewTrackPattern(id)
  assert.deepEqual(scheduled.at(-1), { preview: id })
  sequencer.clearTrack(id)
  assert.equal(sequencer.getBeat().tracks[id].some(Boolean), false)
  sequencer.loadPreset('house')
  assert.deepEqual(sequencer.getBeat().extraTracks, [])
  assert.throws(() => sequencer.toggleStep(id, 0), /Unknown drum track/)
})

test('recording captures and quantizes taps into an extra track', async () => {
  let beat = createBeat()
  let recorder
  const runs = []
  const sequencer = createSequencerController({
    initialBeat: beat, onBeatChange: (next) => { beat = next },
    scheduler: { setBeat() {}, stop() {}, play() {}, dispose() {} },
    isEditingLocked: () => recorder?.isActive() ?? false,
  })
  recorder = createRecordingController({ sequencer, scheduler: { start(run) { runs.push(run) }, stop() {}, dispose() {} }, onState() {} })
  const id = sequencer.addTrack()
  await assert.rejects(recorder.record('extra-7'), /Unknown drum track/)
  void recorder.record(id)
  assert.equal(recorder.isActive(), true)
  assert.equal(sequencer.removeTrack(id), false, 'remove is locked during a take')
  assert.equal(sequencer.addTrack(), null)
  runs[0].onWindow({ barStartMs: 1000, barEndMs: 3000 }) // 120 BPM: 125 ms steps
  assert.equal(recorder.captureTap({ track: 'kick', timestampMs: 1000 }), false, 'only the armed track records')
  assert.equal(recorder.captureTap({ track: id, timestampMs: 1000 }), true)
  assert.equal(recorder.captureTap({ track: id, timestampMs: 1500 }), true)
  runs[0].onComplete()
  assert.deepEqual(beat.tracks[id].map(Number).join(''), '1000100000000000')
  assert.equal(beat.tracks.kick.some(Boolean), false)
})

test('the shared input command accepts extra-track IDs from the Tap Pad', () => {
  const taps = []
  const input = createInputController({ onTap: (tap) => taps.push(tap), now: () => 5 })
  input.handleTap({ track: 'extra-2', source: 'browser-pointer' })
  assert.equal(taps[0].track, 'extra-2')
  assert.throws(() => input.handleTap({ track: 'tom', source: 'test' }), TypeError)
})

// ---------- Playback ----------

function playbackHarness() {
  const events = new Map()
  const hits = []
  const states = []
  const retained = []
  const assigned = []
  let id = 0
  const transport = {
    bpm: { value: 0 }, position: 0,
    scheduleRepeat(callback) { events.set(++id, callback); return id },
    clear: (eventId) => events.delete(eventId),
    start() {}, stop() {},
  }
  const scheduler = createPlaybackScheduler({
    audio: {
      initialize: async () => {}, trigger: (track, time) => hits.push({ track, time }), stopAll() {},
      setTrackSounds: (sounds) => assigned.push(sounds), retainTracks: (ids) => retained.push(ids),
    },
    tone: { getTransport: () => transport, getDraw: () => ({ schedule() {} }), immediate: () => 10 },
    onState: (state) => states.push(state),
    onAudioState() {},
  })
  return { scheduler, events, hits, states, retained, assigned, tick: (time) => [...events.values()].at(-1)(time) }
}

test('live playback triggers extra tracks with the core tracks and follows added/removed rows', async () => {
  const h = playbackHarness()
  let beat = withExtras(2)
  for (const track of getTrackIds(beat)) beat = toggleBeatStep(beat, track, 0)
  h.scheduler.setBeat(beat)
  assert.deepEqual(h.retained.at(-1), getTrackIds(beat))
  assert.equal(h.assigned.at(-1)['extra-2'], beat.sounds['extra-2'])
  await h.scheduler.play()
  h.tick(20)
  assert.deepEqual(h.hits.map(({ track }) => track), [...TRACK_IDS, 'extra-1', 'extra-2'])
  // Removing a row takes effect on the next pass of the loop.
  h.scheduler.setBeat(removeBeatTrack(beat, 'extra-1'))
  for (let step = 1; step < 16; step += 1) h.tick(20 + step)
  h.hits.length = 0
  h.tick(40)
  assert.deepEqual(h.hits.map(({ track }) => track), [...TRACK_IDS, 'extra-2'])
})

test('solo preview plays an extra row alone and stops when that row is removed', async () => {
  const h = playbackHarness()
  let beat = withExtras(1)
  beat = toggleBeatStep(toggleBeatStep(beat, 'extra-1', 0), 'kick', 0)
  h.scheduler.setBeat(beat)
  await h.scheduler.previewTrackPattern('extra-1')
  h.tick(20)
  assert.deepEqual(h.hits, [{ track: 'extra-1', time: 20 }])
  assert.equal(h.states.at(-1).soloTrack, 'extra-1')
  await assert.rejects(h.scheduler.previewTrackPattern('extra-3'), /Unknown drum track/)
  h.scheduler.setBeat(removeBeatTrack(beat, 'extra-1'))
  assert.deepEqual(h.states.at(-1), { status: 'idle', step: 0 })
})

// ---------- Audio engine (lazy loading) ----------

function fakeTone() {
  const calls = { buffers: [], players: [], hits: [] }
  const context = { state: 'running', sampleRate: 44_100 }
  const tone = {
    start: async () => {},
    getContext: () => context,
    immediate: () => 2,
    Volume: class { toDestination() { return this } dispose() {} },
    ToneAudioBuffer: class {
      constructor(url, onload, onerror) { Object.assign(this, { url, onload, onerror, settled: false }); calls.buffers.push(this) }
      load() { this.settled = true; this.onload(this) }
      fail() { this.settled = true; this.onerror(new Error('load failed')) }
      dispose() {}
    },
    Player: class {
      constructor(buffer) {
        const player = this
        Object.assign(this, { buffer, gainDb: undefined })
        this.volume = { set value(db) { player.gainDb = db } }
        calls.players.push(this)
      }
      connect() { return this }
      start(time) { calls.hits.push({ url: this.buffer.url, time, gainDb: this.gainDb }) }
      stop() {}
      dispose() {}
    },
  }
  const flush = async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve() }
  const loadAll = async () => { await flush(); for (const b of calls.buffers.filter((x) => !x.settled)) b.load(); await flush() }
  return { tone, calls, flush, loadAll }
}

test('extra-track sounds load lazily with their library gain; hits are skipped until loaded', async () => {
  const env = fakeTone()
  const audio = createAudioEngine({ tone: env.tone })
  const beat = addBeatTrack(createBeat(), 'perc-conga').beat
  audio.setTrackSounds(getBeatSounds(beat))
  assert.equal(env.calls.buffers.length, 0, 'nothing loads before initialization')
  const init = audio.initialize()
  await env.loadAll()
  await init
  assert.equal(env.calls.buffers.length, 5, 'four core sounds and the extra sound')
  audio.trigger('extra-1', 3)
  assert.match(env.calls.hits.at(-1).url, /perc-conga\.wav$/)
  assert.equal(env.calls.hits.at(-1).gainDb, getSound('perc-conga').gainDb)

  // Added after initialization: loads in the background; until then hits are skipped, not thrown.
  const more = addBeatTrack(beat, 'mel-bell').beat
  audio.setTrackSounds(getBeatSounds(more))
  assert.equal(audio.isReady('extra-2'), false)
  const before = env.calls.hits.length
  audio.trigger('extra-2', 4)
  assert.equal(env.calls.hits.length, before)
  await env.loadAll()
  assert.equal(audio.isReady('extra-2'), true)
  audio.trigger('extra-2', 5)
  assert.match(env.calls.hits.at(-1).url, /mel-bell\.wav$/)

  // Removed tracks are forgotten; core tracks are always kept.
  audio.retainTracks([...TRACK_IDS, 'extra-1'])
  assert.equal(audio.isReady('extra-2'), false)
  assert.equal(audio.isReady(), true)
  assert.throws(() => audio.trigger('extra-2', 6), /Initialize audio/)
  assert.throws(() => audio.trigger('tom', 6), /Unknown drum/)
})

test('an extra track whose sound fails to load falls back to a procedural kit sample by category', async () => {
  assert.deepEqual(getSlotSoundCandidates('extra-1', 'perc-conga').map(({ key }) => key), ['perc-conga', 'fallback:hihat'])
  assert.deepEqual(getSlotSoundCandidates('extra-1', 'kick-808').map(({ key }) => key), ['kick-808', 'fallback:kick'])
  assert.deepEqual(getSlotSoundCandidates('extra-1', 'mel-bell').map(({ key }) => key), ['mel-bell', 'fallback:clap'])
  const env = fakeTone()
  const audio = createAudioEngine({ tone: env.tone })
  audio.setTrackSounds(getBeatSounds(addBeatTrack(createBeat(), 'kick-808').beat))
  const init = audio.initialize()
  await env.flush()
  for (const buffer of env.calls.buffers) {
    if (buffer.url.includes('kick-808')) buffer.fail()
    else buffer.load()
  }
  await env.loadAll()
  await init
  assert.equal(audio.getActiveSounds()['extra-1'], 'fallback:kick')
})

// ---------- Export ----------

test('export schedule and active-step check include extra tracks', () => {
  let beat = withExtras(1)
  assert.equal(hasActiveSteps(beat), false)
  beat = toggleBeatStep(beat, 'extra-1', 4)
  assert.equal(hasActiveSteps(beat), true)
  const events = createExportSchedule(beat, 15)
  assert.deepEqual(events.slice(0, 1), [{ track: 'extra-1', timeSeconds: 0.5 }])
  assert.deepEqual(Object.keys(resolveBeatSoundCandidates(beat)), [...TRACK_IDS, 'extra-1'])
})

// Offline context that mixes through the real gain graph (with chokes) so peaks can be measured.
class MixingContext {
  constructor(channels, length, sampleRate) {
    Object.assign(this, { length, sampleRate, destination: { kind: 'destination' }, sources: [] })
  }
  async decodeAudioData(encoded) { return { data: Float32Array.from(toMono(parseWav(Buffer.from(encoded)))) } }
  createGain() { const node = { gain: { value: 1 }, connect: (target) => { node.target = target } }; return node }
  createBufferSource() {
    const node = { connect: (t) => { node.target = t }, start: (time) => { node.time = time }, stop: (time) => { node.stopTime = time } }
    this.sources.push(node)
    return node
  }
  async startRendering() {
    const out = new Float32Array(this.length)
    for (const source of this.sources) {
      let gain = 1
      for (let node = source.target; node && node !== this.destination; node = node.target) gain *= node.gain.value
      const offset = Math.round(source.time * this.sampleRate)
      const end = source.stopTime === undefined ? Infinity : Math.round((source.stopTime - source.time) * this.sampleRate)
      const { data } = source.buffer
      for (let i = 0; i < data.length && i < end && offset + i < this.length; i += 1) out[offset + i] += data[i] * gain
    }
    return { numberOfChannels: 2, length: this.length, sampleRate: this.sampleRate, getChannelData: () => out }
  }
}

const fileFetch = async (url) => {
  const bytes = await readFile(new URL(`../public/${url.replace(/^\//, '')}`, import.meta.url))
  return { ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }
}

function peakOf(wav) {
  const view = new DataView(wav)
  let peak = 0
  for (let offset = 44; offset < view.byteLength; offset += 2) peak = Math.max(peak, Math.abs(view.getInt16(offset, true)))
  return peak / 32768
}

test('a full-hit 8-row export (starter kit plus the default extra sounds) stays below 0 dBFS', async () => {
  let beat = withExtras(4)
  for (const track of getTrackIds(beat)) beat = toggleBeatStep(beat, track, 0)
  const context = { instance: null }
  class Recording extends MixingContext { constructor(...args) { super(...args); context.instance = this } }
  const blob = await renderBeatToWav({ beat, durationSeconds: 15, fetchImpl: fileFetch, OfflineAudioContextClass: Recording })
  const peak = peakOf(await blob.arrayBuffer())
  assert.equal(MASTER_GAIN_DB, -6, 'same master headroom as with four rows')
  assert.ok(peak > 0.3, `render must contain audio (${peak})`)
  assert.ok(peak < 0.999, `peak ${peak} must not clip`)
  // Every row plays: 8 sources on each bar's step 1.
  const firstBar = context.instance.sources.filter((source) => source.time === 0)
  assert.equal(firstBar.length, 8)
})

test('export chokes each extra row like a core row (monophonic per track)', async () => {
  let beat = addBeatTrack(createBeat(), 'mel-piano-chord').beat
  beat = toggleBeatStep(toggleBeatStep(beat, 'extra-1', 0), 'extra-1', 1)
  const holder = {}
  class Recording extends MixingContext { constructor(...args) { super(...args); holder.ctx = this } }
  await renderBeatToWav({ beat, durationSeconds: 15, fetchImpl: fileFetch, OfflineAudioContextClass: Recording })
  const [first, second] = holder.ctx.sources
  assert.equal(first.stopTime, second.time, 'the second hit cuts the first')
  assert.equal(Math.round(20 * Math.log10(first.target.gain.value) * 100) / 100, getSound('mel-piano-chord').gainDb)
})

// ---------- AI boundary ----------

test('normalizeGeneratedBeat builds extra tracks from { sound, pattern } rows and rejects bad ones', () => {
  const base = {
    name: 'Layered', bpm: 120,
    sounds: { kick: 'kick-house', snare: 'clap-big', hihat: 'hat-open', clap: 'mel-house-stab' },
    tracks: { kick: 'X...X...X...X...', snare: '....X.......X...', hihat: '..X...X...X...X.', clap: '...X......X..X..' },
  }
  const ok = normalizeGeneratedBeat({ ...base, extraTracks: [
    { sound: 'perc-conga', pattern: '..X...X...X..XX.' },
    { sound: 'mel-sub-bass', pattern: 'X...|.X..|X..X|....' },
  ] })
  assert.equal(ok.ok, true)
  assert.deepEqual(ok.beat.extraTracks, ['extra-1', 'extra-2'])
  assert.equal(ok.beat.sounds['extra-2'], 'mel-sub-bass')
  assert.equal(ok.beat.tracks['extra-1'].map(Number).join(''), '0010001000100110')
  assert.ok(isValidBeat(ok.beat))

  // No extras (older shape) still works and yields none.
  assert.deepEqual(normalizeGeneratedBeat(base).beat.extraTracks, [])
  // A canonical beat (what the server returns) round-trips with its extras.
  const again = normalizeGeneratedBeat(ok.beat)
  assert.equal(again.ok, true)
  assert.deepEqual(again.beat.tracks, ok.beat.tracks)
  assert.deepEqual(again.beat.sounds, ok.beat.sounds)

  const bad = [
    { ...base, extraTracks: Array.from({ length: 5 }, () => ({ sound: 'perc-clave', pattern: 'X'.repeat(16) })) },
    { ...base, extraTracks: [{ sound: 'nope', pattern: 'X'.repeat(16) }] },
    { ...base, extraTracks: [{ sound: 'perc-clave', pattern: 'X...' }] },
    { ...base, extraTracks: [null] },
    { ...base, extraTracks: 'perc-clave' },
  ]
  for (const input of bad) {
    const result = normalizeGeneratedBeat(input)
    assert.equal(result.ok, false)
    assert.ok(result.errors.every((error) => typeof error === 'string'))
  }
  assert.match(normalizeGeneratedBeat(bad[0]).errors[0], /at most 4/)
})

const modelOutput = {
  name: 'Afro Layers', bpm: 112,
  sounds: { kick: 'kick-punch', snare: 'snare-rim', hihat: 'perc-shaker', clap: 'clap-big' },
  pattern: { kick: 'X...|..X.|X...|..X.', snare: '....|X...|....|X...', hihat: 'XXXX|XXXX|XXXX|XXXX', clap: '....|....|....|X...' },
  extraTracks: [
    { sound: 'perc-conga', pattern: '..X.|..X.|.X..|X.X.' },
    { sound: 'perc-clave', pattern: 'X..X|..X.|..X.|X...' },
  ],
  explanation: 'Interlocking congas and clave.',
}

test('server: model extras become extra tracks; more than four are trimmed with a warning', () => {
  const result = validateModelOutput(modelOutput)
  assert.equal(result.ok, true)
  assert.deepEqual(result.beat.extraTracks, ['extra-1', 'extra-2'])
  assert.equal(result.beat.sounds['extra-2'], 'perc-clave')

  const six = { ...modelOutput, extraTracks: Array.from({ length: 6 }, () => modelOutput.extraTracks[0]) }
  const { input, warnings } = toGeneratedBeatInput(six)
  assert.equal(input.extraTracks.length, 4)
  assert.ok(warnings.some((warning) => /first 4 of 6/.test(warning)))
  const trimmed = validateModelOutput(six)
  assert.equal(trimmed.ok, true)
  assert.equal(trimmed.beat.extraTracks.length, 4)

  // Only extras with hits still count as a non-empty beat.
  const onlyExtras = { ...modelOutput, pattern: Object.fromEntries(TRACK_IDS.map((t) => [t, '....|....|....|....'])) }
  assert.equal(validateModelOutput(onlyExtras).ok, true)
  assert.equal(validateModelOutput({ ...modelOutput, extraTracks: [{ sound: 'nope', pattern: 'X'.repeat(16) }] }).ok, false)
})

test('client: loading a generated beat replaces the current extras through sequencer.loadBeat', async () => {
  const { sequencer } = sequencerHarness()
  sequencer.addTrack()
  sequencer.addTrack()
  sequencer.addTrack()
  const generated = validateModelOutput(modelOutput).beat
  const controller = createBeatPromptController({
    sequencer, isRecording: () => false, request: async () => ({ ok: true, beat: generated, explanation: '', warnings: [] }),
  })
  assert.equal((await controller.generate('afro')).ok, true)
  assert.deepEqual(sequencer.getBeat().extraTracks, ['extra-1', 'extra-2'])
  assert.equal(sequencer.getBeat().sounds['extra-1'], 'perc-conga')

  const plain = validateModelOutput({ ...modelOutput, extraTracks: [] }).beat
  assert.equal(controller.loadBeat(plain).ok, true)
  assert.deepEqual(getTrackIds(sequencer.getBeat()), TRACK_IDS)
})
