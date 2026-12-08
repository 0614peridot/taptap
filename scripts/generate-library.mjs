// Renders the TAP sound library: original fixed-pitch one-shots made from plain
// mathematical synthesis (oscillators, filters, envelopes, noise, distortion).
// No recordings, sample packs, third-party audio or model-generated audio are used.
// Deterministic: seeded noise and fixed parameters give the same files every run.
// This script and its WAV output are dedicated to the public domain under CC0-1.0.
//
// Usage: npm run generate:library
// The list of sounds comes from src/audio/soundLibrary.js (single source of truth);
// every entry whose file is under sounds/library/ must have a recipe below.
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SOUNDS } from '../src/audio/soundLibrary.js'
import { encodeWav16, measure } from './starter-kit-lib.mjs'

const SR = 44_100
const TARGET_PEAK = 10 ** (-1 / 20) // -1 dBFS
const publicDir = new URL('../public/', import.meta.url)
const TAU = 2 * Math.PI

// ---------- Building blocks ----------

const len = (seconds) => Math.round(seconds * SR)
const noteHz = (name) => {
  const m = /^([A-G])(b|#)?(-?\d)$/.exec(name)
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0)
  return 440 * 2 ** ((base + (Number(m[3]) + 1) * 12 - 69) / 12)
}
const cents = (hz, c) => hz * 2 ** (c / 1200)

function rng(seed) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 31 - 1
  }
}

const expEnv = (t, tau) => Math.exp(-t / tau)
// Attack/hold/exponential-release envelope.
const ahr = (t, attack, hold, tau) => (t < attack ? t / attack : t < attack + hold ? 1 : Math.exp(-(t - attack - hold) / tau))

function polyBlep(phase, dt) {
  if (phase < dt) { const x = phase / dt; return x + x - x * x - 1 }
  if (phase > 1 - dt) { const x = (phase - 1) / dt; return x * x + x + x + 1 }
  return 0
}

/** Band-limited oscillator with phase accumulator. shape: sine | saw | square | triangle-ish. */
function osc(shape, hz, phase0 = 0) {
  let phase = phase0
  return (freq = hz) => {
    const dt = freq / SR
    let v
    if (shape === 'sine') v = Math.sin(TAU * phase)
    else if (shape === 'saw') v = 2 * phase - 1 - polyBlep(phase, dt)
    else v = (phase < 0.5 ? 1 : -1) + polyBlep(phase, dt) - polyBlep((phase + 0.5) % 1, dt)
    phase += dt
    if (phase >= 1) phase -= 1
    return v
  }
}

/** RBJ biquad; call with (x, freq?, q?) so cutoff can move per sample. */
function biquad(type, freq, q = 0.707, gainDb = 0) {
  let b0, b1, b2, a1, a2
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  let lastF, lastQ
  function design(f, qq) {
    const w = TAU * Math.min(f, SR * 0.45) / SR
    const cos = Math.cos(w)
    const alpha = Math.sin(w) / (2 * qq)
    const A = 10 ** (gainDb / 40)
    let n0, n1, n2, d0, d1, d2
    if (type === 'lowpass') { n0 = (1 - cos) / 2; n1 = 1 - cos; n2 = n0; d0 = 1 + alpha; d1 = -2 * cos; d2 = 1 - alpha }
    else if (type === 'highpass') { n0 = (1 + cos) / 2; n1 = -(1 + cos); n2 = n0; d0 = 1 + alpha; d1 = -2 * cos; d2 = 1 - alpha }
    else if (type === 'bandpass') { n0 = alpha; n1 = 0; n2 = -alpha; d0 = 1 + alpha; d1 = -2 * cos; d2 = 1 - alpha }
    else { n0 = 1 + alpha * A; n1 = -2 * cos; n2 = 1 - alpha * A; d0 = 1 + alpha / A; d1 = -2 * cos; d2 = 1 - alpha / A }
    b0 = n0 / d0; b1 = n1 / d0; b2 = n2 / d0; a1 = d1 / d0; a2 = d2 / d0
    lastF = f; lastQ = qq
  }
  design(freq, q)
  return (x, f = lastF, qq = lastQ) => {
    if (f !== lastF || qq !== lastQ) design(f, qq)
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
    x2 = x1; x1 = x; y2 = y1; y1 = y
    return y
  }
}

