# AI Video Generator · System design

**Version 1.0 · Approved architecture for the internal pilot**

[Product requirements](PRD.md) · [Pipeline strategy](PIPELINE_STRATEGY.md) · [Local setup](../README.md) · [Solar reference video](../samples/solar/Solar-with-Brian.mp4)

[API design](API_DESIGN.md) · [OpenAPI](openapi.json) · [MongoDB design](DB_DESIGN.md)

**Design decision** — Keep one TypeScript application with separate processes for the web UI, API and background work. Build and test the reusable video renderer locally before introducing hosted infrastructure. The same validated timeline should drive the browser preview and the exported video.

**What success looks like** — A creator enters a topic, checks the explanation, previews a narrated animation, revises one scene and downloads a Reel. Later, the creator can connect a professional Instagram account and schedule a reviewed export or opt into a recurring series. A browser refresh must never lose work or cause a second post.

## 1. Current system and gaps

| Capability | Running in this repository | Target |
|---|---|---|
| Plan | [CLI](../apps/cli/main.ts) calls Gemini. [Zod schemas](../packages/planner/index.ts) check scenes, claims, references and speech cues. | Reuse the planner behind a job API. Attach review decisions to immutable revisions. |
| Narrate | ElevenLabs produces MP3s and character timings. Local cache reuses identical requests. Brian is the fallback voice. | Keep scene reuse inside each workspace. Align spoken and displayed text, then measure decoded audio. |
| Animate | [Solar](../samples/solar/reel.py) and [Excel](../samples/vba-test/render.py) use custom Python drawing code. Solar uses fixed scene offsets and word groups. | React and SVG components take typed inputs and frame numbers. The compiler computes timings from audio. |
| Deliver | Local files, sample MP4s and captions | Private Cloudflare R2 assets, signed preview and download links |
| Team and publishing | No shared backend or publishing service yet | Invites, private projects, approvals, calendar, Meta publishing and recurring jobs |

The solar video sets the visual standard. Its six visual beats came from three narration clips. A scene therefore needs to support several visual changes during one recording. One sentence should not force a new recording or a full scene transition.

**Scope** — English, 9:16, 30/45/60-second targets, one connected Instagram destination per creator. No billing, public registration or multi-platform publishing in the pilot. Gemini replaces the original OpenAI planning choice. ElevenLabs remains the narration provider.

## 2. System architecture

```mermaid
flowchart TB
    Creator[Creator or admin] --> Web[Next.js web app]
    Web -->|REST commands and reads| API[Express API]
    API -->|Socket.IO progress| Web
    API --> DB[(MongoDB)]
    Scheduler[Schedule and recovery process] <--> DB
    DB -->|Pending dispatch records| Relay[Queue dispatcher]
    Relay --> Queue[(Redis and BullMQ)]
    Queue --> Plan[Planning and narration worker]
    Queue --> Render[Render and quality worker]
    Queue --> Publish[Publishing worker]
    Plan --> Gemini[Gemini]
    Plan --> Speech[ElevenLabs]
    Plan --> R2[(Private R2 storage)]
    Plan --> DB
    Render <--> R2
    Render --> DB
    Publish --> DB
    Publish --> Meta[Instagram API]
    Meta -->|Temporary media access| R2
    Web -->|Signed media requests| R2
```

| Boundary | Responsibility | Important constraint |
|---|---|---|
| Next.js, React, Tailwind, shadcn/ui | Creator interface, editor and Remotion Player | Redux Toolkit holds unsaved editing state. TanStack Query holds server records. No provider secrets in the browser. |
| Express and Socket.IO | JWT sessions, Zod validation, authorization, commands, status and media access | Only the API can grant a client access to a workspace or signed asset. Socket events are hints. REST recovers current state. |
| MongoDB and Mongoose | Authoritative project revisions, job state, approvals, posts and usage | Persist work before returning HTTP 202. No large audio or video blobs. |
| Redis and BullMQ | Route work, delay retries and enforce concurrency | Queue entries contain IDs. Rebuild missing work from MongoDB. |
| Workers | Provider calls, rendering, verification and publishing | Separate queues prevent a long export from delaying a scheduled post. Start with one active render. |
| Cloudflare R2 | Original files, narration, caption files, thumbnails and verified exports | Store object keys in MongoDB. Issue expiring links only when needed. |

