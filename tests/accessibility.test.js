import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

test('rendered initial screen exposes labeled native controls, note state and keyboard guidance', async () => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    appType: 'custom',
  })
  try {
    const { default: App } = await server.ssrLoadModule('/src/App.jsx')
    const html = renderToStaticMarkup(createElement(App))
    const steps = [...html.matchAll(/<button[^>]*aria-label="([^"]+ step \d+)"[^>]*aria-pressed="(true|false)"/g)]
    assert.equal(steps.length, 64)
    // Rows are named after their sound; the default beat uses the starter kit.
    for (const sound of ['Starter Kick', 'Starter Snare', 'Starter Hi-hat', 'Starter Clap']) {
      assert.equal(steps.filter(([, label]) => label.startsWith(`${sound} step`)).length, 16)
    }
    const pickers = [...html.matchAll(/<button type="button" class="sound-picker" aria-haspopup="listbox" aria-expanded="false" aria-label="([^"]+)"/g)]
    assert.deepEqual(pickers.map(([, label]) => label), [
      'Row 1 (Kick slot) sound: Starter Kick. Change sound',
      'Row 2 (Snare slot) sound: Starter Snare. Change sound',
      'Row 3 (Hi-hat slot) sound: Starter Hi-hat. Change sound',
      'Row 4 (Clap slot) sound: Starter Clap. Change sound',
    ])
    assert.match(html, /aria-label="Preview row 1: Starter Kick"/)
    assert.match(html, /<label for="preset">Sample beat<\/label><select id="preset">/)
    assert.equal([...html.matchAll(/<option value="[a-z-]+"[^>]*>[^<]+ · \d+ BPM<\/option>/g)].length >= 8, true)
    assert.match(html, /<button type="button" class="btn btn-ghost">Load preset<\/button>/)
    assert.doesNotMatch(html, /Load starter beat/)
    assert.match(html, /<label for="bpm">BPM: 120<\/label>/)
    assert.match(html, /<input id="bpm" type="range" min="60" max="180"/)
    assert.match(html, /role="group" aria-label="Select a row to tap"/)
    assert.match(html, /role="status" aria-live="polite" aria-atomic="true"/)
    assert.match(html, /Idle · ready to play or record/)
    assert.match(html, /Selected track: <strong>Starter Kick<\/strong>/)
    assert.match(html, /<button type="button"[^>]*>Clear Selected Track<\/button>/)
    assert.match(html, /aria-label="Tap Pad: play Starter Kick" aria-describedby="pad-hint"/)
    assert.match(html, /<span class="pad-track">Starter Kick<\/span>/)
    assert.match(html, /Focus the pad and press Space or Enter/)
    // The sequencer is no longer fixed at four tracks (up to 8 rows), so the region name changed.
    assert.match(html, /role="region" aria-label="Step sequencer" tabindex="0"/)
    assert.match(html, /<button type="button" class="btn btn-ghost track-add" aria-describedby="track-add-hint">/)
    assert.match(html, /4 of 8 tracks/)
    assert.doesNotMatch(html, /class="track-remove"/, 'core tracks cannot be removed')
    assert.match(html, /● = note on; · = note off; ▼ = current playback step/)
    assert.match(html, /<label for="export-duration">Length<\/label>/)
    assert.match(html, /<option value="15" selected="">15 seconds<\/option>/)
    assert.match(html, /<option value="30">30 seconds<\/option>/)
    assert.match(html, /<option value="60">60 seconds<\/option>/)
    assert.match(html, /<button type="button" disabled="" aria-describedby="export-status">Download Beat<\/button>/)
    assert.match(html, /Add at least one active step before downloading your beat/)
    assert.doesNotMatch(html, /class="current-step"/, 'idle has no active playhead')
  } finally {
    await server.close()
  }
})
