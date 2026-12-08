# TAP — A Tangible AI Beat Maker
## Product Requirements Document (PRD)

**Version:** 1.0 (project-wide draft)  
**Date:** November 17, 2026  
**Project duration:** 4 weeks  
**Platforms:** Desktop web app + custom physical controller  
**Document scope:** Complete product vision, MVP requirements, technical integration, implementation phases, and demo acceptance criteria  
**Status:** Ready for iterative prototyping; hardware and AI implementation details to be validated

---

## 1. Product Summary

**TAP** is a tangible, AI-assisted beat-making experience that lets people create music by tapping a physical surface, adjusting a dial, and exploring AI-generated rhythm variations. A companion web app visualizes the music as a 16-step sequencer, where users can play, edit, save, and revisit beats.

The core interaction is **physical first, digital second**: users start with an intuitive rhythmic gesture rather than a traditional music-production interface. AI then extends their original idea instead of replacing it.

### One-sentence value proposition

**Turn a few taps into an editable, multi-layered drum beat through tactile interaction and AI assistance.**

### Problem

Many beginner music-making tools assume familiarity with drum machines, timelines, tracks, and production software. This learning curve can interrupt creative experimentation. TAP lowers the entry barrier by letting users start with a familiar action: tapping out a rhythm.

### Product principles

1. **Tap before configuring.** The user can make a sound immediately.
2. **Maintain authorship.** The user's input remains identifiable in generated variations.
3. **Make the invisible visible.** Physical actions have clear visual and audible feedback.
4. **Keep control tangible.** A physical pad and dial should meaningfully control the experience.
5. **Support playful iteration.** Experimenting, listening, undoing, and refining should be low-friction.

---

## 2. Goals, Non-Goals, and Success Metrics

### Goals

- Let a first-time user record a rhythm and hear a loop without music-production experience.
- Translate tap timings into an understandable, editable 16-step pattern.
- Integrate a capacitive touch surface, rotary dial, and haptic actuator with the web app.
- Use an LLM to create musically plausible **structured rhythm variations** from a user's beat.
- Support an end-to-end flow: **Tap → Record → Edit → Generate → Compare/Accept → Save → Replay**.
- Deliver a reliable, demonstrable prototype within four weeks.

### Non-goals for the four-week MVP

- Full digital audio workstation (DAW) functions, mastering, or multi-song arrangement.
- Music generation from text prompts or generation of arbitrary audio waveforms.
- User authentication, cloud collaboration, accounts, or social sharing.
- Production-quality low-latency wireless hardware communication.
- Full MIDI controller compatibility, advanced mixing, or precise velocity-sensitive touch.
- Mobile-first experience or Safari hardware support.

### Prototype success metrics (targets, not measured results)

| Measure | Target | How to assess |
|---|---|---|
| First-beat completion | 4/5 test participants create and replay a loop without step-by-step instruction | Observe user tests |
| Task completion | 4/5 complete Tap → AI variation → Save | Task-based test |
| Comprehension | 4/5 can explain what the dial currently controls | Ask after task |
| Hardware responsiveness | Tap and dial inputs visibly register in normal operation | Live demonstration and event logging |
| Beat integrity | Saved patterns load with matching steps, BPM, and title | Automated/manual regression |
| Demo resilience | Core beat creation and playback still work if AI request fails | Failure-mode test |

---

## 3. Target Audience and Context

**Primary:** Curious beginners who enjoy music but have never used music-production software.  
**Secondary:** Casual musicians, designers, and makers who want to sketch rhythmic ideas through physical interactions.

**Primary setting:** Desktop/laptop in a classroom, studio, or demo environment, with the TAP device connected by USB.

### Primary user needs

- “I want to make something that sounds good without learning professional software.”
- “I want to feel the beat through a physical interaction.”
- “I want AI to build on my idea, but I still want control over the result.”
- “I want to go back to a beat I liked.”

---

## 4. Product Scope and Priorities

**P0 = required for final integrated demo. P1 = valuable if P0 is stable. Stretch = optional.**

