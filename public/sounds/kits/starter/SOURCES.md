# Starter kit sources

Download date: 2026-11-28. All four samples are dedicated to the public domain under CC0 1.0 Universal
by their sources (see the Fischer residual-risk note below). Untouched originals, saved license
texts, and rejected candidates are kept outside the runtime folder in `sample-sources/starter/`.

Processed with `node scripts/process-starter-kit.mjs` (mono downmix, 44.1 kHz, 16-bit PCM, DC removal when
meaningful, leading-silence trim, tail cut at -50 dB below peak with an 8 ms raised-cosine fade-out ending at a
zero crossing, peak normalization to -1 dBFS). Full measurements: `sample-sources/starter/processing-report.json`.

| Runtime file | Original filename | Author / publisher | Source URL | License |
| --- | --- | --- | --- | --- |
| `kick.wav` | fat kick.wav (freesound 124386) via Sonic Pi bd_fat.flac | cubix | https://freesound.org/people/cubix/sounds/124386/ ; https://github.com/sonic-pi-net/sonic-pi/blob/main/etc/samples/bd_fat.flac | CC0 1.0 |
| `snare.wav` | SD5050.WAV (sd8/SD5050.WAV) | Michael Fischer (Technopolis), TR-808 sample set 1.0.0, 1994; repackaged by TidalCycles | https://github.com/tidalcycles/sounds-tr808-fischer/blob/main/sd8/SD5050.WAV | CC0 1.0 |
| `hihat.wav` | CH.WAV (ch8/CH.WAV) | Michael Fischer (Technopolis); repackaged by TidalCycles | https://github.com/tidalcycles/sounds-tr808-fischer/blob/main/ch8/CH.WAV | CC0 1.0 |
| `clap.wav` | handclap_vl2_rr1.wav (Samples/body/) | sfzinstruments (Open source body percussion) | https://github.com/sfzinstruments/body_percussion/blob/main/Samples/body/handclap_vl2_rr1.wav | CC0 1.0 |

## Checksums (SHA-256)

| Runtime file | Original path in sample-sources/starter | Original SHA-256 | Processed SHA-256 |
| --- | --- | --- | --- |
| `kick.wav` | `sonic-pi/bd_fat.flac` | `3c53f83cd05d8bf3f58542f1a510c31e755097cd0d727902f6199e725b42120c` | `62a7f16ff0b8580e2155a4e54a4170a036eb5e778c270e497b5bd93107311a96` |
| `snare.wav` | `tr808-fischer/SD5050.WAV` | `6dcbf8acd5cee6d6b7955d26c6b57d8ca413f1ae1c7caafaaec780d83f08d712` | `57ae3cd7e767edef3162e1e7a8c79ce4dfa460ce380cda7f78c3086062f47b09` |
| `hihat.wav` | `tr808-fischer/CH.WAV` | `c9f30ff2b4d73b03f41960e504e03c54e9a59697af666fe4d155bab9cd1ccae6` | `7b05bae4f5c9e9476e96476b999aa5f0caf69430784cf7813df8994e0a88ed43` |
| `clap.wav` | `body-percussion/handclap_vl2_rr1.wav` | `7dd4e67b8061cebffd4d606979c7cac6bf4fcb79ab8f1e0d5cd7e0e31792bbf4` | `ebc429b9649dbba3371aa09cdfbf8ebed758d9a2c8c6d7b9c5bcd2c556552f89` |

## Processing notes

- `kick.wav`: source 44100 Hz, 1 ch; removed DC offset 0.00103; trimmed 0.0 ms of leading silence; fade-in not needed (starts near zero); cut at 230.5 ms with 8 ms raised-cosine fade-out; gain 5.07 dB to reach -1 dBFS peak.
- `snare.wav`: source 44100 Hz, 1 ch; DC offset -0.00002 below threshold, left untouched; trimmed 0.0 ms of leading silence; fade-in not needed (starts near zero); cut at 140.2 ms with 8 ms raised-cosine fade-out; gain 2.99 dB to reach -1 dBFS peak.
- `hihat.wav`: source 44100 Hz, 1 ch; DC offset -0.00003 below threshold, left untouched; trimmed 0.0 ms of leading silence; fade-in not needed (starts near zero); cut at 75.1 ms with 8 ms raised-cosine fade-out; gain 4.04 dB to reach -1 dBFS peak.
- `clap.wav`: source 44100 Hz, 2 ch; DC offset -0.00001 below threshold, left untouched; trimmed 0.7 ms of leading silence; fade-in not needed (starts near zero); cut at 385.7 ms with 8 ms raised-cosine fade-out; gain 9.63 dB to reach -1 dBFS peak.

Notes on specific conversions:

- The kick source is the Sonic Pi project's trimmed FLAC version of the freesound original (the Sonic Pi README states many samples were "slightly modified and trimmed"). It was decoded with macOS `afconvert`.
- The clap source is 44.1 kHz stereo 24-bit; it was averaged to mono. Listen for any thinning caused by the stereo downmix.
- Upstream commits at download time: tidalcycles/sounds-tr808-fischer `85fbecf1bec32553395625ea659e2a56dfd7c0e1`, sonic-pi-net/sonic-pi `c97f6583c6e3627c99af831ce42579bd0534c0bf`, sfzinstruments/body_percussion `4ac9d8966679c648b62fa10a188179e186b97f24`.

## Residual risk: TR-808 Fischer samples

The snare and hi-hat come from Michael Fischer's 1994 free TR-808 set. The original text only says the samples are
"ABSOLUTELY FREE!"; the formal CC0 1.0 dedication was applied by the TidalCycles repository, not by the original
author. The samples are recordings of a Roland drum machine, and there is no known claim against them, but the
chain is weaker than for the freesound and body-percussion sources. If strict author-issued licensing is required,
replace the snare and hi-hat with sources whose original authors issued CC0 (for example the freesound-origin
snare and hi-hat candidates listed in `sample-sources/starter/CLEARANCE.md` and the processing report).
