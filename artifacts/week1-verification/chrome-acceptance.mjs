// Read-only product verification through an isolated local Chrome debug session.
// Start Vite on 127.0.0.1:5174 and isolated headless Chrome on port 9223 first.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const output = path.dirname(fileURLToPath(import.meta.url))
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const version = await (await fetch('http://127.0.0.1:9223/json/version')).json()
const pages = await (await fetch('http://127.0.0.1:9223/json/list')).json()
const errors = []

async function connect(url) {
  const socket = new WebSocket(url)
  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }))
  let sequence = 0
  const pending = new Map()
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    if (message.id) {
      const request = pending.get(message.id)
      pending.delete(message.id)
      if (message.error) request.reject(message.error)
      else request.resolve(message.result)
    }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails)
  })
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence
    pending.set(id, { resolve, reject })
    socket.send(JSON.stringify({ id, method, params }))
  })
  const evaluate = async (expression) => {
    const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails))
    return result.result.value
  }
  return { call, evaluate, close: () => socket.close() }
}

const browser = await connect(version.webSocketDebuggerUrl)
const page = await connect(pages[0].webSocketDebuggerUrl)
const { call, evaluate } = page
const evidence = { date: new Date().toISOString(), browser: version.Browser, viewport: { width: 1366, height: 768 }, results: {}, errors }
let capturing = false
let frameLoop
const frames = []
let fatal

async function waitFor(expression, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const result = await evaluate(expression)
    if (result) return result
    await sleep(20)
  }
  throw new Error(`Timed out: ${expression}`)
}
async function screenshot(name) {
  const shot = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  await fs.writeFile(path.join(output, name), Buffer.from(shot.data, 'base64'))
}
async function click(selector) {
  const rect = await evaluate(`(() => { const element = document.querySelector(${JSON.stringify(selector)}); if (!element || element.disabled) throw Error('Unavailable control'); const r=element.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`)
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', ...rect, button: 'left', clickCount: 1 })
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', ...rect, button: 'left', clickCount: 1 })
}
const byText = (text) => `button[data-audit-label=${JSON.stringify(text)}]`
async function labelButtons() {
  await evaluate(`document.querySelectorAll('button').forEach(button=>button.dataset.auditLabel=button.textContent.trim().replace(/^✓ /,''))`)
}
async function clickText(text) { await labelButtons(); await click(byText(text)) }
const activeSteps = () => evaluate(`Object.fromEntries(['Kick','Snare','Hi-hat','Clap'].map(track=>[track,[...document.querySelectorAll('.sequencer td button[aria-pressed="true"]')].filter(b=>b.getAttribute('aria-label').startsWith(track+' step ')).map(b=>Number(b.getAttribute('aria-label').split(' step ')[1]))]))`)
const audit = () => evaluate(`({players:__audit.players,cues:__audit.cues,transport:__audit.transport,rawStarts:__audit.rawStarts,resumes:__audit.resumes,phases:__audit.phases,signalPeak:__audit.signalPeak,contextState:__tone.getContext().state,activeSchedules:[...__audit.activeSchedules]})`)
const audioTime = () => evaluate('__tone.immediate()')
async function waitAudio(target) {
  while (true) {
    const remaining = target - await audioTime()
    if (remaining <= 0) return
    await sleep(Math.max(1, Math.min(25, remaining * 1000 - 2)))
  }
}
async function stop() {
  await clickText('■ Stop')
  await waitFor(`document.querySelector('.workflow-status').textContent.startsWith('Idle')`)
}
async function setBpm(value) {
  await evaluate(`document.querySelector('#bpm').focus()`)
  for (const key of ['Home', ...Array(value - 60).fill('ArrowRight')]) {
    const code = key === 'Home' ? 36 : 39
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code })
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code })
  }
  await waitFor(`document.querySelector('#bpm').value==='${value}'`)
}
async function take(track, offsets, screenshotPrefix) {
  await clickText(track)
  const before = await audit()
  const phaseOffset = before.phases.length
  await clickText('● Record')
  await waitFor(`__audit.cues.length===${before.cues.length + 4}`)
  const cues = (await audit()).cues.slice(before.cues.length)
  const countStart = cues[0].audioTime
  const barStart = countStart + 2
  const barEnd = barStart + 2
  await waitFor(`document.querySelector('.workflow-status').textContent.includes('Count-in · 4')`)
  if (screenshotPrefix) await screenshot(`${screenshotPrefix}-count-in.png`)
  const taps = []
  for (const offset of offsets) {
    await waitAudio(barStart + offset)
    const beforeTap = await audioTime()
    await click('.tap-pad')
    const afterTap = await audioTime()
    taps.push({ offset, beforeTap, afterTap })
  }
  if (screenshotPrefix) await screenshot(`${screenshotPrefix}-recording.png`)
  await waitFor(`document.querySelector('.workflow-status').textContent==='Ready · recording complete'`)
  const after = await audit()
  const phases = after.phases.slice(phaseOffset)
  assert.equal(cues.length, 4)
  cues.forEach((cue, index) => assert.ok(Math.abs(cue.audioTime - countStart - index * 0.5) < 1e-8))
  const phaseText = phases.map(({ text }) => text)
  for (const beat of [4, 3, 2, 1]) assert.ok(phaseText.some((text) => text.includes(`Count-in · ${beat}`)))
  for (const beat of [1, 2, 3, 4]) assert.ok(phaseText.some((text) => text.includes(`Recording · beat ${beat} of 4`)))
  const completed = phases.find(({ text }) => text === 'Ready · recording complete')
  assert.ok(completed.audioTime >= barEnd)
  assert.ok(completed.audioTime - barEnd < 0.15)
  const steps = await activeSteps()
  const expected = offsets.map((offset) => Math.min(15, Math.round(offset / 0.125)) + 1)
  assert.deepEqual(steps[track], [...new Set(expected)])
  if (screenshotPrefix) await screenshot(`${screenshotPrefix}-ready.png`)
  return { track, countStart, barStart, barEnd, cues, phases, taps, steps }
}