| Feature | Priority | Phase |
|---|---|---|
| Web tap pad and sample playback | P0 | Week 1 |
| 4-track, 16-step drum sequencer | P0 | Week 1 |
| Record, count-in, tap timestamp capture, quantization | P0 | Week 1 |
| Playback, looping, BPM control | P0 | Week 1 |
| Physical touch-pad input over USB serial | P0 | Week 2 |
| Rotary dial controls BPM and AI complexity | P0 | Week 2–3 |
| Basic haptic feedback for taps or beats | P0 | Week 2 |
| LLM-generated beat variations in structured JSON | P0 | Week 3 |
| Preview and apply/reject AI variations | P0 | Week 3 |
| Local save, load, and delete of beats | P0 | Week 3 |
| Custom 3D-printed enclosure, integration testing | P0 | Week 4 |
| Clear control states, reconnection/error states | P0 | Weeks 2–4 |
| Undo / revert to original pattern | P1 | Week 3–4 |
| Complexity levels with clear labels | P1 | Week 3 |
| Genre-based variations (hip-hop, house, lo-fi) | Stretch | If time |
| Audio export (WAV) | Stretch | If time |
| Expressive touch / velocity detection | Stretch | If supported by hardware |

**Priority rule:** If time is constrained, reduce visual polish and stretch features before cutting the primary Tap → AI → Save experience.

---

## 5. End-to-End User Experience

### Main user flow

1. **Connect:** Open the TAP web app. Connect the physical controller over USB and select its serial port if prompted. The interface confirms connection status.
2. **Make a sound:** Tap the physical surface. Hear the selected drum sound and feel short haptic feedback.
3. **Record:** Select a drum track and press Record in the app. Hear/see a four-beat count-in, then tap for one bar.
4. **Inspect:** Taps appear in the corresponding 16-step sequence. The user can toggle individual steps or record again.
5. **Play:** Press Play to loop the sequence. Rotate the physical dial to change BPM while hearing the result.
6. **Generate:** Switch the dial to AI Complexity mode and choose a level. Press Generate Variation in the app.
7. **Preview:** Listen to the proposed multi-layer rhythm without losing the original.
8. **Accept or retry:** Apply the variation, discard it, or generate another. Manual editing remains available.
9. **Save:** Name and save the beat locally. Reopen it from the library and play again.

### Alternative flows

- **No physical controller:** The web-based tap pad, on-screen BPM/complexity controls, and sequencer still work.
- **AI request fails:** Show an understandable error; keep the user's current beat untouched and allow retry.
- **Controller disconnects:** Preserve playback and the current beat; switch gracefully to on-screen inputs and offer reconnect.
- **User rejects a variation:** Keep the exact original pattern and BPM; do not overwrite it.
- **Storage unavailable:** Notify the user that saving failed; do not claim it was saved.

---

## 6. Functional Requirements

### 6.1 Sound, Recording, and Sequencer

| ID | Requirement | Priority | Acceptance condition |
|---|---|---|---|
| FR-01 | Four instruments: Kick, Snare, Hi-hat, Clap | P0 | Each has a distinct audible sound |
| FR-02 | Virtual on-screen tap pad | P0 | Pointer press triggers selected instrument and visual feedback |
| FR-03 | Track selection | P0 | Selecting a track changes which instrument receives tap input |
| FR-04 | 16-step / 4-track sequencer | P0 | Steps toggle on/off and the UI accurately reflects the beat data |
| FR-05 | Looping transport | P0 | Play/Stop reliably controls a repeating one-bar sequence |
| FR-06 | BPM adjustment | P0 | Tempo adjustable from 60–180 BPM, default 120, and playback follows it |
| FR-07 | Count-in and recording | P0 | Record gives four beats of count-in, then records exactly one 4/4 bar |
| FR-08 | Tap quantization | P0 | Captured timings map to nearest of 16 positions; duplicates collapse per track |
| FR-09 | Record replacement | P0 | Re-recording replaces selected track only, preserving other tracks |
| FR-10 | Visual playback feedback | P0 | Current step/playhead and recording state are clearly indicated |
| FR-11 | Manual editing during playback | P1 | Toggled steps apply on subsequent scheduled hits without resetting audio |
| FR-12 | Revert/clear action | P1 | Users can clear a selected track or restore the previous pattern |

**Recording rules:**

