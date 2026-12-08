import { diag } from '../audio/diagnostics.js'

/**
 * Browser boundary for the sequencer's per-track preview buttons.
 * Pointer input fires on press (like the Tap Pad); keyboard Enter/Space arrives as a
 * click with detail 0. A pointer press is always followed by a click with detail >= 1,
 * which only re-requests audio unlock (WebKit may accept click but not pointerdown as
 * activation) and never fires the command a second time.
 * Future hardware calls the same previewTrackPattern command directly.
 */
export function createPreviewButtonAdapter({ previewTrackPattern, unlockAudio = () => {} }) {
  function fire(track, source) {
    diag('preview button handler entered', { track, source })
    return Promise.resolve(previewTrackPattern(track)).catch((error) => diag('preview command failed', String(error)))
  }

  return Object.freeze({
    onPointerDown(event, track) {
      if (event.isPrimary === false || (event.button !== undefined && event.button !== 0)) return
      return fire(track, `pointer-${event.pointerType || 'unknown'}`)
    },
    onClick(event, track) {
      if (event.detail === 0) return fire(track, 'keyboard')
      unlockAudio()
    },
  })
}
