/** Disabled controls cannot act on a take; direct the user back to the pad. */
export function shouldShowRecordingHint(status, target) {
  return status === 'recording'
    && !target.closest('.tap-pad')
    && !target.closest('button:not(:disabled)')
}
