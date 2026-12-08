import { createEmptySteps, isValidBpm, STEPS_PER_BAR } from '../beat/beat.js'

// Input timestamps and barStartMs share the performance.now() clock.
export function getStepDurationMs(bpm) {
  if (!isValidBpm(bpm)) throw new RangeError('BPM must be an integer from 60 to 180.')
  return 60_000 / bpm / 4
}

export function getBarDurationMs(bpm) {
  return getStepDurationMs(bpm) * STEPS_PER_BAR
}

export function quantizeTaps(timestampsMs, barStartMs, bpm) {
  const steps = createEmptySteps()
  const duration = getStepDurationMs(bpm)
  const barEndMs = barStartMs + getBarDurationMs(bpm)
  for (const timestamp of timestampsMs) {
    // The window includes its start and excludes its end. Late in-window taps
    // clamp to step 16 rather than wrapping into the beginning of the bar.
    if (!Number.isFinite(timestamp) || timestamp < barStartMs || timestamp >= barEndMs) continue
    steps[Math.min(STEPS_PER_BAR - 1, Math.round((timestamp - barStartMs) / duration))] = true
  }
  return steps
}
