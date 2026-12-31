# API design · Internal MVP

**v1 · Target contract, partly implemented.** [OpenAPI 3.0.3](openapi.json) defines the request bodies, parameters, authorization scopes and responses. [Database design](DB_DESIGN.md) defines persistence. [Release coverage](#6-release-coverage) maps each PRD acceptance test. The running CLI and Python samples remain local tools. Health, identity, creator invitations, member access, and project creation and listing are implemented for the local pilot. The remaining HTTP routes and all socket handlers are planned.

**Start here** — The browser calls our Express API at `/api/v1`. It never calls Gemini, ElevenLabs or the publishing API with application credentials. Socket.IO delivers updates. HTTP reads provide durable results. The only browser access to private R2 objects uses scoped, expiring links.

**F26 Project Library** — Signed-in creators and admins send their current account ID in `X-Profile-Id` to `GET /api/v1/projects`. The server derives the workspace from the session. Optional parameters include literal case-insensitive title search `q`, `state=draft`, `format` (9:16, 16:9 or 1:1), `sort` (updated, oldest or title), and `limit` (1–100, default 25). The library requests six drafts at a time. Pass the returned `nextCursor` as `cursor` with the same filters and sort. An absent cursor in the response means the last page. Each item contains ID, title, revision, draft state, update time, aspect ratio and target seconds. Brief text and sources stay private to the full revision. An invalid cursor returns 400 and an account mismatch returns 409.

## 1. A creator's first Reel

The examples omit cookie values. Replace example IDs with values returned by the server. Every numbered step is recoverable after a browser refresh.

1. Fetch `GET /auth/csrf`, sign in, then read `GET /catalog`. Apply the default audience, 45 seconds, animated diagrams, subtitles on and music off. List up to five configured English voices with playable samples and identify unavailable services. Use fallback Brian only when available.
2. Create a project with `POST /projects`. Its brief stores creator input separately from generated claims. Send X-Profile-Id with the current account ID, X-CSRF-Token and a stable Idempotency-Key. F25 saves a private draft for either role. The pilot offers Brian or "none" for voiceId and excludes music and brand assets. An example request follows.

```json
{
  "title": "From sunlight to lamplight",
  "brief": {
    "inputType": "topic",
    "content": "How does a rooftop panel power a lamp through an inverter?",
    "audience": "Beginners",
    "sources": [],
    "settings": {
      "targetSeconds": 30,
      "aspectRatio": "9:16",
      "style": "animated_diagram",
      "voiceId": "nPczCjzI2devNBz1zQrb",
      "subtitles": true
    }
  }
}
```

3. Send `POST /projects/project_12/generate` with `Idempotency-Key: solar-plan-01` and `{"revision":1}`. HTTP 202 returns `{"jobId":"job_42","projectId":"project_12","revision":1,"status":"queued"}`. This revision is the input. Get the output revision from the completed job's result. Optional generation settings must match the saved brief or be saved by PATCH first.
4. Read the new version and its review. Inspect claims and source excerpts. PATCH the project with the expected head and the full replacement value for each changed field. To change scene order, send the complete ordered scenes array with stable IDs. Removing a scene removes its ID from the array. Send related claim changes atomically. Server validation checks the resulting whole document. Record reviewer decisions against the current fingerprint. A correction requires a new revision and revalidation.
5. Submit `POST /projects/project_12/narrate` with `{"revision":2,"fingerprint":"fp_from_review","confirm":true}` and a new idempotency key. The server rechecks the fingerprint and spend policy. Resolve or label editorial issues before spending. Draft narration may be allowed with unverified claims. A successful job creates a timeline, scene audio and caption references.
6. Fetch `GET /projects/project_12/versions/2/preview`, resolve its asset IDs, then use the shared timeline in the player. Seek by scene, mute and undo unsaved edits locally. Review duration warnings and media quality. To export, send `{"revision":2,"timelineId":"timeline_7"}` to `POST /projects/project_12/render`. Get the verified export from the version's exports collection. A download works without Instagram.
7. Optionally generate post copy with `POST /projects/project_12/caption`. Confirm the export, caption, tags, destination and local time together. A scheduled post request follows. An HTTP 201 means the post record exists. Only `published` means Meta confirmed publication.

```json
{
  "intent": "schedule",
  "confirm": true,
  "content": {
    "exportId": "export_29",
    "accountId": "account_8",
    "caption": "What happens between a rooftop solar panel and a lamp?",
    "hashtags": ["SolarEnergy", "LearnScience"]
  },
  "dueAt": "2027-05-17T12:30:00Z",
  "zone": "Asia/Kolkata"
}
```

## 2. Shared rules

| Concern | Contract |
|---|---|
| Scope | A creator operates in one private workspace. Derive it from the session. Admins can use their own creator workspace and the administration routes. Admin access grants no other user's draft, sample URL, approval or account rights. |
| Identity | OpenAPI `x-access` specifies public, refresh, creator or admin. Use short-lived JWT access and rotating refresh cookies with HttpOnly, Secure and SameSite protections. Check member status and session revocation. Refresh reuse invalidates the session family. Logout clears cookies even if already revoked. |
| Browser writes | Validate allowed origin and `X-CSRF-Token` on mutations, including pre-login and refresh. Obtain a token via the CSRF route. Bind registration to the invitation's normalized email. Never return reset or invite secrets in list responses. Use a configured mail sender or controlled development mailbox. |
| Pagination | Opaque scope-bound cursor, limit 25 by default and 100 maximum. Omit nextCursor on the final page. Sort by creation time and ID descending unless viewing library (updated time descending) or calendar (due time ascending). Calendar uses inclusive from and exclusive to in UTC. Include undated drafts when no range is supplied. |
| Serializing | JSON, opaque string IDs, UTC ISO timestamps, IANA zones and 24-hour HH:mm wall times. Monday through Sunday use MO to SU. Monetary values are integer millionths of USD. Omitted cost plus unknownPrices means unpriced. |
| Concurrency | Send `If-Match: "3"` on versioned PATCH, project and brand deletion, post actions and automation transitions. Use revision for projects and version for other records. Use the integer body field for revision-specific job commands. Stale values return 409. |
| Retry safety | Every authenticated POST outside auth requires Idempotency-Key, unique per logical action. Reuse on timeout with the same target, content and preconditions. Check prior responses before testing the now-changed revision. Same key and different digest returns 409. Replay returns the saved status and receipt. Reauthorize and regenerate expiring links. |
| Visibility | Version history stores previous immutable outputs. A late job cannot replace the head. Prevent approvals of stale versions. Never expose provider payloads, session tokens, private object keys or another user's IDs. |
| Limits | Zod rejects unknown fields, invalid URL schemes, unsupported styles, invalid cue occurrences and unregistered parameter keys. Props are the sole extensible object and must match a server-side component schema. Enforce planner limits and database size budgets before enqueueing. |

### Errors and recovery

```json
{
  "code": "CUE_NOT_FOUND",
  "message": "The phrase does not occur in this scene. Choose words from the current narration.",
  "retryable": false,
  "requestId": "req_20",
  "details": [{"path":"scenes.1.beats.0.cues.0","sceneId":"transform","message":"Missing phrase"}]
}
```

| HTTP | Examples | Client response |
|---|---|---|
| 400 | INVALID_INPUT, CUE_NOT_FOUND, INVALID_ZONE | Preserve input and identify the field. |
| 401 / 403 | SESSION_EXPIRED, ROLE_REQUIRED, CSRF_INVALID | Refresh once or reauthenticate. Never elevate automatically. |
| 404 / 410 | NOT_FOUND, LINK_EXPIRED | Hide cross-workspace existence. Request a new authorized link if eligible. |
| 409 | STALE_REVISION, APPROVAL_CHANGED, DEPENDENCIES_EXIST, ALREADY_SUBMITTED, IDEMPOTENCY_CONFLICT | Reload, show conflicts or dependencies and require a deliberate new action. |
| 413 / 415 | TOO_LARGE, UNSUPPORTED_MEDIA | Choose a permitted file or smaller input. |
| 422 | REVIEW_REQUIRED, SPEND_LIMIT, UNPRICED, TEST_POST_REQUIRED, RECONNECT_REQUIRED | Show the blocker. No automatic resubmission. |
| 429 / 503 | RATE_LIMIT, SERVICE_UNAVAILABLE | Respect Retry-After when supplied. Reuse the same request key. |
| 500 | INTERNAL_ERROR | Show the request ID and retrieve prior job state before retry. |

Failures after acceptance appear in Job.failure or Post.reason. An unknown publication outcome must go through reconciliation. A response timeout is never proof of failure.

## 3. Domain rules

**Provider spend** — Check the configured ceiling before accepting paid work. For unknown prices return 422 UNPRICED, then permit a deliberate manual request with a fresh key and `X-Confirm-Unpriced: true` after the creator reviews the warning. Unattended work cannot use this exception. Record consent and measured units even when the price is unavailable.

**Editing and media** — Preserve original text in the brief. New generated or edited scenes use the nested Beat contract. Adapt the current CLI's parallel script and storyboard arrays by scene ID. Freeze the selected brand settings into each revision. Updating a brand kit affects future revisions only. The replace-scene command requires explicit confirmation. Review disallowed actions before synthesis. An export with failed technical checks cannot publish. A late completion stays in history.

The upload sequence is reserve → signed PUT → complete → worker validation → ready. Accept only owned logo, image or authorized music inputs with explicit rights confirmation. Enforce declared size, checksum, inspected content type and decoding limits independently. Quarantine failures. Assets remain private. Without music selected the narration plays alone. Downloads and streaming use a fresh authorization check. Block deletion while an asset is referenced. Project deletion returns dependencies before queuing cleanup and never deletes an Instagram post.

**Approvals** — Narration binds revision, script, selected voice and settings. Publication binds revision, verified export checksum, exact caption and ordered tags, and provider account identity. For draft use confirm=false. For now and schedule require confirm=true. Schedule also requires a future dueAt and zone. Now omits dueAt. A confirmed create records approval atomically. A draft can be scheduled by editing its time and approving the matching content. Posting without a due date on approval requires an explicit immediate confirmation in the UI. Content or destination changes invalidate approval. A time-only change keeps the content approval and records the new schedule. Hold dependent unpublished posts on project edits. Recheck the binding immediately before submission.

**Calendar** — Generate 7 or 30 topics. Server computes similarity against upcoming and published items. Reorder or replace unreserved topics through PATCH. Suggestion jobs never silently overwrite an episode. Keep a flagged topic only with explicit retention. The preview route evaluates daily (all seven weekdays) or selected days and returns up to three future occurrences plus a configuration fingerprint. Enable or resume requires the matching preview and explicit creator consent. A changed rule returns the automation to draft and holds future reserved posts. Automatic mode requires a successful reviewed test post on that exact destination, a budget and cleared editorial, evidence and media checks.

Reserve one occurrence and start preparation up to 24 hours ahead. Earlier deadlines start immediately with a warning. Require manual approval by default. Skip blocked, late or unapproved slots at their deadline. Permit up to 15 minutes of infrastructure delay for previously ready slots. Skip affects a single occurrence. Pause holds pending work. Resume schedules only future slots. An exhausted plan pauses until replenished. A missing local time moves to the next valid instant and an ambiguous time runs once at the earlier offset.

**Operations** — Jobs expose queued, running, retry_wait, needs_review, succeeded, failed and cancelled. Cancellation stops further side effects where possible. Retry only reconciled, safe checkpoints. The worker must preserve uncertain provider requests for investigation. Notifications cover drafts, reconnects, skipped slots, failures and publication results. Email is optional. The admin can pause publication without stopping downloads. Disabling a member revokes sessions and holds unattended work. An admin cannot impersonate a creator through retry or reconciliation.

## 4. External and real-time interfaces

| Adapter | Operations | Data and limits |
|---|---|---|
| Gemini | Existing POST `/v1beta/models/{model}:generateContent` on generativelanguage.googleapis.com for planning. Reuse for topic lists, targeted rewrites and copy. | Send the minimum approved brief, evidence and component catalog. Validate structured JSON and permit one structural repair. Record token usage. |
| ElevenLabs | Existing GET `/v2/voices` and POST `/v1/text-to-speech/{voiceId}/with-timestamps` on api.elevenlabs.io | Use configured voices and samples. Send only required speech and settings. Cache within workspace. Store audio and alignment separately. |
| R2 | S3-compatible signed PUT and GET, inspect object metadata, delete orphaned objects | Separate user download and provider ingestion links. Verify checksum and expiry. Never persist signed URLs. |
| Meta | Proposed Instagram Login authorization, server-side code exchange, account eligibility, refresh, container creation, processing status, publication and lookup | Bind state to session and single-use nonce. Accept either code or provider error. Same-account reconnect restores eligibility after recheck. Different account requires new approval. Pin API version, scopes and media constraints during integration testing. |
| Email | Provider-neutral invitation, reset and optional reminder delivery | Single-use secret in delivery only. Deduplicate and suppress sensitive logs. |
| Local services | BullMQ job consumers, schedule scanning, document reconciliation, Remotion and FFmpeg | No public render shell, scheduler trigger, queue console or arbitrary provider proxy. |

No public webhook is required for the initial polling design. Provider credentials stay server-side. Stage names and queue payloads are internal. API consumers never need Redis.

**Socket.IO** — Authenticate the handshake with the current session, check origin and membership on each subscription and disconnect revoked sessions. Client emits `job.subscribe` or `job.unsubscribe` with jobId. The server acknowledges authorized subscriptions with a Job snapshot. Use the same Problem shape for denied subscriptions. Bind user notifications to the authenticated user's private channel.

| Server event | Payload | Consumer behavior |
|---|---|---|
| job.progress, job.completed, job.failed | jobId, sequence, status, stage, optional progress from 0 to 100 | Ignore older sequences. On gaps or terminal events fetch GET /jobs/{id}. |
| post.changed | postId, version, state | Refresh the affected post and calendar. |
| notification.created | notificationId, createdAt | Refresh unread counts and list. |

After disconnect, reconnect with a valid session, subscribe and compare snapshots with fresh HTTP reads. Do not replay a mutation because a socket message was missed.

## 5. Route catalog

Paths are relative to `/api/v1`. The success column names the schema in [openapi.json](openapi.json). Administration routes require admin role. In the identity group, only the bootstrap, registration, sign-in and password recovery endpoints are public. The Instagram callback accepts a validated OAuth state.

### Identity

| Method and path | Purpose | Success |
|---|---|---|
| `GET /auth/csrf` | Issue session or pre-login CSRF token | 200 Csrf |
| `POST /auth/register` | Redeem invitation | 200 Auth |
| `POST /auth/login` | Create session | 200 Auth |
| `POST /auth/forgot-password` | Request reset with email. Neutral response for any valid address. Local delivery only during pilot | 204  |
| `POST /auth/validate-reset` | Check the token without consuming it. Ineligible links return 410 RESET_INVALID. Recheck on submission | 204  |
| `POST /auth/reset-password` | Accept token and password. Consume latest 15-minute link and revoke the recovered account’s sessions. Only a matching browser session receives cookie deletion and X-Session-Cleared=true. Invalid, expired or used link returns 410 RESET_INVALID | 204  |
| `POST /auth/refresh` | Rotate refresh credentials | 200 Auth |
| `POST /auth/change-password` | Verify current password, save a different 12–256 character password with at least one non-whitespace character and revoke all sessions. Send X-Profile-Id and X-CSRF-Token. Five attempts per account per minute. | 204 |
| `POST /auth/logout` | Revoke current session and clear cookies | 204  |
| `GET /me` | Read current profile | 200 User |
| `PATCH /me` | Edit preferences. Require X-Profile-Id from GET /me and reject missing or mismatched IDs with 409 ACCOUNT_CHANGED. | 200 User |
| `GET /dashboard` | Summarize recent work and approval queue | 200 Dashboard |
| `GET /catalog` | List supported voices, styles, fonts and render capabilities | 200 Catalog |
| `GET /usage` | Get own usage | 200 Usage |

### Projects

| Method and path | Purpose | Success |
|---|---|---|
| `GET /projects` | Browse video library | 200 ProjectPage |
| `POST /projects` | Create first revision | 201 Project |
| `GET /projects/{id}` | Read current project metadata | 200 Project |
| `PATCH /projects/{id}` | Save child revision with ordered scenes | 200 Project |
| `DELETE /projects/{id}` | Queue dependency-aware deletion | 202 Ticket |
| `GET /projects/{id}/dependencies` | Check deletion blockers | 200 Dependencies |
| `POST /projects/{id}/duplicate` | Copy revision into a private draft | 201 Project |
| `GET /projects/{id}/versions` | List immutable snapshots | 200 VersionPage |
| `GET /projects/{id}/versions/{revision}` | Read one snapshot | 200 Version |
| `GET /projects/{id}/versions/{revision}/review` | Inspect evidence and unresolved findings | 200 Review |
| `POST /projects/{id}/versions/{revision}/review` | Record review decisions and revalidate | 200 Review |
| `POST /projects/{id}/versions/{revision}/ratings` | Record pilot evaluation | 204  |
| `POST /projects/{id}/generate` | Queue Gemini script and storyboard | 202 Ticket |
| `POST /projects/{id}/scenes/{sceneId}/regenerate` | Regenerate one scene into a child revision | 202 Ticket |
| `POST /projects/{id}/narrate` | Authorize narration and compile timeline | 202 Ticket |
| `GET /projects/{id}/versions/{revision}/preview` | Get timeline and audio references | 200 Preview |
| `POST /projects/{id}/render` | Render a frozen timeline | 202 Ticket |
| `GET /projects/{id}/versions/{revision}/exports` | List exports and media checks | 200 ExportPage |
| `POST /projects/{id}/caption` | Draft editable Instagram copy and tags | 202 Ticket |

### Media

| Method and path | Purpose | Success |
|---|---|---|
| `GET /brand-kits` | List own brand kits | 200 BrandKitPage |
| `POST /brand-kits` | Save brand defaults | 201 BrandKit |
| `PATCH /brand-kits/{id}` | Replace defaults for future snapshots | 200 BrandKit |
| `DELETE /brand-kits/{id}` | Remove brand defaults | 204  |
| `GET /assets` | Browse available assets | 200 AssetPage |
| `POST /assets/uploads` | Reserve a private upload | 201 Upload |
| `POST /assets/{id}/complete` | Validate uploaded content and rights | 202 Ticket |
| `GET /assets/{id}/download` | Authorize signed playback or download | 200 Link |
| `GET /assets/{id}/dependencies` | Find asset references | 200 Dependencies |
| `DELETE /assets/{id}` | Delete only unreferenced media | 202 Ticket |

### Jobs

| Method and path | Purpose | Success |
|---|---|---|
| `GET /jobs` | Recover work after reconnect | 200 JobPage |
| `GET /jobs/{id}` | Read durable job status | 200 Job |
| `POST /jobs/{id}/cancel` | Request cooperative cancellation | 200 Job |
| `POST /jobs/{id}/retry` | Resume from the last safe checkpoint | 202 Ticket |

### Instagram

| Method and path | Purpose | Success |
|---|---|---|
| `GET /instagram/connect` | Begin OAuth with single-use state | 303  |
| `GET /instagram/callback` | Verify OAuth state and redirect to settings | 303  |
| `GET /instagram/connection` | Show handle and eligibility | 200 Connection |
| `DELETE /instagram/connection` | Disconnect and hold dependent posts | 204  |
| `POST /instagram/connection/check` | Refresh eligibility and connection health | 202 Ticket |

### Publishing

| Method and path | Purpose | Success |
|---|---|---|
| `GET /posts` | List drafts, scheduled slots and history | 200 PostPage |
| `POST /posts` | Save draft, schedule or explicitly publish | 201 Post |
| `GET /posts/{id}` | Inspect exact destination and export | 200 Post |
| `PATCH /posts/{id}` | Change content or reschedule before submission | 200 Post |
| `POST /posts/{id}/approve` | Approve current binding | 200 Post |
| `POST /posts/{id}/cancel` | Cancel before submission | 200 Post |
| `POST /posts/{id}/skip` | Skip one series occurrence | 200 Post |
| `POST /posts/{id}/reconcile` | Check outcome without resubmission | 202 Ticket |
| `GET /posts/{id}/attempts` | List safe publishing outcomes | 200 AttemptPage |

### Series

| Method and path | Purpose | Success |
|---|---|---|
| `GET /plans` | List content series | 200 PlanPage |
| `POST /plans` | Generate seven or thirty topic ideas | 202 Ticket |
| `GET /plans/{id}` | Review topics and similarity flags | 200 Plan |
| `PATCH /plans/{id}` | Reorder topics and confirm similarity decisions | 200 Plan |
| `POST /plans/{id}/topics/{topicId}/suggest` | Suggest alternative topic for review | 202 Ticket |
| `POST /plans/{id}/topics/{topicId}/generate` | Generate selected episode manually | 202 Ticket |
| `GET /automations` | List schedule status | 200 AutomationPage |
| `POST /automations` | Save an inactive schedule | 201 Automation |
| `POST /automations/preview` | Calculate next three occurrences | 200 SchedulePreview |
| `GET /automations/{id}` | Inspect cadence and next run | 200 Automation |
| `PATCH /automations/{id}` | Reconfigure and return to draft | 200 Automation |
| `POST /automations/{id}/enable` | Enable schedule | 200 Automation |
| `POST /automations/{id}/pause` | Pause schedule | 200 Automation |
| `POST /automations/{id}/resume` | Resume schedule | 200 Automation |
| `POST /automations/{id}/archive` | Archive schedule | 200 Automation |

### Notifications

| Method and path | Purpose | Success |
|---|---|---|
| `GET /notifications` | Read in-app alerts | 200 NoticePage |
| `POST /notifications/{id}/read` | Mark one notification read | 200 Notice |

### Administration

| Method and path | Purpose | Success |
|---|---|---|
| `GET /invitations` | List pending creator invitations, newest ID first. All three invitation routes require the current admin’s X-Profile-Id | 200 InvitePage |
| `POST /invitations` | Issue a single-use 24-hour creator invitation via the private local mailbox. Reuse Idempotency-Key when retrying the same submission. HTTP 409 DELIVERY_IN_PROGRESS means retry after delivery. INVITATION_PENDING means another invitation already exists for the address. | 201 Invite |
| `DELETE /invitations/{id}` | Revoke pending creator invitation | 204  |
| `GET /admin/users` | List name, email, ID, role and status only. All member routes require the current admin’s X-Profile-Id | 200 UserPage |
| `POST /admin/users/{id}/status` | Disable or re-enable a creator with a reason (at least 5 characters after trimming, at most 300 before trimming). Include Idempotency-Key. Replays return current member state without repeating the action | 200 Member |
| `POST /admin/users/{id}/revoke-sessions` | End all active creator sessions and invalidate reset links. Include Idempotency-Key | 204  |
| `GET /admin/jobs` | Inspect redacted operational failures | 200 AdminJobPage |
| `GET /admin/queues` | Inspect worker backlog | 200 QueuePage |
| `GET /admin/usage` | Inspect combined cost and storage | 200 Usage |
| `GET /admin/metrics` | Review aggregate pilot outcomes | 200 Metrics |
| `GET /admin/limits` | Read global controls | 200 Limits |
| `PATCH /admin/limits` | Set global spend, storage or publishing pause | 200 Limits |
| `GET /admin/audit` | Read redacted audit events | 200 AuditPage |

## 6. Release coverage

These are contract verification scenarios for the [PRD](PRD.md#10-release-tests). They are not claims of passing integration tests.

| Test | API operations or boundary | Required database behavior |
|---|---|---|
| AT-01 | register, revokeSessions, downloadAsset, job.subscribe | Single-use links, revoked sessions and foreign workspace access denied |
| AT-02 | generatePlan, narrate, getPreview, renderVideo | Versioned scenes, compiled output and verified assets for all five topics |
| AT-03 | getPreview, listExports, rateDraft | Timing, waveform checks, duration flags and human ratings retained |
| AT-04 | editProject, regenerateScene, approvePost | Conditional head update and stale publication approval revoked |
| AT-05 | getJob, retryJob, idempotent POST and reconnect | One logical job, durable dispatch, preserved provider checkpoints |
| AT-06 | getReview, recordReview, narrate | Reject malformed beats and hold unresolved publication |
| AT-07 | downloadAsset, connectInstagram, createPost | Download independent of social connection. Confirmed external ID recorded once. |
| AT-08 | disconnectInstagram, reconcilePost | Dependent work held. Unknown outcome tracked without double submission. |
| AT-09 | calendar, skipPost, pauseAutomation, resumeAutomation | Each occurrence has an outcome, reason and notification |
| AT-10 | previewSchedule, enableAutomation, queue recovery | Stable local slot identity across clock changes and repeated dispatch |
| AT-11 | setLimits, cancelJob, aggregateUsage | Atomic reservations, ledger settlement and preserved draft |
| AT-12 | projectDependencies, deleteProject, assetDependencies | Protect referenced files and published history during cleanup |
