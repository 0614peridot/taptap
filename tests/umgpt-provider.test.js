import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import OpenAI from 'openai'
import { buildBeatSchema, createBeatGenerator, DEFAULT_UMGPT_BASE_URL, DEFAULT_UMGPT_MODEL, MODEL, SYSTEM_PROMPT } from '../server/beatGenerator.js'
import { requestGeneratedBeat } from '../src/ai/generateBeatClient.js'
import { isValidBeat } from '../src/beat/beat.js'

// All clients are mocks: no test makes a real network call to either provider.
const UMGPT_KEY = 'umgpt-test-not-a-real-key'
const ANTHROPIC_KEY = 'sk-ant-test-not-a-real-key'
const BASE_URL = 'https://gateway.example.test/v1'
const UMGPT_ENV = { UMGPT_API_KEY: UMGPT_KEY, UMGPT_BASE_URL: BASE_URL }

const goodOutput = {
  name: 'Diag Groove',
  bpm: 122,
  sounds: { kick: 'kick-house', snare: 'snare-tight', hihat: 'hat-open', clap: 'clap-big' },
  pattern: { kick: 'X...|X...|X...|X...', snare: '....|....|....|....', hihat: '..X.|..X.|..X.|..X.', clap: '....|X...|....|X...' },
  extraTracks: [],
  explanation: 'House four-on-the-floor with offbeat open hats.',
}

function umgptResponse({ output = goodOutput, text, status = 'completed', incomplete, refusal = false, model = 'gpt-5.5-2026-11-01' } = {}) {
  const body = text ?? JSON.stringify(output)
  return {
    id: 'resp_test', object: 'response', model, status,
    incomplete_details: incomplete ? { reason: incomplete } : null,
    output: [{
      type: 'message', role: 'assistant',
      content: refusal ? [{ type: 'refusal', refusal: 'I cannot help with that.' }] : [{ type: 'output_text', text: body, annotations: [] }],
    }],
    output_text: refusal ? '' : body,
  }
}

function anthropicResponse() {
  return { id: 'msg', type: 'message', role: 'assistant', model: MODEL, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(goodOutput) }] }
}

function setup(env, { umgpt = () => umgptResponse(), anthropic = () => anthropicResponse() } = {}) {
  const umgptCalls = []
  const umgptConfigs = []
  const anthropicCalls = []
  const generator = createBeatGenerator({
    getEnv: () => env,
    createClient: () => ({ beta: { messages: { create: async (params) => { anthropicCalls.push(params); return anthropic(params) } } } }),
    createUmgptClient: (config) => {
      umgptConfigs.push(config)
      return { responses: { create: async (params) => { umgptCalls.push(params); return umgpt(params) } } }
    },
  })
  return { generator, umgptCalls, umgptConfigs, anthropicCalls }
}

const headers = new Headers()

// ---------- Success and request shape ----------

test('umgpt success: Responses API with strict JSON schema, returns a valid beat and provider info', async () => {
  const { generator, umgptCalls, umgptConfigs, anthropicCalls } = setup(UMGPT_ENV)
  const { status, body } = await generator.generate('deep house')
  assert.equal(status, 200)
  assert.equal(body.ok, true)
  assert.ok(isValidBeat(body.beat))
  assert.equal(body.beat.name, 'Diag Groove')
  assert.equal(body.beat.bpm, 122)
  assert.equal(body.provider, 'umgpt')
  assert.equal(body.providerLabel, 'U-M GPT')
  assert.equal(body.model, 'gpt-5.5-2026-11-01')
  assert.equal(anthropicCalls.length, 0)

  assert.deepEqual(umgptConfigs, [{ apiKey: UMGPT_KEY, baseURL: BASE_URL }])
  const [params] = umgptCalls
  assert.equal(params.model, DEFAULT_UMGPT_MODEL)
  assert.equal(params.instructions, SYSTEM_PROMPT)
  assert.match(params.input, /deep house/)
  assert.equal(params.text.format.type, 'json_schema')
  assert.equal(params.text.format.strict, true)
  assert.equal(params.text.format.name, 'tap_beat')
  assert.deepEqual(params.text.format.schema, buildBeatSchema())
  assert.ok(!JSON.stringify(body).includes(UMGPT_KEY), 'key never in the response')
})

