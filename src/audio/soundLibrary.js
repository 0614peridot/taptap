/**
 * Shared sound library: every sound a beat slot can play.
 *
 * Pure data with no imports, so beat validation (src/beat/beat.js), live playback
 * (audioEngine.js), WAV export (beatExporter.js), presets and the future AI prompt
 * can all import it without circular dependencies.
 *
 * Every entry is a FIXED-PITCH one-shot. `file` is relative to the public/ folder
 * (resolved with Vite's base URL in samples.js). `gainDb` is the per-sound mix gain
 * applied identically by live playback and export. Generated sounds live under
 * public/sounds/library/<category>/ and are rendered by scripts/generate-library.mjs.
 */

export const SOUND_CATEGORIES = Object.freeze([
  Object.freeze({ id: 'kick', label: 'Kicks' }),
  Object.freeze({ id: 'snare', label: 'Snares' }),
  Object.freeze({ id: 'hat', label: 'Hats' }),
  Object.freeze({ id: 'clap', label: 'Claps' }),
  Object.freeze({ id: 'perc', label: 'Percussion' }),
  Object.freeze({ id: 'acid', label: 'Acid' }),
  Object.freeze({ id: 'industrial', label: 'Industrial' }),
  Object.freeze({ id: 'melodic', label: 'Melodic' }),
])

const lib = (category, id) => `sounds/library/${category}/${id}.wav`

function sound(id, label, category, gainDb, description, { file = lib(category, id), pitch = null } = {}) {
  return Object.freeze({ id, label, category, file, gainDb, pitch, description })
}

export const SOUNDS = Object.freeze([
  // Kicks
  sound('starter-kick', 'Starter Kick', 'kick', -3, 'warm, round all-purpose kick', { file: 'sounds/kits/starter/kick.wav' }),
  sound('kick-808', '808 Boom', 'kick', -4, 'deep sub kick with a long booming tail (trap, hip-hop)'),
  sound('kick-punch', 'Punch Kick', 'kick', -3, 'short, tight, punchy kick (boom bap, breakbeat)'),
  sound('kick-house', 'House Kick', 'kick', -3, 'clicky four-on-the-floor kick (house, disco)'),
  sound('kick-techno', 'Techno Kick', 'kick', -3, 'hard, saturated kick with a solid body (techno)'),
  sound('kick-dusty', 'Dusty Kick', 'kick', -3, 'muffled, bit-reduced vintage kick (lo-fi)'),
  // Snares
  sound('starter-snare', 'Starter Snare', 'snare', -6, 'classic drum-machine snare', { file: 'sounds/kits/starter/snare.wav' }),
  sound('snare-tight', 'Tight Snare', 'snare', -6, 'short, crisp, high-tuned snare (DnB, breakbeat)'),
  sound('snare-fat', 'Fat Snare', 'snare', -6, 'big, wide snare with a long noisy tail (boom bap, trap)'),
  sound('snare-rim', 'Rimshot', 'snare', -8, 'woody, clicky rimshot (lo-fi, house)'),
  sound('snare-dusty', 'Dusty Snare', 'snare', -6, 'muffled, crunchy vintage snare (lo-fi)'),
  // Hats
  sound('starter-hihat', 'Starter Hi-hat', 'hat', -12, 'classic closed hi-hat', { file: 'sounds/kits/starter/hihat.wav' }),
  sound('hat-closed', 'Closed Hat', 'hat', -12, 'bright metallic closed hat'),
  sound('hat-open', 'Open Hat', 'hat', -13, 'sizzling open hat, use on offbeats'),
  sound('hat-tick', 'Tick Hat', 'hat', -12, 'very short, airy tick (fast trap rolls)'),
  // Claps
  sound('starter-clap', 'Starter Clap', 'clap', -9, 'natural hand clap', { file: 'sounds/kits/starter/clap.wav' }),
  sound('clap-big', 'Big Clap', 'clap', -9, 'layered drum-machine clap with a roomy tail'),
  sound('clap-snap', 'Finger Snap', 'clap', -9, 'short finger snap (lo-fi, trap)'),
  // Percussion
  sound('perc-cowbell', 'Cowbell', 'perc', -12, 'drum-machine cowbell'),
  sound('perc-tom-low', 'Low Tom', 'perc', -6, 'round low tom'),
  sound('perc-tom-high', 'High Tom', 'perc', -7, 'round high tom'),
  sound('perc-conga', 'Conga', 'perc', -8, 'bright conga slap'),
  sound('perc-shaker', 'Shaker', 'perc', -13, 'soft shaker, good for 16th-note grooves'),
  sound('perc-clave', 'Clave', 'perc', -13, 'woody clave click'),
  // Acid (303-style bass stabs at fixed pitches, all in C minor)
  sound('acid-stab-c', 'Acid Stab C', 'acid', -8, 'squelchy 303-style resonant bass stab, note C2', { pitch: 'C2' }),
  sound('acid-stab-eb', 'Acid Stab E♭', 'acid', -8, 'squelchy 303-style resonant bass stab, note Eb2', { pitch: 'Eb2' }),
  sound('acid-stab-f', 'Acid Stab F', 'acid', -8, 'squelchy 303-style resonant bass stab, note F2', { pitch: 'F2' }),
  sound('acid-stab-g', 'Acid Stab G', 'acid', -8, 'squelchy 303-style resonant bass stab, note G2', { pitch: 'G2' }),
  sound('acid-squelch-c', 'Acid Squelch C', 'acid', -9, 'accented, screaming high-resonance acid stab, note C3', { pitch: 'C3' }),
  // Industrial
  sound('ind-kick-distorted', 'Distorted Kick', 'industrial', -5, 'heavily clipped, aggressive kick (industrial techno)'),
  sound('ind-kick-rumble', 'Rumble Kick', 'industrial', -5, 'kick with a dark, rumbling sub tail (industrial techno)'),
  sound('ind-metal-hit', 'Metal Hit', 'industrial', -10, 'ringing inharmonic metal-pipe strike'),
  sound('ind-metal-clank', 'Metal Clank', 'industrial', -10, 'short, harsh ring-modulated clank'),
  sound('ind-noise-burst', 'Noise Burst', 'industrial', -11, 'sweeping, bit-crushed noise burst'),
  sound('ind-snare-crush', 'Crushed Snare', 'industrial', -8, 'distorted, bit-crushed snare'),
  // Melodic (all voiced in C minor so they fit together)
  sound('mel-piano-chord', 'Piano Chord Cm7', 'melodic', -8, 'soft acoustic-style piano chord, C minor 7', { pitch: 'Cm7' }),
  sound('mel-ep-chord', 'Electric Piano Cm9', 'melodic', -8, 'mellow electric piano chord, C minor 9 (lo-fi)', { pitch: 'Cm9' }),
  sound('mel-house-stab', 'House Chord Stab', 'melodic', -9, 'classic filtered house chord stab, C minor 7', { pitch: 'Cm7' }),
  sound('mel-string-stab', 'String Stab', 'melodic', -9, 'orchestral-style string ensemble stab, C minor', { pitch: 'Cm' }),
  sound('mel-organ-hit', 'Organ Hit', 'melodic', -10, 'drawbar organ chord hit, C minor', { pitch: 'Cm' }),
  sound('mel-synth-pluck', 'Synth Pluck C', 'melodic', -9, 'short bright synth pluck, note C4', { pitch: 'C4' }),
  sound('mel-bell', 'Bell C', 'melodic', -11, 'glassy FM bell, note C5', { pitch: 'C5' }),
  sound('mel-sub-bass', 'Sub Bass C', 'melodic', -5, 'smooth sine sub bass, note C2', { pitch: 'C2' }),
])

