# AI Video Generator
**Product requirements · v1.0 · Internal MVP · Approved**

[System design](SYSTEM_DESIGN.md) · Planning provider updated to Gemini following the pilot decision.

[Next document — Generation pipeline strategy](PIPELINE_STRATEGY.md)

**Product decision** — Build a private tool that turns a topic or supplied text into a narrated educational Reel. First prove that the visuals explain the narration. Then let creators reuse the same workflow to plan, approve and publish a daily series on Instagram.

**Review guide** — Start with the [example](#1-a-day-in-the-product), [scope](#2-scope-and-success) and [pilot defaults](#12-pilot-defaults). The [release tests](#10-release-tests) define what the team needs to see before trusting automation. Numerical targets, limits and defaults are proposals for the pilot.

## 1. A day in the product

A creator enters “Explain how solar panels power a home to a beginner in 45 seconds.” They select a voice, listen to a sample, choose animated diagrams and generate a draft. The editor shows a vertical preview, a transcript and a list of scenes. Selecting a sentence jumps to its scene.

| Approximate time | What the viewer hears | What the viewer sees |
|---|---|---|
| 0–5 s | How can sunlight switch on a lamp? | A dark lamp beside a house with rooftop panels |
| 5–15 s | Sunlight gives electrons energy in the solar cells. | Zoom into one cell. Incoming light and mobile charges have distinct labels. |
| 15–25 s | The cell separates charges. A connected circuit lets current flow. | The circuit closes and arrows mark the current path. |
| 25–35 s | An inverter turns direct current into alternating current. | A labeled inverter connects a steady DC trace to an alternating AC trace. |
| 35–45 s | That electricity can power the lamp. | Return to the same house. The lamp lights up as the path is highlighted. |

The creator changes the inverter explanation. The app updates its narration, timing and captions, keeps the other scenes and flags the previous export as outdated. The creator previews the new cut, renders the MP4, reviews the Instagram caption and schedules it for 6 PM local time.

They then choose **Create a series**, enter “Everyday energy,” review seven suggested topics and enable daily drafts. Tomorrow's draft appears in the approval queue. If nobody approves it, the slot is skipped and the creator receives an alert.

## 2. Scope and success

**Audience** — The owner and invited teammates creating short educational content. Each person can test the entire workflow without connecting Instagram until they want to publish.

| Included in the internal MVP | Deferred |
|---|---|
| English, vertical 9:16, target lengths of 30, 45 or 60 seconds | Other languages, long-form and horizontal exports |
| Prompt or pasted text, editable scripts, source notes, narration, synchronized subtitles | PDF, URL and long-video ingestion, voice cloning |
| Animated diagrams, infographics and kinetic text, basic branding | General-purpose timeline editor, avatars, cinematic video generation |
| Single video, editable series, daily scheduling, optional automatic publication | Multiple social networks, performance analytics, agency collaboration |
| Invited users, operational usage and cost records | Public signup, pricing, subscriptions, payments, credits and marketing site |

**Pilot scorecard** — Record results by video version, including failures and retries. A publishable video must be accurate, understandable without extra context, visually aligned with narration and free of clipping or missing audio.

| Measure | Proposed pilot target |
|---|---|
| First-draft usefulness | At least 16 of 20 distinct prompts rated publishable with minor edits by a teammate. Minor means under five minutes of edits in the app. |
| Generation reliability | At least 19 of 20 valid requests produce playable exports without manual recovery |
| Time to preview | Median under five minutes for a 45-second video on the recorded test machine with one active render |
| Publishing reliability | Seven consecutive daily test slots with the expected outcome for each, zero duplicates and zero unapproved posts |
| Cost visibility | Every generation records provider usage, retries, render time and output size. Unknown prices are marked unavailable. |

Public launch is outside this review. Use the pilot data to decide whether to expand.

## 3. Access and screens

**Admin** — Invite or disable members, revoke sessions, inspect job failures and aggregate usage, set spend limits and pause all publishing. Admin status alone does not grant access to another user's drafts or publishing rights.

**Creator** — Manage own projects, brand settings, Instagram connection, schedules and automations. Each member starts with a private workspace. Shared editing and cross-member approvals are deferred.

| Screen | Essential interactions |
|---|---|
| Invitation and sign-in | Accept a single-use invitation, set password, sign in or out, reset password. Explain expired links and provide a recovery path. |
| Dashboard | Start a video or series, resume drafts, see jobs, approvals, next posts and failures. Show a sample prompt on first visit. |
| Create | Enter topic or text, audience, length, style and voice. Preview voice samples, choose subtitles and optional brand settings. Preserve inputs on errors. |
| Editor | Play, pause, seek by scene, edit narration and visuals, reorder/add/remove scenes, regenerate a scene, undo unsaved changes and export. |
| Library | Browse thumbnails, filter by status, reopen, duplicate, download and delete. Warn about scheduled dependencies. |
| Planner and calendar | Review topics, edit or reorder episodes, view dates and time zone, approve, reschedule, skip or cancel. Distinguish draft, scheduled, published and failed. |
| Automations | Configure cadence, destination and approval policy. Show next run, remaining topics, last outcome, pause and resume. |
| Settings | Manage profile, logo, colors, approved fonts, Instagram connection and notification preferences. |
| Admin | Manage invitations, usage, queue health and global publishing pause. Hide secrets and raw provider responses. |

Provide keyboard navigation, visible focus, labeled controls, readable contrast and text status alongside color. Prioritize desktop editing and mobile preview and approval. Every long-running action must survive a browser refresh.

## 4. From prompt to MP4

1. **Validate input.** Require a nonempty topic or text, audience, supported duration, style and voice. Default to beginners, 45 seconds, animated diagrams and subtitles on. Offer five configured English voices where available. Explain missing provider configuration before charging for a job.
2. **Prepare the script.** Use Gemini to write a hook, one central explanation and a closing takeaway. Preserve the meaning of pasted text. Store supplied material separately from generated claims. Show source notes alongside the script.
3. **Check claims.** Associate factual claims with supplied evidence or retrieved references the system actually inspected. Show links or source excerpts. Flag unsupported claims, conflicts and stale time-sensitive material. Never invent citations. Allow clearly labeled draft previews while unresolved. Block automatic publication until resolved. If retrieval is unavailable, use supplied material or require human verification.
4. **Plan the scenes.** Request structured output with stable scene IDs, narration, intended teaching point, approved component, assets, parameters and transition. Validate with Zod. Reject unknown components and arbitrary executable code. Retry malformed plans once, then show a repairable error.
5. **Generate narration.** Use ElevenLabs for each scene. Obtain or derive speech timing and align captions to spoken words. Fit the story to the requested duration by rewriting or asking for edits. Never cut off speech to meet a target.
6. **Compose visuals.** Map each teaching point to a reusable React component. Use narration timing to trigger motion. Start with labeled arrows, process diagrams, counters, charts, comparisons, timelines and highlights. Use Three.js only where depth aids understanding. If a visual cannot explain the claim, mark the scene for review.
7. **Preview and edit.** Use Remotion Player for preview. Persist edits with revision checks. Reuse unchanged assets. Recompute downstream timing after narration edits. Reordering scenes preserves their content. Warn before discarding work or replacing an edited scene.
8. **Render and validate.** Render with Remotion and FFmpeg. Target 1080 × 1920, 30 fps, H.264 video and AAC audio in MP4. Verify duration, decodability, audio presence, caption boundaries and asset availability. Review text placement against a configurable social UI overlay. Save the final file and thumbnail to private R2 storage. Enable download independently of Instagram.

**Audio and branding** — Support a logo, colors and approved fonts. Background music defaults off. When enabled, use authorized audio and lower its volume under speech. A failed optional track must never silently replace narration.

**Version rule** — A finished export is immutable. Approval binds the exact export, caption and destination. Changing any of these invalidates approval and holds the affected post. A late render may finish but cannot replace a newer revision. Already published posts remain unchanged.

## 5. Instagram publishing

**Connect** — Use Meta's official Instagram authorization flow for an eligible professional account. Keep it separate from application login. Show the connected handle, connection health and disconnect control. Explain eligibility problems and keep MP4 download available. Start with one destination per creator.

**Prepare** — Suggest an editable caption and hashtags. Show the final export, caption, handle, date and time zone together. Provide **Post now**, **Schedule** and **Cancel**. Post now requires an explicit confirmation. Scheduling a reviewed export counts as approval for that version and destination.

**Execute** — The server owns the schedule. Prepare the media near the due time using a narrowly scoped, expiring URL that remains valid for ingestion. Check processing status before publishing. Recheck approval, account identity, connection, pause state and cancellation immediately before submission. Record external IDs, timestamps and a post link when available.

**Recover** — On revoked access, stop dependent publishing and request reconnection. A different account requires fresh approval. On an ambiguous response after submission, reconcile with provider state before any retry. If the outcome cannot be established, mark it for human review. Never blindly resubmit. Cancellation after submission cannot guarantee withdrawal.

**Integration gate** — Confirm current permissions, review requirements, media constraints and account eligibility with Meta before live tests. Use simulated responses until an authorized test destination is available. No real account is connected by this document.

## 6. Series and daily automation

A series stores niche, audience, style, voice, brand, topics and exclusions. Generate a seven-day or 30-day editable plan. Compare proposed topics with upcoming and published items. Flag similar topics and let the creator replace or explicitly retain them.

| Mode | Generation | Publishing |
|---|---|---|
| Manual | On demand | Creator posts or schedules a reviewed version |
| Approval required · default | Prepare the next draft automatically | Only approved versions publish. Skip an unapproved slot. |
| Automatic · opt-in | Prepare the next draft automatically | Publish only if all content, media and connection checks pass |

- Require a named destination, local posting time, IANA time zone, start date and optional end date. Support daily or selected weekdays. Show the next three scheduled times before enabling.
- Prepare the draft 24 hours ahead where possible. For a nearer first slot, start immediately and warn if time is short. Avoid generating an entire month of paid media upfront.
- Store UTC execution times alongside the local schedule. For a missing daylight-saving time, use the next valid local time. For a repeated time, run once.
- Assign one durable slot per automation and local occurrence. Repeated scheduler ticks, restarts and concurrent workers must reuse the same slot.
- Pause stops new runs and holds pending posts for that automation. Resume starts with the next future slot. Never backfill missed posts automatically. Exhausted plans pause and prompt the owner to add topics.
- If a draft is late, blocked or unapproved at the selected time, skip and notify. A ready post delayed by infrastructure may start up to 15 minutes late, then requires manual rescheduling.
- Send in-app notifications for drafts ready, skipped slots, publication results and reconnect requests. Offer email reminders when a sender is configured.
- Require a successful reviewed test post before enabling automatic publication for that account. Show how to pause it and record who enabled it.

## 7. Architecture and technology decisions

Use a TypeScript monorepo with pnpm workspaces. Separate the web app, API and workers so rendering can continue independently of browser sessions.

| Area | Decision |
|---|---|
| Web | Next.js App Router, React, Tailwind CSS, shadcn/ui, Lucide React |
| Client data | Redux Toolkit for editing state and undo history, TanStack Query for server state, React Hook Form and Zod for forms |
| API | Node.js, Express, REST, Socket.IO for progress, Pino for structured logging |
| Identity | JWT access and refresh tokens, Argon2id password hashing, invite-only access |
| Persistence | MongoDB with Mongoose, local Docker for development and Atlas for shared testing |
| Jobs | BullMQ and Redis for scheduling, retries and worker queues |
| Generation | Gemini API with structured output, ElevenLabs narration |
| Media | Remotion, React, SVG, Remotion Player, FFmpeg, Three.js with React Three Fiber for selected scenes |
| Storage and publishing | Cloudflare R2 Standard through the S3-compatible SDK, Meta Instagram API |
| Development | GitHub, Docker Compose, local rendering first, always-on workers for unattended tests |

**Request flow** — Express authenticates, authorizes, validates and saves the request. It returns a job ID immediately after durable acceptance. Workers read IDs from BullMQ, update MongoDB and emit progress through Socket.IO. The web app reloads canonical state via REST on reconnect. Reconcile accepted jobs that did not reach Redis. MongoDB owns schedules and job history. Redis can be rebuilt from pending work.

**Suggested workspace layout** — Use `apps/web`, `apps/api`, `apps/worker` and shared packages for database models, validation, types, configuration, AI generation, rendering and provider integrations.

## 8. Data and API contracts

### MongoDB collections

All private records include workspace ownership and timestamps. Store media by object key, never by permanently public URL. Reference large or independently changing records by ID.

| Collections | Required data and constraints |
|---|---|
| users, workspaces, invitations, sessions | Normalized unique email, role, status, password hash, expiring invite and session records |
| projects, videoVersions, assets | Owner, prompt, source evidence, ordered scene documents, revision, timing, media keys and validation results. Unique project and revision pair. |
| brandKits, socialAccounts | Brand defaults, provider account ID, encrypted authorization data, expiry and connection health |
| contentPlans, automations | Ordered topics, similarity decisions, cadence, zone, approval policy, next run and pause reason |
| jobs, scheduledPosts, publishAttempts | Idempotency key, state, attempts, revision, destination, approval, due time and provider IDs. Unique automation occurrence for recurring posts. |
| usageEvents, notifications, auditEvents | Provider units, cost estimate, job ID, event type, actor and time. Exclude credentials. |

Index workspace and updated time for the library, state and due time for scheduled work, and workspace and project for version history. Enforce expiration in application logic even before database cleanup.

### REST interface

Proposed routes under `/api/v1`. Validate all requests and responses with shared schemas. Require authorization on every private resource and an idempotency key for chargeable operations and publication.

| Method and path | Behavior |
|---|---|
| POST /invitations, /auth/register, /auth/login, /auth/refresh, /auth/logout | Admin invitation, account activation and session lifecycle |
| POST /auth/forgot-password, /auth/reset-password | Request and consume a one-time reset link |
| GET, POST /projects | Paginated library and draft creation |
| GET, PATCH, DELETE /projects/:id | Read, revision-checked update and dependency-aware deletion |
| POST /projects/:id/generate, /projects/:id/render | Queue draft generation or export of a specified revision |
| POST /projects/:id/scenes/:sceneId/regenerate | Replace only the requested scene and dependent timings |
| GET /jobs/:id, POST /jobs/:id/cancel | Read persisted status or request cancellation |
| GET /assets/:id/download | Verify access and return a short-lived signed URL |
| GET /instagram/connect, /instagram/callback, DELETE /instagram/connection | Begin authorization, verify callback or disconnect |
| POST /posts, GET /posts | Submit an immediate or scheduled post and list calendar entries |
| PATCH /posts/:id, POST /posts/:id/approve, /posts/:id/cancel | Reschedule, approve an exact revision or cancel |
| POST /plans, PATCH /plans/:id | Generate topics and save plan changes |
| GET, POST /automations, PATCH /automations/:id | List, configure, pause or resume recurring work |

Example generation request for a saved project, followed by its HTTP 202 response

```json
{
  "revision": 3,
  "targetSeconds": 45,
  "style": "animated_diagram",
  "voiceId": "voice_01",
  "subtitles": true
}
```

```json
{
  "jobId": "job_42",
  "projectId": "project_12",
  "revision": 3,
  "status": "queued"
}
```

Use HTTP 400 for invalid inputs, 401 for expired authentication, 403 for denied actions, 409 for stale revisions and 429 for rate limits. Return a safe message, error code, request ID and retryability. Socket events carry job ID, stage, sequence number and optional measured progress. Ignore older events. Show stage names when percentages are unavailable.

## 9. Reliability, privacy and operating costs

- **Sessions** — Use short-lived access tokens and rotating refresh tokens in HTTP-only secure cookies. Protect state changes against CSRF. Revoke sessions on logout, password reset or disablement. Rate-limit login, invitations and generation.
- **Isolation** — Check ownership for HTTP requests, socket subscriptions, worker output and signed downloads. Keep provider keys server-side. Verify OAuth state, encrypt tokens at rest and redact logs. Treat prompts, retrieved material and model responses as untrusted data.
- **Recovery** — Track queued, running, succeeded, failed and cancelled jobs separately from post status. Retry transient generation failures with bounded backoff and checkpoint reuse. Stop on permanent validation failures. Cancellation prevents later publication and further chargeable steps wherever possible.
- **Budget** — Start with one concurrent render. Track AI usage, voice units, bytes and render time. Allow an admin to set a daily provider spend ceiling. Stop new paid work at the ceiling and alert the team. Reserve estimated cost before concurrent calls where rates are known. Surface missing rates and require manual authorization for unpriced automatic jobs.
- **Storage** — Keep working files local to the worker. Remove temporary files within 24 hours after completion or failure. Retain editable assets and exports until deletion during the pilot. Alert at 80% of the configured storage allowance. Require cancellation of dependent posts before deleting referenced media. Deleting a project does not remove a published Reel.
- **Operations** — Monitor queue age, stuck jobs, render errors, reconnect needs, publish results and storage. Provide a global publishing pause checked immediately before submission. Test database restore and restart recovery before unattended operation.

## 10. Release tests

Run unit tests for schemas, timing, recurrence and authorization. Use mocked providers for failure cases, fixture media for rendering checks and an explicitly authorized account for live publication. These are acceptance criteria, not test results.

| ID | Scenario | Required result |
|---|---|---|
| AT-01 | Use an expired invite, revoke a session and attempt cross-user access by ID or socket | All unauthorized actions denied, no file links leaked |
| AT-02 | Generate explainers about the internet, solar panels, AI learning, blue skies and rockets | Each has distinct teaching visuals, understandable narration and a playable vertical export |
| AT-03 | Inspect speech, subtitles and diagrams at the beginning, middle and end | Captions within 250 ms of speech at sampled points. No obscured labels, blank scenes or clipped speech. Duration within 10% of target or flagged for review. |
| AT-04 | Edit one scene after approval and finish an older render late | Reuse unaffected assets, update timing and hold publication until reapproved. Older output cannot overwrite the edit. |
| AT-05 | Refresh mid-render, restart a worker and submit the same request twice | Recover job progress and produce one active version without duplicating completed provider steps |
| AT-06 | Return malformed scene instructions, an unsupported fact or a missing asset | Explain the issue and block unattended posting. No generated code runs. |
| AT-07 | Download without Instagram, then connect an eligible account and confirm a test post | Download works independently. Exactly one Reel appears at the chosen destination with the reviewed caption. |
| AT-08 | Revoke account access or simulate a timeout after submission | Hold or reconcile the post and notify the owner. No blind resubmission. |
| AT-09 | Simulate seven daily slots including an unapproved draft, paused run and missed deadline | Only eligible slots publish. Every skipped or held slot has a visible reason. |
| AT-10 | Replay scheduler ticks, restart Redis and test both daylight-saving transitions | At most one post per intended occurrence, matching calendar preview |
| AT-11 | Hit the spend ceiling and cancel a pending generation | Stop new paid work, preserve the draft and explain recovery |
| AT-12 | Delete a scheduled project and inspect storage cleanup | Require dependency resolution, remove unreferenced assets and preserve unrelated projects |

## 11. Delivery sequence

| Milestone | Exit condition |
|---|---|
| 1. Prove the video engine | Five sample topics pass visual review and export checks. Record cost and timing. Check Remotion eligibility and start Meta setup early. |
| 2. Private application | Invited creators can sign in, generate, leave and return, preview and download their own work. |
| 3. Editing and branding | Scene edits, revision safety and selective regeneration pass across the three styles. |
| 4. Instagram publishing | Authorized test account passes manual publishing, scheduling, disconnect and failure recovery tests. |
| 5. Daily series | Calendar and approval mode pass simulated edge cases and a seven-day supervised pilot. Enable full automation per account only after review. |

Measure the scorecard before expanding scope. No payment integration or public release is scheduled.

## 12. Pilot defaults

| Topic | Proposed starting decision | Why it matters |
|---|---|---|
| Team visibility | Private projects per member, one Instagram destination each | Shared brand accounts would require workspace roles and approval delegation. |
| Editorial control | Approval required by default, skip missed approvals, explicit opt-in for automatic posting | Sets who can publish and when. |
| Research | Start with creator-supplied sources and human verification. Select a retrieval service before unattended research on new topics. | Automatic posts need traceable evidence. |
| Spending | Record costs from day one. Owner sets a daily budget before unattended generation. | No paid service budget has been agreed. |
| Retention | Remove temporary files after 24 hours, retain saved projects until deleted | Preserves edits while keeping working storage small. |
| Deployment | Local pilot first, then an always-on host for scheduling | A sleeping development machine cannot meet a daily schedule. |

**External dependencies to verify before implementation and live testing**

- [Remotion license FAQ](https://www.remotion.dev/docs/license/faq) — confirm organization size and automation use before assuming free rendering.
- [Meta Instagram API](https://developers.facebook.com/docs/instagram-platform/) — confirm login flow, permissions, test accounts, review and publishing requirements.
- [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/) — use R2 Standard and check the current allowance before setting alerts.
- [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing) and [ElevenLabs pricing](https://elevenlabs.io/pricing) — select models and voice rights, then calibrate cost estimates with actual pilot usage.