/** Four-pole resonant ladder low-pass (Stilson/Smith style) for 303-like squelch. */
function ladder() {
  let y1 = 0, y2 = 0, y3 = 0, y4 = 0, oldx = 0, oldy1 = 0, oldy2 = 0, oldy3 = 0
  return (input, cutoffHz, resonance) => {
    const f = Math.min(0.9, (2 * cutoffHz) / SR)
    const k = 3.6 * f - 1.6 * f * f - 1
    const p = (k + 1) * 0.5
    const scale = Math.exp((1 - p) * 1.386249)
    const r = resonance * scale
    const x = input - r * y4
    y1 = x * p + oldx * p - k * y1
    y2 = y1 * p + oldy1 * p - k * y2
    y3 = y2 * p + oldy2 * p - k * y3
    y4 = y3 * p + oldy3 * p - k * y4
    y4 -= (y4 ** 3) / 6
    oldx = x; oldy1 = y1; oldy2 = y2; oldy3 = y3
    return y4
  }
}

const softClip = (x, drive = 1) => Math.tanh(x * drive) / Math.tanh(drive)
const crush = (x, bits) => { const steps = 2 ** (bits - 1); return Math.round(x * steps) / steps }
const fold = (x) => { let v = x; while (Math.abs(v) > 1) v = Math.sign(v) * 2 - v; return v }

/** Sample-and-hold rate reduction. */
function downsampler(factor) {
  let held = 0
  let count = 0
  return (x) => { if (count++ % factor === 0) held = x; return held }
}

function render(seconds, fn) {
  const out = new Float64Array(len(seconds))
  for (let i = 0; i < out.length; i++) out[i] = fn(i / SR, i)
  return out
}

const mix = (...layers) => {
  const out = new Float64Array(Math.max(...layers.map(([buf]) => buf.length)))
  for (const [buf, gain] of layers) for (let i = 0; i < buf.length; i++) out[i] += buf[i] * gain
  return out
}

/** Kick body: sine with an exponential pitch drop. */
function kickBody({ seconds, start, end, sweepTau, decayTau, drive = 1, click = 0.2, seed = 1, clickTau = 0.004 }) {
  const n = rng(seed)
  const hp = biquad('highpass', 1500)
  let phase = 0
  return render(seconds, (t) => {
    phase += TAU * (end + (start - end) * expEnv(t, sweepTau)) / SR
    const body = Math.sin(phase) * expEnv(t, decayTau)
    const transient = hp(n()) * expEnv(t, clickTau) * click
    return softClip(body + transient, drive)
  })
}

/** Snare: two tonal modes plus filtered noise. */
function snareVoice({ seconds, tones, toneTau, noiseTau, noiseHp = 1200, noiseLp = 9000, toneGain = 0.5, noiseGain = 0.8, seed }) {
  const n = rng(seed)
  const hp = biquad('highpass', noiseHp)
  const lp = biquad('lowpass', noiseLp)
  const phases = tones.map(() => 0)
  return render(seconds, (t) => {
    let tone = 0
    tones.forEach((hz, k) => {
      phases[k] += TAU * hz * (1 + 0.5 * expEnv(t, 0.01)) / SR
      tone += Math.sin(phases[k]) / tones.length
    })
    return tone * expEnv(t, toneTau) * toneGain + lp(hp(n())) * expEnv(t, noiseTau) * noiseGain
  })
}

/** 808-style metallic source: six detuned square waves. */
function metallic(base = 1) {
  const freqs = [205.3, 304.4, 369.6, 522.7, 540, 800].map((hz) => hz * base)
  const oscs = freqs.map((hz) => osc('square', hz))
  return () => oscs.reduce((sum, o) => sum + o(), 0) / oscs.length
}

/** Polyphonic voice helper: sums fn(noteHz, index) over the notes of a chord. */
const chord = (notes) => notes.map(noteHz)

// ---------- Recipes (one per generated library entry) ----------

