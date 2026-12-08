# Week 1 Section 6 verification

Date: November 17, 2026. Second-stage browser acceptance run: 18:42 UTC. Scope: verification evidence and Section 6 checklist only. Product code, PRDs, AGENTS.md, and checklist Sections 1–5 were not changed. No product failure was observed.

## Result

An isolated **Chrome 157.0.8103.79** session at **1366 × 768** completed the browser flow using actual Chrome DevTools Protocol mouse presses/releases and keyboard input. The app began with an empty pattern and a separate temporary browser profile. The checks covered pad feedback, audio activation, recording, quantization, real sample scheduling, live edits, tempo changes, selected-track replacement, and Stop/restart. There were **zero application JavaScript runtime exceptions**.

Audio evidence is structural and measured: the AudioContext transitioned from suspended to running, one pad press produced exactly one Kick `Tone.Player.start()` call and a native sample buffer start, and a passive analyser on Tone's output measured a non-zero peak of **0.8000122308731079**. Chrome ran with `--mute-audio`. **No human-heard sound is claimed**, and the demo video is silent.

The Section 6 sound-feedback and “without duplicate sounds” boxes remain unchecked conservatively because listening is outstanding. Step-edit, tempo, recording/quantization/playback, selected-track replacement, cross-browser activation/core flow, and demo-recording boxes are now checked. Physical Tap-to-Click remains unchecked.

## Acceptance matrix

| AC | Result | Evidence and remaining gap |
| --- | --- | --- |
| AC-01 | **STRUCTURAL PASS; listening pending** | Actual pointer input produced pad feedback and one Kick sample command. Context was running; native sample start and non-zero output graph were observed. See [pad response](02-tap-pad-feedback.png) and `results.AC-01` in [runtime evidence](chrome-acceptance-evidence.json). The sound-and-visual checkbox stays unchecked because no person listened. |
| AC-02 | **PASS** | During playback, enabling Snare step 5 produced a real scheduled Snare sample start. Disabling it removed subsequent starts after existing audio lookahead; no further Snare start occurred during the following 2.2 seconds. See [live edit](05-live-step-edit.png) and `results.AC-02`. |
| AC-03 | **PASS** | Kick steps **1, 5, 9, 13** produced nine real sample starts over more than two loops at 120 BPM, at **0.500000-second** intervals. See [playback](04-four-on-floor-playback.png) and `results.AC-03`. This establishes real scheduled playback, not human listening. |
| AC-04 | **PASS** | Native range-keyboard input changed **120 to 90 BPM** while playing. All track note positions remained identical; stable Kick intervals changed from **0.500000 to 0.666667 seconds**. See [BPM 90](06-bpm-90-preserved-pattern.png) and `results.AC-04`. |
| AC-05 | **PASS for browser timing and cue generation** | Four real Synth cue commands were scheduled 0.5 seconds apart. The screen showed Count-in **4 → 3 → 2 → 1**, Recording beats **1 → 2 → 3 → 4**, then Ready. First take: count-in start **0.204489796 s**, capture **[2.204489796, 4.204489796) s**, exactly **2 seconds** at 120 BPM. Ready rendered about 45 ms after the fixed end; display delay does not extend capture. See [count-in](03-kick-count-in.png), [recording](03-kick-recording.png), and `results.AC-05`. Human-heard cues remain untested. |
| AC-06 | **PASS** | Real pointer presses near four beats populated Kick steps **1, 5, 9, 13**, then replay produced that sample sequence. Actual tap audio times are recorded. See [quantized take](03-kick-ready.png) and `results.AC-06`. |
| AC-07 | **PASS** | First Snare take produced **5, 13**; re-recording replaced it with **1, 9**. Kick **1, 5, 9, 13**, Hi-hat **3, 11**, and Clap **16** stayed unchanged. See [first take](07-snare-first-ready.png), [replacement](08-snare-rerecord-ready.png), and `results.AC-07`. |
| AC-08 | **STRUCTURAL PASS; listening pending** | Stop removed the schedule, reset Tone to **0:0:0** and UI to step 1, and produced no sample commands during a 700 ms stopped interval. Restart created exactly one repeat schedule and began with expected step-1 Kick/Snare hits. No repeated track/time starts or runtime exceptions occurred; disabled Play did not add a schedule. See [restart](09-stop-restart-playback.png), [stopped state](10-stopped-step-one.png), and `results.AC-08`. The checkbox mentioning duplicate sounds stays unchecked until listening. |
| AC-09 | **UNVERIFIED** | Protocol mouse input cannot prove physical MacBook Tap-to-Click. |
| AC-10 | **PASS** | Chrome completed activation and the full acceptance flow. Safari 27.0 subsequently rendered the complete app, registered a real pointer tap, reached `Audio ready.`, allowed a step edit, advanced the playback playhead, reset on Stop, completed a one-bar recording/quantization cycle, and replayed the recorded pattern. See [Safari core-flow evidence](safari-27-core-flow-pass.png). |

## Durable evidence

All files below are under `artifacts/week1-verification/`.

