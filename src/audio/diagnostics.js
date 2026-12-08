/**
 * TEMPORARY DIAGNOSTICS (Safari "no sound" investigation).
 * Logs the preview/audio path to the browser console with a "[TAP audio diag]" prefix.
 * Remove this file and its diag() calls once the issue is confirmed fixed.
 */
const ENABLED = typeof window !== 'undefined'

export function diag(message, details) {
  if (!ENABLED) return
  if (details === undefined) console.info(`[TAP audio diag] ${message}`)
  else console.info(`[TAP audio diag] ${message}`, details)
}
