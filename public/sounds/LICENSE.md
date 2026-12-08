# TAP original drum samples

The following assets were created specifically for TAP on November 17, 2026:

| File | Origin | Synthesis |
| --- | --- | --- |
| `kick.wav` | Original TAP procedural sound | Decaying sine with pitch sweep and noise attack |
| `snare.wav` | Original TAP procedural sound | Noise with a decaying tonal body |
| `hihat.wav` | Original TAP procedural sound | Short, bright noise burst |
| `clap.wav` | Original TAP procedural sound | Three noise bursts and a decaying tail |

No third-party audio, recordings, sample packs, or model-generated audio were used.
The samples are mono, 44,100 Hz, 16-bit PCM WAV, generated deterministically by
`scripts/generate-sounds.mjs` using standard mathematical synthesis and seeded noise.
These are actual playable samples, rather than empty asset placeholders.

## License and attribution

These four WAV files and their generator are dedicated to the public domain under
[CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/).
To the extent any copyright or related rights exist in this material, they are
waived under the [CC0 legal code](https://creativecommons.org/publicdomain/zero/1.0/legalcode.en).
They may be used, modified, and redistributed, including commercially, without
attribution. No warranty is provided.

Optional credit: **TAP procedural drum samples (2026), CC0 1.0.**

This dedication applies only to these assets and their generator, and does not
establish a license for the rest of the repository. Dependency licenses remain
with their respective packages.

Regenerate with `npm run generate:sounds` from the repository root. Keep this
provenance document alongside distributed assets.
