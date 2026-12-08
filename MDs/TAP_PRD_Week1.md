# TAP — Tangible AI Beat Maker
## Product Requirements Document (PRD)

**Version:** 0.1  
**Date:** November 17, 2026  
**Primary delivery:** Week 1 — Web software prototype  
**Future phases:** Week 2 hardware, Week 3 AI, Week 4 testing and demo  
**Status:** Draft for implementation

---

## 1. Product Overview

**TAP** is a tangible beat-making experience that helps people create music through simple rhythmic tapping rather than traditional music-production workflows. Its final form combines a touch surface, physical dial, haptic feedback, web-based step sequencer, and AI-generated rhythm variations.

**Week 1 product:** Build a browser-based prototype using the MacBook trackpad as an initial tapping input. A user can tap to record a rhythm, view it as an editable 16-step pattern, and play it back at a chosen tempo. Hardware and AI are intentionally deferred.

**Problem:** Traditional beat-making tools can be intimidating for beginners. TAP should make the first successful beat achievable through a familiar physical action: tapping.

**Design principle:** **Tap first, understand the rhythm visually, then refine it.**

### Intended users
- Curious beginners with little or no music-production experience.
- Designers, makers, and casual musicians who want a playful way to prototype rhythms.

### Week 1 success statement
A first-time user can create and replay a recognizable one-bar beat through tapping, without needing to understand a digital audio workstation (DAW).

---

## 2. Scope and Priorities

| Priority | In scope — Week 1 | Out of scope — Week 1 |
|---|---|---|
| P0 | Virtual tap pad driven by mouse or trackpad click / Tap to Click | Raw finger-contact tracking on the trackpad |
| P0 | Four-track, 16-step visual sequencer | AI beat generation and genre selection |
| P0 | Drum playback, Play / Stop, looping, BPM | ESP32, capacitive sensing, rotary encoder |
| P0 | One-bar recording, count-in, quantization | Programmatic trackpad haptics |
| P1 | Clear/replace recording, visible playhead and recording state | User accounts, cloud saving, audio export |
| P1 | Basic responsive layout and keyboard fallback | Velocity/pressure-sensitive recording |

**Important input constraint:** In a standard browser, tapping the MacBook trackpad is recognized as a pointer/click action when macOS Tap to Click is enabled or the user physically clicks. The pointer must be over the virtual pad. Passive finger contact anywhere on the trackpad is **not** a supported Week 1 input, and native trackpad vibration is not controllable through this React app.

---

## 3. Core User Journey

1. **Open TAP.** The user sees a large Tap Pad, four drum tracks, tempo control, and playback controls.
2. **Select a track.** The Kick track is selected by default; the user can select Snare, Hi-hat, or Clap.
3. **Record.** The user clicks **Record**. TAP gives a four-beat audible and visual count-in.
4. **Tap.** During the following four beats (one bar of 4/4), the user taps the trackpad while the cursor is over the Tap Pad. Each tap is heard immediately.
5. **Quantize.** TAP maps the recorded timestamps onto the nearest of 16 steps for the selected track and displays the notes in the grid.
6. **Play and edit.** The user presses **Play**, listens to a looping beat, toggles steps in any track, and changes BPM.
7. **Try again.** The user can re-record the selected track or clear it without changing other tracks.

**Happy-path demo:** Open → Select Kick → Record → Count in → Tap → See notes → Play → Edit → Change BPM.

---

## 4. Functional Requirements

| ID | Requirement | Expected behavior | Priority |
|---|---|---|---|
| FR-01 | Virtual Tap Pad | Pointer down on a visible pad triggers the selected drum sound and, during recording, captures a timestamp; a pressed state gives visual feedback. | P0 |
| FR-02 | Track selection | User selects Kick, Snare, Hi-hat, or Clap. Default is Kick. | P0 |
| FR-03 | Step sequencer | Display four rows × 16 steps. Each step toggles on/off when clicked; the grid immediately updates. | P0 |
| FR-04 | Drum playback | Four distinct sample-based drum sounds are available. Active notes play at their scheduled musical steps. | P0 |
| FR-05 | Transport | Play starts a repeating one-bar pattern; Stop halts playback and resets the visible playhead. | P0 |
| FR-06 | Tempo | Set BPM from 60 to 180, default 120. Loop timing updates while playing without losing the beat pattern. | P0 |
| FR-07 | Recording | Record initiates a four-beat count-in, then captures one full bar of taps on the selected track. | P0 |
| FR-08 | Quantization | Snap taps to the nearest sixteenth-note step and insert notes into the selected track. Multiple taps on one step create one active note. | P0 |
| FR-09 | Feedback | Show selected instrument, recording phase, and a highlighted step/playhead during playback. | P1 |
| FR-10 | Re-record and clear | New recording replaces only the selected track. Clear Selected Track removes that track's notes. | P1 |
| FR-11 | Safe audio activation | Start/resume audio context only after user interaction; show a readable warning if sound cannot start. | P1 |
| FR-12 | Keyboard fallback | Space toggles Play/Stop when not typing in a control; R starts recording. | P2 |

