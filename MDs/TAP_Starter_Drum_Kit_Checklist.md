# TAP Starter Drum Kit Checklist

## Goal

Replace the procedural placeholder sounds with one coherent, redistribution-safe starter kit that makes the existing four-track, sixteen-step sequencer sound like a recognizable beat. Preserve the current procedural kit as a fallback until the new kit passes every acceptance check.

Target sound:

- Warm, punchy kick.
- Dry snare with a clear transient.
- Short, closed hi-hat without a harsh tail.
- Bright, short clap that complements the snare.

This checklist covers sample selection and integration only. It does not change the canonical Kick, Snare, Hi-hat, and Clap track IDs or the four-track × sixteen-step beat schema in [`src/beat/beat.js`](../src/beat/beat.js).

This work is a user-requested scope extension beyond the historical Week 1 prototype checklist. It adds a production-ready starter kit and validates the already-added WAV export path without rewriting the original Week 1 acceptance record.

## 1. Source and License

- [x] Choose one coherent drum kit or closely matched set of one-shot samples.
- [ ] Confirm each source explicitly permits commercial use and redistribution inside a browser application. (Reviewer: kick and clap are explicit CC0 from their publishers; the snare and hi-hat chain only reaches CC0 through the TidalCycles repackager, while the original author's text says only "ABSOLUTELY FREE!". Needs owner sign-off on that residual risk.)
- [x] Prefer CC0 or an equivalently permissive license; reject samples limited to use in finished music.
- [x] Reject non-commercial licenses and terms that prohibit redistribution as exposed samples, a sample library, or a virtual instrument.
- [x] Record the source URL, author or publisher, original filename, download date, and license for every sample.
- [x] Save a local copy of the license text or clearance statement.
- [x] Record checksums for the untouched downloads and processed runtime files so every shipped asset remains traceable to its source.
- [x] Add `LICENSE.md` and `SOURCES.md` beside the selected samples.
- [ ] Confirm that no attribution or notice required by the license is missing from the product documentation.

## 2. Audition and Select

- [ ] Audition at least three candidates for each track through headphones and laptop speakers.
- [ ] Select a kick with a controlled low-frequency tail and enough midrange to remain audible on laptop speakers. (Reviewer: measurements are good, tail 230 ms and 24% attack energy at 120-500 Hz, but "audible on laptop speakers" needs human ears.)
- [x] Select a dry snare that provides body and a distinct transient without baked-in reverb.
- [x] Select a short closed hi-hat that can repeat on eighth or sixteenth notes without smearing.
- [ ] Select a bright clap that layers with the snare without excessive phase cancellation or harshness.
- [ ] Audition all four selected sounds together in the starter pattern before processing them individually.
- [x] Reject any sample with clipping, audible noise, an uncontrolled tail, or excessive leading silence.

## 3. Convert and Clean the WAV Files

- [x] Keep an untouched copy of every downloaded source file outside the runtime kit folder.
- [x] Convert each runtime file to mono, 44.1 kHz, 16-bit PCM WAV.
- [x] Name the runtime files exactly `kick.wav`, `snare.wav`, `hihat.wav`, and `clap.wav`.
- [x] Trim leading silence to approximately 0–2 ms without cutting off the transient.
- [x] Measure DC offset and remove it when it is meaningfully above the noise floor.
- [x] Apply a short click-safe fade-in, approximately 1–3 ms, only when it does not soften the transient.
- [x] Apply a short click-safe fade-out, approximately 3–10 ms, ending at a zero crossing where practical.
- [x] Keep the kick tail at or below 0.8 seconds.
- [x] Keep the snare and clap tails at or below 0.5 seconds.
- [x] Keep the closed hi-hat tail at or below 0.2 seconds.
- [x] Remove unintended silence after the fade-out.
- [x] Set each processed file's peak near −1 dBFS while preserving its natural dynamics.
- [ ] Confirm that processing introduced no clicks, clipped samples, distortion, or phase problems.

## 4. Package the Starter Kit

- [x] Create `public/sounds/kits/starter/`.
- [x] Place the four processed WAV files in the starter kit folder.
- [x] Place the starter kit's `LICENSE.md` and `SOURCES.md` in the same folder.
- [x] Move or copy the existing procedural sounds into a clearly named fallback kit without deleting their provenance.
- [x] Keep sample selection behind the shared mapping in [`src/audio/samples.js`](../src/audio/samples.js); do not hardcode kit paths in React components.
- [x] Confirm Vite base-path handling works for all starter-kit URLs.

## 5. Integrate Live Playback and Export

- [x] Update the shared sample manifest so both live playback and WAV export resolve the same starter-kit files.
- [x] Confirm [`src/audio/audioEngine.js`](../src/audio/audioEngine.js) still loads lazily after a user gesture.
- [x] Confirm [`src/audio/beatExporter.js`](../src/audio/beatExporter.js) uses the same sample mapping without changing the live Tone.js transport.
- [x] Preserve the procedural kit as a documented rollback option if loading the starter kit fails.
- [x] Add per-track gain configuration outside the canonical beat data.
- [ ] Begin gain balancing near Kick −3 dB, Snare −6 dB, Hi-hat −12 dB, and Clap −9 dB, then adjust by listening.
- [x] Leave enough master headroom for simultaneous kick, snare, and clap hits without clipping.
- [ ] Verify Stop, restart, recording, and preview taps do not leave residual sample tails or duplicate triggers.

## 6. Starter Beat

- [x] Add a separate starter preset without changing the empty-beat behavior of `createBeat()`.
- [x] Keep the preset within the canonical four-track × sixteen-step Boolean structure.
- [x] Use a coherent initial tempo, such as 92 BPM, for listening and demo verification.
- [x] Route preset loading through the shared sequencer command boundary instead of mutating React state directly.
- [x] Confirm loading the preset does not change input-adapter or future hardware interfaces.

Suggested initial pattern:

```text
Step:   01 02 03 04 05 06 07 08 09 10 11 12 13 14 15 16
Kick:   X  .  .  X  .  .  X  .  .  .  X  .  .  .  X  .
Snare:  .  .  .  .  X  .  .  .  .  .  .  .  X  .  .  .
Hi-hat: X  .  X  .  X  .  X  .  X  .  X  .  X  .  X  X
Clap:   .  .  .  .  .  .  .  .  .  .  .  .  X  .  .  .
```

## 7. Automated Verification

- [x] Extend the packaged-sample checks in [`tests/foundation.test.js`](../tests/foundation.test.js) to inspect the starter-kit paths.
- [x] Verify all four files have valid `RIFF` and `WAVE` headers.
- [x] Verify PCM format, one channel, 44.1 kHz sample rate, and 16-bit depth.
- [x] Verify each file contains non-silent sample data and the four files are not duplicates.
- [x] Verify each file stays within its track-specific maximum duration.
- [x] Verify leading silence stays within the documented tolerance and measured DC offset stays below the accepted threshold.
- [x] Verify sample peaks remain within the documented headroom bounds and never clip.
- [x] Verify the shared manifest contains exactly the canonical four track IDs.
- [x] Verify the starter preset passes `assertValidBeat()` and activates the intended steps.
- [x] Verify live playback and offline WAV export use the same sample manifest.
- [x] Verify 15-, 30-, and 60-second exports retain exact duration and valid WAV headers with the starter kit.
- [x] Run `npm test` and require every test to pass.
- [x] Run `npm run build` and require a successful production build.

## 8. Browser and Listening Acceptance

- [ ] In current Safari, confirm the first user gesture initializes and loads all four sounds without an error.
- [ ] In current Chrome, confirm the first user gesture initializes and loads all four sounds without an error.
- [ ] Confirm each Tap Pad preview plays the selected sound exactly once.
- [ ] Listen to the starter pattern through headphones and built-in laptop speakers.
- [ ] Confirm the kick remains audible, the snare anchors the backbeat, the hi-hat does not dominate, and the clap adds lift without masking the snare.
- [ ] Confirm simultaneous hits do not audibly clip or distort.
- [ ] Confirm repeated loop boundaries have no click, gap, duplicate hit, or residual tail.
- [ ] Listen at 60, 120, and 180 BPM and confirm the kit remains balanced across the supported tempo range.
- [ ] Download and listen to 15-, 30-, and 60-second WAV exports in an external audio player.
- [ ] Confirm exported files match live timing, sample choices, and gain balance.
- [ ] Record the tested browsers, devices, output paths, and any remaining listening concerns in a verification report.

## 9. Rollback and Release

- [ ] Confirm switching the manifest back to the procedural kit restores a working app without code changes elsewhere.
- [ ] Retain the procedural kit until the starter kit has passed automated and manual acceptance.
- [ ] Confirm every shipped audio file is referenced, licensed, and intentionally included.
- [ ] Remove rejected candidates and unlicensed downloads from distributable project folders.
- [ ] Update the project checklist and product documentation to identify the starter kit as the default sound set.

## Definition of Done

- [ ] One licensed and documented kick, snare, closed hi-hat, and clap ships in the starter kit.
- [ ] All four runtime samples are mono, 44.1 kHz, 16-bit PCM WAV files with clean starts and endings.
- [ ] Live preview, sequencing, recording, playback, and WAV export use the same starter-kit mapping.
- [ ] The starter preset produces a recognizable, balanced beat without clipping in Safari and Chrome.
- [ ] Automated sample, preset, playback, and export checks pass.
- [ ] Human listening confirms the live loop and downloaded files on headphones and laptop speakers.
- [ ] Licensing and provenance are complete enough for the kit to be redistributed with the application.
- [ ] The procedural kit remains available as a tested fallback until release acceptance is signed off.
