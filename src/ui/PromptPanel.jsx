import { useEffect, useId, useRef, useState } from 'react'
import { getSound } from '../audio/soundLibrary.js'
import { getBeatSounds, getTrackIds } from '../beat/beat.js'
import { getTrackColor } from './trackColors.js'

export const QUICK_PROMPTS = Object.freeze(['industrial techno', 'acid house', 'lo-fi with piano', 'trap'])
const MAX_PROMPT_LENGTH = 300
const MAX_MESSAGES = 30

/**
 * Chat-style beat assistant shown below the sequencer in the left column. It only reports
 * intents: onGenerate(prompt) and onLoadBeat(beat) go through the app's shared sequencer
 * command boundary.
 */
export function PromptPanel({ disabled = false, onGenerate, onLoadBeat }) {
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const historyRef = useRef(null)
  const inputRef = useRef(null)
  const nextId = useRef(1)
  const baseId = useId()
  const inputId = `${baseId}-input`
  const hintId = `${baseId}-hint`
  const blocked = disabled || pending

  useEffect(() => {
    const history = historyRef.current
    if (history) history.scrollTop = history.scrollHeight
  }, [messages, pending])

  useEffect(() => { resizeInput() }, [draft])

  function resizeInput() {
    const input = inputRef.current
    if (!input) return
    input.style.height = 'auto'
    input.style.height = `${input.scrollHeight}px`
  }

  function push(...entries) {
    setMessages((previous) => [...previous, ...entries.map((entry) => ({ id: nextId.current++, ...entry }))].slice(-MAX_MESSAGES))
  }

  async function send(text) {
    const prompt = text.trim()
    if (!prompt || blocked) return
    push({ role: 'user', text: prompt })
    setDraft('')
    setPending(true)
    setAnnouncement('Generating a beat…')
    let result
    try {
      result = await onGenerate(prompt)
    } catch {
      result = { ok: false, error: 'Something went wrong while generating the beat.' }
    }
    setPending(false)
    if (result?.ok) {
      push({ role: 'assistant', beat: result.beat, explanation: result.explanation, warnings: result.warnings ?? [], providerLabel: result.providerLabel ?? '' })
      setAnnouncement(`Loaded ${result.beat.name}, ${result.beat.bpm} BPM.`)
    } else {
      const error = result?.error ?? 'Beat generation failed.'
      push({ role: 'error', text: error })
      setAnnouncement(error)
    }
    inputRef.current?.focus()
  }

  function loadAgain(beat) {
    const result = onLoadBeat(beat)
    setAnnouncement(result?.ok ? `Loaded ${beat.name} again.` : result?.error ?? 'The beat could not be loaded.')
  }

  return (
    <aside className="assistant" aria-labelledby={`${baseId}-title`}>
      <div className="assistant-head">
        <h2 id={`${baseId}-title`}>Beat assistant</h2>
        <p className="assistant-sub">Describe a beat. The AI assistant builds it in the sequencer.</p>
      </div>

      <div ref={historyRef} className="assistant-history" role="log" aria-label="Beat assistant conversation" tabIndex="0">
        {messages.length === 0 && (
          <div className="chat-msg chat-assistant chat-intro">
            <p>Tell me a genre, mood, tempo or instrument, like “slow acid groove with piano”. I’ll pick sounds from the library, write the pattern and load it. You can keep editing afterwards.</p>
          </div>
        )}
        {messages.map((message) => message.role === 'user'
          ? <div key={message.id} className="chat-msg chat-user"><span className="sr-only">You: </span>{message.text}</div>
          : message.role === 'error'
            ? <div key={message.id} className="chat-msg chat-assistant chat-error"><span className="sr-only">Error: </span>{message.text}</div>
            : <BeatReply key={message.id} message={message} disabled={disabled} onLoad={() => loadAgain(message.beat)} />)}
        {pending && (
          <div className="chat-msg chat-assistant chat-typing">
            <span className="typing-dots" aria-hidden="true"><span /><span /><span /></span>
            <span className="sr-only">Generating…</span>
            <span className="typing-label" aria-hidden="true">Composing a beat…</span>
          </div>
        )}
      </div>

      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">{announcement}</p>

      <div className="assistant-compose">
        <div className="quick-prompts" role="group" aria-label="Quick prompts">
          {QUICK_PROMPTS.map((prompt) => (
            <button key={prompt} type="button" className="prompt-chip" disabled={blocked} onClick={() => void send(prompt)}>{prompt}</button>
          ))}
        </div>
        <form className="prompt-form" onSubmit={(event) => { event.preventDefault(); void send(draft) }}>
          <label htmlFor={inputId} className="sr-only">Describe a beat</label>
          <textarea ref={inputRef} id={inputId} rows="1" value={draft} maxLength={MAX_PROMPT_LENGTH} disabled={blocked}
            aria-describedby={hintId}
            placeholder="Describe a beat — e.g. industrial techno, 136 BPM, metallic"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                void send(draft)
              }
            }} />
          <button type="submit" className="prompt-send" disabled={blocked || !draft.trim()} aria-label={pending ? 'Generating beat' : 'Generate beat'}>
            {pending
              ? <span className="send-spinner" aria-hidden="true" />
              : <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13V3M3.5 7.5L8 3l4.5 4.5" /></svg>}
          </button>
        </form>
        <p id={hintId} className="prompt-hint">
          {disabled ? 'Paused while recording.' : 'Enter to generate · Shift+Enter for a new line'}
        </p>
      </div>
    </aside>
  )
}

function BeatReply({ message, disabled, onLoad }) {
  const { beat, explanation, warnings, providerLabel } = message
  return (
    <div className="chat-msg chat-assistant chat-beat">
      <p className="chat-beat-title"><span className="chat-beat-name">{beat.name}</span> <span className="chat-beat-bpm">{beat.bpm} BPM</span></p>
      <ul className="chat-beat-sounds" aria-label="Sounds">
        {getTrackIds(beat).map((id, index) => (
          <li key={id} data-track={id} data-color={getTrackColor(beat, id)}><span className="track-swatch" aria-hidden="true" /><span className="sr-only">Row {index + 1}: </span>{getSound(getBeatSounds(beat)[id]).label}</li>
        ))}
      </ul>
      {explanation && <p className="chat-beat-explanation">{explanation}</p>}
      {warnings.length > 0 && <p className="chat-beat-warning">{warnings.join(' ')}</p>}
      {providerLabel && <p className="chat-beat-provider">via {providerLabel}</p>}
      <button type="button" className="btn btn-quiet chat-load" disabled={disabled} onClick={onLoad}>
        Load again<span className="sr-only">: {beat.name}</span>
      </button>
    </div>
  )
}
