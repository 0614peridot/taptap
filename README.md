# TAP: a tangible AI beat maker

TAP is a browser beat maker. Tap a rhythm on the on-screen Tap Pad, record it, and TAP
quantizes it onto a one-bar, 16-step grid that you can edit and replay. It comes with a
library of 43 sounds, 10 genre presets, a WAV download, and an optional **Beat assistant**
powered by Claude: describe a beat ("slow acid groove with piano") and it builds one in the
sequencer.

![TAP running in Chrome with the Boom Bap preset loaded](docs/screenshot.png)

## Requirements

| What | Version / notes |
| --- | --- |
| [Node.js](https://nodejs.org/) | **20.19 or newer** (Vite 8 requires `^20.19.0 \|\| >=22.12.0`). Node 22 or 24 LTS is recommended; the project was built and tested with Node 24.14. Check with `node -v`. |
| npm | Comes with Node.js (tested with npm 11.9). |
| Browser | A recent desktop Chrome or Safari (Edge and Firefox should also work). |
| Anthropic API key | **Optional.** Only the Beat assistant chat needs it. Everything else works without a key. |

Developed on macOS; the commands are the same on Windows and Linux. No database, no other services, and no sound
downloads at runtime: all audio files are in the repo.

## Quick start

```sh
git clone https://github.com/umsi-vibe/final-0614peridot.git
cd final-0614peridot
npm install
npm run dev
```

Then open **http://localhost:5173** (the exact URL Vite prints in the terminal).

- The default beat is **empty**. To hear something right away, pick a beat under
  **Sample beat**, click **Load preset**, then press **Play**.
- Browsers only allow sound after you interact with the page, so the first click (or tap)
  turns audio on. The first sound may take a moment while the samples load.
- Stop the server with `Ctrl+C` in the terminal.

## Setting up the AI beat assistant (optional)

Skip this section if you don't need the chat. Without a key, the chat replies with a
"not set up" message and the rest of the app works normally.

1. **Get an API key.** Sign in at [console.anthropic.com](https://console.anthropic.com/),
   open **API Keys**, and create a key (it starts with `sk-ant-`). This is an Anthropic
   Console account with API credits, which is separate from a claude.ai subscription.
2. **Create a file named `.env.local`** in the project folder (next to `package.json`)
   containing one line:

   ```
   ANTHROPIC_API_KEY=sk-ant-your-key-here
   ```

   You can copy the template `.env.example`, or use a terminal:

   macOS / Linux:

   ```sh
   echo "ANTHROPIC_API_KEY=sk-ant-your-key-here" > .env.local
   ```

   Windows (PowerShell):

   ```powershell
   Set-Content -Path .env.local -Value "ANTHROPIC_API_KEY=sk-ant-your-key-here" -Encoding ascii
   ```

   Or create the file in any text editor. Make sure it is named exactly `.env.local`
   and not `.env.local.txt`.
3. **Restart the dev server** (`Ctrl+C`, then `npm run dev` again). The key is read when the
   server starts.

Notes:

- The key stays on the server. The browser only calls the local route
  `/api/generate-beat`; the key is never sent to the browser or put in the JavaScript
  bundle. `.env.local` is git-ignored, so it won't be committed.
- Model: Claude Opus 5.5 (`claude-opus-5-5`). Each generated beat is one request and costs
  about 1–3 US cents.
- The assistant works with `npm run dev` and `npm run preview`.

## How to use it

1. **Play a sample beat.** Choose one under **Sample beat** (Boom Bap, Deep House, Trap,
   Drum & Bass, …), click **Load preset**, then press **Play**. Move the **BPM** slider
   (60–180) to change the tempo while it plays. **Stop** stops it.
2. **Record with the Tap Pad.** Under **Tap your rhythm**, choose a track (Kick, Snare, …),
   then press **Record**. After a four-beat count-in, click or tap the big **Tap Pad**
   in rhythm for four beats (one bar). Your taps are snapped to the nearest 16th step and
   replace that track. You can also focus the pad and press Space or Enter.
3. **Edit steps.** Click any cell in the grid to turn a step on or off.
4. **Change sounds.** Click a row's sound name (for example "Starter Kick") to choose another
   sound from the library. Press the small **▶** button at the start of a row to preview
   just that row.
5. **Add tracks.** **+ Add track** adds a row below the four core rows, up to 8 rows. The
   **×** button removes an added row.
6. **Ask the Beat assistant** (needs an API key, see above). Type a description such as
   "industrial techno, 136 BPM, metallic", "lo-fi with piano" or "slow acid groove", or
   click one of the quick prompts. The generated beat loads into the grid, where you can
   keep editing it.
7. **Download a WAV.** Under **Download this beat**, choose a length (15, 30 or 60 seconds)
   and click **Download Beat**.

On wide screens the layout has three columns (Beat assistant, sequencer, Tap Pad). On
narrower windows the panels stack: sequencer, Beat assistant, Tap Pad, then download.

## Other commands

| Command | What it does |
| --- | --- |
| `npm test` | Runs the automated tests (Node's built-in test runner, no browser needed). |
| `npm run build` | Builds the production site into `dist/`. |
| `npm run preview` | Serves the built `dist/` at http://localhost:4173. Run `npm run build` first. The AI assistant works here too. |
| `npm run generate:library` | Optional. Regenerates the synthesized sound library in `public/sounds/library/`. |
| `npm run generate:sounds` | Optional. Regenerates the procedural fallback kit in `public/sounds/kits/procedural/`. |

The generated sounds are already committed, so you never need the `generate:*` commands to
run the app.

## Deploying (optional)

The repo is ready for [Vercel](https://vercel.com/): `vercel.json` builds the Vite site, and
`api/generate-beat.js` serves the Beat assistant as a serverless function using the same
code as the dev server. Import the repo in Vercel and add `ANTHROPIC_API_KEY` under
**Project Settings → Environment Variables**. A plain static host (only `dist/`) works for
everything except the assistant.

Warning: on a public deployment, anyone who opens the site can use the chat, and every
request is billed to your API key.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| No sound | The default beat is empty: load a preset and press Play. Click the page once to turn audio on. Check that the tab and the computer are not muted. In Safari, open **Safari → Settings for This Website** and set **Auto-Play** to **Allow All Auto-Play**. |
| The chat says "The AI beat assistant is not set up" | `.env.local` is missing, is in the wrong folder, has the wrong variable name, or the server was not restarted after you created it. |
| Chat error "API key invalid" (HTTP 401) | The key is wrong or revoked. Create a new key in the Console. |
| Chat error about billing (HTTP 402) | Add credits to your Anthropic Console account. |
| Port 5173 is already in use | Vite automatically picks the next free port (5174, …). Open the URL it prints. |
| `http://127.0.0.1:5173` doesn't load | On some machines (macOS included) the dev server listens only on IPv6 `localhost` (`[::1]`). Use `http://localhost:5173` or the URL Vite prints. If you need an IPv4 address, run `npm run dev -- --host 127.0.0.1`. |
| `npm install` or `npm run dev` fails with an engine or syntax error | Your Node.js is too old. Install Node 22 or 24 LTS from [nodejs.org](https://nodejs.org/), then delete `node_modules` and run `npm install` again. |
| Debugging audio | The browser console shows `[TAP audio diag]` messages (temporary diagnostics) that trace audio start-up and sample loading. They are informational, not errors. |

## Project structure

| Path | Contents |
| --- | --- |
| `src/beat/` | Beat data model, validation, presets, and the sequencer and recording controllers (shared commands) |
| `src/audio/` | Tone.js audio engine, playback and recording schedulers, sound library, WAV export |
| `src/input/` | Input adapters (trackpad / pointer, keyboard) behind one shared `handleTap` command |
| `src/quantization/` | Pure timing and quantization helpers |
| `src/ui/` | React components: Beat assistant chat, sound picker, track colors (`src/App.jsx` is the main screen) |
| `src/ai/` | Browser client for `/api/generate-beat` |
| `server/` | Vite dev/preview plugin that calls Claude (server-side only) |
| `api/` | Vercel serverless function for the same route |
| `public/sounds/` | Audio: starter kit, procedural fallback kit, and the 43-sound library |
| `scripts/` | Sound generation and processing scripts |
| `tests/` | Automated tests (`node --test`) |
| `docs/` | Screenshot and [developer notes](docs/developer-notes.md) |
| `MDs/`, `artifacts/`, `sample-sources/` | Project PRDs and checklists, Week 1 verification evidence, original sample files and licenses |

## Architecture notes

- **Hardware-ready input.** The UI, beat data, audio scheduling and input adapters are
  separate. Every input (pointer, keyboard, and later a physical pad) goes through the same
  `handleTap` command and the same sequencer and recording commands, so hardware can be
  added without rewriting the beat logic.
- **Tracks.** A beat always has 4 core tracks (kick, snare, hi-hat, clap slots, which future
  hardware maps to), plus up to 4 browser-only extra tracks, with 16 steps each. Any library
  sound can go in any slot.
- **Audio.** Tone.js schedules playback on the audio clock with one transport, so all
  tracks stay in sync. Recording uses an audio-clock count-in and quantizes taps to 16th
  notes. WAV export renders offline with the same sounds and gains.
- **AI.** The server asks Claude for a beat in a strict JSON schema that only allows library
  sound IDs, then validates it on the server and again in the browser before loading it.

More detail: [docs/developer-notes.md](docs/developer-notes.md).

## Credits and licenses

- **Starter kit samples** (`public/sounds/kits/starter/`): CC0 1.0, from public-domain
  sources. See [SOURCES.md](public/sounds/kits/starter/SOURCES.md).
- **Sound library** (`public/sounds/library/`) and **procedural kit**
  (`public/sounds/kits/procedural/`): original sounds synthesized by this project's scripts,
  dedicated to CC0 1.0. See [library license](public/sounds/library/LICENSE.md) and
  [procedural kit license](public/sounds/kits/procedural/LICENSE.md).
- **Fonts:** Instrument Serif and Nunito Sans, SIL Open Font License (license texts in
  `src/assets/fonts/`).
- **Libraries:** React, Tone.js, Vite and the Anthropic SDK, under their own licenses.

## AI assistance disclosure

This project was built with help from AI coding assistants (Claude Code). The Beat assistant
feature itself calls the Claude API at runtime.
