# TAP: a tangible AI beat maker

TAP is a browser beat maker. Tap a rhythm on the on-screen Tap Pad, record it, and TAP
quantizes it onto a one-bar, 16-step grid that you can edit and replay. It comes with a
library of 43 sounds, 10 genre presets, a WAV download, and an optional **Beat assistant**
powered by Anthropic Claude or the University of Michigan **U-M GPT Toolkit**: describe a beat
("slow acid groove with piano") and it builds one in the sequencer.

> **Note on the hosted Vercel version:** the beat maker works there, but the AI chat shows a
> "not set up" message, because no API key is configured on the deployment (keys live only in
> each person's local, gitignored `.env.local`). To use the AI chat, run the app locally with
> your own key in `.env.local`. A deployer can optionally add the key as an environment
> variable on Vercel.

![TAP running in Chrome with the Boom Bap preset loaded](docs/screenshot.png)

## Requirements

| What | Version / notes |
| --- | --- |
| [Node.js](https://nodejs.org/) | **20.19 or newer** (Vite 8 requires `^20.19.0 \|\| >=22.12.0`). Node 22 or 24 LTS is recommended; the project was built and tested with Node 24.14. Check with `node -v`. |
| npm | Comes with Node.js (tested with npm 11.9). |
| Git | Needed for `git clone`. No Git? On the repo page choose **Code → Download ZIP**, unzip it, and run the commands below inside the unzipped folder. |
| Browser | A recent desktop Chrome or Safari (Edge and Firefox should also work). |
| AI key | **Optional.** Only the Beat assistant chat needs one: **either** a U-M GPT Toolkit API key (U-M users) **or** an Anthropic API key. Everything else works without a key. |

All commands below are typed into a terminal (macOS Terminal, or Command Prompt / PowerShell on Windows), run from the project folder. Developed on macOS; the commands are the same on Windows and Linux. No database, no other services, and no sound
downloads at runtime: all audio files are in the repo.

## Quick start with U-M GPT (University of Michigan users)

1. Clone the repo and install:

   ```sh
   git clone https://github.com/umsi-vibe/final-0614peridot.git
   cd final-0614peridot
   npm install
   ```

2. Copy the settings template:

   ```sh
   cp .env.example .env.local
   ```

   Windows: `copy .env.example .env.local` (Command Prompt) or
   `Copy-Item .env.example .env.local` (PowerShell).

3. Open `.env.local` and paste your U-M GPT Toolkit **API Key** after `UMGPT_API_KEY=`
   (see [Getting a U-M GPT Toolkit key](#option-b-u-m-gpt-toolkit-university-of-michigan)).
   Leave everything else as it is: the gateway URL and model are already filled in.
4. Run `npm run dev`, open **http://localhost:5173**, and use the **Beat assistant** chat.

No U-M key? Use an Anthropic key instead ([Option A](#option-a-anthropic-claude)), or skip
the chat: the rest of the app works without any key.

## Quick start (without the AI assistant)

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

The assistant can use **one of two providers**. All settings go in a file named
`.env.local` in the project folder (next to `package.json`). Create it from the template:

```sh
cp .env.example .env.local          # macOS / Linux
copy .env.example .env.local        # Windows Command Prompt
Copy-Item .env.example .env.local   # Windows PowerShell
```

Make sure it is named exactly `.env.local` and not `.env.local.txt`. Fill in **one**
option below, then **restart the dev server** (`Ctrl+C`, then `npm run dev`): settings are
read when the server starts.

### Option A: Anthropic Claude

1. Sign in at [console.anthropic.com](https://console.anthropic.com/), open **API Keys**, and
   create a key (it starts with `sk-ant-`). This is an Anthropic Console account with API
   credits, which is separate from a claude.ai subscription.
2. In `.env.local`, paste it after `ANTHROPIC_API_KEY=`:

   ```
   ANTHROPIC_API_KEY=sk-ant-your-key-here
   ```

Model: Claude Opus 5.5 (`claude-opus-5-5`). Each generated beat is one request and costs
about 1–3 US cents.

### Option B: U-M GPT Toolkit (University of Michigan)

The [U-M GPT Toolkit](https://its.umich.edu/computing/ai/gpt-toolkit-in-depth) is ITS's API
gateway to OpenAI, Anthropic, Google and other models. It is OpenAI-compatible, so TAP uses
the official `openai` SDK with your Toolkit key.

1. **Get access and a key.** Toolkit access is by request and usage is billed monthly; see
   [U-M GPT Toolkit In Depth](https://its.umich.edu/computing/ai/gpt-toolkit-in-depth) for
   eligibility and [pricing](https://its.umich.edu/computing/ai/pricing#toolkit-costs). Once
   you have access, sign in to the self-service portal at
   [toolkit.umgpt.umich.edu](https://toolkit.umgpt.umich.edu/) and create (or open) a key.
   The key page shows the **API Key** and the **Gateway Base URL**. ITS's how-to:
   [Create or Retrieve a Key](https://teamdynamix.umich.edu/TDClient/30/Portal/KB/ArticleDet?ID=15290)
   (U-M login). Keys expire after a year and must be renewed in the portal.
2. In `.env.local`, paste the **API Key** after `UMGPT_API_KEY=`. Leave `ANTHROPIC_API_KEY`
   empty (otherwise Claude is used, see `AI_PROVIDER` below).

   ```
   UMGPT_API_KEY=your-toolkit-api-key
   UMGPT_BASE_URL=https://api.toolkit.umgpt.umich.edu/v1
   UMGPT_MODEL=gpt-5.5
   ```

   `UMGPT_BASE_URL` and `UMGPT_MODEL` are pre-filled in `.env.example`. If your key page
   shows a different **Gateway Base URL**, use that one. `UMGPT_MODEL` can be any Toolkit
   model that supports the Responses API (for example `gpt-5.5`, `gpt-4.1` or
   `claude-sonnet-5-5`); ITS lists them in its
   [examples repository](https://github.com/umich-ai-resources/ITS-Examples). Each beat
   is one request billed to your Toolkit key at ITS's rate for that model.

### Choosing the provider

| Variable | Meaning |
| --- | --- |
| `ANTHROPIC_API_KEY` | Option A key. |
| `UMGPT_API_KEY` | Option B key (the only U-M value you must fill in). |
| `UMGPT_BASE_URL` | Optional. U-M GPT Toolkit gateway URL; defaults to `https://api.toolkit.umgpt.umich.edu/v1`. |
| `UMGPT_MODEL` | Optional. U-M GPT Toolkit model name; defaults to `gpt-5.5`. |
| `AI_PROVIDER` | Optional. `anthropic` or `umgpt` forces a provider. Empty (the default) auto-picks: Claude if `ANTHROPIC_API_KEY` is set, otherwise U-M GPT if `UMGPT_API_KEY` is set. |

Each chat reply shows a small "via Claude" or "via U-M GPT" note.

Notes:

- Keys stay on the server. The browser only calls the local route `/api/generate-beat`;
  keys are never sent to the browser or put in the JavaScript bundle. Never add a `VITE_`
  prefix to these names. `.env.local` is git-ignored, so it won't be committed.
- The assistant works with `npm run dev` and `npm run preview` (both read `.env.local`).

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
6. **Ask the Beat assistant** (needs a U-M GPT Toolkit or Anthropic key, see above). Type a description such as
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

**On the hosted Vercel version the beat maker works, but the AI chat shows a "not set up"
message.** API keys are never uploaded (`.env.local` is gitignored), so the deployment has no
key. To use the AI chat, run it locally with your own key in `.env.local`. A deployer can
optionally add `ANTHROPIC_API_KEY` or `UMGPT_API_KEY` on Vercel as described below.

The repo is ready for [Vercel](https://vercel.com/): `vercel.json` builds the Vite site, and
`api/generate-beat.js` serves the Beat assistant as a serverless function using the same
code as the dev server. Import the repo in Vercel and add the same variables as in
`.env.local` (`ANTHROPIC_API_KEY`, or `UMGPT_API_KEY` plus optionally `UMGPT_BASE_URL`,
`UMGPT_MODEL` and `AI_PROVIDER`) under **Project Settings → Environment Variables**, then
redeploy. A plain static host (only `dist/`) works for
everything except the assistant.

Warning: on a public deployment, anyone who opens the site can use the chat, and every
request is billed to your API key (Anthropic account or U-M GPT Toolkit key).

## Troubleshooting

| Problem | Fix |
| --- | --- |
| No sound | The default beat is empty: load a preset and press Play. Click the page once to turn audio on. Check that the tab and the computer are not muted. In Safari, open **Safari → Settings for This Website** and set **Auto-Play** to **Allow All Auto-Play**. |
| The chat says "The AI beat assistant is not set up" | `.env.local` is missing, is in the wrong folder (it must be next to `package.json`), is named `.env.local.txt`, has no value after `UMGPT_API_KEY=` / `ANTHROPIC_API_KEY=`, or the server was not restarted after you edited it. On Vercel, add the variables in Project Settings and redeploy. |
| The chat says "AI_PROVIDER is set to …, but … is missing" | `AI_PROVIDER` forces one provider; fill in that provider's key or empty `AI_PROVIDER`. |
| Replies say "via Claude" but you wanted U-M GPT | `ANTHROPIC_API_KEY` is set (in `.env.local` or your shell environment) and wins in auto mode. Empty it, or set `AI_PROVIDER=umgpt`. |
| Chat error "API key invalid" (HTTP 401) | Claude: the key is wrong or revoked; create a new key in the Console. U-M GPT: the Toolkit key is wrong or expired; renew or copy it again from [toolkit.umgpt.umich.edu](https://toolkit.umgpt.umich.edu/). |
| Chat error about billing or quota (HTTP 402 / 429) | Claude: add credits to your Anthropic Console account. U-M GPT: check the key's monthly quota in the Toolkit portal, or wait and retry if rate limited. |
| U-M GPT: "Could not reach the U-M GPT Toolkit" | Check your internet connection and `UMGPT_BASE_URL` (copy the **Gateway Base URL** from your key page). |
| U-M GPT: "did not find this model" or "rejected the request" | `UMGPT_MODEL` is not available to your key or does not support the Responses API. Try `gpt-5.5` or `gpt-4.1`. |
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
| `server/` | Vite dev/preview plugin and shared generator (server-side only); `server/providers/` holds the Claude and U-M GPT Toolkit clients |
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
- **AI.** The server asks the selected provider (Claude or U-M GPT Toolkit) for a beat in a strict JSON schema that only allows library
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
- **Libraries:** React, Tone.js, Vite, the Anthropic SDK and the OpenAI SDK, under their own licenses.

## AI assistance disclosure

This project was built with help from AI coding assistants (Claude Code). The Beat assistant
feature itself calls the Claude API or the U-M GPT Toolkit API at runtime, depending on
which key is configured.