**Deployment sequence** — Today the CLI and filesystem supply the entry point and persistence. Next, run the same domain code from the CLI with a local renderer. For team testing, introduce the web app, API, MongoDB replica set, Redis and R2. Run the schedule process and workers on an always-on host before enabling unattended posts. A single worker service can initially run the dispatcher, scheduler and separate queue consumers. Split compute-heavy rendering onto its own host if measurements justify it.

## 3. From a topic to an approved export

```mermaid
sequenceDiagram
    actor C as Creator
    participant A as API
    participant D as MongoDB
    participant W as Workers
    participant G as Gemini
    participant E as ElevenLabs
    participant S as Media store
    C->>A: Generate from revision 3
    A->>D: Save job and dispatch record together
    A-->>C: 202 with job ID
    D-->>W: Dispatch through BullMQ
    W->>G: Brief, evidence and allowed components
    G-->>W: Script and storyboard
    W->>D: Save validated draft, warnings and claims
    C->>A: Review draft and authorize narration
    A->>D: Verify revision and record decision
    D-->>W: Dispatch approved narration
    loop Each changed scene
        W->>E: Text and selected voice settings
        E-->>W: Speech and alignment
        W->>S: Store recording and timing data
    end
    W->>D: Save compiled timeline and duration warnings
    C->>A: Request export of reviewed revision
    A->>D: Create render job and dispatch record
    D-->>W: Dispatch render
    W->>S: Fetch inputs and store verified MP4
    W->>D: Commit asset reference and job result
    C->>A: Request playback or download
    A-->>C: Short-lived authorized URL
```

The queue relay is abbreviated in the sequence. The creator can leave the app at any step. On reconnect the UI reads the project revision and job status before resubscribing.

### Three independent checks

1. **Structure** — Reject missing or duplicate IDs, invalid references, unknown actions, unsupported components and cue phrases that do not occur in the narration. Allow one Gemini repair attempt. Do this before spending voice credits.
2. **Explanation** — Flag unsupported claims, ambiguous evidence and visual mismatches. Reviewers can correct the script and supply excerpts. The solar draft initially assumed every lamp needed AC. The reviewed version specifies a wall-powered lamp. A valid JSON response cannot establish that a claim is true.
3. **Release** — Validate the rendered artifact and check the exact approved version, caption and destination before publishing. A creator may listen to an unverified draft. Unresolved claims block unattended publication. Review for narration does not authorize an Instagram post.

### Edits and reuse

Every saved edit creates a child revision. Keep stable scene IDs across revisions. An export always points to the revision that produced it. If revision 4 finishes after the creator has moved to revision 5, keep revision 4 in history and leave revision 5 current.

| Change | Reuse | Recompute |
|---|---|---|
| Logo color or subtitle font | Audio, alignment and scene timings | Preview, export and quality checks |
| One narration sentence | All unchanged audio clips and assets | Affected claims, cues, speech, subsequent offsets and export |
| Reorder scenes | Scene recordings and assets | Continuity review, offsets, transitions and export |
| Change voice | Storyboard and visual assets | Speech for all scenes, captions, timeline and export |
| Instagram caption or destination | Verified MP4 | Publication approval only |
| Upload failure | Verified local file | Upload and integrity check |

## 4. Motion graphics and synchronization

The next implementation is a **timeline compiler**. It takes a validated plan, measured audio, character timing and selected style. It outputs a list of frame intervals, captions and component actions. The renderer consumes that list without calling AI providers.

```mermaid
flowchart LR
    P[Storyboard] --> T[Timeline compiler]
    A[Decoded speech and alignment] --> T
    C[Component registry and brand] --> T
    T --> V[Versioned timeline]
    V --> R[Shared React composition]
    R --> B[Remotion Player]
    R --> F[Remotion export and FFmpeg]
    F --> Q[Decode and quality checks]
```

**Implementation gap** — The existing registry validates names and allowed actions. It does not yet draw anything. Add a component version, input schema, layout rules, permitted actions and React implementation for each supported visual. The planner may choose registered IDs and bounded parameters. It cannot supply executable code, file paths or arbitrary remote resources. Use deterministic seeds, bundled fonts and frame-based animation. A component without a renderer blocks export and identifies the scene that needs attention.

