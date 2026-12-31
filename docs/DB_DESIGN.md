# MongoDB design · Internal MVP

**v1 · Proposed Mongoose schemas and persistence rules.** Read alongside the [API contract](API_DESIGN.md), [OpenAPI schemas](openapi.json), [system design](SYSTEM_DESIGN.md) and [PRD](PRD.md). This document proposes the database for the shared application. It does not migrate or provision a database.

## 1. Ownership and storage boundaries

Use one logical MongoDB database per environment. Use a replica set for multi-document transactions, including local integration tests. MongoDB owns durable state. Redis carries job identifiers and R2 stores media bytes. One private workspace belongs to each creator in the pilot. The initial admin is provisioned out of band. Self-registration cannot grant admin.

```mermaid
erDiagram
    USERS ||--|| WORKSPACES : owns
    USERS ||--o{ SESSIONS : starts
    WORKSPACES ||--o{ PROJECTS : contains
    PROJECTS ||--|{ VIDEOVERSIONS : snapshots
    VIDEOVERSIONS ||--o{ BUILDS : compiles
    BUILDS ||--o{ EXPORTS : renders
    ASSETS ||--o{ ASSETREFS : protectedBy
    WORKSPACES ||--o{ JOBS : requests
    JOBS ||--o{ DISPATCHES : enqueues
    JOBS ||--o{ PROVIDERCALLS : invokes
    PROVIDERCALLS ||--o{ USAGEEVENTS : measures
    WORKSPACES ||--o{ CONTENTPLANS : plans
    CONTENTPLANS ||--o{ AUTOMATIONS : configures
    AUTOMATIONS o|--o{ SCHEDULEDPOSTS : reserves
    SOCIALACCOUNTS ||--o{ SCHEDULEDPOSTS : receives
    EXPORTS o|--o{ SCHEDULEDPOSTS : supplies
    SCHEDULEDPOSTS ||--o{ PUBLISHATTEMPTS : tracks
    SCHEDULEDPOSTS o|--o{ APPROVALS : binds
```

This diagram highlights the main reads and writes. The collection dictionary below also covers authorization, configuration, cleanup, reviews and operational records.

### Notation and shared schema

- Every record has `_id: ObjectId`, `createdAt: Date`, `schemaVersion: Int`. Mutable records add `updatedAt: Date`. Fields below are required unless marked `?`. Omit absent values. TTL means a separate single-field expiry index, not a validity check.
- **W** in a schema adds `workspaceId: ObjectId, createdBy: ObjectId`. The actor is the creator who authorized the operation, including automated work. Audit events separately identify worker actions. **W** in an index expands only to workspaceId. Owner queries must include it regardless of the chosen index.
- **ID** is an ObjectId reference, **Key** a bounded string identifier, **S** a string, **I** an integer, **L** a BSON 64-bit integer, **N** a finite number, **B** a boolean, **D** a UTC date. Nested types use the definitions below. Arrays use brackets. Default unique checks use simple collation on normalized fields.
- **U** denotes a unique compound index. **P** denotes a partial index with the stated filter. Minus means descending. The default _id index is implicit. Store time zones separately from instants. Use UTC for budgets and usage windows. API IDs serialize to opaque strings, dates to ISO instants and money to integer USD millionths within JSON's safe integer range.
- For API-facing fields, enum values follow [OpenAPI](openapi.json). Apply strict Mongoose schemas and collection validation to reject unsafe keys and mismatched BSON types. Use explicit field allowlists on reads and writes. Never serialize a database document as a public response. Validate ownership of referenced IDs at mutation time.

## 2. Embedded types