- One bar = 4 beats in 4/4; 16 slots = sixteenth notes.
- Capture tap timestamps with a monotonic high-resolution clock; normalize relative to the recording start.
- Quantize to `step = round(elapsedMs / (60000 / BPM / 4))`, then bound to `0…15` (decide explicit end-boundary behavior in testing).
- For the initial prototype, one recorded tap activates one step; preserve `false` for all untouched steps.
- User can still edit the pattern manually after recording.
- Avoid double-triggering a tap through overlapping pointer/click handlers.
- Use a dedicated audio scheduler (Tone.js), not UI rendering or `setInterval`, to time drum playback.

### 6.2 Physical Controller

| ID | Requirement | Priority | Acceptance condition |
|---|---|---|---|
| FR-13 | Touch-surface tap input | P0 | A tap on the sensor triggers the selected drum in the web app and records when armed |
| FR-14 | Dial rotation | P0 | Turning clockwise/counterclockwise increases/decreases the active parameter |
| FR-15 | Dial mode switching | P0 | Pressing the encoder button toggles **Tempo** ↔ **AI Complexity**; mode is shown in UI |
| FR-16 | Haptic acknowledgement | P0 | A short tactile pulse acknowledges physical tap input or intentional beat cues |
| FR-17 | Device connection status | P0 | User sees Connected / Disconnected / Connecting status |
| FR-18 | Reconnect behavior | P0 | After reconnect, hardware events resume without clearing the current pattern |
| FR-19 | Input debouncing | P0 | One physical tap or dial detent does not accidentally create repeated events |

**Physical-control concept (implementation decision to validate):**

- **Touch surface:** A single capacitive tap zone. Future versions may have multiple zones or pressure sensitivity.
- **Rotary encoder:** Rotate to edit the selected parameter. Press to toggle between Tempo and AI Complexity. If the chosen encoder lacks an integrated push switch, use a small secondary button or an on-screen mode toggle.
- **Tempo increments:** 1 BPM per detent initially, with optional faster adjustment later.
- **AI complexity levels:** `0 = Original`, `1 = Subtle`, `2 = Balanced`, `3 = Complex`. Level 0 can be treated as no added variation.
- **Haptics:** A brief pulse on registered taps. Beat-following pulses are optional in MVP if communication jitter makes them misleading or distracting.

### 6.3 AI Beat Generation

| ID | Requirement | Priority | Acceptance condition |
|---|---|---|---|
| FR-20 | Generate structured beat variation | P0 | Model returns a valid 4-track, 16-step drum pattern in a defined JSON schema |
| FR-21 | Condition on user input | P0 | Prompt includes current rhythm, BPM, and requested complexity |
| FR-22 | Preserve recognizable core input | P0 | Variation retains the user's source track or clearly derives from its rhythmic positions |
| FR-23 | Add supporting drum layers | P0 | AI may add complementary kick/snare/hat/clap events while respecting 16-step limits |
| FR-24 | Preview before applying | P0 | Candidate can be heard without replacing the current saved/working pattern |
| FR-25 | Apply / Discard / Regenerate | P0 | Apply updates working pattern; Discard leaves it untouched; Regenerate requests another candidate |
| FR-26 | Validate and recover | P0 | Invalid output is rejected, retried or handled safely; no app crash or data loss |
| FR-27 | Explain result briefly | P1 | Optional short description of changes (e.g., “added hi-hat syncopation”) |

**AI design constraints:**

- The LLM generates **rhythm data**, not audio files or copyrighted musical samples.
- The existing Tone.js drum engine synthesizes/plays the returned pattern with licensed or locally packaged sounds.
- AI should respect the user-owned rhythmic seed: do not silently replace their input with an unrelated beat.
- Never assume an LLM response is well formed. Validate schema, range, type, and track IDs before use.
- Keep API credentials on a server-side endpoint, not embedded in client JavaScript.
- The current beat is the source of truth until the user explicitly applies a preview.

### 6.4 Editing, Saving, and Library

