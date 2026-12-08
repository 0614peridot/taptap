import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  DEFAULT_TRACK_SOUNDS, getSound, getSoundCatalogForPrompt, getSoundsByCategory, isSoundId, SOUND_CATALOG,
  SOUND_CATEGORIES, SOUNDS,
} from '../src/audio/soundLibrary.js'
import {
  assertValidBeat, createBeat, getBeatSounds, isValidBeat, MAX_BPM, MIN_BPM, normalizeBeat, setBeatTrackSound,
  toggleBeatStep, TRACK_IDS,
} from '../src/beat/beat.js'
import { createPresetBeat, getPresetList, isPresetId, parsePatternRow, PRESETS } from '../src/beat/presets.js'
import { createStarterBeat } from '../src/beat/starterPreset.js'
import { createSequencerController } from '../src/beat/sequencerController.js'
import { normalizeGeneratedBeat } from '../src/beat/generatedBeat.js'
import { getSlotSoundCandidates, MASTER_GAIN_DB, resolveBeatSoundCandidates, resolveSoundUrl } from '../src/audio/samples.js'
import { createAudioEngine } from '../src/audio/audioEngine.js'
import { createPlaybackScheduler } from '../src/audio/playbackScheduler.js'
import { renderBeatToWav } from '../src/audio/beatExporter.js'
import { measure, parseWav, toMono } from '../scripts/starter-kit-lib.mjs'

const publicFile = (file) => new URL(`../public/${file}`, import.meta.url)
const MAX_SECONDS = { kick: 1.3, snare: 0.5, hat: 0.6, clap: 0.6, perc: 0.6, acid: 0.45, industrial: 1.2, melodic: 1.5 }

// ---------- Library integrity ----------

test('library has about 40 sounds with unique IDs, labels and every category non-empty', () => {
  assert.ok(SOUNDS.length >= 40, `only ${SOUNDS.length} sounds`)
  assert.equal(new Set(SOUNDS.map(({ id }) => id)).size, SOUNDS.length, 'IDs are unique')
  assert.equal(new Set(SOUNDS.map(({ label }) => label)).size, SOUNDS.length, 'labels are unique')
  assert.equal(new Set(SOUNDS.map(({ file }) => file)).size, SOUNDS.length, 'files are unique')
  const categoryIds = SOUND_CATEGORIES.map(({ id }) => id)
  for (const entry of SOUNDS) {
    assert.match(entry.id, /^[a-z0-9]+(-[a-z0-9]+)*$/)
    assert.ok(categoryIds.includes(entry.category), `${entry.id} has a known category`)
    assert.ok(entry.label.trim() && entry.description.trim())
    assert.ok(Number.isFinite(entry.gainDb) && entry.gainDb <= 0 && entry.gainDb >= -24)
    assert.ok(Object.isFrozen(entry))
  }
  for (const group of getSoundsByCategory()) assert.ok(group.sounds.length >= 3, `${group.id} has sounds`)
  for (const category of ['acid', 'industrial', 'melodic']) {
    assert.ok(SOUNDS.filter((entry) => entry.category === category).length >= 5)
  }
  assert.ok(SOUNDS.filter((entry) => entry.category === 'acid').every((entry) => entry.pitch), 'acid stabs are fixed pitch')
  assert.throws(() => getSound('nope'), RangeError)
  assert.equal(isSoundId('kick-808'), true)
  assert.equal(isSoundId('kick'), false)
})

test('every library file exists as a mono 44.1 kHz 16-bit PCM WAV, trimmed, faded, near -1 dBFS and unclipped', async () => {
  for (const entry of SOUNDS) {
    const wav = await readFile(publicFile(entry.file))
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF', entry.id)
    assert.equal(wav.toString('ascii', 8, 12), 'WAVE', entry.id)
    assert.equal(wav.toString('ascii', 12, 16), 'fmt ', entry.id)
    assert.equal(wav.readUInt16LE(20), 1, `${entry.id} is PCM`)
    assert.equal(wav.readUInt16LE(22), 1, `${entry.id} is mono`)
    assert.equal(wav.readUInt32LE(24), 44_100, `${entry.id} is 44.1 kHz`)
    assert.equal(wav.readUInt16LE(34), 16, `${entry.id} is 16-bit`)
    assert.equal(wav.toString('ascii', 36, 40), 'data', entry.id)
    assert.equal(wav.readUInt32LE(40), wav.length - 44, entry.id)
    const samples = toMono(parseWav(wav))
    const m = measure(samples)
    assert.ok(m.peakDb <= -0.85 && m.peakDb >= -1.5, `${entry.id} peak ${m.peakDb} dBFS`)
    assert.equal(m.clippedSamples, 0, `${entry.id} clips`)
    assert.ok(m.leadingSilenceMs <= 3, `${entry.id} leading silence ${m.leadingSilenceMs} ms`)
    assert.ok(Math.abs(m.dcOffset) <= 0.001, `${entry.id} DC ${m.dcOffset}`)
    assert.ok(m.durationMs <= MAX_SECONDS[entry.category] * 1000 + 1, `${entry.id} is ${m.durationMs} ms`)
    assert.ok(Math.abs(samples.at(-1)) < 0.01, `${entry.id} ends faded`)
  }
})

