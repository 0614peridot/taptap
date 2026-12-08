// Original procedural drum sounds. No recordings, external samples, or dependencies.
// This generator and its WAV output are dedicated to the public domain under CC0-1.0.
import { mkdir, writeFile } from 'node:fs/promises'

const sampleRate = 44_100
const output = new URL('../public/sounds/', import.meta.url)
await mkdir(output, { recursive: true })

function noiseGenerator(seed) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 31 - 1
  }
}

function synthesize(kind, duration, seed) {
  const noise = noiseGenerator(seed)
  const data = new Float64Array(Math.round(duration * sampleRate))
  let phase = 0
  let previousNoise = 0
  for (let i = 0; i < data.length; i++) {
    const t = i / sampleRate
    const white = noise()
    const bright = (white - previousNoise) / 2
    previousNoise = white
    let value
    if (kind === 'kick') {
      phase += 2 * Math.PI * (48 + 115 * Math.exp(-t * 35)) / sampleRate
      value = Math.sin(phase) * Math.exp(-t * 10) + white * Math.exp(-t * 160) * 0.15
    } else if (kind === 'snare') {
      value = bright * Math.exp(-t * 17) * 0.85
        + Math.sin(2 * Math.PI * 185 * t) * Math.exp(-t * 25) * 0.4
    } else if (kind === 'hihat') {
      value = bright * Math.exp(-t * 55)
    } else {
      // Three short noise bursts lead into a soft tail, giving a clap its attack.
      const bursts = [0, 0.011, 0.023].reduce((sum, start) => (
        sum + (t >= start ? Math.exp(-(t - start) * 220) : 0)
      ), 0)
      value = bright * (bursts * 0.6 + Math.exp(-t * 14) * 0.25)
    }
    const attack = Math.min(1, t / 0.0007)
    const release = Math.min(1, (duration - t) / 0.012)
    data[i] = value * attack * release
  }
  const peak = data.reduce((max, value) => Math.max(max, Math.abs(value)), 0)
  return data.map((value) => value / peak * 0.8)
}

function encodeWav(samples) {
  const bytes = samples.length * 2
  const wav = Buffer.alloc(44 + bytes)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(36 + bytes, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(sampleRate, 24)
  wav.writeUInt32LE(sampleRate * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(bytes, 40)
  samples.forEach((value, i) => wav.writeInt16LE(Math.round(value * 32767), 44 + i * 2))
  return wav
}

for (const [kind, duration, seed] of [
  ['kick', 0.5, 1], ['snare', 0.3, 2], ['hihat', 0.12, 3], ['clap', 0.32, 4],
]) {
  await writeFile(new URL(`${kind}.wav`, output), encodeWav(synthesize(kind, duration, seed)))
  console.log(`Generated ${kind}.wav`)
}
