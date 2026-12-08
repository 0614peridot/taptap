import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import Anthropic from '@anthropic-ai/sdk'
import {
  buildBeatSchema, createBeatGenerator, createGenerateBeatMiddleware, MODEL, SYSTEM_PROMPT, validateModelOutput,
} from '../server/beatGenerator.js'
import { createBeatPromptController, requestGeneratedBeat } from '../src/ai/generateBeatClient.js'
import { createSequencerController } from '../src/beat/sequencerController.js'
import { createBeat, isValidBeat, MAX_BPM, TRACK_IDS } from '../src/beat/beat.js'
import { SOUND_CATALOG } from '../src/audio/soundLibrary.js'

const FAKE_KEY = 'sk-ant-test-not-a-real-key'

const goodOutput = {
  name: 'Steel Mill',
  bpm: 134,
  sounds: { kick: 'ind-kick-distorted', snare: 'ind-metal-clank', hihat: 'hat-closed', clap: 'ind-noise-burst' },
  pattern: { kick: 'X...|X...|X...|X...', snare: '....|X...|....|X...', hihat: '..X.|..X.|..X.|..X.', clap: '....|....|...X|....' },
  explanation: 'Distorted four-on-the-floor with clanking backbeats.',
}

function messageResponse({ output = goodOutput, text, stop_reason = 'end_turn' } = {}) {
  return {
    id: 'msg_test', type: 'message', role: 'assistant', model: MODEL, stop_reason,
    content: stop_reason === 'refusal' ? [] : [{ type: 'text', text: text ?? JSON.stringify(output) }],
    usage: { input_tokens: 10, output_tokens: 10 },
  }
}

function mockClient(impl) {
  const calls = []
  return {
    calls,
    client: { beta: { messages: { create: async (params) => { calls.push(params); return impl(params) } } } },
  }
}

function generatorWith(impl, apiKey = FAKE_KEY) {
  const mock = mockClient(impl)
  const keys = []
  const generator = createBeatGenerator({ getApiKey: () => apiKey, createClient: (key) => { keys.push(key); return mock.client } })
  return { generator, ...mock, keys }
}

// ---------- Schema and request shape ----------

test('schema uses library sound enums, four slots, strict objects and no unsupported numeric constraints', () => {
  const schema = buildBeatSchema()
  // extraTracks is new: the four core slots stay required, extra rows are an array (may be empty).
  assert.deepEqual(schema.required, ['name', 'bpm', 'sounds', 'pattern', 'extraTracks', 'explanation'])
  const extras = schema.properties.extraTracks
  assert.equal(extras.type, 'array')
  assert.equal(extras.maxItems, undefined, 'array length limits are not supported by structured outputs')
  assert.equal(extras.minItems, undefined)
  assert.match(extras.description, /0 to 4/)
  assert.deepEqual(extras.items.required, ['sound', 'pattern'])
  assert.equal(extras.items.additionalProperties, false)
  assert.deepEqual(extras.items.properties.sound.enum, SOUND_CATALOG.map(({ id }) => id))
  assert.match(SYSTEM_PROMPT, /extraTracks/)
  assert.equal(schema.additionalProperties, false)
  assert.equal(schema.properties.bpm.type, 'integer')
  assert.equal(schema.properties.bpm.minimum, undefined)
  for (const key of ['sounds', 'pattern']) {
    assert.deepEqual(schema.properties[key].required, TRACK_IDS)
    assert.equal(schema.properties[key].additionalProperties, false)
  }
  assert.deepEqual(schema.properties.sounds.properties.kick.enum, SOUND_CATALOG.map(({ id }) => id))
  assert.match(SYSTEM_PROMPT, /acid-stab-c/)
  assert.match(SYSTEM_PROMPT, /C minor/)
})