const SOUNDS_BY_ID = new Map(SOUNDS.map((entry) => [entry.id, entry]))

/** The starter kit is the default sound for each canonical slot (keys are the canonical track IDs). */
export const DEFAULT_TRACK_SOUNDS = Object.freeze({
  kick: 'starter-kick',
  snare: 'starter-snare',
  hihat: 'starter-hihat',
  clap: 'starter-clap',
})

export const isSoundId = (value) => typeof value === 'string' && SOUNDS_BY_ID.has(value)

export function getSound(id) {
  const entry = SOUNDS_BY_ID.get(id)
  if (!entry) throw new RangeError(`Unknown sound: ${id}`)
  return entry
}

/** Library grouped in category order, for pickers: [{ id, label, sounds: [...] }]. */
export function getSoundsByCategory() {
  return SOUND_CATEGORIES.map((category) => ({
    ...category,
    sounds: SOUNDS.filter((entry) => entry.category === category.id),
  }))
}

/** Compact catalog (no file paths or gains) for listing to a model or another client. */
export const SOUND_CATALOG = Object.freeze(SOUNDS.map(({ id, label, category, pitch, description }) =>
  Object.freeze({ id, label, category, ...(pitch ? { pitch } : {}), description })))

/**
 * Plain-text catalog for a model prompt (Phase B). One line per sound, grouped by category:
 *   "## Acid\n- acid-stab-c: Acid Stab C (C2) — squelchy 303-style ..."
 * Only the IDs listed here are accepted in `beat.sounds`.
 */
export function getSoundCatalogForPrompt() {
  return getSoundsByCategory().map(({ label, sounds }) => [
    `## ${label}`,
    ...sounds.map((entry) => `- ${entry.id}: ${entry.label}${entry.pitch ? ` (${entry.pitch})` : ''} — ${entry.description}`),
  ].join('\n')).join('\n\n')
}
