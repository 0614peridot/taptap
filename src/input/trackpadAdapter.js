/** Browser boundary only: bind this to pointerdown, with no parallel click handler. */
export function createTrackpadAdapter({ input, getSelectedTrack }) {
  let activePointer = null
  function releasePointer(event) {
    if (activePointer === (event.pointerId ?? 'pointer')) activePointer = null
  }
  return {
    onPointerDown(event) {
      if (event.isPrimary === false || (event.button !== undefined && event.button !== 0)) return
      if (activePointer !== null) return
      activePointer = event.pointerId ?? 'pointer'
      event.preventDefault?.()
      event.currentTarget?.focus()
      event.currentTarget?.setPointerCapture?.(event.pointerId)
      return input.handleTap({ track: getSelectedTrack(), source: 'browser-pointer' })
    },
    onPointerUp: releasePointer,
    onPointerCancel: releasePointer,
    onLostPointerCapture: releasePointer,
    onKeyDown(event) {
      if (event.key !== ' ' && event.key !== 'Enter') return
      event.preventDefault()
      if (event.repeat) return
      return input.handleTap({ track: getSelectedTrack(), source: 'browser-keyboard' })
    },
  }
}