| Type | Stored fields and rules |
|---|---|
| Source | id Key, source S, excerpt S, origin supplied or retrieved, inspectedAt D optional. Only store inspected content. No inferred evidence. |
| Claim | id Key, statement S, sourceIds [Key]. Empty means unsupported. References point to same snapshot. |
| Cue | phrase S, occurrence I ≥ 1, action Key. Match whole tokens in the scene narration. |
| Beat | component Key, componentVersion I, props typed by registry, before S, after S, transition enum, cues [Cue]. No executable values. |
| Scene | id Key, objective S, narration S, claimIds [Key], assetIds [ID], beats [Beat]. Array order defines playback. IDs remain stable when reordered. |
| Brand | name S, logoId ID optional, colors [S], font Key from catalog. Copy resolved settings into the revision. |
| Settings | aspectRatio 9:16 (default), 16:9 or 1:1, targetSeconds 30, 45 or 60, style enum, voiceId Key, subtitles B, brandKitId and musicAssetId optional IDs. No music by default. |
| Brief | inputType topic or text, content S, audience S, sources [Source], settings Settings. Keep original user text separate from the generated script. |
| Finding | id Key, kind enum, subjectId Key, state enum, message S, blocking B. Reviewer decisions retain the original finding ID. |
| Rule | localTime HH:mm, zone IANA string, startDate and optional endDate as local YYYY-MM-DD strings, weekdays [Key] unique. |
| Topic | id Key, title S, similarity enum, status enum, projectId ID optional, retainedBy ID and retainedAt D optional. |
| Binding | projectId ID, revision I, exportId ID, checksum S, accountId ID, providerAccountId S, caption S, hashtags [S]. Compute digest from canonical fields in this order. |
| Clip | sceneId Key, speechId ID, alignmentId ID, startSample L, sampleCount L, pauseSamples L. Use common rate per build. |

**Proposed bounds** — 10 sources per brief, 8,000 characters per excerpt, 30 claims, 3–15 scenes in generated plans, up to 6 beats per scene and 6 cues per beat. A new draft can have empty scenes. Require a complete valid plan for narration. Keep one revision below a proposed 1 MiB application limit. Cap series at 30 topics per plan. Store per-character alignments, frame arrays, caption files, thumbnails and large reports as assets. Never append unbounded logs, all revisions or all posts into a parent document.

## 3. Collection dictionary

### Identity and workspace controls

| Collection | Fields beyond shared schema | Indexes and constraints |
|---|---|---|
| users | emailNormalized S, displayName S, passwordHash S, role Key, status Key, zone S, emailReminders B, sessionEpoch I, disabledAt? D | U(emailNormalized), (status, -createdAt). Argon2id hash excluded from ordinary reads. |
| workspaces | ownerId ID, state active or suspended, defaultBrandId? ID, storageBytes L | U(ownerId). No public workspace switching. |
| memberactions (local pilot) | actor ID, target ID, action S, reason? S, requestId S, fingerprint S, status S, timestamps | U(requestId). Private history and retry receipts written in the same transaction as creator state and session changes. |
| invitereceipts (local pilot) | requestId S, emailNormalized S, invitationId ID, expiresAt D | U(requestId), TTL(expiresAt). Replays the creation receipt for an active, delivered invitation without storing the private link. |
| invitations | emailNormalized S, invitedBy ID, tokenDigest S, state Key, expiresAt D, acceptedAt? D, purgeAt? D | U(tokenDigest), U(emailNormalized) P pending, TTL(purgeAt). Expire stale pending invite on reissue. The pilot hides rows marked delivering until mailbox delivery succeeds, deletes on acceptance or revocation, and applies TTL to expiresAt. |
| sessions | userId ID, familyId Key, refreshDigest S, epoch I, state active, rotated or revoked, replacedBy? ID, expiresAt D, revokedAt? D, purgeAt D | U(refreshDigest), (userId, state), (familyId), TTL(purgeAt). Keep rotated history through reuse detection. |
| oneTimeTokens | userId ID, kind reset or oauth, digest S, epoch I for reset, sessionId? ID, workspaceId? ID, expiresAt D, consumedAt? D | U(kind, digest), U(kind, userId) for reset, TTL(expiresAt). Reset records are deleted on use. OAuth requires initiating session and workspace. |
| brandKits | W, version I, settings Brand, deletedAt? D | (W, -updatedAt). Soft deletion preserves copied snapshot settings. |
| systemSettings | singleton Key, version I, dailyLimitMicros? L, storageAllowanceBytes L, publishingPaused B, publishEpoch L, changedBy ID | U(singleton). Absence of a budget disables unattended paid work. Pause is global. |

### Production and review