test('success: calls Opus 5.5 with structured output, fallback beta and cached system prompt; returns a valid beat', async () => {
  const { generator, calls, keys } = generatorWith(() => messageResponse())
  const { status, body } = await generator.generate('industrial techno')
  assert.equal(status, 200)
  assert.equal(body.ok, true)
  assert.ok(isValidBeat(body.beat))
  assert.equal(body.beat.name, 'Steel Mill')
  assert.equal(body.beat.bpm, 134)
  assert.equal(body.beat.sounds.kick, 'ind-kick-distorted')
  assert.deepEqual(body.beat.tracks.kick.map(Number).join(''), '1000100010001000')
  assert.equal(body.explanation, goodOutput.explanation)
  assert.deepEqual(keys, [FAKE_KEY])

  const [params] = calls
  assert.equal(params.model, 'claude-opus-5-5')
  assert.equal(params.max_tokens, 4000)
  assert.deepEqual(params.betas, ['server-side-fallback-2026-07-01'])
  assert.equal(params.fallbacks, 'default')
  assert.equal(params.thinking, undefined)
  assert.equal(params.output_config.effort, 'low')
  assert.equal(params.output_config.format.type, 'json_schema')
  assert.deepEqual(params.system[0].cache_control, { type: 'ephemeral' })
  assert.match(params.messages[0].content, /industrial techno/)
  assert.ok(!JSON.stringify(body).includes(FAKE_KEY), 'key never in the response')
})

test('BPM outside the slider range is clamped with a warning', async () => {
  const { generator } = generatorWith(() => messageResponse({ output: { ...goodOutput, bpm: 200 } }))
  const { body } = await generator.generate('drum and bass')
  assert.equal(body.beat.bpm, MAX_BPM)
  assert.ok(body.warnings.some((warning) => warning.includes('adjusted')))
})

test('refusal: stop_reason is checked before content and mapped to a friendly 422', async () => {
  const { generator } = generatorWith(() => messageResponse({ stop_reason: 'refusal' }))
  const { status, body } = await generator.generate('something')
  assert.equal(status, 422)
  assert.equal(body.code, 'refusal')
  assert.match(body.error, /declined/)
})

test('invalid schema output (unknown sound, bad row length, non-JSON, empty) is rejected', async () => {
  const cases = [
    { ...goodOutput, sounds: { ...goodOutput.sounds, kick: 'cowbell-9000' } },
    { ...goodOutput, pattern: { ...goodOutput.pattern, kick: 'X...X...' } },
    { ...goodOutput, pattern: Object.fromEntries(TRACK_IDS.map((t) => [t, '....|....|....|....'])) },
  ]
  for (const output of cases) {
    const { generator } = generatorWith(() => messageResponse({ output }))
    const { status, body } = await generator.generate('techno')
    assert.equal(status, 502)
    assert.equal(body.ok, false)
    assert.equal(body.code, 'invalid_output')
  }
  const { generator } = generatorWith(() => messageResponse({ text: 'not json' }))
  assert.equal((await generator.generate('techno')).body.code, 'invalid_output')
  assert.equal(validateModelOutput(null).ok, false)
})

test('missing key: clear 503 without creating a client', async () => {
  const { generator, calls, keys } = generatorWith(() => messageResponse(), '')
  const { status, body } = await generator.generate('techno')
  assert.equal(status, 503)
  assert.equal(body.code, 'missing_key')
  assert.match(body.error, /ANTHROPIC_API_KEY/)
  assert.match(body.error, /\.env\.local/)
  assert.equal(calls.length, 0)
  assert.equal(keys.length, 0)
})

test('typed SDK errors map to user-facing messages', async () => {
  const headers = new Headers()
  const cases = [
    [new Anthropic.AuthenticationError(401, { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, 'invalid x-api-key', headers), 401, 'auth', /API key invalid/],
    [new Anthropic.RateLimitError(429, { type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } }, 'slow down', headers), 429, 'rate_limit', /Rate limited/],
    [Anthropic.APIError.generate(402, { type: 'error', error: { type: 'billing_error', message: 'no credits' } }, 'no credits', headers), 402, 'billing', /credits/],
    [new Anthropic.APIConnectionError({ message: 'offline' }), 502, 'connection', /reach/],
  ]
  for (const [error, status, code, pattern] of cases) {
    const { generator } = generatorWith(() => { throw error })
    const result = await generator.generate('techno')
    assert.equal(result.status, status, code)
    assert.equal(result.body.code, code)
    assert.match(result.body.error, pattern)
    assert.ok(!JSON.stringify(result.body).includes(FAKE_KEY))
  }
})