try {
  await call('Runtime.enable')
  await call('Page.enable')
  await call('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false })
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.__audit={players:[],cues:[],transport:[],rawStarts:[],resumes:[],phases:[],signalPeak:0,activeSchedules:new Set()};
    const originalResume=AudioContext.prototype.resume;
    AudioContext.prototype.resume=function(...args){__audit.resumes.push({time:performance.now(),before:this.state});return originalResume.apply(this,args)};
    const originalStart=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){__audit.rawStarts.push({time:performance.now(),when:args[0],duration:this.buffer?.duration});return originalStart.apply(this,args)};
  ` })
  await call('Page.navigate', { url: 'http://127.0.0.1:5174/' })
  await waitFor(`!!document.querySelector('.tap-pad')`)
  await evaluate(`(async()=>{
    const url=performance.getEntriesByType('resource').map(e=>e.name).find(url=>/\\/tone\\.js\\?/.test(url));
    if(!url)throw Error('Tone module resource missing');
    window.__tone=await import(url);
    const names=new WeakMap();
    const originalPlayer=__tone.Players.prototype.player;
    __tone.Players.prototype.player=function(name,...args){const player=originalPlayer.call(this,name,...args);names.set(player,name);return player};
    const start=__tone.Player.prototype.start;
    __tone.Player.prototype.start=function(time,...args){
      if(!__audit.analyser){__audit.analyser=new __tone.Analyser('waveform',2048);__tone.getDestination().connect(__audit.analyser);setInterval(()=>{const values=__audit.analyser.getValue();for(const value of values)__audit.signalPeak=Math.max(__audit.signalPeak,Math.abs(value))},5)}
      __audit.players.push({track:names.get(this),audioTime:time,receivedAudioTime:__tone.immediate(),time:performance.now()});
      return start.call(this,time,...args)
    };
    const cue=__tone.Synth.prototype.triggerAttackRelease;
    __tone.Synth.prototype.triggerAttackRelease=function(note,duration,time,...args){__audit.cues.push({note,duration,audioTime:time});return cue.call(this,note,duration,time,...args)};
    new MutationObserver(()=>{const text=document.querySelector('.workflow-status').textContent;if(__audit.phases.at(-1)?.text!==text)__audit.phases.push({text,time:performance.now(),audioTime:__tone.immediate()})}).observe(document.querySelector('.workflow-status'),{childList:true,subtree:true,characterData:true});
  })()`)
  await screenshot('01-open-laptop.png')
  evidence.layout = await evaluate(`({viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,pad:document.querySelector('.tap-pad').getBoundingClientRect().toJSON(),lastStep:document.querySelector('[aria-label="Clap step 16"]').getBoundingClientRect().toJSON()})`)
  capturing = true
  const recordingStarted = Date.now()
  frameLoop = (async () => {
    while (capturing) {
      const shot = await call('Page.captureScreenshot', { format: 'jpeg', quality: 65, captureBeyondViewport: false })
      frames.push({ elapsed: Date.now() - recordingStarted, data: shot.data })
      await sleep(180)
    }
  })()
  await sleep(300)
  await clickText('Kick')
  await waitFor(`document.querySelector('.audio-status').textContent==='Audio ready.'`)
  await click('.tap-pad')
  await screenshot('02-tap-pad-feedback.png')
  await waitFor(`__audit.players.length===1 && __audit.rawStarts.length>=1 && __audit.signalPeak>0`)
  const first = await audit()
  assert.equal(first.players[0].track, 'kick')
  assert.equal(first.contextState, 'running')
  assert.ok(first.resumes.length >= 1)
  assert.equal(await evaluate(`document.querySelector('.tap-feedback').textContent`), 'Kick tap registered · 1')
  evidence.results['AC-01'] = { status: 'STRUCTURAL PASS; human-heard sound unverified', playerCalls: first.players, rawStarts: first.rawStarts, resumes: first.resumes, signalPeak: first.signalPeak, contextState: first.contextState, flashPresent: await evaluate(`!!document.querySelector('.tap-flash')`) }
  // Observe the actual Tone transport without replacing or simulating scheduling.
  await evaluate(`(() => {
    const transport=__tone.getTransport();
    const schedule=transport.scheduleRepeat;
    transport.scheduleRepeat=function(callback,interval,start,...args){const id=schedule.call(this,(time)=>{__audit.transport.push({type:'tick',audioTime:time,time:performance.now()});return callback(time)},interval,start,...args);__audit.activeSchedules.add(id);__audit.transport.push({type:'schedule',id,interval,start});return id};
    const clear=transport.clear;
    transport.clear=function(id){__audit.activeSchedules.delete(id);__audit.transport.push({type:'clear',id});return clear.call(this,id)};
    for(const name of ['start','stop']){const original=transport[name];transport[name]=function(...args){__audit.transport.push({type:name,args,time:performance.now(),audioTime:__tone.immediate()});return original.apply(this,args)}}
  })()`)
  const kickTake = await take('Kick', [0.015, 0.515, 1.015, 1.515], '03-kick')
  evidence.results['AC-05'] = { status: 'PASS for browser timing and generated cue commands', take: kickTake }
  evidence.results['AC-06'] = { status: 'PASS', steps: kickTake.steps.Kick, taps: kickTake.taps }
  assert.deepEqual(kickTake.steps.Kick, [1, 5, 9, 13])
  const playOffset = (await audit()).players.length
  await clickText('▶ Play')
  await waitFor(`__audit.players.length>=${playOffset + 9}`)
  const floor = (await audit()).players.slice(playOffset).filter(({ track }) => track === 'kick')
  floor.slice(1).forEach((hit, index) => assert.ok(Math.abs(hit.audioTime - floor[index].audioTime - 0.5) < 0.015))
  assert.equal((await audit()).activeSchedules.length, 1)
  await screenshot('04-four-on-floor-playback.png')
  evidence.results['AC-03'] = { status: 'PASS for real scheduled sample playback', steps: await activeSteps(), hits: floor, intervalSeconds: floor.slice(1).map((hit, index) => hit.audioTime - floor[index].audioTime) }
  // Add a Snare note to the running loop, observe it, then remove it.
  await click('[aria-label="Snare step 5"]')
  const editStarted = await audioTime()
  await waitFor(`__audit.players.some(hit=>hit.track==='snare' && hit.audioTime>${editStarted})`)
  await screenshot('05-live-step-edit.png')
  await click('[aria-label="Snare step 5"]')
  const editStopped = await audioTime()
  await sleep(2200)
  const edits = (await audit()).players.filter(({ track }) => track === 'snare')
  assert.ok(edits.length >= 1)
  assert.equal(edits.filter(({ audioTime }) => audioTime > editStopped + 0.15).length, 0)
  evidence.results['AC-02'] = { status: 'PASS', addedStep: 'Snare 5', hits: edits, removalAudioTime: editStopped, noFurtherHitsAfterLookahead: true }
  const pattern120 = await activeSteps()
  await setBpm(90)
  const bpmChanged = await audioTime()
  await waitFor(`__audit.players.filter(hit=>hit.track==='kick' && hit.audioTime>${bpmChanged + 0.8}).length>=4`)
  const slow = (await audit()).players.filter(({ track, audioTime }) => track === 'kick' && audioTime > bpmChanged + 0.8)
  slow.slice(1).forEach((hit, index) => assert.ok(Math.abs(hit.audioTime - slow[index].audioTime - 2 / 3) < 0.015))
  const pattern90 = await activeSteps()
  assert.deepEqual(pattern90, pattern120)
  await screenshot('06-bpm-90-preserved-pattern.png')
  evidence.results['AC-04'] = { status: 'PASS', beforeBpm: 120, afterBpm: 90, before: pattern120, after: pattern90, hits: slow, intervalSeconds: slow.slice(1).map((hit, index) => hit.audioTime - slow[index].audioTime) }
  capturing = false
  await frameLoop
  evidence.demo = { frameCount: frames.length, durationMs: frames.at(-1).elapsed, format: 'silent WebM, browser screenshots encoded with built-in MediaRecorder' }
  await stop()
  await setBpm(120)
  await click('[aria-label="Hi-hat step 3"]')
  await click('[aria-label="Hi-hat step 11"]')
  await click('[aria-label="Clap step 16"]')
  const snareOne = await take('Snare', [0.515, 1.515], '07-snare-first')
  const beforeRerecord = await activeSteps()
  const snareTwo = await take('Snare', [0.015, 1.015], '08-snare-rerecord')
  const afterRerecord = await activeSteps()
  assert.deepEqual(beforeRerecord.Snare, [5, 13])
  assert.deepEqual(afterRerecord.Snare, [1, 9])
  for (const name of ['Kick', 'Hi-hat', 'Clap']) assert.deepEqual(afterRerecord[name], beforeRerecord[name])
  evidence.results['AC-07'] = { status: 'PASS', before: beforeRerecord, after: afterRerecord, firstTake: snareOne, replacementTake: snareTwo }
  const beforeRestart = (await audit()).players.length
  await clickText('▶ Play')
  await waitFor(`__audit.players.length>${beforeRestart + 4}`)
  await stop()
  const stopped = await audit()
  assert.equal(stopped.activeSchedules.length, 0)
  assert.equal(await evaluate(`document.querySelector('.position-status').textContent`), 'Playback position: step 1')
  assert.equal(await evaluate(`__tone.getTransport().position`), '0:0:0')
  const stoppedPlayerCount = stopped.players.length
  await sleep(700)
  assert.equal((await audit()).players.length, stoppedPlayerCount)
  const restartOffset = (await audit()).players.length
  const scheduleOffset = (await audit()).transport.length
  await clickText('▶ Play')
  // A disabled Play button cannot create a second browser schedule.
  await evaluate(`document.querySelector('[data-audit-label="▶ Play"]').click()`)
  await waitFor(`__audit.players.length>=${restartOffset + 10}`)
  const restarted = await audit()
  const restartHits = restarted.players.slice(restartOffset)
  const kickHits = restartHits.filter(({ track }) => track === 'kick')
  assert.ok(kickHits.length >= 4)
  assert.equal(restarted.activeSchedules.length, 1)
  assert.equal(restarted.transport.slice(scheduleOffset).filter(({ type }) => type === 'schedule').length, 1)
  for (const hit of kickHits.slice(1)) assert.ok(hit.audioTime > kickHits[kickHits.indexOf(hit) - 1].audioTime)
  assert.deepEqual(restartHits.filter(({ audioTime }) => Math.abs(audioTime - restartHits[0].audioTime) < 1e-8).map(({ track }) => track).sort(), ['kick', 'snare'])
  const duplicateStarts = restartHits.filter((hit, index) => restartHits.slice(0, index).some((earlier) => earlier.track === hit.track && Math.abs(earlier.audioTime - hit.audioTime) < 1e-8))
  assert.equal(duplicateStarts.length, 0)
  await screenshot('09-stop-restart-playback.png')
  await stop()
  await screenshot('10-stopped-step-one.png')
  evidence.results['AC-08'] = { status: 'PASS for sample starts and schedule lifecycle; listening remains manual', stoppedTransportPosition: '0:0:0', activeSchedulesAfterStop: 0, noCommandsWhileStopped: true, activeSchedulesAfterRestart: restarted.activeSchedules.length, restartHits, duplicateStarts }
  evidence.final = await audit()
  evidence.results['AC-09'] = { status: 'UNVERIFIED', reason: 'CDP mouse events do not prove physical MacBook Tap to Click.' }
  evidence.results['AC-10'] = { status: 'PARTIAL: Chrome PASS; Safari UNVERIFIED', reason: 'This run tested Chrome only.' }
  assert.equal(errors.length, 0)
  console.log('Acceptance checks passed; encoding silent demo video.')

  // Encode the captured viewport frames with Chrome's built-in media APIs.
  // No ffmpeg or browser-automation package is installed or required.
  const target = await browser.call('Target.createTarget', { url: 'about:blank', background: true })
  const targets = await (await fetch('http://127.0.0.1:9223/json/list')).json()
  const encoder = await connect(targets.find(({ id }) => id === target.targetId).webSocketDebuggerUrl)
  try {
    await encoder.call('Page.bringToFront')
    evidence.demo.capabilities = await encoder.evaluate(`({MediaRecorder:typeof MediaRecorder,webm:MediaRecorder.isTypeSupported('video/webm;codecs=vp8'),captureStream:typeof HTMLCanvasElement.prototype.captureStream})`)
    await encoder.evaluate(`(() => {
      const canvas=document.createElement('canvas');canvas.width=1366;canvas.height=768;document.body.append(canvas);
      window.__canvas=canvas;window.__ctx=canvas.getContext('2d');
      window.__stream=canvas.captureStream(0);window.__track=__stream.getVideoTracks()[0];
      window.__chunks=[];window.__recorder=new MediaRecorder(__stream,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:1000000});
      __recorder.ondataavailable=event=>{if(event.data.size)__chunks.push(event.data)};
      __recorder.start();
    })()`)
    let lastElapsed = frames[0].elapsed
    for (const frame of frames) {
      await sleep(Math.max(0, frame.elapsed - lastElapsed))
      await encoder.evaluate(`(async()=>{const image=new Image();image.src='data:image/jpeg;base64,${frame.data}';await image.decode();__ctx.drawImage(image,0,0);__track.requestFrame()})()`)
      lastElapsed = frame.elapsed
    }
    await sleep(200)
    const dataUrl = await encoder.evaluate(`new Promise(resolve=>{__recorder.onstop=()=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.readAsDataURL(new Blob(__chunks,{type:'video/webm'}))};__recorder.stop()})`)
    const video = Buffer.from(dataUrl.split(',')[1], 'base64')
    await fs.writeFile(path.join(output, 'demo-flow-silent.webm'), video)
    evidence.demo.path = 'demo-flow-silent.webm'
    evidence.demo.bytes = video.length
    console.log(`Video saved: ${video.length} bytes; ${frames.length} viewport frames.`)
  } finally {
    encoder.close()
    await browser.call('Target.closeTarget', { targetId: target.targetId })
  }
} catch (error) {
  fatal = error
  evidence.failure = String(error.stack ?? error)
  console.error(evidence.failure)
} finally {
  capturing = false
  if (frameLoop) await frameLoop.catch(() => {})
  await fs.writeFile(path.join(output, 'chrome-acceptance-evidence.json'), JSON.stringify(evidence, null, 2) + '\n')
  await browser.call('Browser.close').catch(() => {})
  page.close()
  browser.close()
}
if (fatal) process.exitCode = 1