const RECIPES = {
  // Kicks
  'kick-808': () => kickBody({ seconds: 1.3, start: 140, end: 49, sweepTau: 0.045, decayTau: 0.42, drive: 1.6, click: 0.12, seed: 11 }),
  'kick-punch': () => kickBody({ seconds: 0.4, start: 210, end: 58, sweepTau: 0.022, decayTau: 0.1, drive: 2.2, click: 0.35, seed: 12 }),
  'kick-house': () => kickBody({ seconds: 0.5, start: 170, end: 52, sweepTau: 0.03, decayTau: 0.14, drive: 1.4, click: 0.45, clickTau: 0.003, seed: 13 }),
  'kick-techno': () => {
    const body = kickBody({ seconds: 0.6, start: 190, end: 47, sweepTau: 0.028, decayTau: 0.13, drive: 3.2, click: 0.3, seed: 14 })
    const lp = biquad('lowpass', 4000)
    return body.map((x) => lp(x))
  },
  'kick-dusty': () => {
    const body = kickBody({ seconds: 0.45, start: 150, end: 55, sweepTau: 0.03, decayTau: 0.12, drive: 1.8, click: 0.2, seed: 15 })
    const lp = biquad('lowpass', 1800, 0.9)
    const hold = downsampler(3)
    const hiss = rng(16)
    return body.map((x, i) => crush(hold(lp(x)), 9) + hiss() * 0.004 * expEnv(i / SR, 0.2))
  },
  // Snares
  'snare-tight': () => snareVoice({ seconds: 0.22, tones: [238, 412], toneTau: 0.035, noiseTau: 0.05, noiseHp: 2500, noiseLp: 12000, toneGain: 0.55, seed: 21 }),
  'snare-fat': () => {
    const s = snareVoice({ seconds: 0.45, tones: [180, 290], toneTau: 0.07, noiseTau: 0.11, noiseHp: 900, noiseLp: 8000, toneGain: 0.7, noiseGain: 0.75, seed: 22 })
    return s.map((x) => softClip(x, 1.6))
  },
  'snare-rim': () => {
    const n = rng(23)
    const bp = biquad('bandpass', 1700, 6)
    let p1 = 0, p2 = 0
    return render(0.1, (t) => {
      p1 += TAU * 1720 / SR; p2 += TAU * 480 / SR
      return (Math.sin(p1) * 0.6 + Math.sin(p2) * 0.4) * expEnv(t, 0.012) + bp(n()) * expEnv(t, 0.006) * 2
    })
  },
  'snare-dusty': () => {
    const s = snareVoice({ seconds: 0.32, tones: [200, 330], toneTau: 0.05, noiseTau: 0.08, noiseHp: 700, noiseLp: 5000, seed: 24 })
    const lp = biquad('lowpass', 3800)
    const hold = downsampler(2)
    return s.map((x) => crush(hold(lp(softClip(x, 1.5))), 8))
  },
  // Hats
  'hat-closed': () => {
    const src = metallic(1)
    const n = rng(31)
    const bp = biquad('bandpass', 9000, 1.2)
    const hp = biquad('highpass', 7000)
    return render(0.12, (t) => hp(bp(src() * 0.7 + n() * 0.3)) * expEnv(t, 0.022))
  },
  'hat-open': () => {
    const src = metallic(1)
    const n = rng(32)
    const bp = biquad('bandpass', 8500, 1)
    const hp = biquad('highpass', 6500)
    return render(0.6, (t) => hp(bp(src() * 0.6 + n() * 0.4)) * ahr(t, 0.002, 0.04, 0.16))
  },
  'hat-tick': () => {
    const n = rng(33)
    const hp = biquad('highpass', 10000, 0.9)
    return render(0.05, (t) => hp(n()) * expEnv(t, 0.007))
  },
  // Claps
  'clap-big': () => {
    const n = rng(41)
    const bp = biquad('bandpass', 1300, 1.4)
    const tailBp = biquad('bandpass', 1100, 0.9)
    const bursts = [0, 0.009, 0.019, 0.031]
    return render(0.55, (t) => {
      const white = n()
      const env = bursts.reduce((sum, start) => sum + (t >= start ? expEnv(t - start, 0.0045) : 0), 0)
      return bp(white) * env * 1.6 + tailBp(white) * (t > 0.031 ? expEnv(t - 0.031, 0.12) : 0) * 0.8
    })
  },
  'clap-snap': () => {
    const n = rng(42)
    const bp = biquad('bandpass', 2600, 2.5)
    let p = 0
    return render(0.16, (t) => {
      p += TAU * 1850 / SR
      return bp(n()) * expEnv(t, 0.018) * 2.2 + Math.sin(p) * expEnv(t, 0.01) * 0.25
    })
  },
  // Percussion
  'perc-cowbell': () => {
    const a = osc('square', 540)
    const b = osc('square', 800)
    const bp = biquad('bandpass', 700, 1.6)
    return render(0.4, (t) => bp((a() + b()) * 0.5) * (0.65 * expEnv(t, 0.02) + 0.35 * expEnv(t, 0.11)))
  },
  'perc-tom-low': () => kickBody({ seconds: 0.55, start: 150, end: 98, sweepTau: 0.06, decayTau: 0.16, drive: 1.2, click: 0.25, seed: 51 }),
  'perc-tom-high': () => kickBody({ seconds: 0.42, start: 260, end: 175, sweepTau: 0.05, decayTau: 0.12, drive: 1.2, click: 0.25, seed: 52 }),
  'perc-conga': () => {
    const n = rng(53)
    const bp = biquad('bandpass', 2200, 1.5)
    let p = 0
    return render(0.32, (t) => {
      p += TAU * (330 + 90 * expEnv(t, 0.008)) / SR
      return Math.sin(p) * expEnv(t, 0.07) + bp(n()) * expEnv(t, 0.006) * 0.8
    })
  },
  'perc-shaker': () => {
    const n = rng(54)
    const hp = biquad('highpass', 5500)
    const lp = biquad('lowpass', 12000)
    return render(0.16, (t) => lp(hp(n())) * (t < 0.025 ? (t / 0.025) ** 2 : expEnv(t - 0.025, 0.03)))
  },
  'perc-clave': () => render(0.12, (t) => Math.sin(TAU * 2450 * t) * expEnv(t, 0.022) + Math.sin(TAU * 1200 * t) * expEnv(t, 0.008) * 0.3),
  // Acid: saw through a resonant four-pole ladder with an envelope-swept cutoff, then overdrive.
  'acid-stab-c': () => acidStab({ hz: noteHz('C2'), seed: 61 }),
  'acid-stab-eb': () => acidStab({ hz: noteHz('Eb2'), seed: 62 }),
  'acid-stab-f': () => acidStab({ hz: noteHz('F2'), seed: 63 }),
  'acid-stab-g': () => acidStab({ hz: noteHz('G2'), seed: 64 }),
  'acid-squelch-c': () => acidStab({ hz: noteHz('C3'), seed: 65, peakCutoff: 4200, floorCutoff: 380, resonance: 1.05, envTau: 0.11, drive: 3.4, gate: 0.2, shape: 'square' }),
  // Industrial
  'ind-kick-distorted': () => {
    const body = kickBody({ seconds: 0.7, start: 230, end: 50, sweepTau: 0.03, decayTau: 0.12, drive: 1, click: 0.5, seed: 71 })
    const lp = biquad('lowpass', 6000)
    return body.map((x) => lp(softClip(fold(x * 2.4), 2.5)))
  },
  'ind-kick-rumble': () => {
    const kick = kickBody({ seconds: 1.2, start: 180, end: 48, sweepTau: 0.03, decayTau: 0.16, drive: 2.5, click: 0.3, seed: 72 })
    // Rumble: the kick fed through a dark feedback delay, then saturated and low-passed.
    const delay = new Float64Array(len(0.09))
    const lp = biquad('lowpass', 160, 0.8)
    const out = new Float64Array(kick.length)
    for (let i = 0; i < kick.length; i++) {
      const d = delay[i % delay.length]
      const fed = lp(kick[i] + d * 0.72)
      delay[i % delay.length] = fed
      out[i] = kick[i] + softClip(fed * 2.2, 2) * 0.55 * expEnv(i / SR, 0.45)
    }
    return out.map((x) => softClip(x, 1.4))
  },
  'ind-metal-hit': () => {
    // Modal synthesis: inharmonic bar modes with independent decays, struck by a noise burst.
    const n = rng(73)
    const modes = [[311, 0.9, 0.5], [857, 0.7, 0.35], [1680, 0.5, 0.25], [2779, 0.35, 0.16], [4152, 0.25, 0.1], [5797, 0.15, 0.07]]
    const hp = biquad('highpass', 3000)
    return render(1.1, (t) => modes.reduce((sum, [hz, amp, tau]) => sum + Math.sin(TAU * hz * t) * amp * expEnv(t, tau), 0) * 0.5
      + hp(n()) * expEnv(t, 0.01) * 0.6)
  },
  'ind-metal-clank': () => {
    const src = metallic(1.6)
    const n = rng(74)
    const bp = biquad('bandpass', 2400, 2)
    return render(0.4, (t) => softClip(bp(src() * Math.sin(TAU * 1130 * t) + n() * 0.2) * 3, 2) * (0.6 * expEnv(t, 0.015) + 0.4 * expEnv(t, 0.1)))
  },
  'ind-noise-burst': () => {
    const n = rng(75)
    const bp = biquad('bandpass', 4000, 2)
    const hold = downsampler(4)
    return render(0.32, (t) => crush(hold(bp(n(), 600 + 6000 * expEnv(t, 0.06), 2)), 6) * ahr(t, 0.003, 0.03, 0.07) * 2)
  },
  'ind-snare-crush': () => {
    const s = snareVoice({ seconds: 0.4, tones: [190, 310], toneTau: 0.045, noiseTau: 0.055, noiseHp: 600, noiseLp: 11000, toneGain: 0.8, seed: 76 })
    const hold = downsampler(3)
    return s.map((x) => crush(hold(softClip(x * 4, 3)), 5))
  },
  // Melodic
  'mel-piano-chord': () => {
    const notes = chord(['C3', 'Eb3', 'G3', 'Bb3', 'C4'])
    const n = rng(81)
    const hammer = biquad('bandpass', 2500, 1)
    return render(1.5, (t) => {
      let v = 0
      notes.forEach((f0, k) => {
        for (let h = 1; h <= 8; h++) {
          const f = f0 * h * Math.sqrt(1 + 0.0004 * h * h) // slight string inharmonicity
          if (f > 9000) break
          v += Math.sin(TAU * f * t + k) * (1 / h ** 1.4) * expEnv(t, 0.9 / (1 + 0.6 * (h - 1)))
        }
      })
      return v / notes.length * Math.min(1, t / 0.003) + hammer(n()) * expEnv(t, 0.005) * 0.3
    })
  },
  'mel-ep-chord': () => {
    // Two-operator FM per note: 1:1 body plus a quickly decaying high "tine".
    const notes = chord(['C3', 'G3', 'Bb3', 'D4', 'Eb4'])
    return render(1.5, (t) => notes.reduce((sum, f, k) => {
      const mod = Math.sin(TAU * f * t) * 1.4 * expEnv(t, 0.35)
      const tine = Math.sin(TAU * f * 14 * t) * 0.08 * expEnv(t, 0.03)
      return sum + (Math.sin(TAU * f * t + mod + k) + tine) * expEnv(t, 0.75) * (1 + 0.1 * Math.sin(TAU * 4.5 * t))
    }, 0) / notes.length * Math.min(1, t / 0.002))
  },
  'mel-house-stab': () => {
    const notes = chord(['C3', 'Eb3', 'G3', 'Bb3'])
    const voices = notes.flatMap((f) => [osc('saw', cents(f, -7)), osc('square', cents(f, 6))])
    const lp = biquad('lowpass', 2000, 1.2)
    return render(0.55, (t) => lp(voices.reduce((s, o) => s + o(), 0) / voices.length, 500 + 3200 * expEnv(t, 0.08), 1.2) * ahr(t, 0.003, 0.12, 0.08))
  },
  'mel-string-stab': () => {
    const notes = chord(['C3', 'G3', 'C4', 'Eb4'])
    const voices = notes.flatMap((f) => [-9, 0, 8].map((c, k) => osc('saw', cents(f, c), k / 3)))
    const lp = biquad('lowpass', 3200, 0.8)
    const hp = biquad('highpass', 120)
    return render(0.9, (t) => hp(lp(voices.reduce((s, o) => s + o(), 0) / voices.length)) * ahr(t, 0.018, 0.16, 0.18))
  },
  'mel-organ-hit': () => {
    const notes = chord(['C3', 'Eb3', 'G3'])
    const drawbars = [[0.5, 0.6], [1, 1], [2, 0.7], [3, 0.45], [4, 0.3], [6, 0.15]]
    return render(0.8, (t) => notes.reduce((sum, f) => sum + drawbars.reduce((s, [ratio, amp]) => s + Math.sin(TAU * f * ratio * t) * amp, 0)
      + Math.sin(TAU * f * 3 * t) * 0.5 * expEnv(t, 0.04), 0) / notes.length * ahr(t, 0.004, 0.3, 0.09))
  },
  'mel-synth-pluck': () => {
    const f = noteHz('C4')
    const a = osc('saw', cents(f, -5))
    const b = osc('square', cents(f, 5))
    const lp = biquad('lowpass', 3000, 2)
    return render(0.7, (t) => lp((a() + b() * 0.6) / 1.6, 300 + 5200 * expEnv(t, 0.05), 2) * expEnv(t, 0.22) * Math.min(1, t / 0.001))
  },
  'mel-bell': () => {
    const f = noteHz('C5')
    return render(1.5, (t) => {
      const mod = Math.sin(TAU * f * 3.5 * t) * 2.6 * expEnv(t, 0.25)
      return (Math.sin(TAU * f * t + mod) * expEnv(t, 0.55) + Math.sin(TAU * f * 2.76 * t) * 0.18 * expEnv(t, 0.25)) * Math.min(1, t / 0.0015)
    })
  },
  'mel-sub-bass': () => {
    const f = noteHz('C2')
    let p = 0
    return render(0.95, (t) => {
      p += TAU * f / SR
      return softClip(Math.sin(p) + 0.12 * Math.sin(2 * p), 1.3) * ahr(t, 0.006, 0.45, 0.12)
    })
  },
}

