# AI Video Generator — project status and handoff

**Start here when continuing work in another editor or AI session.** The current milestone is a working local scaffold with a public homepage and a separate command-line video planner. The next proposed milestone is invite-only authentication. No release has been deployed as part of this work.

**Branch policy** — Start from `develop`, the GitHub default. Integrate and test changes there. Merge a reviewed release from `develop` into `main` when ready to deploy. The initial scaffold on both branches is `5fa0570`. Check `git status -sb` and `git log -5 --oneline` for the current checkout and any later work.

## What works today

| Area | Current behavior | Code to start with |
| --- | --- | --- |
| Homepage | Next.js and Tailwind serve a white homepage with a looping muted reel, expanded player and sample gallery. Forma is a placeholder name. | [Homepage](apps/web/app/page.tsx) |
| Studio preview | Both creation buttons open a static prototype. It previews a brief locally. It cannot save projects or generate a video. | [Prototype](apps/web/public/studio.html) |
| API and diagnostics | Express exposes `GET /api/v1/health`. The Next.js proxy serves the same path. `/status` shows the API and MongoDB state using TanStack Query and Redux Toolkit. Disabled MongoDB is expected in lightweight mode. | [API](apps/api/app.ts) · [Status](apps/web/app/status/page.tsx) |
| Local services | Optional Mongoose connection, single-node MongoDB replica set and Redis configuration. The BullMQ worker only answers diagnostic pings. | [Compose](compose.yaml) · [Worker](apps/worker/main.ts) · [Configuration](packages/runtime/index.ts) |
| Planning | CLI accepts fixtures or a topic or brief for Gemini. Zod checks script, storyboard, evidence references and timing cues. Review produces an approval fingerprint. | [CLI](apps/cli/main.ts) · [Planner](packages/planner/index.ts) |
| Narration | Approved CLI drafts can request ElevenLabs MP3s, character timings and cue frames. Files and validated cache entries stay under ignored `outputs/`. | [Narration instructions](README.md#live-generation) |
| Rendering | Solar and Excel use separate sample renderers. The sample MP4s demonstrate the visual target. | [Solar](samples/solar/reel.py) · [Excel](samples/vba-test/render.py) |

**Still planned** — User accounts, saved projects and revisions, the web editor, API generation jobs, Socket.IO progress, a shared Remotion preview and export renderer, media checks, private R2 storage, Instagram connection, publishing, calendar and recurring jobs. The API and database documents describe the target. Check the implementation table before assuming an endpoint exists.

**Pilot scope** — Internal team, English educational videos, portrait 9:16, 30/45/60 seconds. Keep other video types possible. Domain purchase, final branding, pricing and subscriptions are deferred.

## Resume locally

1. Use Node 24.12+ and pnpm 11. Run `pnpm install --frozen-lockfile` from the repository root. See [setup](README.md#local-application-scaffold) for environment details.
2. Run `pnpm dev` for [the homepage](http://127.0.0.1:3000/) and [diagnostics](http://127.0.0.1:3000/status). Leave `MONGODB_URI` unset for this mode.
3. For database and queue work, follow [local services](README.md#local-services). Use `pnpm infra:up`, `pnpm dev:all` and `pnpm smoke:queue` in place of the lightweight run.
4. Run `pnpm check`, `pnpm test` and `pnpm build` for code changes. Use `pnpm generate --fixture solar` for offline planning. Live provider calls can spend credits. Keep secrets in the local untracked `.env`.

## Next proposed work

Start with the [identity API](docs/API_DESIGN.md#identity), [identity collections](docs/DB_DESIGN.md#identity-and-workspace-controls) and [OpenAPI schemas](docs/openapi.json). Implement invitation redemption and session handling before connecting private projects to the browser.

- Add Mongoose models and indexes for identities, workspace membership, invitations and sessions. Provide a repeatable local setup for the first invited user.
- Implement CSRF protection, invitation-bound registration, login, refresh rotation, logout and `GET /me` under `/api/v1`. Connect the sign-in and invitation screens.
- Verify that an invited user can sign in, refresh and sign out. Reject expired or reused invitations, invalid CSRF tokens and revoked sessions. Retain the anonymous homepage and existing CLI tests.

Then build project persistence and the first saved brief, followed by planning, review, narration and rendering. Refer to the [PRD](docs/PRD.md), [system design](docs/SYSTEM_DESIGN.md) and [pipeline strategy](docs/PIPELINE_STRATEGY.md) for the broader sequence.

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
