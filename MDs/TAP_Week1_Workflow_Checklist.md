# TAP Week 1 Workflow Checklist

## 1. Project Foundation

- [x] Set up the React + Vite project.
- [x] Connect Tone.js and properly licensed Kick, Snare, Hi-hat, and Clap samples.
- [x] Define a shared beat data structure with 4 tracks × 16 Boolean steps.
- [x] Separate the UI, audio engine, input handling, and quantization logic.

## 2. Tap Input and Sound

- [x] Set Kick as the default track and allow users to select any of the 4 tracks.
- [x] Connect the Tap Pad's `pointerdown` input to the shared `handleTap()` flow.
- [x] Activate the AudioContext on the first user input and show an error message if activation fails.
- [x] Play the selected drum sound and show visual feedback immediately on tap.
- [x] Confirm that a single tap does not trigger duplicate playback.

## 3. Sequencer and Playback

- [x] Build a 4-row × 16-column step sequencer with toggleable steps.
- [x] Synchronize all tracks using a single Tone.js-based transport.
- [x] Implement Play, Stop, and one-bar loop playback.
- [x] On Stop, reset the playback position and playhead to the first step.
- [x] Implement a playhead that shows the current step.
- [x] Set the BPM range to 60–180, defaulting to 120, and apply changes during playback.

## 4. Recording and Quantization

- [x] Implement the `Idle → Count-in → Recording → Ready` state flow.
- [x] After a four-beat audio and visual count-in, record exactly one bar.
- [x] Collect tap timestamps using `performance.now()`.
- [x] Quantize taps to the nearest sixteenth-note step and merge duplicate steps.
- [x] When a new recording is complete, replace only the selected track and preserve the others.
- [x] If Stop is pressed during Count-in or Recording, cancel and preserve the existing pattern.
- [x] Prevent step editing during Count-in or Recording.
- [x] Implement a Clear function that clears only the selected track.

## 5. UI Polish

- [x] Display the selected track and Idle, Count-in, Recording, and Playing states as text.
- [x] Distinguish active steps, selection, and recording state using cues beyond color.
- [x] Provide labels, visible focus states, and basic keyboard accessibility for all controls.
- [x] Confirm that the layout supports core controls on a typical laptop screen.

## 6. Verification and Completion

Verification: automated checks passed (33 tests and production build). Chrome and Safari acceptance checks and a silent demo video are complete. Human-heard sound and physical Tap-to-Click remain unverified; see [the verification report](../artifacts/week1-verification/verification-report.md).

- [ ] Confirm sound and visual feedback when the Tap Pad is clicked. (`AC-01`)
- [x] Confirm that step edits are accurately reflected in playback. (`AC-02`, `AC-03`)
- [x] Confirm that changing the BPM changes only the tempo and preserves the pattern. (`AC-04`)
- [x] Verify the Count-in → one-bar recording → quantization → playback flow. (`AC-05`, `AC-06`)
- [x] Confirm that re-recording changes only the selected track. (`AC-07`)
- [ ] Confirm that Stop and restart begin at the first step without duplicate sounds. (`AC-08`)
- [ ] Verify MacBook Tap to Click input. (`AC-09`)
- [x] If possible, verify audio activation and the core flow in Chrome and Safari. (`AC-10`)
- [x] Record the full demo flow: `Open → Select → Record → Tap → Play → Edit → BPM`.

## Out of Scope This Week

- Do not implement AI generation, save/load, Web Serial, ESP32, physical dials, haptics, or audio export.