| Collection | Fields beyond shared schema | Indexes and constraints |
|---|---|---|
| projects | W, creationKey S, creationDigest S, title S, aspectRatio S, targetSeconds I, revision I, state Key, thumbnailId? ID, currentBuildId? ID, currentExportId? ID, deletedAt? D | U(W, creationKey), (W, -updatedAt, -_id), (W, aspectRatio, -updatedAt, -_id), (W, title, _id), (W, aspectRatio, title, _id). Title indexes use English collation at strength 2. Update format and duration atomically with future head changes. API startup fills missing summary fields from the same workspace and revision without touching edit times. |
| videoVersions | W, projectId ID, revision I, parentRevision? I, brief Brief, objective? S, claims [Claim], scenes [Scene], brand? Brand, planDigest S, model? Key, promptVersion? Key, originJobId? ID | U(W, projectId, revision), U(W, originJobId) P present. Immutable. Store empty initial snapshot at revision 1. |
| reviews | W, projectId ID, revision I, round I, fingerprint S, findings [Finding], decisions [findingId, decision, note, sourceIds, actorId, at], narrationAllowed B, publishAllowed B | U(W, projectId, revision, -round). Append a bounded new round after a decision. Never erase original evidence. |
| approvals | W, purpose narration or publication, projectId ID, revision I, fingerprint S, actorType creator or automation, automationId? ID, policyVersion? I, postId? ID, binding? Binding, approvedAt D, revokedAt? D, reason? S | (W, projectId, revision, purpose), U(W, postId) P publication and no revokedAt. Publication requires exact binding. |
| builds | W, projectId ID, revision I, jobId ID, inputDigest S, sampleRate I, clips [Clip], timelineId ID, subtitleId? ID, durationMs I, findings [Finding], compilerVersion Key | U(W, jobId), (W, projectId, revision, -createdAt). Immutable compiled preview. |
| exports | W, projectId ID, revision I, buildId ID, jobId ID, videoId ID, posterId ID, subtitleId? ID, checksum S, durationMs I, renderVersion Key, passed B, findings [Finding], reportId? ID | U(W, jobId), (W, projectId, revision, -createdAt). Immutable verified artifact or failed QC result. Never publish failed media. |
| ratings | W, projectId ID, revision I, publishable B, editSeconds I, accurate B, legible B, synchronized B, notes? S | U(W, projectId, revision, createdBy). Private evaluation. Collect teammate feedback via supervised playback without sharing drafts. |

### Media and reuse

| Collection | Fields beyond shared schema | Indexes and constraints |
|---|---|---|
| assets | W, kind Key, status Key, objectKey S, mimeType S, bytes L, checksum S, originJobId? ID, durationMs? I, rightsConfirmedAt? D, uploadExpiresAt? D, referenceCount I, verifiedAt? D | U(objectKey), (W, kind, status, -createdAt), (status, uploadExpiresAt). Pending uploads store expected size and checksum. Verify before ready. |
| assetRefs | W, assetId ID, ownerType Key, ownerId ID, role Key | U(W, ownerType, ownerId, role, assetId), (W, assetId). Covers versions, brands, plans, builds, exports, caches, jobs and pending posts. |
| speechCache | W, inputDigest S, speechId ID, alignmentId ID, provider Key, voiceId Key, model Key, lastUsedAt D | U(W, inputDigest), (W, lastUsedAt). Hash normalized spoken text, model, voice, synthesis options and normalization version. Reuse only verified pairs. |

**Storage layout** — Use private keys under `workspaces/{workspaceId}/projects/{projectId}/revisions/{revision}/assets/{assetId}.{ext}`. Workspace-level uploads use `workspaces/{workspaceId}/uploads/{assetId}.{ext}`. Never derive object names from a prompt or submitted filename. Store the original key when a duplicate project reuses a file. Cleanup follows references across the workspace.

### Work execution and spend