### Recording state machine
**Idle → Count-in (4 beats) → Recording (4 beats) → Ready.**

- If a user presses Stop during count-in or recording, cancel and retain the last completed pattern.
- Recordings are limited to one bar for Week 1; no overdubbing is required.
- Re-recording replaces the selected instrument's pattern once the new take completes.
- Editing is available in Idle/Ready; disable step editing during the count-in and active recording to avoid contradictory actions.

### Sequencer and timing rules
- Time signature: **4/4**; grid resolution: **16 steps per bar (sixteenth notes)**.
- Default tempo: **120 BPM**. Supported range: **60–180 BPM**.
- Step duration: `stepDurationMs = (60_000 / bpm) / 4`.
- Quantized index: `round((tapTimeMs - barStartMs) / stepDurationMs) % 16`, bounded to taps captured during the one-bar window.
- Drum samples should be played with an audio-clock-based scheduler, not regular `setInterval` timing.
- Use a single playback transport for all tracks to keep them synchronized.
- Do not quantize the immediate preview sound; quantize **stored note positions** after recording.

---

## 5. Interface Specification

### Primary screen

**A. Header / transport:** Product name, Play, Stop, Record, selected BPM, current mode (Idle / Count-in / Recording / Playing).

**B. Tap Pad:** Prominent central touch target; clear message such as “Click or tap your trackpad here.” Visual flash on each accepted tap; selected instrument label.

**C. Step Sequencer:** Four labeled rows (Kick, Snare, Hi-hat, Clap), sixteen clickable cells per row, beat grouping every four steps, and a moving playhead during playback.

**D. Secondary controls:** Select instrument, adjust BPM, Clear Selected Track, and optional small usage guidance.

### Core UI states
- **Idle:** Record and Play enabled; no active playhead.
- **Count-in:** Visual countdown (4, 3, 2, 1), audible metronome; Record shows armed state.
- **Recording:** Prominent recording indicator and beat progress; Tap Pad remains active.
- **Playing:** Active playhead moves across sixteen cells; Play switches to Pause/Stop behavior according to final design (for Week 1, use Play and Stop only).
- **Empty track:** Grid remains visible; no sound from that track until notes are added.

### Accessibility and feedback
- All controls need visible labels and keyboard focus indicators.
- Do not rely solely on color to indicate recording, selected track, or active notes.
- Display a short hint if the user clicks outside the Tap Pad during recording.
- Avoid making users depend on sound alone: every accepted tap produces a visible flash.

---

## 6. Data Model and Technical Architecture

### Beat pattern schema

```json
{
  "id": "local-draft",
  "name": "Untitled Beat",
  "bpm": 120,
  "timeSignature": [4, 4],
  "stepsPerBar": 16,
  "tracks": {
    "kick":  [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false],
    "snare": [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false],
    "hihat": [true, false, true, false, true, false, true, false, true, false, true, false, true, false, true, false],
    "clap":  [false, false, false, false, false, false, false, false, false, false, false, false, false, false, false, false]
  }
}
```

All tracks must always contain **exactly 16 Boolean values**. Treat this schema as the shared contract for Web, ESP32 events, and future AI output.

### Suggested stack
- **Frontend:** React + Vite; React state for editing the pattern and UI states.
- **Audio engine:** Tone.js for samples, timing, and synchronized transport.
- **Input adapter (Week 1):** Browser `pointerdown` event on the Tap Pad.
- **Input adapter (Week 2):** Web Serial messages from ESP32 mapped to the same `handleTap()` function.
- **Persistence (Week 3):** Start with browser localStorage; do not build a backend in Week 1.
- **AI (Week 3):** API returns a validated pattern matching the same 16-step track schema; generation does not replace the playback engine.

### Suggested code organization

```text
src/
  components/
    TapPad.jsx
    StepSequencer.jsx
    TransportControls.jsx
    TempoControl.jsx
    TrackSelector.jsx
  audio/
    audioEngine.js
  input/
    trackpadAdapter.js
    hardwareAdapter.js       # Week 2
  utils/
    quantizeRhythm.js
    validatePattern.js
  App.jsx
public/
  sounds/
    kick.wav
    snare.wav
    hihat.wav
    clap.wav
```