**First component set**

| Solar beat | Current planning primitive | Reusable behavior to implement |
|---|---|---|
| Sun over the house | labeledDiagram | Highlight roof and destination lamp |
| Panel absorbs sunlight | rayDiagram | Animate incident rays and show directional current |
| Plug enters socket | labeledDiagram | Add a typed plug-and-socket illustration and connection action |
| Inverter | signalComparison | Show constant DC input and alternating AC output on separate labeled traces |
| Switch closes | pathAnimation | Close the circuit gap before enabling current animation |
| Lamp glows | labeledDiagram | Reveal light and heat using separate cues |

The plug and switch require richer scene instructions than today's three-scene solar JSON. Extend its storyboard with explicit visual beats before claiming visual parity. Start with 2D components. Introduce Three.js for explanations that need depth.

**Proposed compiled event** — The solar example's second recording starts at 7.198 seconds. The phrase “inverter” begins 3.321 seconds into that recording. With no extra gap, that cue starts at 10.519 seconds, frame 316 at 30 fps.

```json
{
  "schemaVersion": 1,
  "sceneId": "transform",
  "component": "signalComparison",
  "componentVersion": 1,
  "props": { "inputLabel": "DC", "outputLabel": "AC" },
  "cue": {
    "phrase": "inverter",
    "occurrence": 1,
    "action": "revealOutput",
    "localSeconds": 3.321,
    "absoluteFrame": 316
  }
}
```

**Timing rules**

- Decode all speech to one PCM sample rate. Count samples including intentional pauses. Map spoken forms such as “F five” to displayed forms such as “F5”. If alignment is incomplete, hold the affected scene for review.
- Match the requested phrase occurrence within its scene. Add the actual scene start and round to the nearest absolute frame once. Use inclusive starts and exclusive ends. Never add rounded clip durations to calculate later offsets.
- Generate word highlights and SRT cues from the same timing data. Keep captions to two readable lines, clear of diagrams and social controls. Test on a phone.
- Use the PRD's ±10% duration tolerance. The solar pilot produced 23.034 seconds of speech for a 30-second request. Flag it and let the creator accept the shorter draft or expand the script. Preserve the last spoken word.
- Verify H.264 video at 1080 × 1920 and 30 fps, AAC stereo, non-silent audio, readable captions, missing frames and end-to-end decoding. Include a standalone audio preview and visible level meter for troubleshooting. Keep a verified MP4 separate from playback-device diagnostics.

## 5. Persistence and ownership

All content records carry workspace ID, creator ID and timestamps. Derive workspace membership from the session. Validate relationships on writes and scope every lookup, including cache hits, to the authorized workspace.

| Collection | Main fields | Index or invariant |
|---|---|---|
| users, invitations, sessions | Normalized email, account status, role, token digest, expiry | Unique email and single-use invite. Enforce expiry on read. |
| workspaces, projects | Owner, title, currentRevision, brandKitId | Workspace and last update. Advance head only when expected revision matches. |
| videoVersions | Project, revision, parent, brief, evidence, claims, ordered scenes, provider settings, schema versions | Unique project and revision. Keep snapshots immutable. |
| assets | Key, type, checksum, byte size, measured duration, status, originating job | Unique storage key. Reference existing assets from multiple revisions. |
| jobs, dispatches | Stage, revision, attempt, lease, next run, state, progress sequence, failure reason | Unique workspace, operation and idempotency key. Index due work and expired leases. |
| approvals | Actor, purpose, revision, export checksum, caption digest, destination, timestamp | Separate narration and publication decisions. Record revocation. |
| contentPlans, automations | Topics, exclusions, local schedule, IANA zone, approval mode, paused state | Index enabled schedules by next UTC run. |
| socialAccounts | Provider account ID, handle, token reference, expiry, connection status | One active destination per creator in pilot. |
| scheduledPosts, publishAttempts | Slot, version, account, approval, due time, external media and post IDs, outcome | Unique automation and local occurrence for recurring slots. Query state and due time. |
| usageEvents, auditEvents | Provider units, estimated cost, stage, job, attempt, actor, outcome | Keep usage per attempt and record unknown prices explicitly. |