test('generated sounds are documented with a CC0 license and per-file sources', async () => {
  const license = await readFile(publicFile('sounds/library/LICENSE.md'), 'utf8')
  assert.match(license, /CC0 1\.0/)
  assert.match(license, /generate-library\.mjs/)
  const sources = await readFile(publicFile('sounds/library/SOURCES.md'), 'utf8')
  for (const entry of SOUNDS.filter(({ file }) => file.startsWith('sounds/library/'))) {
    assert.match(entry.file, new RegExp(`^sounds/library/${entry.category}/${entry.id}\\.wav$`))
    assert.ok(sources.includes(`\`${entry.id}\``), `${entry.id} listed in SOURCES.md`)
  }
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(pkg.scripts['generate:library'], 'node scripts/generate-library.mjs')
})

test('compact catalog and prompt text list every sound ID and nothing else', () => {
  assert.equal(SOUND_CATALOG.length, SOUNDS.length)
  for (const entry of SOUND_CATALOG) assert.equal('file' in entry || 'gainDb' in entry, false)
  const prompt = getSoundCatalogForPrompt()
  for (const entry of SOUNDS) assert.ok(prompt.includes(`- ${entry.id}: ${entry.label}`), entry.id)
  for (const category of SOUND_CATEGORIES) assert.ok(prompt.includes(`## ${category.label}`))
  assert.match(prompt, /acid-stab-c: Acid Stab C \(C2\)/)
})

// ---------- Beat model ----------

test('createBeat assigns the starter sounds; validation checks sound IDs and keeps old beats valid', () => {
  const beat = createBeat()
  assert.deepEqual(beat.sounds, { kick: 'starter-kick', snare: 'starter-snare', hihat: 'starter-hihat', clap: 'starter-clap' })
  assert.deepEqual(DEFAULT_TRACK_SOUNDS, beat.sounds)
  assert.notEqual(createBeat().sounds, beat.sounds, 'each beat owns its sounds object')
  assert.equal(createBeat({ sounds: { clap: 'acid-stab-c' } }).sounds.clap, 'acid-stab-c')
  assert.throws(() => createBeat({ sounds: { clap: 'missing' } }), TypeError)

  const invalid = [
    (b) => { b.sounds.kick = 'not-a-sound' },
    (b) => { delete b.sounds.snare },
    (b) => { b.sounds.tom = 'kick-808' },
    (b) => { b.sounds = [] },
    (b) => { b.sounds = null },
    (b) => { b.sounds.hihat = 3 },
  ]
  for (const change of invalid) {
    const b = createBeat()
    change(b)
    assert.equal(isValidBeat(b), false)
  }

  // Backward compatibility: a beat saved before `sounds` existed is still valid and gets the defaults.
  const legacy = createBeat()
  delete legacy.sounds
  assert.equal(isValidBeat(legacy), true)
  assert.deepEqual(getBeatSounds(legacy), DEFAULT_TRACK_SOUNDS)
  const normalized = normalizeBeat(legacy)
  assert.deepEqual(normalized.sounds, DEFAULT_TRACK_SOUNDS)
  assert.equal(legacy.sounds, undefined, 'the input is not mutated')
  assert.equal(normalizeBeat(normalized), normalized, 'a complete beat is returned unchanged')
  assert.deepEqual(normalizeBeat({ ...legacy, sounds: { clap: 'mel-bell' } }).sounds, { ...DEFAULT_TRACK_SOUNDS, clap: 'mel-bell' })
  assert.throws(() => normalizeBeat({ ...legacy, sounds: { clap: 'nope' } }), TypeError)
})