| Collection | Fields beyond shared schema | Indexes and constraints |
|---|---|---|
| requestReceipts | W, actorId ID, operation Key, keyDigest S, payloadDigest S, status I, resourceId ID, responseRef Key, expiresAt D | U(W, actorId, operation, keyDigest), TTL(expiresAt). Keep at least through active work and retry window. Permanent post uniqueness is separate. |
| jobs | W, kind Key, stage Key, targetType Key, targetId ID, revision? I, inputDigest S, status Key, attempt I, nextRunAt D, leaseToken? Key, leaseUntil? D, sequence L, progress? N, cancelRequestedAt? D, checkpoint? Key, result? Result, failure? Problem, startedAt? D, completedAt? D, renderMs? L, peakBytes? L | (W, targetId, -createdAt), (status, nextRunAt), (status, leaseUntil), (W, status, -createdAt). Result and Problem use safe OpenAPI fields. |
| dispatches | W, jobId ID, attempt I, queue Key, status pending, leased or sent, dueAt D, leaseUntil? D, sentAt? D | U(jobId, attempt), (status, dueAt), (status, leaseUntil). Replay undelivered records. |
| providerCalls | W, jobId ID, stage Key, sceneId? Key, inputDigest S, provider Key, model Key, attempt I, state reserved, sent, succeeded, failed or unknown, providerRequestId? S, resultRef? Key, failureCode? Key, sentAt? D, finishedAt? D | U(jobId, stage, inputDigest, attempt), (state, updatedAt), (W, provider, inputDigest). Reconcile uncertain requests before retry. |
| budgetDays | utcDay Key, limitMicros L, reservedMicros L, settledMicros L, unpricedCount I | U(utcDay). Global ceiling across creators. Conditional updates serialize reservations. |
| reservations | W, callId ID, utcDay Key, estimatedMicros? L, state reserved, settled, released or unknown, authorizedBy? ID, settledAt? D | U(callId), (state, updatedAt). Keep ambiguous holds until resolved. |
| usageEvents | W, jobId ID, callId? ID, projectId? ID, revision? I, attempt I, eventKey Key, provider Key, unit Key, quantity N, estimatedMicros? L, priceVersion? Key, cacheHit B | U(W, eventKey), (W, createdAt), (provider, createdAt), (W, projectId, revision). Append-only events for tokens, characters, render seconds, output bytes and retries. |

### Scheduling, publishing and support

| Collection | Fields beyond shared schema | Indexes and constraints |
|---|---|---|
| socialAccounts | W, provider Key, providerAccountId S, handle S, active B, state Key, credentialRef? S, expiresAt? D, checkedAt? D, reviewedTestPostId? ID | U(W, provider) P active=true, (state, expiresAt). Use an encrypted credential store reference. On disconnect revoke access and retain identity history. |
| contentPlans | W, version I, niche S, audience S, settings Settings, exclusions [S], topics [Topic], originJobId ID | U(originJobId), (W, -updatedAt). Validate embedded topic IDs for uniqueness within the plan. |
| automations | W, planId ID, accountId ID, version I, rule Rule, mode review or automatic, state Key, previewDigest S, consentAt? D, consentBy? ID, nextRunAt? D, nextPrepareAt? D, lastOutcome? S, pauseReason? S | (state, nextPrepareAt), (W, accountId, state), (W, planId). Remaining count derived from topics. |
| scheduledPosts | W, version I, originKey Key, accountId ID, automationId? ID, policyVersion? I, localOccurrence? S, planId? ID, topicId? Key, projectId? ID, revision? I, binding? Binding, approvalId? ID, dueAt? D, zone? S, state Key, readyAt? D, reason? Key, submittedAt? D, externalPostId? S, permalink? S, postedAt? D | U(W, originKey), U(W, automationId, localOccurrence) P automationId present, U(accountId, externalPostId) P externalPostId present, (state, dueAt), (W, dueAt, _id), (W, projectId, state), (W, accountId, state). Unprepared slots may lack binding. |
| publishAttempts | W, postId ID, attempt I, bindingDigest S, state Key, containerId? S, externalPostId? S, requestId? S, reason? Key, startedAt D, finishedAt? D, lastCheckedAt? D | U(postId, attempt), (state, lastCheckedAt). Preserve provider IDs for reconciliation. |
| notifications | W, userId ID, eventKey Key, kind Key, message S, resourceId? ID, readAt? D, emailState? Key | U(userId, eventKey), (userId, -createdAt, -_id), (userId, readAt, -createdAt). Persist in-app notice even if email fails. |
| auditEvents | workspaceId? ID, actorId? ID, actorType Key, action Key, resourceType Key, resourceId? ID, requestId Key, outcome Key, reason? Key | (workspaceId, -createdAt), (action, -createdAt). Append-only, redacted. Include admin controls, consent, revocations, publication and deletion. |