test('prompt validation rejects empty and overly long prompts without calling the API', async () => {
  const { generator, calls } = generatorWith(() => messageResponse())
  assert.equal((await generator.generate('   ')).status, 400)
  assert.equal((await generator.generate('x'.repeat(301))).status, 400)
  assert.equal(calls.length, 0)
})

// ---------- HTTP middleware ----------

function fakeRequest(method, body) {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(body)])
  req.method = method
  return req
}
function fakeResponse() {
  const headers = {}
  let resolve
  const done = new Promise((r) => { resolve = r })
  const res = {
    statusCode: 200,
    setHeader: (name, value) => { headers[name.toLowerCase()] = value },
    end: (text) => resolve({ status: res.statusCode, headers, body: JSON.parse(text) }),
  }
  return { res, done }
}

async function call(middleware, method, body) {
  const { res, done } = fakeResponse()
  await middleware(fakeRequest(method, body), res)
  return done
}

test('middleware: POST JSON in, JSON out; other methods 405; bad JSON 400', async () => {
  const { generator } = generatorWith(() => messageResponse())
  const middleware = createGenerateBeatMiddleware(generator)
  const ok = await call(middleware, 'POST', JSON.stringify({ prompt: 'acid house' }))
  assert.equal(ok.status, 200)
  assert.equal(ok.body.ok, true)
  assert.match(ok.headers['content-type'], /application\/json/)
  assert.equal((await call(middleware, 'GET')).status, 405)
  assert.equal((await call(middleware, 'POST', '{bad')).status, 400)
})

// ---------- Client flow ----------

function fakeSequencer(locked = () => false) {
  const scheduler = { setBeat() {}, play() {}, stop() {}, dispose() {}, previewTrackPattern() {} }
  return createSequencerController({ initialBeat: createBeat(), scheduler, onBeatChange() {}, isEditingLocked: locked })
}

async function serverBeat(output = goodOutput) {
  const { generator } = generatorWith(() => messageResponse({ output }))
  return (await generator.generate('techno')).body
}

function fetchReturning(status, payload) {
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, init })
    return { ok: status >= 200 && status < 300, status, json: async () => payload }
  }
  return { fetchImpl, calls }
}

test('client: a valid beat loads through sequencer.loadBeat', async () => {
  const payload = await serverBeat()
  const { fetchImpl, calls } = fetchReturning(200, payload)
  const sequencer = fakeSequencer()
  let loadCalls = 0
  const tracked = { ...sequencer, loadBeat: (beat) => { loadCalls++; sequencer.loadBeat(beat) } }
  const controller = createBeatPromptController({
    sequencer: tracked, isRecording: () => false, request: (prompt) => requestGeneratedBeat(prompt, { fetchImpl }),
  })
  const result = await controller.generate('industrial techno')
  assert.equal(result.ok, true)
  assert.equal(loadCalls, 1)
  assert.equal(sequencer.getBeat().name, 'Steel Mill')
  assert.equal(sequencer.getBeat().bpm, 134)
  assert.equal(calls[0].url, '/api/generate-beat')
  assert.equal(calls[0].init.method, 'POST')
  assert.deepEqual(JSON.parse(calls[0].init.body), { prompt: 'industrial techno' })
  // "Load again" reloads an earlier beat through the same command.
  sequencer.setBpm(90)
  assert.equal(controller.loadBeat(result.beat).ok, true)
  assert.equal(sequencer.getBeat().bpm, 134)
})

