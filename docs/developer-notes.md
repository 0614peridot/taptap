# TAP developer notes

Detailed technical notes for people working on the code. For setup and running the app, see the [README](../README.md).

## Module boundaries

| Module | Responsibility |
| --- | --- |
| `src/App.jsx` | Minimal React UI and UI-owned beat state |
| `src/ui/PromptPanel.jsx` | Beat assistant chat UI (left column on wide screens, stacked on narrow ones) |
| `src/ai/generateBeatClient.js` | Posts prompts to `/api/generate-beat`, re-validates, loads via `sequencer.loadBeat` |
| `server/beatGenerator.js` | Server-only core and Vite plugin: system prompt, schema, validation, provider selection, request limits, middleware |
| `server/providers/anthropic.js` | Provider A: Claude request (Anthropic SDK) and Anthropic error mapping |
| `server/providers/umgpt.js` | Provider B: U-M GPT Toolkit request (`openai` SDK, Responses API) and OpenAI error mapping |
| `server/generationError.js` | Shared `BeatGenerationError` (status, code, user-facing message) and env reader |
| `api/generate-beat.js` | Vercel serverless adapter over the same generator (deployment only) |
| `src/beat/beat.js` | Canonical beat, core and extra track IDs, add/remove track, creation, and validation |
| `src/beat/sequencerController.js` | Shared step, BPM, sound, preset, Play, and Stop commands |
| `src/beat/recordingController.js` | Isolated one-bar takes, recording states, cancellation, and selected-track commit |
| `src/audio/audioEngine.js` | Lazy Tone.js sample loading and audio-clock sample commands |
| `src/audio/playbackScheduler.js` | One Tone transport, sixteenth-note scheduling, loop, and playhead |
| `src/audio/recordingScheduler.js` | Audio-clock count-in, aligned capture window, and phase progress |
| `src/audio/beatExporter.js` | Offline render of the beat to a 15, 30 or 60 second WAV |
| `src/audio/diagnostics.js` | Temporary `[TAP audio diag]` console logging for audio troubleshooting |
| `src/audio/soundLibrary.js` | Shared sound library (ID, label, category, file, gain) and prompt catalog |
| `src/audio/samples.js` | Deployment-base-aware resolution of a slot's sound (and its fallback) to a file and gain |
| `src/beat/presets.js` | Sample beats: BPM, four slot sounds and the 4 × 16 pattern |
| `src/beat/generatedBeat.js` | `normalizeGeneratedBeat()` validator for beats made outside the app (used by the AI beat assistant) |
| `src/ui/SoundPicker.jsx` | Per-row sound picker (listbox grouped by category) |
| `src/input/inputController.js` | Shared `handleTap` command for every input adapter |
| `src/input/trackpadAdapter.js` | Primary `pointerdown` translation; no raw trackpad sensing |
| `src/input/tapPreviewController.js` | Shared immediate tap feedback, audio activation, and preview command |
| `src/quantization/timing.js` | Pure timing primitives, independent of UI and audio |

The canonical app beat follows the Week 1 PRD: `id`, `name`, integer `bpm`
(60–180, default 120), `timeSignature: [4, 4]`, `stepsPerBar: 16`, and
exactly `kick`, `snare`, `hihat`, and `clap` arrays of 16 Boolean values each, plus
optional browser-only extra tracks (see below).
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

## Sound library and presets

The four rows are fixed slots with canonical IDs (`kick`, `snare`, `hihat`, `clap`), so
hardware can address them, but each slot can play any sound from the library. The beat
stores the choice next to its steps:

```js
beat.sounds = { kick: 'kick-808', snare: 'snare-tight', hihat: 'hat-closed', clap: 'acid-stab-c' }
```

`createBeat()` assigns the starter kit (`starter-kick`, `starter-snare`, `starter-hihat`,
`starter-clap`); `assertValidBeat` rejects unknown sound IDs. Beats saved before `sounds`
existed stay valid and get those defaults (`normalizeBeat`, used by the sequencer).

The library (`src/audio/soundLibrary.js`) holds 43 fixed-pitch one-shots in eight
categories: Kicks, Snares, Hats, Claps, Percussion, Acid (303-style stabs at C, E♭, F
and G, all in C minor), Industrial and Melodic (piano, electric piano, house stab,
strings, organ, pluck, bell, sub bass). The UI shows the sound name per row; the row's
colour stays the slot identity.

Shared commands (browser now, hardware later), all locked while recording:

- `sequencer.setTrackSound(trackId, soundId)` changes one slot's sound, stopped or playing.
- `sequencer.loadPreset(presetId)` loads a sample beat (BPM, sounds and pattern).
- `sequencer.loadBeat(beat)` loads any valid beat.