test('umgpt: UMGPT_MODEL overrides the default and a trailing slash on the base URL is removed', async () => {
  const { generator, umgptCalls, umgptConfigs } = setup({ ...UMGPT_ENV, UMGPT_BASE_URL: `${BASE_URL}/`, UMGPT_MODEL: ' gpt-4.1 ' })
  assert.equal((await generator.generate('techno')).status, 200)
  assert.equal(umgptCalls[0].model, 'gpt-4.1')
  assert.equal(umgptConfigs[0].baseURL, BASE_URL)
})

test('umgpt: falls back to output items when output_text is missing', async () => {
  const { generator } = setup(UMGPT_ENV, { umgpt: () => ({ ...umgptResponse(), output_text: undefined }) })
  assert.equal((await generator.generate('techno')).status, 200)
})

test('schema is OpenAI strict-mode compatible: every object closed with all properties required', () => {
  const unsupported = ['minimum', 'maximum', 'minItems', 'maxItems', 'minLength', 'maxLength', 'pattern', 'format', 'oneOf', 'allOf', 'not']
  function check(node, path) {
    if (node.type === 'object') {
      assert.equal(node.additionalProperties, false, `${path} closes additionalProperties`)
      assert.deepEqual([...node.required].sort(), Object.keys(node.properties).sort(), `${path} requires every property`)
      for (const [key, child] of Object.entries(node.properties)) check(child, `${path}.${key}`)
    }
    if (node.type === 'array') check(node.items, `${path}[]`)
    for (const keyword of unsupported) {
      // "pattern" is a property name in the beat schema; only flag it as a keyword on non-objects.
      if (keyword === 'pattern' && node.type === 'object') continue
      assert.equal(node[keyword], undefined, `${path} has no ${keyword}`)
    }
  }
  check(buildBeatSchema(), 'root')
})

// ---------- Invalid output and refusals ----------

test('umgpt invalid output (non-JSON, unknown sound, bad row, empty pattern) is rejected with invalid_output', async () => {
  const outputs = [
    { text: 'not json' },
    { output: { ...goodOutput, sounds: { ...goodOutput.sounds, kick: 'cowbell-9000' } } },
    { output: { ...goodOutput, pattern: { ...goodOutput.pattern, kick: 'X...X...' } } },
    { output: { ...goodOutput, pattern: { kick: '....|....|....|....', snare: '....|....|....|....', hihat: '....|....|....|....', clap: '....|....|....|....' } } },
  ]
  for (const options of outputs) {
    const { generator } = setup(UMGPT_ENV, { umgpt: () => umgptResponse(options) })
    const { status, body } = await generator.generate('techno')
    assert.equal(status, 502)
    assert.equal(body.code, 'invalid_output')
    assert.match(body.error, /U-M GPT returned/)
  }
})

test('umgpt content filter (incomplete reason, refusal item, or 400 content_filter error) maps to refusal 422', async () => {
  const filterError = OpenAI.APIError.generate(400, { error: { code: 'content_filter', message: 'The response was filtered.' } }, 'filtered', headers)
  const impls = [
    () => umgptResponse({ status: 'incomplete', incomplete: 'content_filter', text: '' }),
    () => umgptResponse({ refusal: true }),
    () => { throw filterError },
  ]
  for (const umgpt of impls) {
    const { generator } = setup(UMGPT_ENV, { umgpt })
    const { status, body } = await generator.generate('techno')
    assert.equal(status, 422)
    assert.equal(body.code, 'refusal')
    assert.match(body.error, /U-M GPT declined/)
  }
})

test('umgpt length cut-off maps to incomplete 502', async () => {
  const { generator } = setup(UMGPT_ENV, { umgpt: () => umgptResponse({ status: 'incomplete', incomplete: 'max_output_tokens', text: '{"name":' }) })
  const { status, body } = await generator.generate('techno')
  assert.equal(status, 502)
  assert.equal(body.code, 'incomplete')
})

// ---------- Typed SDK errors ----------

