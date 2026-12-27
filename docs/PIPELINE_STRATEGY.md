# Educational video generation pipeline

[System design](SYSTEM_DESIGN.md) · Planning provider updated to Gemini following the pilot decision.

**Strategy v0.1 · Proposed implementation sequence · [Approved product requirements](PRD.md)**

**First milestone** — From one topic or supplied passage, produce a reviewable storyboard, timed narration, synchronized motion graphics and a validated vertical MP4. Run it locally without a dashboard, editor, publishing credentials or recurring scheduler. Save enough information to explain every scene and repeat a failed step without buying the same work again.

**The most important test** — Pause the Reel after each explanation. Can a reviewer point to the visual change that taught that idea? A polished animation that only repeats the words fails this test.

## 1. Build order

| Order | Build | Evidence required before moving on |
|---|---|---|
| A · Plan | Input, sources, script, scene plans and visual coverage checks | Five sample topics produce inspectable plans. A broken plan stops before voice generation. |
| B · Time | Per-scene narration, word alignment and caption cues | A reviewer can listen to one scene and follow the highlighted transcript. No guessed word timings remain in a final export. |
| C · Compose | React components driven by a shared frame timeline | Render one complete 45-second solar example. Muting it still leaves a legible explanation. |
| D · Verify | Encode, probe, inspect, store and replay | Five different examples pass review. A forced failure resumes without regenerating valid audio. |
| E · Integrate | Run the same stages through Express, MongoDB, BullMQ and Redis | A disconnected client can recover progress and obtain the same result. Then start the editor. |

Start each stage with recorded test inputs or synthetic fixtures. Use live providers only after the corresponding validation and recovery tests pass. The initial implementation can exercise the whole pipeline from a local TypeScript runner before adding infrastructure.

## 2. What moves through the pipeline

A **run** processes one immutable project revision. A **scene** has a stable ID independent of its position. A **cue** connects a phrase in the narration to the moment a graphic changes.

```mermaid
flowchart TD
  A[Topic or supplied text] --> B[Brief and evidence]
  B --> C[Script and claims]
  C --> D[Scene plans and phrase cues]
  D --> E{Plan valid and visuals available?}
  E -->|No| F[Repair affected scene or request review]
  F --> D
  E -->|Yes| G[Voice and word timing]
  E -->|Yes| H[Prepare visual assets]
  G --> I[Compile frame timeline and subtitles]
  H --> I
  I --> J[Render and encode]
  J --> K{Media checks pass?}
  K -->|No| L[Preserve diagnostics and stop release]
  K -->|Yes| M[Private MP4 and review report]
```

| Stage | Work and decision | Saved output |
|---|---|---|
| 01 Intake | Normalize prompt or text, audience, requested duration, voice, visual style and brand. Check provider availability and budget before paid calls. | brief.json |
| 02 Evidence | Separate supplied facts from generated claims. Capture source ID, relevant passage and provenance. Flag conflicts or missing support. | evidence.json |
| 03 Script | Use Gemini to draft one teaching objective, a hook, explanation and takeaway. Map each factual sentence to claim IDs. | script.json |
| 04 Storyboard | Assign one teaching point per scene, select an allowed component, specify start and end states and anchor changes to spoken phrases. | storyboard.json |
| 05 Preparation | Generate each approved narration segment with ElevenLabs. Obtain word timing or align the actual recording. In parallel, resolve allowed visual assets. | Scene audio, words.json and assets.json |
| 06 Timeline | Resolve cues, captions, pauses and scene offsets against measured audio. Check target duration before rendering. | timeline.json |
| 07 Composition | Use the same timeline for Remotion preview and export. Render React and SVG at fixed frame indices. Mix narration and encode with FFmpeg. | video.mp4 and poster.jpg |
| 08 Verification | Decode the output, check stream properties and timings, inspect representative frames, record flags and cost. | report.json and review images |
| 09 Delivery | Verify uploaded objects before marking completion. Return private object keys and the revision ID. Local runs can stop at disk. | manifest.json |

**Separate media readiness from editorial approval.** A topic without evidence can produce a marked draft for human review. Do not treat a model-generated citation as verification. Unsupported claims, unresolved visual mismatches or a failed media check block automatic release. This pipeline never posts to Instagram.

## 3. The first working example

Use “How do solar panels power a lamp?” for the first end-to-end run. Target 45 seconds with beginner vocabulary. These times are planning estimates. The recording determines the final cuts.

| Estimate | Teaching point | Visible change triggered by speech |
|---|---|---|
| 0–5 s | Connect the question to a familiar object | On “lamp,” highlight the unlit lamp inside a house. |
| 5–15 s | Light transfers energy to the cell | On “sunlight,” trace rays to a panel. Zoom into a labeled cell. |
| 15–25 s | A closed path allows current | On “closed circuit,” close the gap. Then show conventional current arrows around the circuit. |
| 25–35 s | An inverter converts DC to AC | On “direct current,” highlight the input trace. On “alternating current,” reveal the output trace. |
| 35–45 s | The connected system powers the lamp | Return to the original view, highlight the complete path and light the lamp. |

### Example scene contract

The planner selects from registered components. It may supply validated values and phrase anchors. It cannot emit executable React, arbitrary URLs or shell commands. IDs below are illustrative references to fixture records.