### Worked index and query example

Use partial uniqueness to avoid a collision between unrelated manual posts, which have no automation or local occurrence. Require both fields together on automated records. This Mongoose sketch illustrates the index declarations and the due-post scan.

```ts
scheduledPostSchema.index(
  { workspaceId: 1, automationId: 1, localOccurrence: 1 },
  {
    unique: true,
    partialFilterExpression: { automationId: { $type: "objectId" } }
  }
)
scheduledPostSchema.index({ state: 1, dueAt: 1 })
const due = await ScheduledPost.find({
  state: "ready",
  dueAt: { $lte: now, $gte: new Date(now.getTime() - 15 * 60_000) }
}).select("_id workspaceId version dueAt").sort({ dueAt: 1 }).limit(50).lean()
```

This cross-workspace read is restricted to the internal scheduler. Selection is not a claim. Apply the transaction in section 4E before external submission. A separate expiration scan moves overdue rows beyond the grace window to skipped or held. The creator calendar always adds workspaceId.

### Validation beyond the public schemas

| Check | Enforced by |
|---|---|
| The same scene ID appears twice in a revision | Whole-document array validation, because a compound index does not enforce uniqueness inside one document |
| Binding names an export from another project | Load export, revision, destination and asset by workspace in the approval transaction |
| Simultaneous workers try to reserve the same topic | Match the topic ID and available state in a single array element, check plan version and require one modified document |
| A post is ready without a verified file or approval | State transition guard plus final worker recheck. Reject inconsistent writes even from internal callers. |
| R2 contains bytes with no committed metadata | Sweep abandoned uploads by reservation and age. Never publish or sign an unverified object. |

## 4. Atomic operations and failure handling

Transactions below run on MongoDB. Do not keep a transaction open across Redis, R2, email or provider calls. Commit durable intent first. Retry transaction conflicts using the same business identifiers.

### A. Registration and session rotation

Consume an unexpired pending invitation and create user, workspace and initial session together. Use the invitation email, not an arbitrary submitted address. A competing redemption matches zero records. A password reset consumes its token, updates the password and increments sessionEpoch. Validate the stored epoch and current account status on access. Rotation marks the old session rotated and creates a successor in the same family. Reuse revokes the family. Disabling a member suspends their workspace, terminates sessions and holds upcoming work.

### B. Edit and approve

1. Match projects by workspace, ID, expected revision and absence of deletedAt. Insert the child snapshot and its asset references. Advance the head with a conditional update. A zero match rolls everything back and returns 409.
2. Clear stale current pointers, revoke affected approvals and hold dependent unpublished posts. A submitted or unknown attempt remains under reconciliation. Keep its exact historical binding.
3. The narration fingerprint covers normalized input, claims, ordered script, scene settings, resolved voice and provider configuration. A review round is identified separately. Verify the latest round again when accepting a command. Content changes require revalidation.
4. Media workers attach results only if project, revision and target job still match. An old result may remain discoverable in history. A new export does not silently substitute for the one selected on a scheduled post.

### C. Job acceptance, replay and cancellation

Commit a request receipt, job, initial dispatch and audit record together. Use the durable receipt for replay and a deterministic queue identifier derived from job and attempt. Publish the dispatch to Redis after commit. An expired dispatch lease can be retried. A worker atomically changes an eligible job to running and assigns a fresh fencing token. Check that token on every write. A late worker cannot finalize a reclaimed job.

On restart, scan due jobs, sent dispatches missing from Redis and expired job leases. Requeue safe checkpoints. If a paid call or publication might have completed, mark needs_review or unknown and reconcile. Check cancellation before the next external operation. Keeping a request receipt for a proposed 7 days after completion covers ordinary retries. Never let an active receipt expire. Use a far-future expiry until terminal completion. Keep originKey on each post independently of receipt expiry.

### D. Spending and reuse

Reserve against the UTC day using the condition `settledMicros + reservedMicros + estimate <= limitMicros`. Apply a limit reduction to today's ledger in the same transaction as the settings change. Commit the reservation and provider call identity before submission. Unknown price requires explicit manual authorization and is reported separately. Block unpriced unattended work. Check verified cache entries first.