test('umgpt typed OpenAI SDK errors map to the same codes as the Claude path', async () => {
  const cases = [
    [new OpenAI.AuthenticationError(401, { error: { message: 'Invalid API key' } }, 'Invalid API key', headers), 401, 'auth', /UMGPT_API_KEY/],
    [new OpenAI.RateLimitError(429, { error: { message: 'slow down' } }, 'slow down', headers), 429, 'rate_limit', /Rate limited/],
    [new OpenAI.PermissionDeniedError(403, { error: { message: 'no' } }, 'no', headers), 403, 'permission', /UMGPT_MODEL/],
    [new OpenAI.APIConnectionError({ message: 'offline' }), 502, 'connection', /reach the U-M GPT Toolkit/],
    [new OpenAI.APIConnectionTimeoutError(), 502, 'connection', /reach/],
    [new OpenAI.BadRequestError(400, { error: { message: 'Unsupported parameter' } }, 'bad', headers), 502, 'bad_request', /rejected the request: Unsupported parameter/],
    [new OpenAI.NotFoundError(404, { error: { message: 'model not found' } }, 'nf', headers), 502, 'bad_request', /UMGPT_MODEL/],
    [new OpenAI.InternalServerError(500, { error: { message: 'boom' } }, 'boom', headers), 503, 'overloaded', /busy/],
    [OpenAI.APIError.generate(400, { error: { code: 'content_policy_violation', message: 'blocked' } }, 'blocked', headers), 422, 'refusal', /declined/],
    [OpenAI.APIError.generate(402, { error: { message: 'quota' } }, 'quota', headers), 402, 'billing', /quota/],
    [new Error('unexpected'), 500, 'internal', /Something went wrong/],
  ]
  for (const [error, status, code, pattern] of cases) {
    const { generator } = setup(UMGPT_ENV, { umgpt: () => { throw error } })
    const result = await generator.generate('techno')
    assert.equal(result.status, status, code)
    assert.equal(result.body.code, code)
    assert.match(result.body.error, pattern)
    assert.ok(!JSON.stringify(result.body).includes(UMGPT_KEY))
  }
})

// ---------- Provider selection ----------

test('auto-selection: Anthropic when its key is set, else U-M GPT, else missing_key naming both options', async () => {
  const both = setup({ ANTHROPIC_API_KEY: ANTHROPIC_KEY, ...UMGPT_ENV })
  const bothResult = await both.generator.generate('techno')
  assert.equal(bothResult.body.provider, 'anthropic')
  assert.equal(bothResult.body.providerLabel, 'Claude')
  assert.equal(bothResult.body.model, MODEL)
  assert.equal(both.anthropicCalls.length, 1)
  assert.equal(both.umgptCalls.length, 0)

  const onlyUmgpt = setup({ ANTHROPIC_API_KEY: '  ', ...UMGPT_ENV })
  assert.equal((await onlyUmgpt.generator.generate('techno')).body.provider, 'umgpt')
  assert.equal(onlyUmgpt.anthropicCalls.length, 0)

  // Only the key is per-user: the gateway URL and model default when blank (the .env.example case).
  const keyOnly = setup({ ANTHROPIC_API_KEY: '', UMGPT_API_KEY: UMGPT_KEY, UMGPT_BASE_URL: '', UMGPT_MODEL: '' })
  const keyOnlyResult = await keyOnly.generator.generate('techno')
  assert.equal(keyOnlyResult.status, 200)
  assert.equal(keyOnlyResult.body.provider, 'umgpt')
  assert.deepEqual(keyOnly.umgptConfigs, [{ apiKey: UMGPT_KEY, baseURL: DEFAULT_UMGPT_BASE_URL }])
  assert.equal(keyOnly.umgptCalls[0].model, DEFAULT_UMGPT_MODEL)

  // Pre-filled non-secret U-M GPT settings without any key still give the clean missing_key message.
  for (const env of [{}, { ANTHROPIC_API_KEY: '', UMGPT_API_KEY: '', UMGPT_BASE_URL: DEFAULT_UMGPT_BASE_URL, UMGPT_MODEL: DEFAULT_UMGPT_MODEL, AI_PROVIDER: '' }]) {
    const none = setup(env)
    const { status, body } = await none.generator.generate('techno')
    assert.equal(status, 503)
    assert.equal(body.code, 'missing_key')
    for (const pattern of [/ANTHROPIC_API_KEY/, /UMGPT_API_KEY/, /\.env\.local/, /Vercel/]) assert.match(body.error, pattern)
    assert.equal(none.umgptCalls.length + none.anthropicCalls.length, 0)
  }

  // Claude still wins in auto mode when its key is filled next to the pre-filled U-M GPT defaults.
  const claudeWithDefaults = setup({ ANTHROPIC_API_KEY: ANTHROPIC_KEY, UMGPT_API_KEY: '', UMGPT_BASE_URL: DEFAULT_UMGPT_BASE_URL, UMGPT_MODEL: DEFAULT_UMGPT_MODEL })
  assert.equal((await claudeWithDefaults.generator.generate('techno')).body.provider, 'anthropic')
})

