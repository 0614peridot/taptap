// Shared WAV I/O and measurement helpers for the starter-kit scripts.
// Dependency-free. Part of the TAP project; dedicated to the public domain under CC0-1.0.
import { readFileSync } from 'node:fs'

export const TARGET_RATE = 44_100

// Parse RIFF/WAVE PCM (8/16/24/32-bit int, 32-bit float, WAVE_FORMAT_EXTENSIBLE).
// Returns { rate, channels, samples: Float64Array[] } with samples in [-1, 1].
export function parseWav(buffer) {
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Not a RIFF/WAVE file')
  }
  let fmt = null
  let data = null
  for (let offset = 12; offset + 8 <= buffer.length;) {
    const id = buffer.toString('ascii', offset, offset + 4)
    let size = buffer.readUInt32LE(offset + 4)
    const body = offset + 8
    if (body + size > buffer.length) size = buffer.length - body
    if (id === 'fmt ') {
      let format = buffer.readUInt16LE(body)
      if (format === 0xfffe && size >= 26) format = buffer.readUInt16LE(body + 24)
      fmt = {
        format,
        channels: buffer.readUInt16LE(body + 2),
        rate: buffer.readUInt32LE(body + 4),
        bits: buffer.readUInt16LE(body + 14),
      }
    } else if (id === 'data') {
      data = buffer.subarray(body, body + size)
    }
    offset = body + size + (size % 2)
  }
  if (!fmt || !data) throw new Error('Missing fmt or data chunk')
  const bytes = fmt.bits / 8
  const frames = Math.floor(data.length / (bytes * fmt.channels))
  const samples = Array.from({ length: fmt.channels }, () => new Float64Array(frames))
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < fmt.channels; c++) {
      const p = (i * fmt.channels + c) * bytes
      let v
      if (fmt.format === 3 && fmt.bits === 32) v = data.readFloatLE(p)
      else if (fmt.bits === 16) v = data.readInt16LE(p) / 32768
      else if (fmt.bits === 24) v = data.readIntLE(p, 3) / 8388608
      else if (fmt.bits === 32) v = data.readInt32LE(p) / 2147483648
      else if (fmt.bits === 8) v = (data[p] - 128) / 128
      else throw new Error(`Unsupported bit depth ${fmt.bits}`)
      samples[c][i] = v
    }
  }
  return { rate: fmt.rate, channels: fmt.channels, samples }
}

export const readWav = (path) => parseWav(readFileSync(path))

export function toMono(wav) {
  if (wav.channels === 1) return wav.samples[0]
  const out = new Float64Array(wav.samples[0].length)
  for (const channel of wav.samples) for (let i = 0; i < out.length; i++) out[i] += channel[i] / wav.channels
  return out
}

// Windowed-sinc resampler (Hann window, 32 taps per side) for non-44.1 kHz sources.
export function resample(input, from, to = TARGET_RATE) {
  if (from === to) return input
  const ratio = to / from
  const cutoff = Math.min(1, ratio)
  const half = 32
  const out = new Float64Array(Math.round(input.length * ratio))
  for (let i = 0; i < out.length; i++) {
    const center = i / ratio
    const lo = Math.max(0, Math.ceil(center - half / cutoff))
    const hi = Math.min(input.length - 1, Math.floor(center + half / cutoff))
    let sum = 0
    for (let j = lo; j <= hi; j++) {
      const x = (j - center) * cutoff
      const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)
      const w = 0.5 + 0.5 * Math.cos((Math.PI * (j - center)) / (half / cutoff))
      sum += input[j] * sinc * w
    }
    out[i] = sum * cutoff
  }
  return out
}

// Encode mono Float64 samples as 16-bit PCM WAV at 44.1 kHz.
export function encodeWav16(samples, rate = TARGET_RATE) {
  const dataSize = samples.length * 2
  const buf = Buffer.alloc(44 + dataSize)
  buf.write('RIFF', 0, 'ascii')
  buf.writeUInt32LE(36 + dataSize, 4)
  buf.write('WAVEfmt ', 8, 'ascii')
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(rate, 24)
  buf.writeUInt32LE(rate * 2, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36, 'ascii')
  buf.writeUInt32LE(dataSize, 40)
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32768)))
    buf.writeInt16LE(v, 44 + i * 2)
  }
  return buf
}