test('sound assignment keeps slot IDs and steps; step edits keep the sounds', () => {
  let beat = toggleBeatStep(createBeat(), 'clap', 3)
  beat = setBeatTrackSound(beat, 'clap', 'acid-stab-g')
  assert.equal(beat.sounds.clap, 'acid-stab-g')
  assert.deepEqual(Object.keys(beat.tracks), TRACK_IDS)
  assert.equal(beat.tracks.clap[3], true)
  assert.equal(toggleBeatStep(beat, 'kick', 0).sounds.clap, 'acid-stab-g')
  assert.throws(() => setBeatTrackSound(beat, 'tom', 'kick-808'), TypeError)
  assert.throws(() => setBeatTrackSound(beat, 'kick', 'nope'), RangeError)
})

// ---------- Commands ----------

function sequencerHarness(initialBeat = createBeat()) {
  const seen = []
  const changes = []
  let locked = false
  const scheduler = { setBeat: (beat) => seen.push(beat), play() {}, stop() {}, previewTrackPattern() {}, dispose() {} }
  const sequencer = createSequencerController({
    initialBeat, scheduler, onBeatChange: (beat) => changes.push(beat), isEditingLocked: () => locked,
  })
  return { sequencer, seen, changes, lock: (value) => { locked = value } }
}

test('setTrackSound goes through the command boundary and respects the recording lock', () => {
  const h = sequencerHarness()
  h.sequencer.toggleStep('snare', 4)
  const steps = h.sequencer.getBeat().tracks
  h.sequencer.setTrackSound('snare', 'ind-snare-crush')
  assert.equal(h.sequencer.getBeat().sounds.snare, 'ind-snare-crush')
  assert.equal(h.sequencer.getBeat().tracks, steps, 'steps are untouched')
  assert.equal(h.seen.at(-1), h.sequencer.getBeat(), 'the scheduler (and so the audio engine) sees the change')
  assert.equal(h.changes.at(-1), h.sequencer.getBeat())
  h.lock(true)
  h.sequencer.setTrackSound('snare', 'snare-tight')
  assert.equal(h.sequencer.getBeat().sounds.snare, 'ind-snare-crush', 'locked while recording')
  assert.equal(h.changes.length, 2)
  h.lock(false)
  assert.throws(() => h.sequencer.setTrackSound('snare', 'nope'), RangeError)
  assert.throws(() => h.sequencer.setTrackSound('tom', 'kick-808'), TypeError)
})

test('loadPreset loads BPM, sounds and pattern by ID and respects the recording lock', () => {
  const h = sequencerHarness()
  h.lock(true)
  h.sequencer.loadPreset('acid-house')
  assert.equal(h.changes.length, 0)
  h.lock(false)
  h.sequencer.loadPreset('acid-house')
  const beat = h.sequencer.getBeat()
  assert.equal(beat.name, 'Acid House')
  assert.equal(beat.bpm, 126)
  assert.equal(beat.sounds.clap, 'acid-stab-c')
  assert.deepEqual(beat.tracks.kick.flatMap((on, i) => (on ? [i] : [])), [0, 4, 8, 12])
  assert.equal(h.seen.at(-1), beat)
  assert.throws(() => h.sequencer.loadPreset('polka'), RangeError)
  // loadBeat still accepts older beats without sounds, normalized to the defaults.
  const legacy = createStarterBeat()
  delete legacy.sounds
  h.sequencer.loadBeat(legacy)
  assert.deepEqual(h.sequencer.getBeat().sounds, DEFAULT_TRACK_SOUNDS)
})

test('sequencer normalizes a legacy initial beat', () => {
  const legacy = createBeat()
  delete legacy.sounds
  const h = sequencerHarness(legacy)
  assert.deepEqual(h.sequencer.getBeat().sounds, DEFAULT_TRACK_SOUNDS)
  assert.deepEqual(h.seen[0].sounds, DEFAULT_TRACK_SOUNDS)
})

// ---------- Presets ----------