test('explicit AI_PROVIDER wins over auto-selection and reports only the missing variable names', async () => {
  const forced = setup({ AI_PROVIDER: 'umgpt', ANTHROPIC_API_KEY: ANTHROPIC_KEY, ...UMGPT_ENV })
  assert.equal((await forced.generator.generate('techno')).body.provider, 'umgpt')
  assert.equal(forced.anthropicCalls.length, 0)

  const forcedClaude = setup({ AI_PROVIDER: 'Anthropic', ANTHROPIC_API_KEY: ANTHROPIC_KEY, ...UMGPT_ENV })
  assert.equal((await forcedClaude.generator.generate('techno')).body.provider, 'anthropic')

  const missing = setup({ AI_PROVIDER: 'umgpt', ANTHROPIC_API_KEY: ANTHROPIC_KEY, UMGPT_BASE_URL: BASE_URL })
  const result = await missing.generator.generate('techno')
  assert.equal(result.status, 503)
  assert.equal(result.body.code, 'missing_key')
  assert.match(result.body.error, /UMGPT_API_KEY is missing/)
  assert.ok(!result.body.error.includes(ANTHROPIC_KEY))
  assert.equal(missing.anthropicCalls.length, 0, 'no silent fallback to Anthropic')

  const missingClaude = setup({ AI_PROVIDER: 'anthropic', ...UMGPT_ENV })
  const claudeResult = await missingClaude.generator.generate('techno')
  assert.equal(claudeResult.body.code, 'missing_key')
  assert.match(claudeResult.body.error, /ANTHROPIC_API_KEY is missing/)
  assert.equal(missingClaude.umgptCalls.length, 0)

  const bogus = setup({ AI_PROVIDER: 'gemini', ...UMGPT_ENV })
  const bogusResult = await bogus.generator.generate('techno')
  assert.equal(bogusResult.status, 503)
  assert.equal(bogusResult.body.code, 'bad_config')
  assert.match(bogusResult.body.error, /anthropic.*umgpt/)
})

test('umgpt: a base URL that is not http(s) is rejected before any client is created', async () => {
  const { generator, umgptConfigs } = setup({ ...UMGPT_ENV, UMGPT_BASE_URL: 'api.toolkit.example' })
  const { status, body } = await generator.generate('techno')
  assert.equal(status, 503)
  assert.equal(body.code, 'bad_config')
  assert.equal(umgptConfigs.length, 0)
})

test('client passes the provider label through for the "via ..." note', async () => {
  const { generator } = setup(UMGPT_ENV)
  const payload = (await generator.generate('techno')).body
  const result = await requestGeneratedBeat('techno', { fetchImpl: async () => ({ ok: true, status: 200, json: async () => payload }) })
  assert.equal(result.ok, true)
  assert.equal(result.providerLabel, 'U-M GPT')
})

// ---------- Key safety ----------

async function listFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  const files = await Promise.all(entries.map((entry) => entry.isDirectory() ? listFiles(join(dir, entry.name)) : [join(dir, entry.name)]))
  return files.flat()
}

test('client sources and dist never reference U-M GPT settings or the openai SDK', async () => {
  const sources = await listFiles(new URL('../src', import.meta.url).pathname)
  for (const file of sources.filter((f) => /\.(js|jsx|css|html)$/.test(f))) {
    const text = await readFile(file, 'utf8')
    assert.ok(!/UMGPT_|AI_PROVIDER/.test(text), `${file} references a server env name`)
    assert.ok(!/from ['"]openai['"]|server\/providers/.test(text), `${file} imports server code`)
  }
  const config = await readFile(new URL('../vite.config.js', import.meta.url), 'utf8')
  assert.ok(!/VITE_UMGPT|VITE_AI_PROVIDER/.test(config))

  const dist = new URL('../dist', import.meta.url).pathname
  if (!await stat(dist).then(() => true, () => false)) return
  for (const file of await listFiles(dist)) {
    if (!/\.(js|html|css|map|json|txt)$/.test(file)) continue
    const text = await readFile(file, 'utf8')
    assert.ok(!/UMGPT_|AI_PROVIDER/.test(text), `${file} references a server env name`)
  }
})