export const db = (x) => (x > 0 ? 20 * Math.log10(x) : -Infinity)

function fft(re, im) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]] }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k)
        const wi = Math.sin(ang * k)
        const ur = re[i + k]
        const ui = im[i + k]
        const vr = re[i + k + len / 2] * wr - im[i + k + len / 2] * wi
        const vi = re[i + k + len / 2] * wi + im[i + k + len / 2] * wr
        re[i + k] = ur + vr; im[i + k] = ui + vi
        re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi
      }
    }
  }
}

// Fraction of spectral energy per band (Hz), plus centroid.
export function spectralBands(x, rate = TARGET_RATE, maxSeconds = 0.3) {
  const used = x.subarray(0, Math.min(x.length, Math.round(maxSeconds * rate)))
  let n = 1
  while (n < used.length) n <<= 1
  const re = new Float64Array(n)
  const im = new Float64Array(n)
  for (let i = 0; i < used.length; i++) re[i] = used[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (used.length - 1 || 1)) || 0)
  fft(re, im)
  const edges = [0, 120, 500, 2000, 6000, rate / 2 + 1]
  const names = ['lt120', '120-500', '500-2k', '2k-6k', 'gt6k']
  const e = new Float64Array(5)
  let total = 0
  let weighted = 0
  for (let k = 1; k < n / 2; k++) {
    const f = (k * rate) / n
    const p = re[k] ** 2 + im[k] ** 2
    total += p
    weighted += p * f
    for (let b = 0; b < 5; b++) if (f >= edges[b] && f < edges[b + 1]) { e[b] += p; break }
  }
  const bands = {}
  names.forEach((name, b) => { bands[name] = total ? +(e[b] / total).toFixed(3) : 0 })
  return { bands, centroidHz: total ? Math.round(weighted / total) : 0 }
}

// Objective metrics on a mono Float64 signal.
export function measure(x, rate = TARGET_RATE) {
  let peak = 0
  let sum = 0
  let clipped = 0
  for (const v of x) { peak = Math.max(peak, Math.abs(v)); sum += v; if (Math.abs(v) >= 0.9999) clipped++ }
  const dc = x.length ? sum / x.length : 0
  const thresholdFirst = (rel) => {
    const lim = peak * 10 ** (rel / 20)
    for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) >= lim) return i
    return 0
  }
  // 5 ms RMS envelope; decay = last window whose RMS is above peak-60 dB / -40 dB.
  const win = Math.round(0.005 * rate)
  const env = []
  for (let i = 0; i + win <= x.length; i += win) {
    let s = 0
    for (let j = 0; j < win; j++) s += x[i + j] ** 2
    env.push(Math.sqrt(s / win))
  }
  const lastAbove = (rel) => {
    const lim = peak * 10 ** (rel / 20)
    let idx = 0
    env.forEach((v, i) => { if (v >= lim) idx = i })
    return ((idx + 1) * win) / rate
  }
  const tailN = Math.max(1, Math.floor(x.length * 0.05))
  let tailSq = 0
  for (let i = x.length - tailN; i < x.length; i++) tailSq += x[i] ** 2
  return {
    durationMs: +((x.length / rate) * 1000).toFixed(1),
    peakDb: +db(peak).toFixed(2),
    dcOffset: +dc.toFixed(5),
    dcDb: +db(Math.abs(dc)).toFixed(1),
    clippedSamples: clipped,
    leadingSilenceMs: +((thresholdFirst(-40) / rate) * 1000).toFixed(2),
    firstAbove_m60dBMs: +((thresholdFirst(-60) / rate) * 1000).toFixed(2),
    decayTo_m40dB_ms: +(lastAbove(-40) * 1000).toFixed(0),
    decayTo_m60dB_ms: +(lastAbove(-60) * 1000).toFixed(0),
    endRmsDb: +db(Math.sqrt(tailSq / tailN)).toFixed(1),
    lastSample: +x[x.length - 1]?.toFixed(5),
    ...spectralBands(x, rate),
    attackBands: spectralBands(x.subarray(Math.max(0, thresholdFirst(-40) - 0)), rate, 0.03).bands,
  }
}
