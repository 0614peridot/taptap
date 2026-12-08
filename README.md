# TAP Beat Maker

Sections 1–5 of the React browser prototype. Requires Node.js 22.12+
(Node.js 24 is recommended) and npm.

```sh
npm install
npm run dev
```

`npm run build` creates `dist/`; `npm run preview` serves that build.
`npm test` verifies the shared beat contract, input boundary, tap preview,
audio activation/recovery, sequencer edits, transport lifecycle, recording cancellation,
clock alignment, quantization boundaries, rendered control semantics, and sample files.

## Module boundaries

| Module | Responsibility |
| --- | --- |
| `src/App.jsx` | Minimal React UI and UI-owned beat state |
| `src/beat/beat.js` | Canonical beat, track IDs, creation, and validation |
| `src/beat/sequencerController.js` | Shared step, BPM, Play, and Stop commands |
| `src/beat/recordingController.js` | Isolated one-bar takes, recording states, cancellation, and selected-track commit |
| `src/audio/audioEngine.js` | Lazy Tone.js sample loading and audio-clock sample commands |
| `src/audio/playbackScheduler.js` | One Tone transport, sixteenth-note scheduling, loop, and playhead |
| `src/audio/recordingScheduler.js` | Audio-clock count-in, aligned capture window, and phase progress |
| `src/audio/samples.js` | Deployment-base-aware mapping to the four local WAV files |
| `src/input/inputController.js` | Shared `handleTap` command for every input adapter |
| `src/input/trackpadAdapter.js` | Primary `pointerdown` translation; no raw trackpad sensing |
| `src/input/tapPreviewController.js` | Shared immediate tap feedback, audio activation, and preview command |
| `src/quantization/timing.js` | Pure timing primitives, independent of UI and audio |

The canonical app beat follows the Week 1 PRD: `id`, `name`, integer `bpm`
(60–180, default 120), `timeSignature: [4, 4]`, `stepsPerBar: 16`, and
exactly `kick`, `snare`, `hihat`, and `clap` arrays of 16 Boolean values each.
The project-wide PRD's binary API illustration is a future boundary conversion;
binary values are rejected in app state. Each created track owns a separate array.

Browser and future hardware adapters must call the same input controller's
`handleTap({ track, source, timestampMs })`. Its single `onTap` callback captures
recording input synchronously before preview audio activation or loading. Timestamp
receipt with `performance.now()` unless device clocks have been explicitly
aligned. Tone scheduling uses seconds on the audio clock; do not pass input
milliseconds directly to an audio command. Hardware transport is intentionally
not implemented.

The audio factory has no side effects until `initialize()` is called from a user
gesture. After initialization, `trigger(track, audioTimeSeconds)` plays a sample;
`dispose()` releases it. No component owns sample scheduling. Kick is selected
by default; select any drum and press the Tap Pad to hear it. Track selection or
the first tap activates audio and loads the local samples; this initial load may
delay the first sound. Later taps use the immediate audio clock. Every accepted
tap flashes the pad and increments its visible count. Activation or sample
loading failures display an error, and the next interaction retries.

The pad uses only `pointerdown` for pointer playback, tracks the active pointer
through release/cancel/capture loss, and ignores secondary pointers and buttons.
Space or Enter on the focused pad provides a keyboard fallback with repeats
ignored. Enable macOS Tap to Click or physically click with the cursor over the
pad. Native trackpad contact sensing and haptics are not used.

Toggle any of the 64 sequencer cells to edit the beat, then press Play for a
one-bar loop. A single Tone transport schedules all tracks together on sixteenth
notes. The playhead follows scheduled audio through Tone Draw. Stop cancels
voices (including starts queued by audio lookahead), removes the scheduled event,
and resets the transport and visible position to step 1. The shared Stop command
also invalidates pending tap previews, so taps waiting for audio loading cannot
sound after Stop; new taps remain available. Repeated Play commands
and canceled audio-loading requests cannot add duplicate schedules. BPM ranges
from 60 to 180; changing it during playback preserves every step. Browser and
future hardware controls can call the same sequencer controller commands.

Press Record for an audible and visual four-beat count-in, then tap for exactly
four beats. The state flow is Idle → Count-in → Recording → Ready. Recording
stops playback and freezes the selected track and BPM until completion or Stop.
Step editing, Clear Selected Track, and Play also lock during the take. After a
successful take, only the armed track is replaced; an empty take clears that track.
Stop during count-in, audio loading, or recording cancels and preserves the beat.
Clear Selected Track is also available outside a take.

The recording scheduler maps an explicit future Tone audio-clock start to
`performance.now()` after audio activation. Count-in tones are scheduled directly
on the audio clock. Tone context callbacks derive display phase and completion
from the immediate audio clock, so delayed callbacks never extend the capture
window. Every take is protected against stale callbacks after Stop or restart.
The capture window includes its start and excludes its exact end. Stored taps
round to the nearest sixteenth; duplicate steps collapse. Late in-window taps
clamp to step 16, rather than wrapping to step 1. Immediate preview sound stays
unquantized. Tempo can change during playback, but is fixed for a recording.

Native buttons and the BPM slider support keyboard use; the focused Tap Pad
accepts Space or Enter without key-repeat duplicates. The screen labels selected
tracks and workflow status, uses symbols and borders as well as color, and shows
visible focus states. The sequencer scroll region is keyboard focusable when
needed at narrower widths. The layout switches to two panels at laptop widths.
An independent headless Chrome audit verified core content at 1366 × 768 and
internal sequencer scrolling at 390 px width. Live audible playback, MacBook Tap
to Click, and cross-browser compatibility still need manual verification; these
are not claimed by the automated tests or the headless layout audit.

## Audio assets

The default sound set is the starter kit in `public/sounds/kits/starter/`; the original
procedural samples remain at `public/sounds/kits/procedural/` as a fallback. Both live
playback and WAV export resolve the manifest in `src/audio/samples.js`. To roll back, set
`ACTIVE_KIT_ID` to `'procedural'` there (no other change needed); if the starter kit fails
to load, the app falls back to the procedural kit automatically. Per-track and master
gain are also configured in that file. No external sound
download or runtime CDN is needed. See [asset provenance and CC0 dedication](public/sounds/LICENSE.md).
Regenerate them with `npm run generate:sounds`.
