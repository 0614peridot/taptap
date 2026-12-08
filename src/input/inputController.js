import { isTrackId } from '../beat/beat.js'

/**
 * All adapters call this same handleTap command. Timestamps use the browser's
 * performance.now() clock, never an unaligned device clock or Date.now().
 * The application supplies onTap to connect preview audio and recording.
 */
export function createInputController({ onTap, now = () => performance.now() }) {
  if (typeof onTap !== 'function') throw new TypeError('onTap must be a function.')

  function handleTap({ track, source, timestampMs = now() }) {
    if (!isTrackId(track)) throw new TypeError('Unknown drum track.')
    if (typeof source !== 'string' || !source.trim()) throw new TypeError('An input source is required.')
    if (!Number.isFinite(timestampMs) || timestampMs < 0) throw new TypeError('Invalid tap timestamp.')
    return onTap(Object.freeze({ type: 'tap', track, source, timestampMs }))
  }

  return Object.freeze({ handleTap })
}
