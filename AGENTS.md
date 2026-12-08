# AGENTS.md

## Language

- Write everything in English.
- This includes code, comments, documentation, commit messages, task assignments, progress updates, and final reports.

## Delegation

- The primary agent must delegate all implementation, modification, testing, research, and review work to subagents.
- The primary agent acts only as a coordinator: define tasks, assign them, review returned results, and report the outcome.
- The primary agent must not directly edit code or project files.
- Give each subagent a clear scope, expected output, and verification criteria.
- Avoid overlapping file ownership when multiple subagents work in parallel.

## Model Selection

- Select the model and reasoning level independently according to task complexity.
- Use a general-purpose workhorse model, such as GPT-5.5 or its current equivalent, for routine coding, small edits, tests, and straightforward fixes.
- Use a stronger reasoning model for architecture, creative exploration, ambiguous product decisions, complex debugging, or other tasks requiring deeper thinking.
- Prefer the least expensive model that can reliably complete the assigned task.

## Product Architecture

- Build the software so physical hardware can be integrated without rewriting the core beat-making logic.
- Keep input handling behind a shared adapter or event interface.
- Browser input and future hardware input must call the same beat, recording, and audio commands.
- Keep audio scheduling, UI state, beat data, and input adapters separated.
- Maintain the beat structure across browser and hardware workflows: 4 core tracks (hardware-mapped) plus up to 4 user-added browser tracks, 16 steps each.

## Current Development Phase

- The current implementation is React-based.
- For the initial prototype, use MacBook trackpad pointer or click events on the virtual Tap Pad as the beat input.
- Do not attempt raw trackpad contact sensing or native trackpad haptic control.
- Physical hardware integration is planned for approximately Week 3.
- Until then, preserve hardware-ready interfaces but prioritize the complete browser flow: tap, record, quantize, edit, and replay.
