import test from 'node:test'
import assert from 'node:assert/strict'
import { createBeat, isValidBeat, setBeatBpm, toggleBeatStep, TRACK_IDS } from '../src/beat/beat.js'
import { createSequencerController } from '../src/beat/sequencerController.js'
import { createPlaybackScheduler } from '../src/audio/playbackScheduler.js'

function harness({ initialize = async () => {} } = {}) {
  const events = new Map()
  const draws = []
  const hits = []
  const states = []
  const audioStates = []
  const calls = { starts: 0, stops: 0, stopAll: 0, transports: 0 }
  let id = 0
  const transport = {
    bpm: { value: 0 }, position: '0:0:0',
    scheduleRepeat(callback, interval, start) {
      assert.equal(interval, '16n')
      assert.equal(start, 0)
      events.set(++id, callback)
      return id
    },
    clear: (eventId) => events.delete(eventId),
    start(time, offset) { calls.starts += 1; assert.equal(offset, 0) },
    stop(time) { calls.stops += 1; assert.equal(time, 10) },
  }
  const scheduler = createPlaybackScheduler({
    audio: { initialize, trigger: (track, time) => hits.push({ track, time }), stopAll: () => { calls.stopAll += 1 } },
    tone: {
      getTransport: () => { calls.transports += 1; return transport },
      getDraw: () => ({ schedule: (callback, time) => draws.push({ callback, time }) }),
      immediate: () => 10,
    },
    onState: (state) => states.push(state),
    onAudioState: (state) => audioStates.push(state),
  })
  scheduler.setBeat(createBeat())
  return { scheduler, transport, events, draws, hits, states, audioStates, calls }
}

test('every track/step toggles immutably and BPM updates preserve the entire pattern', () => {
  const original = createBeat()
  let beat = original
  for (const track of TRACK_IDS) {
    for (let step = 0; step < 16; step += 1) {
      beat = toggleBeatStep(beat, track, step)
      assert.equal(beat.tracks[track][step], true)
      assert.equal(isValidBeat(beat), true)
    }
  }
  assert.ok(TRACK_IDS.every((track) => original.tracks[track].every((step) => !step)))
  for (const bpm of [60, 90, 180]) {
    const updated = setBeatBpm(beat, bpm)
    assert.equal(updated.bpm, bpm)
    assert.equal(updated.tracks, beat.tracks)
  }
  beat = toggleBeatStep(beat, 'kick', 0)
  assert.equal(beat.tracks.kick[0], false)
  for (const bpm of [59, 181, 120.5, NaN, '120']) assert.throws(() => setBeatBpm(beat, bpm), RangeError)
  for (const step of [-1, 16, 1.5]) assert.throws(() => toggleBeatStep(beat, 'kick', step), RangeError)
  assert.throws(() => toggleBeatStep(beat, 'tom', 0), TypeError)
})

test('shared sequencer commands publish immediate edits and forward playback commands', async () => {
  const updates = []
  const commands = []
  const controller = createSequencerController({
    initialBeat: createBeat(), onBeatChange: (beat) => updates.push(beat),
    scheduler: {
      setBeat: (beat) => commands.push(beat), play: () => commands.push('play'),
      stop: () => commands.push('stop'), dispose: () => commands.push('dispose'),
    },
  })
  controller.toggleStep('clap', 15)
  controller.setBpm(90)
  assert.equal(updates[1].tracks.clap[15], true)
  assert.equal(updates[1].tracks, updates[0].tracks)
  assert.equal(commands[2], updates[1])
  await controller.play()
  controller.stop()
  controller.dispose()
  assert.deepEqual(commands.slice(-3), ['play', 'stop', 'dispose'])
})

test('one sixteenth-note event synchronizes four tracks across repeated one-bar loops', async () => {
  const h = harness()
  const beat = createBeat()
  for (const track of TRACK_IDS) beat.tracks[track][0] = true
  for (const step of [4, 8, 12]) beat.tracks.kick[step] = true
  h.scheduler.setBeat(beat)
  await h.scheduler.play()
  assert.equal(h.calls.transports, 1)
  assert.equal(h.events.size, 1)
  assert.equal(h.transport.loop, true)
  assert.equal(h.transport.loopStart, 0)
  assert.equal(h.transport.loopEnd, '1m')
  assert.equal(h.transport.timeSignature, 4)
  assert.equal(h.transport.bpm.value, 120)
  const tick = [...h.events.values()][0]
  for (let step = 0; step < 32; step += 1) tick(20 + step * 0.125)
  assert.deepEqual(h.hits.slice(0, 4), TRACK_IDS.map((track) => ({ track, time: 20 })))
  assert.deepEqual(h.hits.filter(({ track }) => track === 'kick').map(({ time }) => time),
    [20, 20.5, 21, 21.5, 22, 22.5, 23, 23.5])
  assert.equal(h.states.at(-1).step, 0, 'UI does not race ahead of audible hits')
  h.draws.forEach(({ callback }) => callback())
  assert.equal(h.states.at(-1).step, 15)
  assert.equal(h.draws[16].time, 22)
})

