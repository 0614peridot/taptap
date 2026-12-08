import { assertValidBeat, createBeat, STEPS_PER_BAR, TRACK_IDS } from './beat.js'

/**
 * Sample beats. Each preset sets the BPM, the sound for each of the four canonical slots
 * (see src/audio/soundLibrary.js) and the 4 x 16 pattern. Load one with the shared
 * sequencer command `loadPreset(presetId)` so browser and hardware use the same path.
 *
 * Pattern rows: 16 characters, one per sixteenth step; 'X' = note on, '.' = off.
 * Slots keep their canonical IDs (kick, snare, hihat, clap) whatever sound they hold.
 */
export const PRESETS = Object.freeze([
  {
    id: 'starter', name: 'Starter Beat', genre: 'Hip-hop', bpm: 92,
    sounds: { kick: 'starter-kick', snare: 'starter-snare', hihat: 'starter-hihat', clap: 'starter-clap' },
    pattern: { kick: 'X..X..X...X...X.', snare: '....X.......X...', hihat: 'X.X.X.X.X.X.X.XX', clap: '............X...' },
  },
  {
    id: 'boom-bap', name: 'Boom Bap', genre: 'Hip-hop', bpm: 90,
    sounds: { kick: 'kick-punch', snare: 'snare-fat', hihat: 'starter-hihat', clap: 'mel-piano-chord' },
    pattern: { kick: 'X......X..X.....', snare: '....X.......X...', hihat: 'X.X.X.X.X.X.X.XX', clap: 'X..........X....' },
  },
  {
    id: 'house', name: 'Deep House', genre: 'House', bpm: 124,
    sounds: { kick: 'kick-house', snare: 'clap-big', hihat: 'hat-open', clap: 'mel-house-stab' },
    pattern: { kick: 'X...X...X...X...', snare: '....X.......X...', hihat: '..X...X...X...X.', clap: '...X......X..X..' },
  },
  {
    id: 'techno', name: 'Warehouse Techno', genre: 'Techno', bpm: 130,
    sounds: { kick: 'kick-techno', snare: 'snare-rim', hihat: 'hat-closed', clap: 'hat-open' },
    pattern: { kick: 'X...X...X...X...', snare: '.......X.X....X.', hihat: 'XXXXXXXXXXXXXXXX', clap: '..X...X...X...X.' },
  },
  {
    id: 'industrial-techno', name: 'Industrial Techno', genre: 'Industrial', bpm: 136,
    sounds: { kick: 'ind-kick-rumble', snare: 'ind-metal-clank', hihat: 'hat-closed', clap: 'ind-noise-burst' },
    pattern: { kick: 'X...X...X...X...', snare: '..X..X....X..X..', hihat: 'X.XXX.XXX.XXX.XX', clap: '....X.......X...' },
  },
  {
    id: 'acid-house', name: 'Acid House', genre: 'Acid', bpm: 126,
    sounds: { kick: 'kick-house', snare: 'clap-big', hihat: 'hat-open', clap: 'acid-stab-c' },
    pattern: { kick: 'X...X...X...X...', snare: '....X.......X...', hihat: '..X...X...X...X.', clap: 'XX.X..X.X.XX..X.' },
  },
  {
    id: 'trap', name: 'Trap', genre: 'Trap', bpm: 140,
    sounds: { kick: 'kick-808', snare: 'snare-fat', hihat: 'hat-tick', clap: 'mel-bell' },
    pattern: { kick: 'X......X..X.....', snare: '........X.......', hihat: 'X.X.X.XXX.X.XXXX', clap: 'X.......X..X....' },
  },
  {
    id: 'lo-fi', name: 'Lo-fi Chill', genre: 'Lo-fi', bpm: 80,
    sounds: { kick: 'kick-dusty', snare: 'snare-dusty', hihat: 'perc-shaker', clap: 'mel-ep-chord' },
    pattern: { kick: 'X.....X..X......', snare: '....X.......X...', hihat: 'X.XXX.XXX.XXX.XX', clap: 'X.......X.......' },
  },
  {
    id: 'drum-and-bass', name: 'Drum & Bass', genre: 'DnB', bpm: 172,
    sounds: { kick: 'kick-punch', snare: 'snare-tight', hihat: 'hat-closed', clap: 'mel-sub-bass' },
    pattern: { kick: 'X.........X.....', snare: '....X.......X...', hihat: 'X.X.X.X.X.X.X.X.', clap: 'X.........X..X..' },
  },
  {
    id: 'piano-house', name: 'Piano House', genre: 'Melodic', bpm: 122,
    sounds: { kick: 'kick-house', snare: 'clap-big', hihat: 'hat-open', clap: 'mel-piano-chord' },
    pattern: { kick: 'X...X...X...X...', snare: '....X.......X...', hihat: '..X...X...X...X.', clap: 'X..X..X...X..X..' },
  },
].map((preset) => Object.freeze({
  ...preset,
  sounds: Object.freeze(preset.sounds),
  pattern: Object.freeze(preset.pattern),
})))

const PRESETS_BY_ID = new Map(PRESETS.map((preset) => [preset.id, preset]))

export const isPresetId = (value) => PRESETS_BY_ID.has(value)

/** Lightweight list for pickers: [{ id, name, genre, bpm }]. */
export function getPresetList() {
  return PRESETS.map(({ id, name, genre, bpm }) => ({ id, name, genre, bpm }))
}

/** Convert a 16-character 'X.' row to Boolean steps. */
export function parsePatternRow(row) {
  if (typeof row !== 'string' || row.length !== STEPS_PER_BAR || /[^X.]/.test(row)) {
    throw new RangeError(`Pattern rows must be ${STEPS_PER_BAR} characters of 'X' or '.'.`)
  }
  return Array.from(row, (cell) => cell === 'X')
}

/** Returns a fresh, valid canonical beat for a preset each call. */
export function createPresetBeat(presetId) {
  const preset = PRESETS_BY_ID.get(presetId)
  if (!preset) throw new RangeError(`Unknown preset: ${presetId}`)
  const beat = createBeat({ id: `${preset.id}-beat`, name: preset.name, bpm: preset.bpm, sounds: preset.sounds })
  for (const track of TRACK_IDS) beat.tracks[track] = parsePatternRow(preset.pattern[track])
  return assertValidBeat(beat)
}
