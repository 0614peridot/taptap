import { createPresetBeat, PRESETS } from './presets.js'

/** The original starter beat, now one of the presets in presets.js. */
export const STARTER_BPM = PRESETS.find(({ id }) => id === 'starter').bpm

/** Returns a fresh, valid canonical beat each call. createBeat() stays empty. */
export function createStarterBeat() {
  return createPresetBeat('starter')
}