test('live edits and tempo changes affect subsequent scheduling without resetting the loop', async () => {
  const h = harness()
  let beat = toggleBeatStep(createBeat(), 'kick', 0)
  h.scheduler.setBeat(beat)
  await h.scheduler.play()
  const tick = [...h.events.values()][0]
  tick(20)
  beat = setBeatBpm(toggleBeatStep(beat, 'snare', 1), 90)
  const pattern = structuredClone(beat.tracks)
  h.scheduler.setBeat(beat)
  tick(20.125)
  assert.equal(h.transport.bpm.value, 90)
  assert.deepEqual(beat.tracks, pattern)
  assert.equal(h.calls.starts, 1)
  assert.equal(h.events.size, 1)
  assert.deepEqual(h.hits, [{ track: 'kick', time: 20 }, { track: 'snare', time: 20.125 }])
  h.scheduler.setBeat(toggleBeatStep(beat, 'kick', 0))
  for (let step = 2; step <= 16; step += 1) tick(20 + step)
  assert.equal(h.hits.length, 2, 'turning a step off removes its next hit')
})

test('repeated Play is idempotent; Stop cancels voices and stale callbacks; restart begins at step zero', async () => {
  const h = harness()
  h.scheduler.setBeat(toggleBeatStep(createBeat(), 'kick', 0))
  await Promise.all([h.scheduler.play(), h.scheduler.play()])
  assert.equal(h.calls.starts, 1)
  const oldTick = [...h.events.values()][0]
  oldTick(20)
  oldTick(20.125)
  h.transport.position = '0:2:1'
  h.scheduler.stop()
  assert.equal(h.calls.stopAll, 1)
  assert.equal(h.transport.position, 0)
  assert.equal(h.events.size, 0)
  assert.deepEqual(h.states.at(-1), { status: 'idle', step: 0 })
  await h.scheduler.play()
  oldTick(21)
  h.draws[1].callback()
  assert.deepEqual(h.states.at(-1), { status: 'playing', step: 0 },
    'a stale pre-Stop Draw callback cannot move the restarted playhead')
  const newTick = [...h.events.values()][0]
  newTick(22)
  assert.deepEqual(h.hits, [{ track: 'kick', time: 20 }, { track: 'kick', time: 22 }])
  assert.equal(h.events.size, 1)
  h.scheduler.dispose()
  await h.scheduler.play()
  newTick(23)
  assert.equal(h.hits.length, 2)
  assert.equal(h.events.size, 0)
})

test('Stop during audio loading cancels pending Play, and a later Play can recover', async () => {
  const resolvers = []
  const h = harness({ initialize: () => new Promise((resolve) => resolvers.push(resolve)) })
  const first = h.scheduler.play()
  h.scheduler.stop()
  const second = h.scheduler.play()
  resolvers[0]()
  await first
  assert.equal(h.events.size, 0)
  resolvers[1]()
  await second
  assert.equal(h.calls.starts, 1)
  assert.equal(h.events.size, 1)
})

test('activation failure reports an error, preserves steps, and permits retry', async () => {
  let fail = true
  const h = harness({ initialize: async () => { if (fail) throw new Error('blocked') } })
  const beat = toggleBeatStep(createBeat(), 'hihat', 0)
  h.scheduler.setBeat(beat)
  await h.scheduler.play()
  assert.match(h.audioStates.at(-1).error, /Playback could not start.*retry/)
  assert.equal(h.states.at(-1).status, 'idle')
  assert.equal(h.events.size, 0)
  fail = false
  await h.scheduler.play()
  ;[...h.events.values()][0](20)
  assert.deepEqual(h.hits, [{ track: 'hihat', time: 20 }])
})
