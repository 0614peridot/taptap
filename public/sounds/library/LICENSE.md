# TAP sound library license

All WAV files under `public/sounds/library/` were created for TAP by
`scripts/generate-library.mjs`, using only plain mathematical synthesis written for this
project: band-limited oscillators, RBJ biquad filters, a four-pole resonant ladder filter,
exponential envelopes, seeded pseudo-random noise, soft clipping, wave folding, bit
reduction and simple modal/FM synthesis.

No recordings, sample packs, third-party audio, presets from other instruments, or
model-generated audio were used. The output is deterministic: running the script again
renders the same sounds. Per-file details (recipe ID, duration, peak level and SHA-256)
are listed in [SOURCES.md](SOURCES.md).

## License

These files and their generator are dedicated to the public domain under
[CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/)
([legal code](https://creativecommons.org/publicdomain/zero/1.0/legalcode.en)).
They may be used, modified and redistributed, including commercially, without
attribution. No warranty is provided.

Optional credit: **TAP synthesized sound library (2026), CC0 1.0.**

The four `starter-*` library entries point at the starter kit in
`public/sounds/kits/starter/`, which has its own CC0 provenance (see that folder's
LICENSE.md and SOURCES.md). This dedication does not establish a license for the rest
of the repository.

Regenerate with `npm run generate:library` from the repository root.