Presets (`src/beat/presets.js`): Starter Beat 92, Boom Bap 90, Deep House 124, Warehouse
Techno 130, Industrial Techno 136, Acid House 126, Trap 140, Lo-fi Chill 80, Drum & Bass 172
and Piano House 122 BPM.

Live playback loads sounds on demand: audio activation preloads the four assigned sounds,
and choosing a new sound loads it in the background. While it loads, the slot keeps
playing its previous sound; a tap waits for the new one. Each slot is one voice, so a new
hit cuts the slot's previous hit; WAV export does the same and uses the same file and gain
per slot (`getSlotSoundCandidates` in `src/audio/samples.js`). If a sound cannot load, that
slot falls back to the procedural kit sample for its track.

## Extra tracks (browser-only)

Below the four core rows, **+ Add track** adds a row, up to 8 rows in total. Each extra
row has a stable ID (`extra-1`, `extra-2`, …; a new row gets one above the highest current extra ID), its own 16
steps and a library sound, and the same controls as the core rows (preview, sound
picker, steps) plus a × button to remove it. Core rows cannot be removed. Extra rows are
ordered by when they were added and get their own colours (peach, rose, gold, lilac, by
position). Beats saved without extras stay valid.

```js
beat.extraTracks = ['extra-1', 'extra-3']           // order of the extra rows
beat.tracks['extra-1'] = [true, false, ...]          // 16 Booleans, like core rows
beat.sounds['extra-1'] = 'perc-conga'
```

Shared commands, locked while recording like every other edit:

- `sequencer.addTrack(soundId?)` returns the new track ID (or `null` at 8 tracks or while
  recording). Without a sound it picks the first unused percussion sound, then melodic.
- `sequencer.removeTrack(trackId)` removes an extra track. Removing the selected track
  selects Kick; removing a row that is being soloed stops the preview.
- `toggleStep`, `setTrackSound`, `clearTrack`, `previewTrackPattern`, recording, the Tap
  Pad, live playback and WAV export all work for extra tracks, with the same per-sound
  gain and one-voice-per-row choking. An extra row whose sound fails to load falls back to
  the procedural kit sample closest to its sound's category.

**Hardware note.** Hardware (planned for Week 3) stays mapped to the four core tracks
(`kick`, `snare`, `hihat`, `clap`, `CORE_TRACK_IDS`). Extra tracks are browser-only for
now: only the browser UI adds, removes, selects or records into them. The shared input
command (`handleTap`) accepts extra-track IDs so the Tap Pad can record into them, but a
hardware adapter should only send core IDs.

**Headroom.** The master stays at -6 dB with up to 8 rows. The starter kit plus the four
default extra sounds all hitting on one step peak at about -1.6 dBFS. Stacking many loud
low-end sounds (for example 6-8 kicks or 808s) on the same step can exceed 0 dBFS; export
then hard-clips at full scale and live playback clips in the browser.

For the AI beat assistant: `getSoundCatalogForPrompt()` lists every sound ID by category for
a prompt, and `normalizeGeneratedBeat(json)` turns model output into a canonical beat (or
readable errors) that can be passed to `sequencer.loadBeat`.

## AI beat assistant

The **Beat assistant** (left column on wide screens, stacked below the sequencer on narrow
ones) turns a description such as "industrial techno" or "slow acid groove with
piano" into a beat: a name, a BPM, one library sound per row and a 4×16 pattern, plus up to four
optional extra rows (`extraTracks: [{ sound, pattern }]`) for richer genres. Loading a
generated beat replaces any extra rows you had. The beat
loads into the sequencer, where you can keep editing it. Earlier replies have a
"Load again" button.

How it works:

1. `src/ui/PromptPanel.jsx` sends the prompt through `src/ai/generateBeatClient.js`, which
   POSTs `{ prompt }` to `/api/generate-beat`.
2. `server/beatGenerator.js` (a Vite plugin registered in `vite.config.js`, and wrapped by
   `api/generate-beat.js` on Vercel) picks a provider and sends it the shared system prompt
   (sound catalog and genre guidance) and the shared JSON schema (sound fields only allow
   library IDs):
   - **Anthropic** (`server/providers/anthropic.js`): Claude Opus 5.5 (`claude-opus-5-5`)
     through the Anthropic SDK, with structured outputs, low effort, a cached system prompt
     and server-side refusal fallback.
   - **U-M GPT Toolkit** (`server/providers/umgpt.js`): the ITS gateway is OpenAI-compatible
     (plain `OpenAI` client with `apiKey` + `baseURL`, `Authorization: Bearer`, no Azure
     api-version, no organization header). It uses the Responses API (`responses.create`
     with `instructions`, `input`, `max_output_tokens`) and strict JSON-schema output
     (`text.format = { type: 'json_schema', name: 'tap_beat', strict: true }`). The shared
     schema is already strict-compatible (every object closed with all properties required,
     no numeric or length keywords), so no per-provider variant is needed.