function acidStab({ hz, seed, peakCutoff = 2600, floorCutoff = 260, resonance = 0.92, envTau = 0.09, drive = 2.6, gate = 0.18, shape = 'saw' }) {
  const o = osc(shape, hz)
  const filter = ladder()
  const n = rng(seed)
  const hp = biquad('highpass', 35)
  return render(0.42, (t) => {
    const cutoff = floorCutoff + (peakCutoff - floorCutoff) * expEnv(t, envTau)
    const amp = t < gate ? Math.min(1, t / 0.002) : expEnv(t - gate, 0.035)
    return hp(softClip(filter(o() * 0.9 + n() * 0.002, cutoff, resonance) * 2.2, drive)) * amp
  })
}

// ---------- Finishing: DC removal, trim, fades, -1 dBFS peak ----------

function finish(raw, maxSeconds) {
  // One-pole DC blocker (~5 Hz), applied forward.
  const x = new Float64Array(raw.length)
  let prevIn = 0, prevOut = 0
  const r = 1 - (TAU * 5) / SR
  for (let i = 0; i < raw.length; i++) {
    prevOut = raw[i] - prevIn + r * prevOut
    prevIn = raw[i]
    x[i] = prevOut
  }
  let peak = 0
  for (const v of x) peak = Math.max(peak, Math.abs(v))
  if (!peak) throw new Error('Silent render')
  // Trim leading near-silence (below -50 dB of peak) and the tail below -60 dB.
  let start = 0
  while (start < x.length && Math.abs(x[start]) < peak * 10 ** (-50 / 20)) start++
  let end = x.length - 1
  while (end > start && Math.abs(x[end]) < peak * 10 ** (-60 / 20)) end--
  end = Math.min(x.length, end + len(0.01), start + len(maxSeconds))
  const out = x.slice(start, end)
  // 0.5 ms fade-in and a cosine fade-out: 15 ms (or 8% of short sounds) when the tail has
  // already decayed, up to 30% of the sound (max 250 ms) when it is still loud, so nothing ends abruptly.
  const fadeIn = Math.min(len(0.0005), out.length)
  for (let i = 0; i < fadeIn; i++) out[i] *= i / fadeIn
  let tailPeak = 0
  for (let i = Math.max(0, out.length - len(0.03)); i < out.length; i++) tailPeak = Math.max(tailPeak, Math.abs(out[i]))
  const loudTail = tailPeak > peak * 10 ** (-40 / 20)
  const fadeOut = loudTail
    ? Math.min(len(0.25), Math.round(out.length * 0.3))
    : Math.min(len(0.015), Math.round(out.length * 0.08))
  for (let i = 0; i < fadeOut; i++) out[out.length - 1 - i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fadeOut)
  // Remove residual DC with a smooth correction so the fades stay at zero.
  let mean = 0
  for (const v of out) mean += v
  mean /= out.length
  for (let i = 0; i < out.length; i++) out[i] -= mean * Math.sin((Math.PI * i) / (out.length - 1))
  let finalPeak = 0
  for (const v of out) finalPeak = Math.max(finalPeak, Math.abs(v))
  return out.map((v) => (v / finalPeak) * TARGET_PEAK)
}