| ID | Requirement | Priority | Acceptance condition |
|---|---|---|---|
| FR-28 | Beat editing | P0 | Users can toggle notes in any track after recording or AI generation |
| FR-29 | Save to local library | P0 | Saves title, BPM, tracks, complexity, and timestamps to local browser storage |
| FR-30 | Load a saved beat | P0 | Loading restores exact step states and BPM and allows playback/editing |
| FR-31 | Delete saved beat | P0 | User can remove a saved entry after confirmation or a clear deliberate action |
| FR-32 | Basic responsive interface | P1 | Desktop layout remains usable at common laptop widths |
| FR-33 | Audio export | Stretch | User can download a rendered beat loop as a WAV file |
| FR-34 | Genre controls | Stretch | User may choose a style and receive a distinguishable candidate variation |

**Persistence decision:** Use `localStorage` for the MVP. No account, database, or cloud sync is needed. Handle storage failures and document that clearing browser data removes saved beats. Consider IndexedDB only if pattern metadata grows or recorded audio files are added later.

---

## 7. Interaction and UI Specification

### Primary screens / panels (single-page desktop app)

| Section | UI elements | Expected behavior |
|---|---|---|
| Header / status | TAP identity, connected status, active control mode | Makes device state legible |
| Tap area | Large Tap Pad, selected instrument, recording feedback | Main entry point to create rhythm |
| Transport | Record, Play, Stop, count-in, BPM display | Controls rhythm capture and looping |
| Sequencer | 4 labeled rows × 16 clickable steps, moving playhead | Direct visual editing and feedback |
| AI panel | Complexity value, Generate, Preview, Apply, Discard | Supports controlled experimentation |
| Library | Title field, Save, saved beats, Load/Delete | Supports returning to preferred beats |

### Interface states

- **Idle:** Ready to play or record.
- **Counting In:** Audible metronome and visible `4, 3, 2, 1` countdown.
- **Recording:** Clear recording indicator and active one-bar capture window.
- **Playing:** Moving playhead; Play control has active state.
- **Generating:** Disable duplicate requests while showing progress; current beat remains interactive where safe.
- **Previewing:** Candidate shown distinctly from original; applying requires explicit action.
- **Error:** Actionable message such as “Couldn't generate a variation. Your beat is safe. Try again.”
- **Device Disconnected:** Keyboard, trackpad, and on-screen controls remain usable.

### UX / accessibility requirements

- Controls have readable text labels, keyboard focus styles, and visible active states.
- Color is not the only way to identify an active step or recording state.
- Avoid requiring a user to hear audio to understand whether a tap was registered.
- Audio feedback should trigger promptly after input; visual confirmation should not depend on the AI service.
- Haptic feedback is supplementary, not the only confirmation of an action.
- Add a short first-run instruction: **“Tap a rhythm. Edit it. Build on it with AI.”**

---

## 8. Data Models and Contracts

### Canonical beat pattern (illustrative JSON)

```json
{
  "id": "beat_local_001",
  "title": "First Beat",
  "bpm": 120,
  "timeSignature": "4/4",
  "stepsPerBar": 16,
  "complexity": 2,
  "tracks": {
    "kick": [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
    "snare": [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    "hihat": [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
    "clap": [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  },
  "createdAt": "2026-11-17T15:00:00Z",
  "updatedAt": "2026-11-17T15:00:00Z"
}
```

**Rules:** All four tracks are required; each contains exactly 16 binary steps; BPM is integer 60–180; complexity 0–3. Store time and IDs consistently. In application state, booleans may be used instead of `0/1`, but conversion should occur at the API boundary.

### AI request (conceptual)

`POST /api/generate-variation`

```json
{
  "bpm": 120,
  "complexity": 2,
  "sourceTrack": "kick",
  "tracks": {
    "kick": [1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0],
    "snare": [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
    "hihat": [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
    "clap": [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]
  }
}
```

### AI response (conceptual)

```json
{
  "tracks": {
    "kick": [1,0,0,0,1,0,0,0,1,0,0,0,1,0,0,0],
    "snare": [0,0,0,0,1,0,0,0,0,0,0,0,1,0,0,0],
    "hihat": [1,0,1,0,1,0,1,0,1,0,1,0,1,0,1,0],
    "clap": [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]
  },
  "description": "Added a backbeat and steady hi-hats."
}
```

**Note:** These examples define a proposed internal contract, not a confirmed contract of a specific model provider. Validate all output server-side and client-side before preview.