3. The reply is checked the same way for both providers: BPM is clamped to 60–180, extra
   rows beyond four are dropped, then `normalizeGeneratedBeat` and `assertValidBeat` run on
   the server and again in the browser. An invalid beat is never loaded; the error shows in
   the chat and the current beat stays as it was. The reply includes `model` (the model
   that answered), `provider` (`anthropic` or `umgpt`) and `providerLabel` (shown as
   "via Claude" / "via U-M GPT").
4. The beat loads through `sequencer.loadBeat`, so it is blocked while recording, like
   presets. Playback is not stopped, which is also what loading a preset does.

### Provider selection and settings

Settings are read per request from `.env.local` (dev and preview, via Vite's `loadEnv`,
which also loads `.env` and `.env.[mode].local`) or from `process.env` (Vercel). See
`.env.example`.

| Variable | Meaning |
| --- | --- |
| `AI_PROVIDER` | `anthropic` or `umgpt` forces a provider (its key must be set, no silent fallback). Empty: Anthropic if `ANTHROPIC_API_KEY` is set, else U-M GPT if `UMGPT_API_KEY` is set, else a `missing_key` 503 that names both options for local and hosted setups. Any other value gives a `bad_config` 503. |
| `ANTHROPIC_API_KEY` | Anthropic key. |
| `UMGPT_API_KEY` | U-M GPT Toolkit key ("API Key" on the Toolkit key page). |
| `UMGPT_BASE_URL` | Gateway Base URL, default `https://api.toolkit.umgpt.umich.edu/v1`. Must start with `http(s)://`. |
| `UMGPT_MODEL` | Gateway model, default `gpt-5.5`. Must support the Responses API. |

Example `.env.local` for U-M GPT:

```sh
UMGPT_API_KEY=your-toolkit-api-key
UMGPT_BASE_URL=https://api.toolkit.umgpt.umich.edu/v1
UMGPT_MODEL=gpt-5.5
```

Keys are read only on the server side. They have no `VITE_` prefix and are never included
in the browser bundle (tests check `src/` and `dist/`). The assistant only works with
`npm run dev`, `npm run preview` or the Vercel function, because those run the
`/api/generate-beat` route. A static host (just `dist/`) would need its own server or
serverless function for that route.

### Error mapping

Both providers map SDK errors to the same codes: `auth` (401), `permission` (403),
`rate_limit` (429), `billing` (402), `connection` (502), `overloaded` (503),
`bad_request` / `api_error` (502), `refusal` (422; Claude `stop_reason: refusal`, U-M GPT
refusal content, `incomplete_details.reason: content_filter` or a `content_filter` /
`content_policy_violation` error code), `incomplete` (502; Claude `max_tokens`, U-M GPT
`status: incomplete`), `invalid_output` (502) and `internal` (500). Messages name the
provider and the variable to check, never a key value.

### Cost

Claude: each generation is one Claude Opus 5.5 request (about 2K input tokens, mostly the
cached system prompt, and a few hundred output tokens). At $4 / $20 per million input /
output tokens, that is roughly 1–3 US cents per beat, and less when the prompt cache is warm.
U-M GPT Toolkit: one request per beat, billed monthly to the Toolkit key at the ITS rate for
the chosen model (see [ITS pricing](https://its.umich.edu/computing/ai/pricing#toolkit-costs)).

## Audio assets

The library sounds in `public/sounds/library/<category>/` are original synthesized
one-shots (mono, 44.1 kHz, 16-bit, peak −1 dBFS), dedicated to CC0. Regenerate them with
`npm run generate:library`; the script is deterministic and rewrites
`public/sounds/library/SOURCES.md` with per-file checksums. See
[the library license](../public/sounds/library/LICENSE.md).

The starter kit in `public/sounds/kits/starter/` provides the default `starter-*` sounds;
the original procedural samples remain at `public/sounds/kits/procedural/` as the per-slot
fallback. Mix gain per sound lives in the library; master headroom and kit gains live in
`src/audio/samples.js`. No external sound download or runtime CDN is needed. See
[asset provenance and CC0 dedication](../public/sounds/LICENSE.md). Regenerate the procedural
kit with `npm run generate:sounds`.