// Per-category length caps in seconds.
const MAX_SECONDS = { kick: 1.3, snare: 0.5, hat: 0.6, clap: 0.6, perc: 0.6, acid: 0.45, industrial: 1.2, melodic: 1.5 }

const generated = SOUNDS.filter((entry) => entry.file.startsWith('sounds/library/'))
const missing = generated.filter((entry) => !RECIPES[entry.id])
if (missing.length) throw new Error(`No recipe for: ${missing.map((entry) => entry.id).join(', ')}`)

const rows = []
for (const entry of generated) {
  const samples = finish(RECIPES[entry.id](), MAX_SECONDS[entry.category])
  const wav = encodeWav16(samples, SR)
  const target = new URL(entry.file, publicDir)
  await mkdir(dirname(fileURLToPath(target)), { recursive: true })
  await writeFile(target, wav)
  const m = measure(samples)
  rows.push({ entry, m, sha256: createHash('sha256').update(wav).digest('hex') })
  console.log(`${entry.file}  ${m.durationMs} ms  peak ${m.peakDb} dBFS`)
}

const categoryLabel = (id) => id
const table = rows.map(({ entry, m, sha256 }) =>
  `| \`${entry.id}\` | ${entry.label} | ${categoryLabel(entry.category)} | \`${entry.file.replace('sounds/library/', '')}\` | ${m.durationMs} | ${m.peakDb} | \`${sha256.slice(0, 16)}\` |`).join('\n')

await writeFile(new URL('sounds/library/SOURCES.md', publicDir), `# TAP sound library: sources

Generated by \`scripts/generate-library.mjs\` (run \`npm run generate:library\`). Do not edit by hand.

Every file below is an original synthesized one-shot. No recordings, sample packs, third-party
audio or model-generated audio were used. The recipe for each sound (oscillators, filters,
envelopes, seeded noise, distortion) is in the generator, keyed by sound ID. The list of sounds,
labels, categories and mix gains comes from \`src/audio/soundLibrary.js\`.

Format: mono, 44,100 Hz, 16-bit PCM WAV. Processing: 5 Hz DC blocker, leading silence trimmed
(-50 dB), tail trimmed below -60 dB, 0.5 ms fade-in, cosine fade-out, peak normalized to -1 dBFS.

The four \`starter-*\` library entries reuse the CC0 starter kit in \`public/sounds/kits/starter/\`
(see that folder's LICENSE.md and SOURCES.md); they are not regenerated here.

| ID | Label | Category | File | Duration (ms) | Peak (dBFS) | SHA-256 (first 16) |
| --- | --- | --- | --- | --- | --- | --- |
${table}
`)
console.log(`Generated ${rows.length} library sounds.`)