test('at least eight distinct genre presets, all valid, within the BPM range, with the starter beat kept', () => {
  assert.ok(PRESETS.length >= 8)
  assert.equal(new Set(PRESETS.map(({ id }) => id)).size, PRESETS.length)
  assert.equal(new Set(PRESETS.map(({ name }) => name)).size, PRESETS.length)
  for (const preset of PRESETS) {
    const beat = createPresetBeat(preset.id)
    assert.equal(assertValidBeat(beat), beat)
    assert.ok(beat.bpm >= MIN_BPM && beat.bpm <= MAX_BPM)
    assert.deepEqual(Object.keys(beat.sounds), TRACK_IDS)
    for (const track of TRACK_IDS) assert.ok(beat.tracks[track].some(Boolean), `${preset.id} ${track} has notes`)
    assert.notEqual(createPresetBeat(preset.id).tracks.kick, beat.tracks.kick, 'fresh arrays each call')
  }
  const ids = PRESETS.map(({ id }) => id)
  for (const id of ['starter', 'boom-bap', 'house', 'techno', 'industrial-techno', 'acid-house', 'trap', 'lo-fi', 'drum-and-bass', 'piano-house']) {
    assert.ok(ids.includes(id), id)
  }
  const used = new Set(PRESETS.flatMap(({ sounds }) => Object.values(sounds)).map((id) => getSound(id).category))
  for (const category of ['acid', 'industrial', 'melodic']) assert.ok(used.has(category), `a preset uses ${category}`)
  assert.equal(createStarterBeat().bpm, 92)
  assert.deepEqual(createStarterBeat().sounds, DEFAULT_TRACK_SOUNDS)
  assert.deepEqual(getPresetList()[0], { id: 'starter', name: 'Starter Beat', genre: 'Hip-hop', bpm: 92 })
  assert.equal(isPresetId('trap'), true)
  assert.throws(() => parsePatternRow('X...'), RangeError)
  assert.throws(() => createPresetBeat('nope'), RangeError)
})

// ---------- Live playback and export resolve the same sound ----------

function fakeTone() {
  const calls = { buffers: [], players: [], hits: [], stops: [] }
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
        this.buffer = buffer
        this.gainDb = undefined
        this.volume = { set value(db) { player.gainDb = db } }
        calls.players.push(this)
      }
      connect() { return this }
      start(time) { calls.hits.push({ url: this.buffer.url, time }) }
      stop(time) { calls.stops.push(time) }
      dispose() {}
    },
  }
  const flush = async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve() }
  const pending = () => calls.buffers.filter((buffer) => !buffer.settled)
  const loadAll = async () => { await flush(); for (const buffer of pending()) buffer.load(); await flush() }
  return { tone, calls, flush, pending, loadAll }
}

test('live playback and export resolve the same file and gain for every slot', async () => {
  const beat = createPresetBeat('industrial-techno')
  beat.sounds.hihat = 'kick-808' // any sound can go in any slot; resolution is per slot
  const candidates = resolveBeatSoundCandidates(beat)

  // Live: the engine loads and plays each slot's assigned sound at its library gain.
  const env = fakeTone()
  const audio = createAudioEngine({ tone: env.tone })
  audio.setTrackSounds(beat.sounds)
  const init = audio.initialize()
  await env.loadAll()
  await init
  const live = {}
  for (const track of TRACK_IDS) {
    audio.trigger(track, 3)
    const player = env.calls.players.find((p) => p.buffer.url === env.calls.hits.at(-1).url)
    live[track] = { url: env.calls.hits.at(-1).url, gainDb: player.gainDb }
  }

  // Export: the offline graph fetches each slot's file and applies the same gain.
  const fetched = []
  const gains = []
  class Ctx {
    constructor(channels, length, sampleRate) { Object.assign(this, { length, sampleRate, destination: {} }) }
    async decodeAudioData(bytes) { return { url: new TextDecoder().decode(bytes) } }
    createGain() { const node = { gain: { value: 1 }, connect() {} }; gains.push(node); return node }
    createBufferSource() {
      const source = { connect: (gain) => { source.gain = gain }, start: () => { exported.push(source) }, stop() {} }
      return source
    }
    async startRendering() { return { numberOfChannels: 2, length: this.length, sampleRate: this.sampleRate, getChannelData: () => new Float32Array(this.length) } }
  }
  const exported = []
  await renderBeatToWav({
    beat, durationSeconds: 15, OfflineAudioContextClass: Ctx,
    fetchImpl: async (url) => { fetched.push(url); return { ok: true, arrayBuffer: async () => new TextEncoder().encode(url).buffer } },
  })
  const exportedBySlot = {}
  for (const source of exported) {
    const gainDb = Math.round(20 * Math.log10(source.gain.gain.value) * 100) / 100
    const track = TRACK_IDS.find((id) => candidates[id][0].url === source.buffer.url)
    exportedBySlot[track] ??= { url: source.buffer.url, gainDb }
  }
  for (const track of TRACK_IDS) {
    const sound = getSound(beat.sounds[track])
    assert.equal(live[track].url, resolveSoundUrl(sound.id), `${track} live file`)
    assert.deepEqual(live[track], { url: candidates[track][0].url, gainDb: sound.gainDb })
    assert.deepEqual(exportedBySlot[track], live[track], `${track}: export matches live`)
  }
  assert.equal(Math.round(20 * Math.log10(gains[0].gain.value)), MASTER_GAIN_DB)
  assert.deepEqual(getSlotSoundCandidates('clap', 'mel-bell').map(({ key }) => key), ['mel-bell', 'fallback:clap'])
})

