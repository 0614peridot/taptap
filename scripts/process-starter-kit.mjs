// Reproducible conversion of the untouched starter-kit sources into runtime WAVs.
//
//   node scripts/process-starter-kit.mjs
//
// Reads  sample-sources/starter/**   (untouched downloads, kept outside public/)
// Writes public/sounds/kits/starter/{kick,snare,hihat,clap}.wav
//        sample-sources/starter/auditions/*.wav  (alternates for human A/B listening only)
//        sample-sources/starter/processing-report.json (SHA-256 + measured metrics)
//
// FLAC sources are decoded with macOS `afconvert` (or `ffmpeg` if available).
// Pipeline per file: mono downmix -> 44.1 kHz -> DC removal (only if meaningful) ->
// trim leading silence -> optional 1 ms fade-in -> tail cut at -50 dB (capped per track) ->
// raised-cosine fade-out ending at a zero crossing -> peak normalize to -1 dBFS -> 16-bit PCM.
// The output is re-read from disk and checked against every limit; the script exits non-zero on failure.
// Part of the TAP project; dedicated to the public domain under CC0-1.0.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { db, encodeWav16, measure, parseWav, resample, TARGET_RATE, toMono } from './starter-kit-lib.mjs'

const repo = fileURLToPath(new URL('..', import.meta.url))
const sources = join(repo, 'sample-sources/starter')
const kitDir = join(repo, 'public/sounds/kits/starter')
const auditionDir = join(sources, 'auditions')

const PEAK_TARGET_DB = -1
const TAIL_CUT_DB = -50 // end the file where the 5 ms RMS envelope last exceeds peak - 50 dB
const FADE_OUT_MS = 8
const DC_THRESHOLD = 0.0002 // about -74 dBFS; below this the offset is treated as noise floor

// maxMs values are the checklist limits. `file` is relative to sample-sources/starter.
const KIT = {
  kick: { file: 'sonic-pi/bd_fat.flac', maxMs: 800 },
  snare: { file: 'tr808-fischer/SD5050.WAV', maxMs: 500 },
  hihat: { file: 'tr808-fischer/CH.WAV', maxMs: 200 },
  clap: { file: 'body-percussion/handclap_vl2_rr1.wav', maxMs: 500 },
}
// Alternates written outside the runtime folder so a human can A/B them by ear.
const ALTERNATES = {
  kick_808: { file: 'tr808-fischer/BD5025.WAV', maxMs: 800 },
  clap_808: { file: 'tr808-fischer/CP.WAV', maxMs: 500 },
  snare_sd2575: { file: 'tr808-fischer/SD2575.WAV', maxMs: 500 },
  hihat_acoustic: { file: 'sonic-pi/drum_cymbal_closed.flac', maxMs: 200 },
}

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const ms = (n) => Math.round((n / 1000) * TARGET_RATE)

function decodeToWav(path) {
  if (!/\.flac$/i.test(path)) return readFileSync(path)
  const out = join(mkdtempSync(join(tmpdir(), 'tap-flac-')), 'decoded.wav')
  try {
    execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16', path, out])
  } catch {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path, '-c:a', 'pcm_s16le', out])
  }
  return readFileSync(out)
}

