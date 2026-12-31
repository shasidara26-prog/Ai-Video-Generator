# AI Video Generator — project status and handoff

**Start here when continuing work in another editor or AI session.** The signed-in studio uses the approved Screening Room dashboard. Phase 1 dashboard and account management (F17–F24) are implemented for the local pilot. Phase 1 is approved. Phase 2 F25 Create Project is on develop at `4d23c8f`. F26 Project Library is approved for develop. F27 Open Saved Project is next and has not started. The video planner still runs separately on the command line. No release has been deployed as part of this work.

**Feature workflow** — Verify each feature, update this handoff and commit separately after user approval. Push approved work to develop.

**Branch policy** — Start from `develop`, the GitHub default. Integrate and test changes there. Merge a reviewed release from `develop` into `main` when ready to deploy. The initial scaffold on both branches is `5fa0570`. Check `git status -sb` and `git log -5 --oneline` for the current checkout and any later work.

## What works today

| Area | Current behavior | Code to start with |
| --- | --- | --- |
| Homepage | Next.js and Tailwind serve a white homepage with a looping muted reel, expanded player and sample gallery. Forma is a placeholder name. | [Homepage](apps/web/app/page.tsx) |
| Identity | Admin-managed creator access, local creator invitations, registration with an owner workspace, Argon2id passwords, login, rotating JWT cookies, logout and authenticated profile updates, password changes and local reset links. | [Routes](apps/api/auth.ts) · [Models](apps/api/identity.ts) · [Setup](README.md#local-sign-in) |
| Studio | Screening Room supports previewing a brief, animated artwork, sample playback, navigation, profile and sign-out. Create project transfers dashboard settings into a private draft and saves the first revision in MongoDB. [Form](apps/web/app/studio/create-project.tsx) · [Storage](apps/api/projects.ts). Light and dark themes cover home, access, studio and diagnostics. | [Studio](apps/web/app/studio/page.tsx) · [Forms](apps/web/app/auth-form.tsx) |
| Project library | Search private drafts, filter by format, sort, switch views, load more and inspect project metadata. | [Library](apps/web/app/studio/library.tsx) · [API](apps/api/projects.ts) |
| API and diagnostics | Express exposes `GET /api/v1/health`. The Next.js proxy serves the same path. `/status` shows the API and MongoDB state using TanStack Query and Redux Toolkit. Disabled MongoDB is expected in lightweight mode. | [API](apps/api/app.ts) · [Status](apps/web/app/status/page.tsx) |
| Local services | Optional Mongoose connection, single-node MongoDB replica set and Redis configuration. The BullMQ worker only answers diagnostic pings. | [Compose](compose.yaml) · [Worker](apps/worker/main.ts) · [Configuration](packages/runtime/index.ts) |
| Planning | CLI accepts fixtures or a topic or brief for Gemini. Zod checks script, storyboard, evidence references and timing cues. Review produces an approval fingerprint. | [CLI](apps/cli/main.ts) · [Planner](packages/planner/index.ts) |
| Narration | Approved CLI drafts can request ElevenLabs MP3s, character timings and cue frames. Files and validated cache entries stay under ignored `outputs/`. | [Narration instructions](README.md#live-generation) |
| Rendering | Solar and Excel use separate sample renderers. The sample MP4s demonstrate the visual target. | [Solar](samples/solar/reel.py) · [Excel](samples/vba-test/render.py) |

**Still planned** — Production email delivery, reopening and editing revisions, the web editor, API generation jobs, Socket.IO progress, a shared Remotion preview and export renderer, media checks, private R2 storage, Instagram connection, publishing, calendar and recurring jobs. The API and database documents describe the target. Check the implementation table before assuming an endpoint exists.

**Pilot scope** — Internal team, English educational videos, portrait 9:16, 30/45/60 seconds. Keep other video types possible. Domain purchase, final branding, pricing and subscriptions are deferred.

## Resume locally

1. Use Node 24.12+ and pnpm 11. Run `pnpm install --frozen-lockfile` from the repository root. See [setup](README.md#local-application-scaffold) for environment details.
2. Run `pnpm dev` for [the homepage](http://127.0.0.1:3000/) and [diagnostics](http://127.0.0.1:3000/status). For anonymous-only development leave `MONGODB_URI` unset. For authentication use [local sign-in](README.md#local-sign-in) and run `pnpm test:auth`.
3. For database and queue work, follow [local services](README.md#local-services). Use `pnpm infra:up`, `pnpm dev:all` and `pnpm smoke:queue` in place of the lightweight run.
4. Run `pnpm check`, `pnpm test` and `pnpm build` for code changes. Use `pnpm generate --fixture solar` for offline planning. Live provider calls can spend credits. Keep secrets in the local untracked `.env`.

## Next proposed work

F26 is approved. Next proposed feature is F27, opening a saved project and reading its full brief. Start with a feature plan, then design review in Stitch before implementation. The feature history below records earlier milestones and the checks performed as each feature was added.

## Phase 1 review

| Feature | Completed for the local pilot | Deferred or limited |
| --- | --- | --- |
| F17–F19 Dashboard | Responsive Screening Room, theme toggle, animated preview, brief controls and sample playback | Recent work is sample content. Create project opens F25. |
| F20 My Profile | Save display name, time zone and reminder preference in MongoDB | Reminder delivery is pending. Email and role are read-only. |
| F21 Change password | Verify current password, validate the replacement and revoke sessions on all devices | No outstanding pilot item identified. |
| F22 Recovery | Single-use reset links, account isolation, expiry and local mailbox cleanup | [Local delivery](README.md#local-password-recovery) only. |
| F23 Invitations | Admin creation, listing, revocation and single-use registration with a private workspace | Local mailbox only. Interrupted delivery may reserve an address until expiry. |
| F24 Member access | Admin-only directory, suspend and restore creator access, revoke sessions and record changes | Admin provisioning stays in the CLI. Visible tabs check every 10 seconds. |

**Before production** — Configure email delivery and recovery from interrupted jobs. Coordinate throttling and delivery ordering before scaling to multiple API instances. Shared workspaces are outside the pilot scope.

## Phase 2 progress

F25 implements POST /api/v1/projects. Use /studio#create-project while signed in or /studio-preview#create-project for a local example without saving. The preview uses existing art and recorded narration. Additional formats are stored as preferences only. F26 lists private drafts at /studio#projects via GET /api/v1/projects. Use /studio-preview#projects for sample data. Full brief retrieval, editing and generation are pending. Reconcile the [API contract](docs/openapi.json) and [identity design](docs/DB_DESIGN.md#identity-and-workspace-controls) with the local pilot. Each user owns one workspace, redemption consumes the invitation, and each session family stores the current refresh digest plus its predecessor for race detection. Invitation preview uses POST /api/v1/auth/invitation. Shared memberships, production email and deployment remain open.

Refer to the [PRD](docs/PRD.md), [system design](docs/SYSTEM_DESIGN.md) and [pipeline strategy](docs/PIPELINE_STRATEGY.md) for the broader sequence.

## Update before every push

The person or AI preparing the push updates this file as part of the change. Refresh the current sections and append a short entry below. Include the date, branch, changes and paths, checks run and results, skipped checks or blockers, and the next concrete step. Use a past commit ID only when known. Do not include credentials, private prompts or customer data. Review the staged diff and commit the update before pushing. For a release, merge the updated handoff into `main` with the code.

## Change history

### 2026-12-27 · Initial scaffold and review fixes · main and develop · 5fa0570

- Established the workspace, homepage, diagnostics, CLI and samples listed above. Protected incomplete drafts, validated speech before caching, marked changed narration stale, retained diagnostic jobs until results were read and corrected degraded health reporting.
- Previous verification passed 18 tests, TypeScript and ESLint. Five consecutive Redis worker checks passed. Local MongoDB connectivity and homepage playback were verified separately. Compose configuration was validated. Docker startup was unverified because daemon access was restricted. The review regression suite used mocked speech responses.
- Next step was to establish a shared handoff before further implementation.

### 2026-12-27 · Handoff baseline · develop

- Added this status file and linked it from the README and root agent instructions. Checked local documentation links and staged whitespace. Documentation only, so application tests and paid integrations were skipped.
- Next proposed step is the invitation and session milestone above. No active implementation blocker is known.

### 2026-12-28 · Local invite-only authentication · develop

- Added the local replica set helper, private invitation CLI, identity models, session and CSRF endpoints in apps/api and the themed sign-in, join, profile and sign-out flows in apps/web/app. See [setup](README.md#local-sign-in). Invitations expire after 24 hours. No email delivery is configured.
- Passed pnpm check, pnpm test (18), pnpm test:auth (MongoDB integration) and pnpm build. Verified the sign-in form in the browser and exercised registration, profile, login, refresh and logout through the running Next.js proxy with a temporary account. Full browser account creation, production services and paid providers were not tested.
- Next implement workspace-scoped project persistence and test access isolation before connecting the planner.

### 2026-12-28 · Account isolation and authentication review · develop

- Scoped the React workspace in apps/web/app/studio/page.tsx to the authenticated user ID. Sign-in and registration notify other tabs. Focus also triggers session checks. Storage failures no longer interrupt logout or theme controls.
- In apps/api/auth.ts and identity.ts, only the first refresh rotates credentials. A duplicate of the preceding refresh within five seconds gets HTTP 409 without cookies. The web client rechecks /me. Later replay revokes the session. Registration checks invitation validity before Argon2 and again inside the transaction.
- Login limits apply per normalized email and invitation limits per token (15 per minute). The local API also caps these routes at 300 combined requests per minute per process. Revisit shared limits before deploying multiple instances.
- Passed pnpm check, pnpm test (18 existing tests and two new React/session tests in apps/web/studio.test.tsx), pnpm test:auth with an isolated MongoDB database, and pnpm build. UI tests used simulated accounts in jsdom. Live browser registration and sign-in were not repeated. No persistent test account was created.
- Next add workspace-scoped project persistence and test access isolation at the API boundary.

### 2026-12-28 · Screening Room dashboard · develop

- F17–F19 implemented the selected Stitch frame 21 B in apps/web/app/studio with the existing user-keyed session boundary, responsive sidebar, theme switch, brief controls, sample gallery and pausable alpine animation. The alpine artwork was regenerated for the dashboard. Recent work uses the three existing local sample videos.
- Use [dashboard preview](http://127.0.0.1:3000/studio-preview) during development to inspect the shared UI with a fictional profile. The preview has no access to account data. [Studio](http://127.0.0.1:3000/studio) still checks authentication.
- Generate draft only previews text and options locally. Calendar, Automations and Team are placeholders. Next connect workspace-scoped saved projects and replace the sample list with user data. Account editing and invitation controls remain pending.
- Passed pnpm check, pnpm test (20 tests) and pnpm build. Verified light/dark appearance, autoplay, pause, resume and expanded preview on the local desktop preview. Mobile devices and live provider calls were not tested.

### 2026-12-28 · F20 My Profile

- Open My profile from the account menu or Settings in the sidebar. The signed-in [profile](http://127.0.0.1:3000/studio#profile) updates the top bar and stores display name, time zone and email reminders via PATCH /api/v1/me. Email and role are read-only. The [demo](http://127.0.0.1:3000/studio-preview#profile) changes only in memory.
- See apps/web/app/studio/profile.tsx, apps/web/app/session.ts and apps/api/auth.ts. Tested the preview in light and dark themes including Cancel. Tested authenticated persistence in a temporary MongoDB database. No real account was edited. Reminder delivery is deferred. Profile saves require X-Profile-Id. A delayed response cannot override a newer session check. Verified standalone with TypeScript, ESLint, 21 automated tests and isolated MongoDB authentication tests.

### 2026-12-30 · F21 Change password

- Open [Settings → Security](http://127.0.0.1:3000/studio#security) in the authenticated studio. The [development preview](http://127.0.0.1:3000/studio-preview#security) validates sample text locally and sends no password. See apps/web/app/studio/security.tsx and apps/web/app/session.ts.
- POST /api/v1/auth/change-password verifies the current password, accepts a different 12–256 character password, and updates the Argon2id hash, session epoch and session records in a MongoDB transaction. All devices must sign in again. The endpoint limits attempts to five per account per minute. See apps/api/auth.ts and docs/API_DESIGN.md.
- Next implement F22 recovery including single-use reset links and neutral email confirmation.
- Verification passed pnpm check, pnpm test (20 tests), pnpm test:auth and pnpm build. React tests cover validation, feedback and redirect. Isolated MongoDB tests cover competing updates, session revocation and login with the new password. Confirmed local preview HTTP 200 and missing CSRF HTTP 403. No live account credentials were changed.

### 2026-12-30 · F20 and F21 review fixes

- Aligned OpenAPI access-cookie authentication and required X-Profile-Id on profile saves. A late save no longer cancels a newer session check. Profile copy clarifies that reminder delivery is pending.
- Registration and password changes reject whitespace-only new passwords without trimming valid input. Security shows minimum and maximum errors, a character counter and match feedback only for valid entries.
- Passed pnpm check, pnpm test (19 backend/planner/contract and 2 React/session tests), pnpm test:auth on isolated MongoDB, pnpm build and git diff --check. Regression tests include a delayed account switch and password boundaries. Live browser QA was not repeated.
- Next is F22 recovery.

### 2026-12-30 · F22 Forgot and reset password · local review on develop

- Verified origin/develop at F21 `aa641d9` after F20 `0dbc253`. No release or main update.
- [Forgot password](http://127.0.0.1:3000/forgot-password) and /reset-password share the access layout and theme switch. Reset uses F21 password validation. See apps/api/auth.ts, identity.ts and main.ts for neutral responses, request limits, private local delivery, digest storage and transactional session revocation. The development mailbox is ignored by Git. Production email remains disabled.
- Passed pnpm check, pnpm test (19 backend/planner/contract and 3 React/session tests), pnpm test:auth on isolated MongoDB, pnpm build and git diff --check. Confirmed HTTP 200 for sign-in and both recovery routes, connected MongoDB and an empty 204 for a nonexistent address through the proxy. Integration tests captured links in memory. Manual browser testing with the file mailbox is pending. No existing account was changed.
- Next verify the local mailbox and both themes with a test account, then obtain approval for the F22 commit.

### 2026-12-30 · F22 review fixes · local on develop

- Ordered issuance and delivery per normalized email in the single API process. Before running multiple replicas, move this ordering into shared infrastructure. The local mailbox removes expired messages on startup and every minute. See apps/api/auth.ts and apps/api/reset-mail.ts.
- Invalid email input now gets a validation error. POST /api/v1/auth/validate-reset checks eligibility without consuming the link. New fragments clear the form and trigger revalidation. Only a matching session triggers cookie removal and a logout notification. Reset still revokes all sessions of the recovered account.
- Passed pnpm check, pnpm test (20 backend, planner and mailbox tests plus 3 React tests), pnpm test:auth, pnpm build and git diff --check. Isolated MongoDB covered overlapping deliveries, a different signed-in account, expiration, replay and throttling. Headless Chrome used two separate contexts with a disposable API database and mailbox. Verified invalid email and link handling, a successful mobile-width dark theme reset, loss of access in the other session, rejection of the used link and sign-in with the new password. No existing credentials changed.
- F22 approved for develop. Production email remains pending. Next implement admin-only creator invitations, listing and revocation.

### 2026-12-30 · F23 creator invitations · local on develop

- Verified F22 commit `c62e654` on origin/develop. F23 remains uncommitted. The [Team screen](http://127.0.0.1:3000/studio#team) lets admins create, list and revoke pending creator invitations. The [preview](http://127.0.0.1:3000/studio-preview#team) uses only component state. See apps/api/invitations.ts, apps/web/app/studio/team.tsx and [local setup](README.md#creator-invitations).
- Private delivery uses .local/invite-mail/ with 24-hour expiry. No external mail. The pending list excludes CLI admin invitations. Acceptance creates a separate workspace. Historical invitation reporting and shared projects remain outside this pilot.
- Passed TypeScript, lint, 23 automated tests, isolated MongoDB authentication and invitation tests, production build and whitespace checks. Chrome verified preview creation and revocation in desktop light and mobile dark themes. A temporary admin and isolated database verified login, private mailbox delivery, persistence after reload, revocation and rejection of the revoked link. No existing account changed.
- Next review F23, then commit only after approval. Continue Phase 1 with member and role controls.

### 2026-12-31 · F23 review fixes · local on develop

- Invitations stay hidden and cannot be redeemed during delivery. A concurrent retry receives 409 DELIVERY_IN_PROGRESS. A successful retry reuses the original invitation. Delivery failure removes the reservation and receipt. Competing email inserts are checked against the winning transaction.
- Team retains the retry key for an unchanged submission in the mounted form. Expired rows disappear at expiry or on focus. Both the browser and API use packages/runtime/email.ts for validation. Correcting an invalid address clears the error immediately.
- Passed pnpm check, pnpm test (20 backend and planner tests plus 4 React tests), isolated MongoDB authentication integration, pnpm build and whitespace checks. Added overlapping successful and failed delivery tests, simultaneous email requests and a lost-response retry test. Chrome verified invalid email feedback, expiry and reinviting with a simulated 24-hour advance in the desktop and 320px dark preview. No live invitations were created.
- F23 approved for develop. Next implement F24 member administration. A process interruption during local delivery can leave a reservation until its 24-hour expiry. Production delivery and recovery of interrupted jobs remain pending.

### 2026-12-31 · F24 member access · local on develop

- Confirmed F23 commit `27a3dc2` on origin/develop. [Members](http://127.0.0.1:3000/studio#members) lists roles and account status, with creator-only disable, re-enable and sign-out controls. The [preview](http://127.0.0.1:3000/studio-preview#members) uses sample data. See apps/api/members.ts and apps/web/app/studio/members.tsx.
- Every management request checks administrator identity. Changes are transactional and include a retry receipt and private record. Disabling suspends the workspace. Access changes invalidate sessions and reset links. Re-enabling requires a fresh login. Roles are read-only, with admin provisioning still handled by CLI. No project content is exposed.
- Passed pnpm check, pnpm test (24 tests), pnpm test:auth, pnpm build and git diff --check. Chrome verified the preview in desktop light and 320px dark mode. Two isolated browser contexts with disposable MongoDB accounts verified creator restrictions, admin session revocation, disablement, persistence on reload and reactivation. No live accounts changed.
- Next review F24 and obtain approval before committing. Future publishing jobs must honor workspace suspension. Phase 2 starts with workspace-scoped project storage after Phase 1 sign-off.

### 2026-12-31 · F24 member access review fixes · local on develop

- Status retries read the current member without repeating the action. The UI shows the returned status, including reversals by a second admin. Dedicated status and revoke routes select the operation explicitly. Remote revocation blocks API access immediately. Visible studio tabs check every 10 seconds and recheck on return. Background throttling or network failure can delay the redirect.
- Shared validation in packages/runtime/member-reason.ts requires at least five characters after trimming and at most 300 before trimming. Preview and signed-in forms show a counter and reject oversized paste. Accessible action labels identify the creator.
- Passed pnpm check, 25 automated tests, isolated MongoDB integration, pnpm build and git diff --check. Covered competing admins, reversal and replay, mixed-case routes, reset link invalidation, reason boundaries, lost responses and current status feedback. Chrome verified desktop and mobile-width validation, dark mode, accessible names and automatic redirection in about 7.9 seconds with two disposable accounts. No existing accounts were modified.
- F24 approved for develop. Next review the Phase 1 local pilot before starting project persistence. No production release or Phase 2 implementation is included.

### 2026-12-31 · develop · F25 Create Project

- Added the light and dark Create project form in [Studio](apps/web/app/studio/create-project.tsx). It accepts a topic or pasted text, audience, optional source excerpts, format, duration, visual style, Brian or no narration and a captions preference. The example cover uses the dashboard alpine image.
- Added [shared validation](packages/runtime/project.ts) and [MongoDB draft storage](apps/api/projects.ts). An authenticated account creates a project and its first videoVersions snapshot in one transaction. A workspace-scoped key prevents duplicate drafts on retries. Updated API and DB design documents.
- Passed the production build, Git whitespace check, type checks, ESLint, 20 backend/planner/contract tests, 5 web tests and isolated MongoDB integration including concurrent retries and account isolation. Chrome verified both themes, responsive widths down to 320px, sample playback, preview without writes and signed-in creation with the saved settings and source checked in a temporary database.
- The dashboard still shows samples. F26 should list private drafts and test account isolation on reads. No AI calls or deployment.
- F25 review fixes on develop protect unsaved edits on navigation and refresh. An unconfirmed submission stores the validated draft and key in account-specific sessionStorage until success. Reopen Create project in the same tab and resubmit unchanged to recover the receipt. If storage is blocked, retry before leaving. Preview skips this storage and all creation requests.
- Dashboard and form share the 20,000-character limit. Validation identifies the field, source excerpts have numbered labels, the empty cover says “Untitled project” and the creation contract excludes deferred asset settings.
- Rechecked TypeScript, ESLint, 21 backend/contract/planner tests, 7 React/session tests, isolated MongoDB integration, Git whitespace and production build. Chrome verified navigation prompts, same-key recovery across reload with simulated API responses and a 320px preview. F25 approved for develop. F26 starts with design review.

### 2026-12-31 · develop · F26 Project Library

- Implemented approved Stitch frames 33 and 34 in light and dark themes. Projects, All projects and the signed-in creation receipt lead to the library. Covers are illustrative. Dashboard Recent work remains sample content.
- MongoDB reads summaries from the authenticated workspace. API startup fills missing aspect ratios and durations on F25 drafts from their current revision, preserving edit timestamps. Future revision changes must keep these summary fields in sync. The API returns summary fields, supports literal title search, aspect ratio filtering and updated, oldest or title ordering. Cursors are scoped to the workspace and filters. Updated OpenAPI and API design.
- Passed TypeScript, ESLint, 21 backend/planner/contract tests, 9 React/session tests, isolated MongoDB integration, production build and Git whitespace check. Chrome verified light and dark layouts down to 320px, grid/list, search, filtering, paging, empty states, creation and persistence after reload with a disposable account. Signed-out requests returned 401.
- Pending review. No commit, push or deployment. Project details are read-only metadata. Full briefs, editing, rendering and generated thumbnails remain future work.
- Review fixes preserve loaded pages, layout, search, sort and format on Cancel. The signed-in library refreshes on visibility or window focus. Added format and case-insensitive title indexes for filtered and unfiltered queries. Library reads no longer join revisions.
- Rechecked TypeScript, ESLint, 21 backend/contract/planner tests, 10 web tests and isolated MongoDB integration including repeated summary backfill and index checks. Chrome confirmed Cancel and two-tab creation with a simulated focus event against disposable MongoDB data. No large-library benchmark.
- F26 approved for develop. Corrected outdated README and API design statements about which features are implemented. Before the commit, rechecked TypeScript, ESLint, 21 backend/contract/planner tests, 10 web tests, isolated MongoDB integration, production build and Git whitespace. Browser QA was not repeated in this final check.
- Known documentation gaps: POST /api/v1/auth/invitation is missing from OpenAPI, most API errors return only a code instead of the documented Problem shape, and projects do not store the createdBy and schemaVersion fields in the database design. Next plan F27. Access to the Stitch design project is needed for its screens.
