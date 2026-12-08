// Prints objective metrics for every candidate sample under sample-sources/starter/.
// FLAC files must be decoded first (macOS: afconvert -f WAVE -d LEI16 in.flac out.wav).
// Usage: node scripts/analyze-starter-candidates.mjs [decodedFlacDir]
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { measure, readWav, resample, toMono } from './starter-kit-lib.mjs'

const root = fileURLToPath(new URL('../sample-sources/starter/', import.meta.url))
const flacDir = process.argv[2]
const dirs = [['tr808-fischer', root + 'tr808-fischer'], ['body-percussion', root + 'body-percussion']]
if (flacDir) dirs.push(['sonic-pi', flacDir])
const rows = []
for (const [name, dir] of dirs) {
  for (const f of readdirSync(dir).filter((f) => /\.wav$/i.test(f)).sort()) {
    const wav = readWav(join(dir, f))
    const mono = resample(toMono(wav), wav.rate)
    rows.push({ file: `${name}/${f}`, srcRate: wav.rate, srcCh: wav.channels, ...measure(mono) })
  }
}
console.log(JSON.stringify(rows, null, 1))
