import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { getSound, getSoundsByCategory } from '../audio/soundLibrary.js'

const GROUPS = getSoundsByCategory()
const OPTIONS = GROUPS.flatMap(({ sounds }) => sounds)
const POPOVER_GAP = 6
const VIEWPORT_MARGIN = 8

/**
 * Per-row sound picker: a button showing the slot's sound, opening a listbox grouped by
 * category. Keyboard: Enter/Space/ArrowDown/ArrowUp open; ArrowUp/Down, Home/End and
 * letter keys move; Enter/Space choose; Escape or Tab closes. Focus returns to the button.
 * It only reports a choice (onSelect); the app sends it through the sequencer command.
 */
export function SoundPicker({ soundId, slotName, disabled = false, onSelect }) {
  const [open, setOpen] = useState(false)
  const [activeId, setActiveId] = useState(soundId)
  const [position, setPosition] = useState(null)
  const triggerRef = useRef(null)
  const listRef = useRef(null)
  const baseId = useId()
  const sound = getSound(soundId)
  const optionId = useCallback((id) => `${baseId}-option-${id}`, [baseId])

  const place = useCallback(() => {
    const rect = triggerRef.current?.getBoundingClientRect()
    if (!rect) return
    const width = Math.min(280, window.innerWidth - VIEWPORT_MARGIN * 2)
    const below = window.innerHeight - rect.bottom - POPOVER_GAP - VIEWPORT_MARGIN
    const above = rect.top - POPOVER_GAP - VIEWPORT_MARGIN
    const openUp = below < 240 && above > below
    const maxHeight = Math.max(160, Math.min(420, openUp ? above : below))
    const left = Math.min(Math.max(VIEWPORT_MARGIN, rect.left), window.innerWidth - width - VIEWPORT_MARGIN)
    setPosition(openUp
      ? { left, width, maxHeight, bottom: window.innerHeight - rect.top + POPOVER_GAP }
      : { left, width, maxHeight, top: rect.bottom + POPOVER_GAP })
  }, [])

  function show() {
    if (disabled) return
    setActiveId(soundId)
    place()
    setOpen(true)
  }

  const close = useCallback((returnFocus = true) => {
    setOpen(false)
    if (returnFocus) triggerRef.current?.focus()
  }, [])

  function choose(id) {
    close()
    if (id !== soundId) onSelect(id)
  }

  // Focus the list and center the current sound when opening.
  useLayoutEffect(() => {
    if (!open) return
    listRef.current?.focus({ preventScroll: true })
    document.getElementById(optionId(soundId))?.scrollIntoView({ block: 'center' })
  }, [open, soundId, optionId])
  useEffect(() => {
    if (!open) return
    document.getElementById(optionId(activeId))?.scrollIntoView({ block: 'nearest' })
  }, [open, activeId, optionId])

  // Close on outside press; keep the popover attached to the button on scroll/resize.
  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (event) => {
      if (listRef.current?.contains(event.target) || triggerRef.current?.contains(event.target)) return
      close(false)
    }
    const onMove = (event) => { if (!listRef.current?.contains(event.target)) place() }
    document.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('resize', onMove)
    window.addEventListener('scroll', onMove, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('resize', onMove)
      window.removeEventListener('scroll', onMove, true)
    }
  }, [open, close, place])

  // A recording take disables editing: close an open picker.
  useEffect(() => { if (disabled && open) close(false) }, [disabled, open, close])

  function move(delta) {
    const index = OPTIONS.findIndex(({ id }) => id === activeId)
    setActiveId(OPTIONS[Math.min(OPTIONS.length - 1, Math.max(0, index + delta))].id)
  }

  function onListKeyDown(event) {
    const { key } = event
    if (key === 'ArrowDown') move(1)
    else if (key === 'ArrowUp') move(-1)
    else if (key === 'PageDown') move(6)
    else if (key === 'PageUp') move(-6)
    else if (key === 'Home') setActiveId(OPTIONS[0].id)
    else if (key === 'End') setActiveId(OPTIONS.at(-1).id)
    else if (key === 'Enter' || key === ' ') choose(activeId)
    else if (key === 'Escape') close()
    else if (key === 'Tab') { close(false); return }
    else if (key.length === 1 && /\S/.test(key)) {
      // Type-ahead: next option whose label starts with the typed character.
      const start = OPTIONS.findIndex(({ id }) => id === activeId)
      const ordered = [...OPTIONS.slice(start + 1), ...OPTIONS.slice(0, start + 1)]
      const match = ordered.find(({ label }) => label.toLowerCase().startsWith(key.toLowerCase()))
      if (match) setActiveId(match.id)
    } else return
    event.preventDefault()
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="sound-picker"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${slotName} sound: ${sound.label}. Change sound`}
        disabled={disabled}
        onClick={() => (open ? close() : show())}
        onKeyDown={(event) => {
          if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
            event.preventDefault()
            show()
          }
        }}
      >
        <span className="sound-picker-name">{sound.label}</span>
        <svg className="sound-picker-chevron" viewBox="0 0 10 10" aria-hidden="true" focusable="false"><path d="M2 3.5l3 3 3-3" /></svg>
      </button>
      {open && position && createPortal(
        <div
          ref={listRef}
          className="sound-popover"
          role="listbox"
          aria-label={`Choose the ${slotName} sound`}
          aria-activedescendant={optionId(activeId)}
          tabIndex={-1}
          style={{ left: position.left, width: position.width, maxHeight: position.maxHeight, top: position.top, bottom: position.bottom }}
          onKeyDown={onListKeyDown}
        >
          {GROUPS.map((group) => (
            <div key={group.id} role="group" aria-labelledby={`${baseId}-group-${group.id}`} className="sound-group">
              <div id={`${baseId}-group-${group.id}`} className="sound-group-label" role="presentation">{group.label}</div>
              {group.sounds.map((entry) => (
                <div
                  key={entry.id}
                  id={optionId(entry.id)}
                  role="option"
                  aria-selected={entry.id === soundId}
                  className={`sound-option ${entry.id === activeId ? 'is-active' : ''}`}
                  onPointerMove={() => setActiveId(entry.id)}
                  onClick={() => choose(entry.id)}
                >
                  <span className="sound-option-check" aria-hidden="true">{entry.id === soundId ? '✓' : ''}</span>
                  <span className="sound-option-label">{entry.label}</span>
                </div>
              ))}
            </div>
          ))}
        </div>,
        document.body,
      )}
    </>
  )
}