test('client: an invalid beat or an error response leaves the current beat untouched', async () => {
  const payload = await serverBeat()
  const broken = { ...payload, beat: { ...payload.beat, sounds: { ...payload.beat.sounds, kick: 'nope' } } }
  for (const [status, body] of [[200, broken], [502, { ok: false, error: 'Claude returned an invalid beat.' }], [503, { ok: false, code: 'missing_key', error: 'add ANTHROPIC_API_KEY' }]]) {
    const sequencer = fakeSequencer()
    const before = sequencer.getBeat()
    const { fetchImpl } = fetchReturning(status, body)
    const controller = createBeatPromptController({ sequencer, isRecording: () => false, request: (p) => requestGeneratedBeat(p, { fetchImpl }) })
    const result = await controller.generate('techno')
    assert.equal(result.ok, false)
    assert.ok(result.error)
    assert.equal(sequencer.getBeat(), before)
  }
})

test('client: requests are blocked while recording, and a beat arriving mid-recording is not loaded', async () => {
  const sequencer = fakeSequencer()
  const before = sequencer.getBeat()
  let requests = 0
  const blocked = createBeatPromptController({ sequencer, isRecording: () => true, request: async () => { requests++; return { ok: false } } })
  const result = await blocked.generate('techno')
  assert.equal(result.ok, false)
  assert.match(result.error, /recording/)
  assert.equal(requests, 0)

  let recording = false
  const payload = await serverBeat()
  const lockedSequencer = fakeSequencer(() => recording)
  const original = lockedSequencer.getBeat()
  const late = createBeatPromptController({
    sequencer: lockedSequencer, isRecording: () => recording,
    request: async (prompt) => { recording = true; return requestGeneratedBeat(prompt, fetchReturning(200, payload)) },
  })
  const lateResult = await late.generate('techno')
  assert.equal(lateResult.ok, false)
  assert.equal(lockedSequencer.getBeat(), original)
  assert.equal(sequencer.getBeat(), before)
})

test('client: a second request while one is in flight is rejected', async () => {
  const sequencer = fakeSequencer()
  let release
  const controller = createBeatPromptController({
    sequencer, isRecording: () => false, request: () => new Promise((resolve) => { release = resolve }),
  })
  const first = controller.generate('techno')
  assert.equal(controller.isBusy(), true)
  const second = await controller.generate('house')
  assert.equal(second.ok, false)
  release({ ok: false, error: 'x' })
  await first
  assert.equal(controller.isBusy(), false)
})

// ---------- Key safety ----------

async function listFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  const files = await Promise.all(entries.map((entry) => entry.isDirectory() ? listFiles(join(dir, entry.name)) : [join(dir, entry.name)]))
  return files.flat()
}

test('the client bundle and client sources never contain an API key or reference the server module', async () => {
  const sources = await listFiles(new URL('../src', import.meta.url).pathname)
  for (const file of sources.filter((f) => /\.(js|jsx|css|html)$/.test(f))) {
    const text = await readFile(file, 'utf8')
    assert.ok(!text.includes('sk-ant'), `${file} contains sk-ant`)
    assert.ok(!text.includes('ANTHROPIC_API_KEY'), `${file} references the key name`)
    assert.ok(!/@anthropic-ai\/sdk|server\/beatGenerator/.test(text), `${file} imports server code`)
  }
  const config = await readFile(new URL('../vite.config.js', import.meta.url), 'utf8')
  assert.ok(!/define\s*:/.test(config), 'vite config does not define client constants')
  assert.ok(!/VITE_ANTHROPIC/.test(config))

  const dist = new URL('../dist', import.meta.url).pathname
  const hasDist = await stat(dist).then(() => true, () => false)
  if (!hasDist) return
  for (const file of await listFiles(dist)) {
    if (!/\.(js|html|css|map|json|txt)$/.test(file)) continue
    const text = await readFile(file, 'utf8')
    assert.ok(!text.includes('sk-ant'), `${file} contains sk-ant`)
    assert.ok(!text.includes('ANTHROPIC_API_KEY'), `${file} references ANTHROPIC_API_KEY`)
  }
})
