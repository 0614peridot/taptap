import { assertValidBeat, getTrackIds } from '../beat/beat.js'
import { dbToGain, MASTER_GAIN_DB, resolveBeatSoundCandidates } from './samples.js'

export const EXPORT_DURATIONS_SECONDS = Object.freeze([15, 30, 60])
export const EXPORT_SAMPLE_RATE = 44_100

export function hasActiveSteps(beat) {
  assertValidBeat(beat)
  return getTrackIds(beat).some((track) => beat.tracks[track].some(Boolean))
}

export function createExportSchedule(beat, durationSeconds) {
  assertValidBeat(beat)
  assertExportDuration(durationSeconds)
  const stepDurationSeconds = 60 / beat.bpm / 4
  const events = []
  const trackIds = getTrackIds(beat)

  for (let absoluteStep = 0; ; absoluteStep += 1) {
    const timeSeconds = absoluteStep * stepDurationSeconds
    if (timeSeconds >= durationSeconds) break
    const step = absoluteStep % beat.stepsPerBar
    for (const track of trackIds) {
      if (beat.tracks[track][step]) events.push({ track, timeSeconds })
    }
  }

  return events
}

export function encodeAudioBufferAsWav(audioBuffer) {
  const channelCount = Math.min(audioBuffer.numberOfChannels, 2)
  if (!Number.isInteger(channelCount) || channelCount < 1) {
    throw new TypeError('Rendered audio must contain at least one channel.')
  }
  const frameCount = audioBuffer.length
  const bytesPerSample = 2
  const dataBytes = frameCount * channelCount * bytesPerSample
  const wav = new ArrayBuffer(44 + dataBytes)
  const view = new DataView(wav)
  const channels = Array.from({ length: channelCount }, (_, index) => audioBuffer.getChannelData(index))

  writeAscii(view, 0, 'RIFF')
  view.setUint32(4, 36 + dataBytes, true)
  writeAscii(view, 8, 'WAVE')
  writeAscii(view, 12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, channelCount, true)
  view.setUint32(24, audioBuffer.sampleRate, true)
  view.setUint32(28, audioBuffer.sampleRate * channelCount * bytesPerSample, true)
  view.setUint16(32, channelCount * bytesPerSample, true)
  view.setUint16(34, 16, true)
  writeAscii(view, 36, 'data')
  view.setUint32(40, dataBytes, true)

  let offset = 44
  for (let frame = 0; frame < frameCount; frame += 1) {
    for (const samples of channels) {
      const sample = Math.max(-1, Math.min(1, samples[frame]))
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true)
      offset += bytesPerSample
    }
  }
  return wav
}

export async function renderBeatToWav({
  beat,
  durationSeconds,
  fetchImpl = globalThis.fetch,
  OfflineAudioContextClass = globalThis.OfflineAudioContext ?? globalThis.webkitOfflineAudioContext,
} = {}) {
  assertValidBeat(beat)
  assertExportDuration(durationSeconds)
  if (!hasActiveSteps(beat)) throw new Error('Add at least one note before downloading your beat.')
  if (typeof fetchImpl !== 'function') throw new Error('This browser cannot load the drum samples for export.')
  if (!OfflineAudioContextClass) throw new Error('This browser does not support offline audio export.')

  const frameCount = Math.round(durationSeconds * EXPORT_SAMPLE_RATE)
  const context = new OfflineAudioContextClass(2, frameCount, EXPORT_SAMPLE_RATE)
  // Same resolution as live playback: each slot's assigned sound, else its procedural fallback.
  const voices = await loadSlotBuffers({ beat, fetchImpl, context })

  // Same per-sound and master gains as live playback; the live Tone.js transport is untouched.
  const master = context.createGain()
  master.gain.value = dbToGain(MASTER_GAIN_DB)
  master.connect(context.destination)
  const trackGains = Object.fromEntries(getTrackIds(beat).map((track) => {
    const gain = context.createGain()
    gain.gain.value = dbToGain(voices[track].gainDb)
    gain.connect(master)
    return [track, gain]
  }))

  // Each slot is monophonic, like a live Tone.Player voice: a new hit stops the slot's
  // previous hit at the same moment, so long sounds (808, chords) choke rather than pile up.
  const lastSource = {}
  for (const { track, timeSeconds } of createExportSchedule(beat, durationSeconds)) {
    const source = context.createBufferSource()
    source.buffer = voices[track].buffer
    source.connect(trackGains[track])
    source.start(timeSeconds)
    lastSource[track]?.stop(timeSeconds)
    lastSource[track] = source
  }

  const rendered = await context.startRendering()
  return new Blob([encodeAudioBufferAsWav(rendered)], { type: 'audio/wav' })
}

// Loads each slot's sound (decoding a file shared by several slots once). A slot whose
// sound fails to load uses its procedural fallback; if that fails too, export fails.
async function loadSlotBuffers({ beat, fetchImpl, context }) {
  const decoded = new Map()
  const load = (url) => {
    if (!decoded.has(url)) {
      decoded.set(url, (async () => {
        const response = await fetchImpl(url)
        if (!response.ok) throw new Error('Could not load a sound for export.')
        return context.decodeAudioData(await response.arrayBuffer())
      })())
    }
    return decoded.get(url)
  }
  const candidatesByTrack = resolveBeatSoundCandidates(beat)
  return Object.fromEntries(await Promise.all(getTrackIds(beat).map(async (track) => {
    let lastError
    for (const candidate of candidatesByTrack[track]) {
      try {
        return [track, { key: candidate.key, gainDb: candidate.gainDb, buffer: await load(candidate.url) }]
      } catch (error) {
        lastError = error
      }
    }
    throw lastError ?? new Error('Could not load the drum samples for export.')
  })))
}

export function createExportFilename(beat, durationSeconds) {
  assertValidBeat(beat)
  assertExportDuration(durationSeconds)
  const safeName = beat.name.trim().toLowerCase()
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'beat'
  return `${safeName}-${beat.bpm}bpm-${durationSeconds}s.wav`
}

export function downloadWavBlob(blob, filename, {
  documentRef = globalThis.document,
  urlApi = globalThis.URL,
  defer = (callback) => globalThis.setTimeout(callback, 0),
} = {}) {
  const url = urlApi.createObjectURL(blob)
  const anchor = documentRef.createElement('a')
  anchor.href = url
  anchor.download = filename
  documentRef.body.append(anchor)
  anchor.click()
  anchor.remove()
  // Safari may still be consuming the object URL after the synthetic click returns.
  defer(() => urlApi.revokeObjectURL(url))
}

function assertExportDuration(durationSeconds) {
  if (!EXPORT_DURATIONS_SECONDS.includes(durationSeconds)) {
    throw new RangeError('Export duration must be 15, 30, or 60 seconds.')
  }
}

function writeAscii(view, offset, value) {
  for (let index = 0; index < value.length; index += 1) {
    view.setUint8(offset + index, value.charCodeAt(index))
  }
}