Use keys such as `workspaces/{workspaceId}/projects/{projectId}/revisions/{revision}/assets/{assetId}.mp4`. Generate IDs server-side. Verify object integrity before updating the record to ready. Store private originals and exports until deletion during the pilot. Remove temporary render files within 24 hours. Clean abandoned uploads only after confirming no live job or revision references them.

## 6. API and job reliability

Route names below are proposed under `/api/v1`. See [PRD section 8](PRD.md#8-data-and-api-contracts) for the wider interface.

| Operation | Contract |
|---|---|
| POST /projects/:id/generate | Validate brief, expected revision and Idempotency-Key. Return HTTP 202 with jobId and revision. |
| PATCH /projects/:id | Supply expected revision. Return the new revision or HTTP 409 on concurrent edits. |
| POST /projects/:id/narrate | Verify review fingerprint, revision, speaker settings and available budget. Return a job ID. |
| POST /projects/:id/render | Freeze timeline and asset references, then enqueue export. |
| GET /jobs/:id and POST /jobs/:id/cancel | Recover state or request cooperative cancellation. |
| GET /assets/:id/download | Verify workspace and ready status before issuing a short-lived link. |
| POST /posts and POST /posts/:id/approve | Bind destination, caption and verified revision. Confirm immediate or scheduled publication. |

**Job dispatch** — Commit the job and a pending dispatch record in one MongoDB transaction. The dispatcher enqueues the job ID and marks the dispatch sent. If it crashes between those steps, replay can enqueue the same logical job. The worker must atomically claim a lease on an eligible job. Only the current lease holder may checkpoint or finalize it. Compare the request payload digest on idempotency-key reuse. Return the same job for identical requests and HTTP 409 for conflicting inputs.

**Job states** — Queued → running → succeeded. A worker may instead enter retry wait, needs review, failed or cancelled. Reclaim expired leases only after checking for ambiguous external side effects. Keep editorial readiness and post status separate from job completion.

**Recovery by failure**

| Failure | Response |
|---|---|
| Gemini output fails validation | One structural repair, then return scene-specific errors |
| Provider rejects credentials or quota | Hold dependent jobs. Ask the owner to restore access or budget. |
| Paid request times out after submission | Save provider request details and reconcile before another paid attempt. Unknown outcome requires review. |
| Worker crashes mid-render | Reuse verified scene assets. Restart rendering against the frozen timeline. |
| Redis loses queued work | Rebuild pending jobs and due slots from MongoDB. Reconcile running leases first. |
| Client misses progress events | Fetch durable job state. Ignore Socket.IO events older than the last sequence received. |
| Instagram submission outcome is unclear | Hold the post, query provider state and require review if inconclusive. Never retry blindly. |

Proposed retry policy for safe transient operations is three total attempts with jittered delays and provider backoff hints. A cancellation request stops new paid calls and publication. It cannot withdraw a request already accepted externally.

## 7. Instagram and daily automation

Start with download and manual review. Add posting only after testing the authorized Meta integration. The scheduler owns the calendar and the publishing worker owns external submission.

```mermaid
flowchart TD
    Due[Next local occurrence] --> Slot[Reserve unique slot in MongoDB]
    Slot --> Draft[Generate and validate draft]
    Draft --> Check{Content and media ready?}
    Check -->|No| Hold[Hold and notify]
    Check -->|Yes| Policy{Approval mode}
    Policy -->|Review required| Review[Wait for creator]
    Policy -->|Automatic| Time[Wait for due time]
    Review -->|Approved| Time
    Review -->|Missed deadline| Skip[Skip and notify]
    Time --> Guard{Final checks pass?}
    Guard -->|No| Hold
    Guard -->|Yes| Send[Submit to Instagram]
    Send --> Confirm{Confirmed?}
    Confirm -->|Yes| Done[Save post ID and notify]
    Confirm -->|Unknown| Reconcile[Reconcile before any retry]
```

- Store the local rule and IANA time zone alongside UTC execution time. Show the next three occurrences. Use the next valid local time for a missing hour and one occurrence for a repeated hour.
- Reserve the slot and prepare its draft up to 24 hours ahead. Keep the topic calendar editable. Pause exhausted plans. Resume on the next future slot without backfilling.
- Default to approval required. Explicit automatic mode requires a successful reviewed post for that destination, configured budget, sufficient evidence and recorded creator consent. A changed destination requires review again.
- Prepare provider ingestion close to publication using a temporary URL valid for processing. Save the provider container ID. Before the final publish call, reload account health, global pause, automation status, exact export, caption, destination, approval and cancellation state.
- Skip unapproved or unfinished slots at their deadline. Allow the PRD's 15-minute grace period only for an already eligible post delayed by infrastructure. Never promise an exact external completion time.
- Track scheduled, preparing, ready, submitting, published, skipped, held, cancelled and unknown outcomes. Notify on missing permissions, reconnects, rejected media and ambiguous results.

## 8. Privacy, operations and cost

**Access** — Invite-only accounts with Argon2id password hashes, short-lived JWTs and rotating refresh sessions. Use secure HTTP-only cookies, CSRF protection and rate limits. Revoke sessions on disablement. Keep application login separate from Instagram authorization. Restrict admin visibility to operational metadata unless explicitly granted project access.

**Data boundary** — Gemini receives the brief and approved source excerpts. ElevenLabs receives narration and voice parameters. Meta receives the approved media and caption only for connected publishing. Keep provider keys server-side, encrypt social tokens, redact prompts and signed URLs from routine logs, and prohibit arbitrary network fetches in render components. Never commit local credentials, generated media caches or production records.

**Monitoring** — Correlate workspace, project, revision, job, stage and attempt. Measure queue age, time to preview, retries, compiler errors, provider units, cache reuse, render memory, duration drift, storage growth and publish outcomes. Alert on stuck jobs, unknown post outcomes, failed renewals and the PRD's 80% storage threshold. Distinguish cache hits from fresh billable requests.

**Cost controls** — Start with local rendering and one active render. Reserve estimated spend before provider calls, reconcile on completion and pause new paid work at the daily cap. Unknown rates need manual authorization. No automatic paid generation until the owner sets a ceiling. Measure actual worker time and provider usage before selecting hosting or scaling. Billing customers is outside the pilot.

**Recovery drill** — Back up MongoDB and preserve source objects. Restore into an isolated environment with posting disabled. Reconcile asset references against checksums, reconstruct pending dispatches and verify that no completed post becomes eligible again. Agree backup frequency and recovery objectives before team hosting.

## 9. Build and verification sequence

| Step | Deliverable | Acceptance test |
|---|---|---|
| 1 · Implement next | Local timeline compiler and versioned component contracts | Rebuild timing from saved solar audio with no provider calls. The inverter cue resolves to frame 316 using the stated offsets. A two-second upstream delay moves it to 376. |
| 2 | Shared React/SVG preview and MP4 renderer | Recreate the six solar beats from data. No hard-coded narration strings or cut times in the renderer. Check muted comprehension and spoken timing. |
| 3 | Generalization across topics | Apply the same code to internet, AI learning, blue skies and rockets. Unsupported visuals report the scene ID before voice spending. |
| 4 | Persistent API, job workers, storage and private UI | Restart a worker, replay a request, reconnect a browser and try cross-workspace reads. No duplicate paid work or unauthorized access. |
| 5 | Scene editor and selective regeneration | Change one sentence. Other clips remain unchanged, downstream cues shift and old publication approval becomes invalid. |
| 6 | Instagram test and schedule pilot | Publish one manually confirmed test Reel. Simulate revoked access, an ambiguous timeout, duplicate ticks and daylight-saving shifts. Observe seven supervised slots before enabling full automation. |

Use the [PRD release tests](PRD.md#10-release-tests) and 20-prompt scorecard as the broader acceptance criteria. The examples above describe future tests. Only the current planner and local narration workflow have automated coverage.

### Decisions that can wait

| Decision | Working assumption | Resolve before |
|---|---|---|
| Renderer licensing | Verify team eligibility and intended use | Adopting Remotion for team use |
| Editorial evidence | Creator-provided material and manual review | Enabling unattended factual posts |
| Team collaboration | Each creator owns private projects | Supporting shared brand accounts or delegated approvals |
| Infrastructure budget | Local runs first, no unattended spend | Shared deployment and recurring jobs |
| Publishing access | Simulate first, verify Meta permissions and account eligibility | A live Instagram test |

No additional product decision is needed to implement the local timeline compiler.
