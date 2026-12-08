import { getExtraTrackIds, isCoreTrackId } from '../beat/beat.js'

/** Colour identities for extra tracks, by their position among the extras (rows 5-8). */
export const EXTRA_TRACK_COLORS = Object.freeze(['peach', 'rose', 'gold', 'lilac'])

/**
 * Colour key for a row: core tracks use their own ID (`[data-track]` in styles.css),
 * extra tracks get a `data-color` value by position, so the colours on screen are always unique.
 */
export function getTrackColor(beat, track) {
  if (isCoreTrackId(track)) return undefined
  const index = getExtraTrackIds(beat).indexOf(track)
  return EXTRA_TRACK_COLORS[index] ?? EXTRA_TRACK_COLORS[0]
}