### Hardware-to-browser serial events (proposed newline-delimited JSON)

```json
{"type":"tap","deviceTimeMs":124530}
{"type":"encoder","delta":1}
{"type":"encoderPress"}
{"type":"ready","firmware":"0.1.0"}
```

Browser-to-hardware control (proposed):

```json
{"type":"haptic","pattern":"short"}
{"type":"setMode","mode":"tempo"}
```

**Timing decision:** Device timestamps help diagnose latency. For the first MVP, the app may timestamp receipt with a monotonic browser clock, but audio/recording alignment must be tested because USB and event-loop delays can introduce small timing errors. Do not mix unaligned device and browser clock values.

---

## 9. Technical Architecture

### Proposed stack

| Layer | Technology | Responsibility |
|---|---|---|
| Web interface | React + Vite | Components, interaction state, beat library |
| Audio engine | Tone.js + drum samples | Scheduling, playback, BPM, metronome |
| Client state | React state / hooks | Active beat, recording state, dial mode, candidate preview |
| Storage | Browser localStorage | Persist/load patterns locally |
| Device firmware | ESP32 firmware | Touch sensing, encoder input, haptic actuation |
| Device transport | Web Serial (USB) | Send tap/encoder events, receive haptic commands |
| AI backend | Server-side API endpoint | Secure LLM request, parsing, validation, error handling |
| AI service | LLM API | Produce constrained rhythm variations |
| Enclosure | 3D-printed housing | Holds touch pad, encoder, haptic actuator, controller |

### Component organization

```text
tap/
├── src/
│   ├── components/
│   │   ├── TapPad.jsx
│   │   ├── StepSequencer.jsx
│   │   ├── TransportControls.jsx
│   │   ├── DialModeControl.jsx
│   │   ├── AIControls.jsx
│   │   ├── DeviceStatus.jsx
│   │   └── BeatLibrary.jsx
│   ├── audio/
│   │   └── audioEngine.js
│   ├── hardware/
│   │   ├── serialConnection.js
│   │   └── hardwareEvents.js
│   ├── services/
│   │   ├── beatStorage.js
│   │   └── generateVariation.js
│   ├── utils/
│   │   ├── quantizeRhythm.js
│   │   └── validateBeat.js
│   ├── App.jsx
│   └── main.jsx
├── public/sounds/
│   ├── kick.wav
│   ├── snare.wav
│   ├── hihat.wav
│   └── clap.wav
├── api/
│   └── generate-variation.js
└── firmware/
    └── esp32-controller/
```

### Major architecture decisions

1. **Single beat representation:** All inputs (trackpad, hardware, sequencer, AI) modify or produce the same canonical beat object.
2. **Shared input events:** Browser pad and physical controller both invoke a common `handleTap()` path. This avoids separate recording logic.
3. **Decoupled audio engine:** The audio clock and sample playback live outside React rendering.
4. **Explicit candidate state:** `currentBeat` and `aiCandidate` are different objects; only Apply mutates `currentBeat`.
5. **Local-first reliability:** Recording, playback, manual editing, and saved beats do not depend on an AI request.
6. **API boundary:** The LLM API key is stored only on the server; validate inputs, constrain output size, and protect against excessive requests.

### Platform constraints

- **MacBook trackpad (Week 1 fallback):** Standard web pointer events receive click/Tap-to-Click input when the cursor is over the virtual pad; they cannot read arbitrary passive finger contacts across the physical trackpad or control Apple's trackpad haptics.
- **Web Serial:** Requires a supported browser and secure context (`localhost` or HTTPS), explicit user permission, and a compatible USB serial interface. Plan the hardware demo in Chrome/Edge on a supported desktop OS; do not depend on Safari supporting Web Serial.
- **Audio:** Browsers require a user gesture to start/resume audio. Initialize the audio context on the user's first interaction, and provide visual cues when sound is blocked.
- **Haptics:** Hardware pulse timing, intensity, and electrical drive method depend on the actuator/driver selected. Use a properly rated driver rather than connecting a motor or LRA directly to a GPIO pin.

---

## 10. Hardware Plan

### Initial bill of materials (to confirm availability and electrical compatibility)