test('export falls back per slot to the procedural sample when a library sound cannot load', async () => {
  const beat = createPresetBeat('acid-house')
  const fetched = []
  class Ctx {
    constructor(channels, length, sampleRate) { Object.assign(this, { length, sampleRate, destination: {} }) }
    async decodeAudioData() { return {} }
    createGain() { return { gain: { value: 1 }, connect() {} } }
    createBufferSource() { return { connect() {}, start() {}, stop() {} } }
    async startRendering() { return { numberOfChannels: 2, length: this.length, sampleRate: this.sampleRate, getChannelData: () => new Float32Array(this.length) } }
  }
  await renderBeatToWav({
    beat, durationSeconds: 15, OfflineAudioContextClass: Ctx,
    fetchImpl: async (url) => { fetched.push(url); return url.includes('/acid/') ? { ok: false } : { ok: true, arrayBuffer: async () => new ArrayBuffer(1) } },
  })
  assert.ok(fetched.includes('/sounds/kits/procedural/clap.wav'))
  assert.ok(!fetched.some((url) => url.includes('procedural/kick')), 'other slots keep their sounds')
})

// ---------- Live sound switching ----------

test('switching a slot sound while playing keeps the old voice until the new one loads, with no extra hits', async () => {
  const env = fakeTone()
  const audio = createAudioEngine({ tone: env.tone })
  const init = audio.initialize()
  await env.loadAll()
  await init
  assert.equal(audio.isReady(), true)

  audio.setTrackSounds({ clap: 'acid-stab-c' })
  await env.flush()
  assert.equal(env.pending().length, 1, 'only the newly chosen sound loads, on demand')
  assert.match(env.pending()[0].url, /library\/acid\/acid-stab-c\.wav$/)
  assert.equal(audio.isReady('clap'), false, 'a tap waits for the new sound instead of failing silently')
  assert.equal(audio.isReady('kick'), true)
  audio.trigger('clap', 5) // a scheduled step during loading plays the previous sound exactly once
  assert.equal(env.calls.hits.length, 1)
  assert.match(env.calls.hits[0].url, /starter\/clap\.wav$/)

  env.pending()[0].load()
  await env.flush()
  assert.equal(audio.isReady('clap'), true)
  audio.trigger('clap', 6)
  assert.equal(env.calls.hits.length, 2)
  assert.match(env.calls.hits[1].url, /acid-stab-c\.wav$/)
  assert.equal(audio.getActiveSounds().clap, 'acid-stab-c')

  // Switching back to an already loaded sound is immediate and loads nothing.
  const buffersBefore = env.calls.buffers.length
  audio.setTrackSounds({ clap: 'starter-clap' })
  assert.equal(env.calls.buffers.length, buffersBefore)
  assert.equal(audio.isReady('clap'), true)

  // Two slots sharing one sound get independent voices, so same-time hits never collide.
  audio.setTrackSounds({ kick: 'starter-clap' })
  audio.trigger('kick', 7)
  audio.trigger('clap', 7)
  assert.equal(new Set(env.calls.players.filter((p) => p.buffer.url.endsWith('starter/clap.wav'))).size, 2)
})