The UI should call simple commands such as `handleTap(instrument, timestamp)`, `setBpm(value)`, `toggleStep(track, index)`, and `startRecording()`. Keep audio scheduling logic outside of components.

---

## 7. Acceptance Criteria and Test Cases

| Test | Scenario | Pass condition |
|---|---|---|
| AC-01 | Open app and click virtual pad | Selected drum sound plays and the pad visually responds. |
| AC-02 | Toggle a sequencer step | The cell turns on/off and the corresponding sound appears/disappears in playback. |
| AC-03 | Create four-on-the-floor kick pattern | Kick plays on steps 1, 5, 9, and 13, once per beat. |
| AC-04 | Change tempo from 120 to 90 BPM | Playback becomes slower but note positions do not change. |
| AC-05 | Press Record | Four-beat count-in is followed by one-bar capture. |
| AC-06 | Tap near the four beat positions | Recorded taps populate steps near 1, 5, 9, 13 and can be replayed. |
| AC-07 | Re-record Snare | Only Snare changes; Kick, Hi-hat, Clap remain intact. |
| AC-08 | Stop and restart | Playback stops cleanly and restarts from step 1 without duplicate notes. |
| AC-09 | Use MacBook trackpad with Tap to Click | Taps register when the cursor is over Tap Pad, with no extra hardware. |
| AC-10 | Open on Safari and Chrome desktop | Main flow works after the first explicit user interaction enabling audio. |

**Definition of Done for Week 1:** AC-01 through AC-09 pass on the developer's MacBook; AC-10 is checked if both browsers are available. A short screen recording demonstrates the complete user journey.

---

## 8. Week-by-Week Delivery Plan

| Phase | Build | Milestone |
|---|---|---|
| Week 1 — Software MVP | React, Tone.js, virtual Tap Pad, recording, quantization, sequencer, BPM | Record → visualize → edit → replay works entirely in browser. |
| Week 2 — Hardware | ESP32, capacitive touch, rotary encoder, haptic actuator, enclosure breadboard prototype, Web Serial | Physical taps and dial update the existing beat engine. |
| Week 3 — AI + saving | AI-generated structured rhythm variations, beat validation, save/load, variation comparison | A recorded pattern can be transformed and saved. |
| Week 4 — Demo polish | 3D-printed enclosure, usability testing, visual polish, bug fixing | An integrated tangible beat-making demo. |

### Week 1 implementation sequence
1. **Session 1:** Vite setup, sample sounds, audio unlock, clickable Tap Pad.
2. **Session 2:** Four-track 16-step grid; toggle-on/off data updates.
3. **Session 3:** Transport, looping, visible playhead, BPM control.
4. **Session 4:** Four-beat count-in, one-bar timestamp capture, quantization.
5. **Session 5:** Connect the full flow; cross-browser check, timing check, demo recording.

**If time is limited:** Prioritize playback, editable grid, and trackpad tap recording. Defer keyboard shortcuts and visual polish.

---

## 9. Risks, Assumptions, and Open Questions

| Item | Response |
|---|---|
| Trackpad input ambiguity | Week 1 means pointer/click events, not raw multitouch sensing. Test macOS Tap to Click early. |
| Browser audio restrictions | Initialize/resume audio only from a user gesture; provide an obvious first interaction. |
| Timing accuracy | Use Tone.js transport for playback; capture timestamps via a monotonic clock and measure against the recording-bar start. |
| User's unsteady tapping | Quantize recorded note positions to the nearest step; keep an audible metronome and visible count-in. |
| Hardware communication | Preserve an input-adapter boundary so ESP32 events can reuse the existing recording logic. |
| AI reliability | Require strict JSON/schema validation and fall back to the original pattern when AI output is invalid. |
| Audio sample licensing | Use properly licensed or self-recorded drum samples before publicly distributing the prototype. |

### Decisions to validate through testing
- Whether a **one-bar, single-track** recording flow feels natural to beginners.
- Whether quantization should be always-on or optionally disabled in a later version.
- Whether a visual metronome helps users more than an audible count-in alone.
- Whether the MacBook trackpad provides a meaningful enough tangible interaction before introducing custom hardware.

---

## 10. Success Measures

**Week 1 prototype evaluation (small formative test, not statistical proof):**
- Task completion: Can a beginner record, play, and edit a one-bar beat without help?
- Time to first playable beat: How long from opening TAP to successful playback?
- Input recognition: Are intentional trackpad taps captured as expected?
- Mental model: Do users understand how the Tap Pad relates to the sequencer grid?
- Observed friction: Where do users hesitate during count-in, recording, and playback?

**Primary outcome:** A reliable, demonstrable loop from physical-feeling input to editable musical output. AI quality and hardware fidelity are later-phase outcomes.