function processSample(name, { file, maxMs }) {
  const original = readFileSync(join(sources, file))
  const wav = parseWav(decodeToWav(join(sources, file)))
  let x = resample(toMono(wav), wav.rate)
  const notes = [`source ${wav.rate} Hz, ${wav.channels} ch`]

  // DC removal
  let sum = 0
  for (const v of x) sum += v
  const dc = sum / x.length
  if (Math.abs(dc) > DC_THRESHOLD) {
    x = x.map((v) => v - dc)
    notes.push(`removed DC offset ${dc.toFixed(5)}`)
  } else notes.push(`DC offset ${dc.toFixed(5)} below threshold, left untouched`)

  let peak = 0
  for (const v of x) peak = Math.max(peak, Math.abs(v))

  // Trim leading silence: start 0.5 ms before the first sample above peak - 50 dB.
  const onsetLimit = peak * 10 ** (-50 / 20)
  let onset = 0
  while (onset < x.length && Math.abs(x[onset]) < onsetLimit) onset++
  const start = Math.max(0, onset - ms(0.5))
  x = x.slice(start)
  notes.push(`trimmed ${((start / TARGET_RATE) * 1000).toFixed(1)} ms of leading silence`)

  // Fade-in only if the first sample is not already near zero (never touches the peak region).
  if (Math.abs(x[0]) > 0.005 * peak) {
    const n = ms(1)
    for (let i = 0; i < n; i++) x[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / n)
    notes.push('applied 1 ms fade-in')
  } else notes.push('fade-in not needed (starts near zero)')

  // End point: last 5 ms RMS window above the cut level, capped at the track maximum.
  const win = ms(5)
  let lastLoud = 0
  const lim = peak * 10 ** (TAIL_CUT_DB / 20)
  for (let i = 0; i + win <= x.length; i += win) {
    let s = 0
    for (let j = 0; j < win; j++) s += x[i + j] ** 2
    if (Math.sqrt(s / win) >= lim) lastLoud = i + win
  }
  let end = Math.min(x.length, lastLoud || x.length, ms(maxMs))
  // Slide the end back to the nearest zero crossing (within 5 ms) so the fade lands on silence.
  for (let i = end - 1, stop = end - ms(5); i > stop && i > 0; i--) {
    if (x[i - 1] === 0 || Math.sign(x[i - 1]) !== Math.sign(x[i])) { end = i; break }
  }
  x = x.slice(0, end)
  const fade = Math.min(ms(FADE_OUT_MS), x.length)
  for (let i = 0; i < fade; i++) x[x.length - 1 - i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fade)
  x[x.length - 1] = 0
  notes.push(`cut at ${((x.length / TARGET_RATE) * 1000).toFixed(1)} ms with ${FADE_OUT_MS} ms raised-cosine fade-out`)

  // Peak normalize to -1 dBFS.
  let post = 0
  for (const v of x) post = Math.max(post, Math.abs(v))
  const gain = 10 ** (PEAK_TARGET_DB / 20) / post
  x = x.map((v) => v * gain)
  notes.push(`gain ${db(gain).toFixed(2)} dB to reach ${PEAK_TARGET_DB} dBFS peak`)

  return { name, file, maxMs, original, wavBytes: encodeWav16(x), notes }
}

const report = { generated: new Date().toISOString(), kit: {}, alternates: {} }
let failures = 0

function verify(name, maxMs, bytes) {
  const w = parseWav(bytes)
  const m = measure(w.samples[0])
  const checks = {
    mono: w.channels === 1,
    rate44100: w.rate === 44_100,
    pcm16: bytes.readUInt16LE(20) === 1 && bytes.readUInt16LE(34) === 16,
    duration: m.durationMs <= maxMs,
    leadingSilence: m.leadingSilenceMs <= 2,
    dcSmall: Math.abs(m.dcOffset) <= 0.0005, // -66 dBFS; residual mean of a truncated low-frequency waveform is not true DC
    noClipping: m.clippedSamples === 0,
    peakNearMinus1: Math.abs(m.peakDb - PEAK_TARGET_DB) <= 0.15,
    endsAtZero: Math.abs(m.lastSample) <= 0.0005,
  }
  const bad = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k)
  if (bad.length) { failures++; console.error(`FAIL ${name}: ${bad.join(', ')}`) }
  return { metrics: m, checks }
}

mkdirSync(kitDir, { recursive: true })
mkdirSync(auditionDir, { recursive: true })
for (const [name, spec] of Object.entries(KIT)) {
  const r = processSample(name, spec)
  writeFileSync(join(kitDir, `${name}.wav`), r.wavBytes)
  const written = readFileSync(join(kitDir, `${name}.wav`))
  report.kit[name] = {
    source: spec.file, sourceSha256: sha256(r.original), outputSha256: sha256(written),
    notes: r.notes, ...verify(name, spec.maxMs, written),
  }
}
for (const [name, spec] of Object.entries(ALTERNATES)) {
  const r = processSample(name, spec)
  writeFileSync(join(auditionDir, `${name}.wav`), r.wavBytes)
  report.alternates[name] = { source: spec.file, sourceSha256: sha256(r.original), outputSha256: sha256(r.wavBytes), notes: r.notes, metrics: measure(parseWav(r.wavBytes).samples[0]) }
}
writeFileSync(join(sources, 'processing-report.json'), JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify(Object.fromEntries(Object.entries(report.kit).map(([k, v]) => [k, { ...v.metrics, checks: v.checks }])), null, 1))
if (failures) { console.error(`${failures} file(s) failed verification`); process.exitCode = 1 }