```json
{
  "sceneId": "inverter",
  "objective": "Distinguish the inverter input from its output",
  "claimIds": ["claim-04"],
  "narration": "The panels supply direct current. An inverter converts it into alternating current for the lamp.",
  "component": "signalComparison",
  "componentVersion": 1,
  "props": { "leftLabel": "DC input", "rightLabel": "AC output" },
  "cues": [
    { "phrase": "direct current", "occurrence": 1, "action": "highlightInput" },
    { "phrase": "alternating current", "occurrence": 1, "action": "revealOutput" }
  ]
}
```

Validate the schema with Zod and check semantic rules separately. Every claim reference must resolve or be explicitly marked unsupported. Each phrase occurrence must exist in the narration. Each action must be registered for the selected component. Validate these before synthesis. If a single repair attempt fails, identify the specific scene and stop the affected work.

### Visual coverage for the five pilot topics

| Topic | First reusable components | Reviewer question |
|---|---|---|
| Solar panels | Labeled diagram, path animation, signal comparison | Can I see where current changes form? |
| Internet | Network nodes and moving packets | Can I distinguish a request from its response? |
| AI learning | Prediction comparison and error chart | Can I tell how feedback changes a later prediction? |
| Blue skies | Ray and particle diagram | Are shorter and longer wavelengths shown scattering differently? |
| Rockets | Directional arrows and trajectory | Can I distinguish expelled gas from thrust on the rocket? |

Use illustrative labels for invented data. Start with deterministic 2D components. Add Three.js only for a scene whose depth or perspective changes what the viewer understands. If no component fits, record the missing capability and hold the scene for review.

## 4. Audio controls the clock

1. Estimate script length from the selected voice's observed speaking rate. For a first estimate at 140 words per minute, 45 seconds allows about 105 words before pauses. Leave space for visual explanations.
2. Synthesize complete thoughts with consistent voice settings. Keep an uncompressed working track at one sample rate. Preserve original narration and the mapping from normalized speech back to displayed text.
3. Store word start and end times relative to scene audio. Align phrases after normalizing punctuation, numbers and abbreviations. If the spoken phrase is missing or ambiguous, retry alignment or request review. Do not spread words evenly across the clip.
4. Build scene offsets from cumulative measured samples plus explicit pauses. Convert absolute cue times to frames once at 30 fps. Use adjacent scene boundaries and exclusive end frames to avoid overlaps and drift.
5. Group captions by meaning, wrap to at most two readable lines and keep them clear of diagrams and platform controls. Carry speech through a transition only when deliberately timed.
6. If runtime differs from the target by more than 10%, identify the scene causing the mismatch. Shorten or expand that narration with review, then regenerate that scene. Never truncate speech. Repeated misses require a decision before more paid work.

**Timing example** — A scene starts at 24.8 seconds. Its “alternating current” phrase starts 5.2 seconds into the audio. The output trace appears at 30.0 seconds, frame 900 using zero-based indexing. If an earlier scene grows by two seconds, the cue moves to frame 960 without another voice request.

## 5. Recovery and cost control

Keep a manifest per revision with input fingerprints, component and provider versions, artifact locations, checksums, stage attempts, elapsed time, usage and review reasons. Scope reuse to the owning workspace. Save completed artifacts before advancing the stage. Never mutate an approved export.

| Change or failure | Reuse | Repeat |
|---|---|---|
| Caption styling or brand color | Speech, alignment, timings | Composition, checks and upload |
| Scene order | Valid scene assets and speech | Recheck continuity, rebuild offsets, render and check |
| One sentence changes | Unaffected scenes | Check claims and cues, synthesize changed speech, rebuild timing and export |
| Voice changes | Script and compatible visual assets | All speech, alignment, timing and export |
| R2 upload fails | Validated local MP4 | Upload and verify only |
| Timeout after paid request | Request ID and prior checkpoints | Reconcile provider outcome first. If unknown, hold for review before resending. |

Start with one render at a time. Bound retries for transient errors, honor provider backoff and stop on invalid credentials, insufficient budget or cancellation. Record unknown prices separately from zero cost. No automatic paid runs until the owner sets a budget. Use private R2 keys scoped by workspace, project, revision and artifact. Retain source assets needed for future edits. Clean temporary working files within 24 hours after completion or failure.

## 6. Definition of done before the editor

- [ ] Run all five topics in English. Cover 30, 45 and 60 seconds across the set. Keep the original input, storyboard, timing file, export and report together.
- [ ] Reject a nonexistent cue and an unsupported component before any voice call. Show the affected scene ID and reason.
- [ ] Use FFprobe to verify 1080 × 1920, 30 fps, H.264 and AAC. Decode the full file and check for missing audio, broken assets and unintended blank frames.
- [ ] Check captions and visual cues at the beginning, middle and end against the actual speech. Sampled captions must fall within 250 ms. Review legibility on a phone.
- [ ] Have a teammate answer each topic's reviewer question with the video muted, then listen for factual accuracy, natural pauses and continuity. Record pass, revision needed or blocked for each scene.
- [ ] Change one sentence and compare provider logs. Only the affected scene should require new speech. Force a worker restart and failed upload to verify checkpoint recovery.
- [ ] Record time to preview, cost by provider, retries, peak memory and file size. Report unresolved costs and review flags. Apply the broader 20-prompt scorecard from the PRD during the team pilot.

## 7. First implementation task

Create the local planner and fixture set only. Define schemas for the brief, evidence, script and storyboard, plus a component registry with allowed actions. Start with the solar example and a deliberately broken copy. Produce a readable scene table and validation report from each. Then try the other four topics and list gaps in component coverage.

**Exit condition for this task** — The team can inspect what will be said, what will change on screen, which words cue that change and which claims need review before spending anything on narration or rendering.