| Part | Purpose | Notes |
|---|---|---|
| ESP32 board | Sensor processing + USB serial communication | Confirm board USB/serial behavior before building enclosure |
| Capacitive touch sensor/module | Detect surface taps | Choose a sensor with stable triggering through enclosure material |
| Rotary encoder with push switch | BPM adjustment and mode switching | Detents + push to toggle mode; debounce in firmware |
| Haptic actuator | Physical feedback | ERM vibration motor or LRA, paired with proper driver |
| Actuator driver/transistor + power protection | Control haptic current safely | Match selected actuator requirements |
| USB cable | Power and serial link | Avoid reliance on wireless connection for MVP |
| 3D-printed enclosure | Physical form | Accessible pad, dial, stable base, cable routing |

### Firmware behavior

- Detect touch input and emit one `tap` event per intentional tap (with debounce).
- Detect encoder steps and send signed `delta` values.
- Detect encoder push and send a mode-switch event.
- Receive a short-haptic command and drive the actuator through the driver.
- Reconnect safely and announce readiness to the browser.
- Log input events for debugging during development; avoid serial logging that corrupts protocol messages.

### Hardware acceptance test

- 20 intentional taps are registered without obvious multi-fire.
- Dial changes BPM and complexity in the appropriate mode.
- Mode changes appear immediately in the UI.
- Haptic pulse is perceivable but not disruptive.
- Disconnecting the cable does not delete the beat or crash the app.

---

## 11. Four-Week Delivery Plan

### Week 1 — Web-Based Software Prototype

**Objective:** Create a functional drum sequencer and recording experience before hardware or AI.

- Initialize React/Vite and Tone.js.
- Load four drum sounds, implement the audio scheduler, Play/Stop, and BPM.
- Create a four-track 16-step editable sequencer.
- Build a virtual tap pad usable with the MacBook trackpad (click or Tap to Click).
- Implement count-in, one-bar recording, timestamp capture, and quantization.
- Validate that taps appear as steps and the edited pattern plays correctly.

**Milestone:** **Trackpad Tap → Record → Quantize → Edit → Loop Playback.**

### Week 2 — Physical Controller + Haptics

**Objective:** Replace virtual tapping with the tangible controller while preserving the web app as fallback.

- Wire ESP32, capacitive sensor, encoder, and haptic driver/actuator.
- Implement firmware event handling and debouncing.
- Integrate Web Serial connect/disconnect and event parser.
- Map physical tap events into the existing recording path.
- Map dial rotation to BPM; encoder press toggles dial mode.
- Implement short haptic acknowledgement and test round-trip responsiveness.

**Milestone:** **Physical Tap → Web Beat; Physical Dial → BPM / Mode; Tap → Haptic Response.**

### Week 3 — AI Variations + Saved Beats

**Objective:** Add the creative augmentation and persistence layers.

- Define and validate the strict beat JSON schema.
- Implement secure server-side LLM API route.
- Generate layered candidate rhythms conditioned on seed pattern and complexity.
- Add candidate preview, Apply, Discard, and Regenerate interactions.
- Add local Save / Load / Delete library.
- Test failure states: invalid AI response, API timeout, disconnected hardware.

**Milestone:** **Tap → Generate AI Variation → Preview → Apply → Save → Reload.**

### Week 4 — Enclosure + Testing + Demo

**Objective:** Produce a cohesive, usable integrated prototype and demonstrate the entire flow reliably.

- Finalize physical layout and print/fabricate enclosure.
- Assemble and secure sensor, dial, haptic actuator, ESP32, and cable.
- Refine interaction cues, visual hierarchy, and device state feedback.
- Run short task-based usability tests with new users.
- Fix timing, reconnection, and state synchronization issues.
- Prepare a scripted live demo and offline/fallback demo state.

**Milestone:** **Fully integrated tangible AI beat maker with reliable end-to-end demonstration.**

### Dependencies and critical path

1. Week 1 canonical beat representation and audio engine are prerequisites for hardware and AI.
2. Week 2 input-event contract must work before physical recording can be demonstrated.
3. Week 3 must keep AI generated output compatible with the existing 16-step data schema.
4. Week 4 should not depend on new untested hardware features or stretch features.

---

## 12. Testing and Definition of Done