Settle exactly once by transitioning a reserved item, subtracting its reservation, adding measured cost and writing usage events together. Release on confirmed rejection. Hold uncertain costs. Alert if actual cost exceeds estimate. A daily cap cannot undo an accepted request. If the worker crashes after synthesis, recover the confirmed asset before invoking ElevenLabs again.

### E. Reserve an episode and publish

For the pilot, each automation has one posting time per selected day. Use the intended local calendar date as localOccurrence so changing the hour or daylight-saving offset cannot create a second automatic post for that date. Store the original zone and resolved dueAt separately. A UTC time and a mutable rule version are unsuitable as the unique slot key. Hold or update existing unsubmitted slots on a rule change. Preserve committed history.

In one transaction reserve the next available topic, insert its scheduledPosts record, enqueue preparation and advance nextPrepareAt. A duplicate slot rolls back the reservation. For manual posts derive originKey from actor and idempotency key. For recurring posts derive it from automation and localOccurrence. Log exhaustion and pause when no topics remain.

Immediately before submission verify workspace status, global pause, automation version and consent, actual account identity, approved binding, due window, cancellation and export checks. Fence concurrent control changes using conditional writes on the relevant control records and post version. Atomically move ready to submitting and create the attempt. Store external IDs when returned. Confirm publication, update topic state, record a qualifying reviewed test post and enqueue a notification. A timeout after submission is unknown. Only confirmed absence permits another attempt. MongoDB uniqueness cannot guarantee exactly-once delivery to a remote service.

### F. Media deletion and restore

While linking an asset, require ready state, insert the reference and increment its counter in one transaction. Removing a reference decrements only if the row existed. Before deletion, reject live dependencies and block new links by conditionally transitioning ready to deleting at zero references. Recheck actual references, delete the R2 object, then remove its record. A missing object on retry is safe after ownership and deletion state are established.

For project deletion, cancel or resolve dependent schedules and jobs first. Tombstone the project and detach its references in restartable batches. Preserve a minimal published-history record without keeping unnecessary private material. Reclaim orphan cache pairs when no other revision uses them. Duplicate projects retain independent references. Do not delete a published Reel from Meta. Clean worker scratch space within 24 hours and scan abandoned uploads separately.

## 5. Mongoose conventions and rollout

- Use explicit collection names, strict schemas, timestamps, validation on updates and explicit optimistic version predicates. Place unique and partial indexes in reviewed migrations. Reject payloads that contain raw update operators. No generic object-to-query mapping.
- Use single-field TTL indexes with expireAfterSeconds set to zero for absolute purge dates. Evaluate expiration synchronously on every use. Keep inactive token digests only for required reuse checks. Access-token lifetime, reset-link expiry, backup frequency and audit retention remain deployment settings.
- For existing CLI files use a separate import command in a later phase. Require explicit workspace assignment, map stable scene IDs, verify file checksums, translate legacy boards into a first Beat, flag missing parameters and never import a local fingerprint as publishing consent.
- Roll out additive schema changes first. Backfill by ID with resumable checkpoints, verify counters and duplicates, then enable stricter validation and indexes. Rehearse rollback on a restored replica set. Never rely on deleting Redis to undo database changes.
- Before team testing, exercise two simultaneous revision writes, two reservation attempts, a duplicate dispatch, a worker lease expiry, one revoked destination and a simultaneous asset link and deletion. Inspect query plans for the library, dashboard, due scheduler, spending and approval queues. Measure index cost against pilot data.
- Restore MongoDB and R2 into isolation with providers disabled. Verify object checksums and links, recover nonterminal work and compare published IDs before re-enabling dispatch. Choose recovery objectives and retention with the owner before deployment.

## 6. Delivery order

| Stage | Introduce |
|---|---|
| Private workspace | users, workspaces, invitations, sessions, oneTimeTokens, systemSettings, auditEvents |
| Creation and review | projects, videoVersions, reviews, approvals, brandKits, assets, assetRefs, builds, exports, ratings |
| Background generation | jobs, dispatches, requestReceipts, providerCalls, speechCache, budgetDays, reservations, usageEvents, notifications |
| Publishing and automation | socialAccounts, scheduledPosts, publishAttempts, contentPlans, automations |

These are implementation groups. Enable each public workflow only when its dependencies are present. For example, narration requires the background-generation records even if a project already exists.