test('a sound chosen before audio starts is preloaded by initialize; a pending load is awaited', async () => {
  const env = fakeTone()
  const audio = createAudioEngine({ tone: env.tone })
  audio.setTrackSounds({ kick: 'ind-kick-rumble' })
  assert.equal(env.calls.buffers.length, 0, 'nothing loads before a user gesture')
  const init = audio.initialize()
  await env.flush()
  assert.ok(env.pending().some((buffer) => buffer.url.endsWith('ind-kick-rumble.wav')))
  assert.ok(!env.calls.buffers.some((buffer) => buffer.url.endsWith('starter/kick.wav')), 'the unused default is not loaded')
  await env.loadAll()
  await init
  audio.setTrackSounds({ kick: 'kick-808' })
  const again = audio.initialize() // e.g. a tap while the new sound loads
  let settled = false
  void again.then(() => { settled = true })
  await env.flush()
  assert.equal(settled, false, 'initialize waits for the newly assigned sound')
  await env.loadAll()
  await again
  assert.equal(audio.getActiveSounds().kick, 'kick-808')
})

test('the playback scheduler syncs every beat change to the engine sounds', () => {
  const assigned = []
  const scheduler = createPlaybackScheduler({
    audio: { setTrackSounds: (sounds) => assigned.push(sounds), initialize: async () => {}, trigger() {}, stopAll() {} },
    onState() {}, onAudioState() {}, tone: {},
  })
  scheduler.setBeat(createPresetBeat('trap'))
  assert.deepEqual(assigned.at(-1), createPresetBeat('trap').sounds)
  const legacy = createBeat()
  delete legacy.sounds
  scheduler.setBeat(legacy)
  assert.deepEqual(assigned.at(-1), DEFAULT_TRACK_SOUNDS)
})

// ---------- Presets render without clipping ----------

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
  const bytes = await readFile(publicFile(url.replace(/^\//, '')))
  return { ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }
}

test('every preset exports a 15-second WAV that is audible and below 0 dBFS', async () => {
  for (const { id } of PRESETS) {
    const blob = await renderBeatToWav({ beat: createPresetBeat(id), durationSeconds: 15, fetchImpl: fileFetch, OfflineAudioContextClass: MixingContext })
    const view = new DataView(await blob.arrayBuffer())
    let peak = 0
    for (let offset = 44; offset < view.byteLength; offset += 2) peak = Math.max(peak, Math.abs(view.getInt16(offset, true)))
    peak /= 32768
    assert.ok(peak > 0.1, `${id} is audible (${peak})`)
    assert.ok(peak < 0.999, `${id} peak ${peak} clips`)
  }
})

// ---------- AI boundary ----------

test('normalizeGeneratedBeat accepts flexible rows and reports readable errors without throwing', () => {
  const good = normalizeGeneratedBeat(JSON.stringify({
    name: 'Acid Sunrise',
    bpm: 126.4,
    sounds: { kick: 'kick-house', snare: 'clap-big', hihat: 'hat-open', clap: 'acid-stab-c' },
    tracks: {
      kick: 'X...X...X...X...',
      snare: '....X.......X...',
      hihat: [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0],
      clap: 'XX.X ..X. X.XX ..X.',
    },
  }))
  assert.equal(good.ok, true)
  assert.equal(assertValidBeat(good.beat), good.beat)
  assert.equal(good.beat.bpm, 126)
  assert.equal(good.beat.name, 'Acid Sunrise')
  assert.equal(good.beat.sounds.clap, 'acid-stab-c')
  assert.equal(good.beat.tracks.hihat[2], true)
  assert.equal(good.beat.tracks.clap.filter(Boolean).length, 8)
  assert.ok(good.warnings.some((w) => /rounded/.test(w)))

  const partial = normalizeGeneratedBeat({ bpm: 90, tracks: { kick: 'X.......X.......' } })
  assert.equal(partial.ok, true)
  assert.deepEqual(partial.beat.sounds, DEFAULT_TRACK_SOUNDS)
  assert.equal(partial.beat.tracks.snare.some(Boolean), false)
  assert.ok(partial.warnings.length >= 4)

  const bad = normalizeGeneratedBeat({
    bpm: 300, sounds: { kick: 'kick-9000', tom: 'kick-808' }, tracks: { snare: 'X..', clap: [1, 2] },
  })
  assert.equal(bad.ok, false)
  assert.ok(bad.errors.some((e) => /bpm/.test(e)))
  assert.ok(bad.errors.some((e) => /kick-9000/.test(e)))
  assert.ok(bad.errors.some((e) => /tom/.test(e)))
  assert.ok(bad.errors.some((e) => /^snare/.test(e)))
  assert.deepEqual(normalizeGeneratedBeat('{oops').errors, ['The beat is not valid JSON.'])
  assert.equal(normalizeGeneratedBeat([]).ok, false)
  assert.equal(normalizeGeneratedBeat(null).ok, false)
})