### End-to-end acceptance scenarios

| Scenario | Expected outcome |
|---|---|
| A. First-time user taps physical pad | Audible drum and clear visual/tactile response |
| B. User records one 4/4 bar | Quantized notes appear on the selected instrument row |
| C. User edits and plays beat | Loop follows grid and BPM accurately |
| D. User rotates dial in Tempo mode | BPM display and playback speed update |
| E. User switches dial to Complexity mode | UI identifies mode and complexity setting updates |
| F. User requests AI variation | Valid new candidate appears without overwriting original |
| G. User previews then discards variation | Original beat remains unchanged |
| H. User applies and saves variation | Beat reopens with identical tracks and BPM |
| I. Hardware disconnects mid-session | App retains beat and can use on-screen input |
| J. AI request fails | No crash/data loss; user sees retry option |

### Minimum usability study

- **Participants:** 3–5 users, preferably mixed musical experience.
- **Tasks:** (1) Create a rhythm, (2) change tempo, (3) generate and accept a variation, (4) save and reopen.
- **Observe:** Misunderstood controls, accidental taps, uncertainty about recording state, AI trust/authorship, dial mode confusion, and overall enjoyment.
- **Record:** Task success, visible hesitations, qualitative feedback, and any repeated software/hardware errors.

### Final definition of done

The prototype is complete when a new user can create a beat through the physical TAP device, hear and edit the loop in the web app, adjust tempo using the dial, generate and preview an AI variation, and save/replay the result. The system must offer functioning web-only fallback if the physical controller is unavailable.

---

## 13. Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Web Serial unsupported in chosen browser | Hardware connection unavailable | Use Chrome/Edge on supported desktop; web input fallback |
| Touch sensor noise / multi-trigger | Inaccurate recorded rhythm | Tune sensitivity; debounce; log events; test enclosure material |
| Audio timing drift or mismatched clocks | Beat feels off | Tone.js scheduler; monotonic timestamps; measure input latency |
| Haptic actuator too weak/strong or hard to drive | Poor or unsafe feedback | Validate component driver and power before final enclosure |
| LLM returns malformed or musically weak patterns | Broken/unsatisfying generation | Strict schema validation, retries, safe fallback, constrained prompt |
| AI service slow/unavailable | Demo interruption | Preserve original pattern, display loading/errors; keep a known-good example |
| User loses original rhythm when trying AI | Loss of trust | Candidate state separate from current beat; Apply required |
| Physical enclosure produced too late | Integration delay | Breadboard proof first; print enclosure only after confirming dimensions |
| Scope creep from genre/export/velocity | Essential features unfinished | Stretch goals only after end-to-end MVP passes |

---

## 14. Open Decisions to Validate

These decisions are intentionally not treated as resolved requirements until tested:

1. **Touch-surface sensing:** Which capacitive module works reliably through the selected enclosure material and with rhythmic tapping?
2. **Haptic actuator:** ERM or LRA? Is immediate tap acknowledgement sufficient, or can beat-following haptics stay synchronized?
3. **Encoder UI:** Is push-to-switch intuitive enough, or should Tempo and Complexity have a separate physical control?
4. **AI rhythm quality:** Which prompt constraints generate useful patterns at each complexity level while retaining source authorship?
5. **Preview interaction:** Side-by-side pattern comparison or a single candidate overlay? Choose whichever tests faster and causes less confusion.
6. **First-run onboarding:** Do beginners need a short tutorial about count-in and mode switching?
7. **Audio assets:** Confirm sound samples are licensed for inclusion in the final demo/repository.

---

## 15. Final Demo Script

1. Launch TAP in a supported desktop browser and connect the device.
2. Tap the physical surface and demonstrate audible + haptic feedback.
3. Press Record, complete count-in, and tap a one-bar rhythm.
4. Play the new loop; manually toggle one or two steps.
5. Rotate the dial to change tempo; press to switch to Complexity.
6. Adjust complexity and generate an AI variation.
7. Preview the result, apply it, and show preserved authorship.
8. Save the beat under a title, reload it, and replay it.

**Demo takeaway:** TAP turns an accessible physical gesture into a rich, editable, AI-assisted musical idea while keeping the user in control.