- [Runtime evidence JSON](chrome-acceptance-evidence.json): browser version, viewport, actual Tone/native audio calls, output peak, phase/tap timestamps, patterns, transport lifecycle, and runtime exception list.
- [Browser harness](chrome-acceptance.mjs): connects to isolated Chrome on localhost port 9223 and Vite on 5174. Method wrappers log and forward the original Tone calls; no mock scheduler or sample is substituted. A passive analyser observes the real graph. Product source is not modified; temporary verification labels are DOM attributes only.
- Screenshots: [open laptop](01-open-laptop.png), [pad feedback](02-tap-pad-feedback.png), Kick [count-in](03-kick-count-in.png) / [recording](03-kick-recording.png) / [ready](03-kick-ready.png), [loop](04-four-on-floor-playback.png), [edit](05-live-step-edit.png), [BPM](06-bpm-90-preserved-pattern.png), first Snare [count-in](07-snare-first-count-in.png) / [recording](07-snare-first-recording.png) / [ready](07-snare-first-ready.png), replacement Snare [count-in](08-snare-rerecord-count-in.png) / [recording](08-snare-rerecord-recording.png) / [ready](08-snare-rerecord-ready.png), [restart](09-stop-restart-playback.png), and [reset](10-stopped-step-one.png).
- [Safari 27 core-flow evidence](safari-27-core-flow-pass.png): the Safari accessibility tree and visible UI showed the completed recording playing with a populated Kick pattern and an advancing playhead.
- [Silent demo](demo-flow-silent.webm): **15.516978 seconds**, **1366 × 768**, **VP8 WebM**, **62 viewport frames**, **250,476 bytes**. Shows **Open → Select Kick → Record → Tap → Play → Edit → BPM**. It is an automated visual demonstration, not an audible or physical-trackpad demo. No unrelated desktop content was captured.
- [Video validation](video-validation.json): valid WebM container, 62 video blocks, and successful independent Chrome decoding. Extracted frames were visually inspected: [open](demo-frame-open.png), [recording](demo-frame-recording.png), [BPM 90](demo-frame-bpm.png).

No heavy dependency or ffmpeg installation was needed. Chrome's built-in Canvas capture stream and MediaRecorder encoded captured browser screenshots. The isolated encoder target was foregrounded to avoid background-tab throttling.

## Automated checks and warnings

- Latest `npm test` run this session: **PASS**, **33 tests**, 0 failed, 0 skipped.
- Latest `npm run build` run this session: **PASS**, Vite 8.3.8, 961 modules. Existing warning: main JavaScript chunk **576.43 kB**, **153.56 kB gzip**, above the 500 kB advisory threshold.
- Tests and the production build were repeated after strengthening the pointer-lifecycle and stale-playhead callback coverage; both passed.
- The headless host emitted macOS display-link diagnostics; screenshots, audio-graph measurement, assertions, and video decoding completed. These were host diagnostics, not app JavaScript exceptions.

## Process cleanup

The owned Vite server on `127.0.0.1:5174` was stopped with Ctrl-C (exit 130). Both isolated Chrome launches were closed with `Browser.close` and exited successfully. The acceptance harness exited 0. An initial cross-origin video-frame extraction was stopped; a same-origin retry successfully decoded the video and saved the inspected frames. Final listener checks found no listeners on **5174** or **9223**. No user browser was terminated.

## Safari follow-up attempts

On November 28, 2026, Safari **27.0** was exercised through a new tab in the user's existing Safari window. JavaScript was confirmed enabled in Safari Settings. Both the Vite development URL and the built production-preview URL reached the app HTML and displayed the `TAP Beat Maker` document title, but the document body remained visually blank and exposed no application controls through the accessibility tree. See [the blank-render screenshot](safari-27-blank-render.png).

Console-level diagnosis could not continue because Apple SafariDriver reported that **Allow remote automation** is disabled. That browser preference was not changed. The temporary diagnostic page and both owned local servers were removed or stopped after the attempt. AC-10 remains unchecked because the Safari core flow did not pass.

After the user enabled Safari's developer features later on November 28, a fresh Safari **27.0** tab loaded the same Vite development URL and rendered the complete app. The earlier blank render was no longer reproducible, so no product-code compatibility fix was justified or applied. Visible and accessibility-state checks established the following Safari flow: initial render; real pointer tap with `Kick tap registered` feedback; audio initialization from `Starting audio and loading drum sounds…` to `Audio ready.`; step edit; Play with playhead movement from step 1 to step 12; Stop resetting to step 1; Record locking controls; one-bar completion with quantized Kick steps; automatic replay; and final Stop reset. See [the passing Safari screenshot](safari-27-core-flow-pass.png). AC-10 is now complete.

## Remaining manual checks

1. Listen on the developer's MacBook to confirm drums/count-in, perceived timing/tempo, and no duplicate or residual sound during Stop/restart.
2. Perform physical MacBook Tap-to-Click over the pad (AC-09).
3. Complete real keyboard/focus and assistive-technology spot checks beyond the native keyboard BPM changes exercised here.

The Chrome and Safari browser flows and silent visual demo are established. Week 1's complete MacBook definition of done remains pending listening and physical Tap-to-Click input.
