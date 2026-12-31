# AI Video Generator

**Start here** — [Project status and developer handoff](PROJECT_STATUS.md). Read it before starting work and update it in the commits included in every push.

[API design](docs/API_DESIGN.md) · [OpenAPI contract](docs/openapi.json) · [MongoDB design](docs/DB_DESIGN.md)

Local TypeScript planner and scene narration. The existing Excel renderer in samples is a separate prototype. The new planner produces animation instructions, not rendered video.

Use Node 24.12+ and pnpm 11 from the repository root. Install with `pnpm install --frozen-lockfile`. When using the existing sandbox store, append `--store-dir .pnpm-store`. Keep keys in an untracked .env using .env.example as a guide. A blank voice ID uses Brian. The local model selection takes precedence over the Eleven v3 fallback.

## Local application scaffold

Run commands from the repository root. Use Node 24.12+ and pnpm 11. Keep the root .env private. The web config reads only API_PORT for its same-origin proxy. Leave MONGODB_URI unset for a lightweight start.

```sh
pnpm dev
```

Open [the homepage](http://127.0.0.1:3000) for the showreel and sign-in link. For diagnostics open [the status page](http://127.0.0.1:3000/status) and expand connection details. The web page uses TanStack Query to read [API health](http://127.0.0.1:4000/api/v1/health) through the Next.js proxy. Redux Toolkit holds UI state. The status page is a development check. The existing design prototypes live in docs/designs.

| Package | Responsibility |
| --- | --- |
| apps/web | Next.js App Router, React, Tailwind |
| apps/api | Express HTTP service with optional Mongoose connection |
| apps/worker | BullMQ diagnostic consumer |
| packages/runtime | Server configuration validation with Zod |
| apps/cli and packages/planner | Existing standalone generation workflow |

## Local services

Stop the lightweight run first. For local testing only, Docker Compose exposes unauthenticated MongoDB and Redis on loopback. Copy just the local service variables from .env.example into your root .env without overwriting existing keys. Set MONGODB_URI after the database is available. API_PORT defaults to 4000. Restart development or rebuild the web app when changing that port.

```sh
pnpm infra:up
pnpm dev:all
```

In a second terminal run `pnpm smoke:queue` to send a diagnostic ping and verify a worker reply. Check that the status page reports MongoDB connected. Stop the apps with Ctrl+C and run `pnpm infra:down` to stop services while preserving volumes. A configured but unreachable database prevents API startup. Redis is only required for worker commands.

`pnpm check` checks both TypeScript projects and lint rules. `pnpm test` includes a temporary loopback HTTP server. `pnpm build` builds the web app for production. The API and worker run TypeScript directly with Node. The web app and API make no AI calls. Signed-in users can create private project drafts and browse them in the library. Editing, video queues and publishing remain future work.

## Local sign-in

Install MongoDB Server and mongosh. From the project root run `pnpm mongo:local` once per machine restart to start the loopback-only replica set in `.local/mongo`. Compass is an optional client. Registration requires transactions, so use a replica set even for development. Keep these settings in the untracked root `.env`.

```ini
MONGODB_URI=mongodb://127.0.0.1:27117/video_dev?replicaSet=rs0&directConnection=true
WEB_ORIGIN=http://127.0.0.1:3000
```

Set `AUTH_SECRET` to a private value generated locally with `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"`. Restart `pnpm dev` after changing settings. Use the exact configured origin in your browser. Without the database or secret the public homepage still works and authentication returns 503.

Run `pnpm invite admin@example.com admin` for the first local administrator. Use `pnpm invite person@example.com creator` for other developers. Open the URL inside the printed private file on this machine within 24 hours. Reissuing an unused invitation replaces its token. No email is sent. Choose a display name and a password of at least 12 characters. Use the studio avatar to view your profile or sign out. Return at [Sign in](http://127.0.0.1:3000/sign-in).

Run `pnpm test:auth` against the local replica set. It creates and drops a separate randomly named test database. Keep this unauthenticated MongoDB instance on a trusted local machine only.

### Creator invitations

Sign in as an administrator and open [Team](http://127.0.0.1:3000/studio#team). Enter the creator’s email and select **Create invitation**. Find the matching private file in `.local/invite-mail/`. The link works once within 24 hours. The pilot sends no email. Each creator gets a private workspace. Use **Revoke** and confirm to invalidate a pending link. Refresh to see invitations accepted in another browser. Admin provisioning stays in the CLI.

Try the [Team preview](http://127.0.0.1:3000/studio-preview#team) without creating database records or files.

### Member access

Open [Team → Members](http://127.0.0.1:3000/studio#members) as an administrator. Roles are read-only. Only creator accounts can be changed. Confirm **Sign out everywhere** to revoke sessions and password reset links. Disabling a creator also suspends their workspace. Re-enabling restores access with a fresh sign-in. Status changes require a 5–300 character reason recorded in the private administration history. Server access ends immediately after revocation. Visible studio tabs check sessions every 10 seconds and recheck on return. Avoid including credentials or sensitive details.

The [Members preview](http://127.0.0.1:3000/studio-preview#members) uses sample accounts and makes no administrative requests.

### Local password recovery

Open [Forgot password](http://127.0.0.1:3000/forgot-password) and enter an existing local test account’s email. The response is identical for unknown and disabled accounts. In development with loopback HTTP and local MongoDB, open the newest matching file in `.local/reset-mail/`. No email is sent. Anyone with access to the file can use the link, so keep it private. The local API removes expired messages on startup and once a minute while running. Production recovery requests return 503 until a mail provider is configured.

Open the link within 15 minutes and choose a password with 12–256 characters including a non-space character. Only the latest link works. Reopen it from the file if you reload the page before saving. Successful recovery ends every session for that account. A different account already signed in to this browser stays signed in.

## Offline CLI

```sh
pnpm check
pnpm test
pnpm generate --fixture solar
pnpm generate --fixture broken
```

The last command intentionally exits with an unsupported component and missing cue. Other case names are internet, ai, sky and rockets. They test instructions only. They do not verify scientific accuracy.

## Live generation

```sh
pnpm generate --topic "How do solar panels work?" --duration 30
```

Use 30, 45 or 60 seconds. Alternatively pass `--brief path.json` with supplied evidence. Gemini receives the brief including excerpts. Do not include sensitive data.

```json
{
  "topic": "What does a solar inverter do?",
  "audience": "Beginners",
  "duration": 30,
  "sources": [
    {
      "id": "DOE",
      "source": "https://www.energy.gov/cmei/systems/solar-photovoltaic-system-design-basics",
      "excerpt": "Summary. An inverter converts DC electricity from photovoltaic panels to AC electricity for household loads."
    }
  ]
}
```

1. Inspect outputs/RUN/review.md, report.json and evidence.json. Source references are supplied by the creator. There is no automatic retrieval or fact checking. Gemini gets at most one structural repair attempt. Cached responses include token usage.
2. Edit script.json, storyboard.json or the sources in brief.json as needed. Run `pnpm generate --review RUN` to revalidate and get a fresh approval fingerprint. RUN is the printed 16-character folder name.
3. After checking claims and scene instructions, use the printed `pnpm generate --narrate RUN --approve HASH` command. This sends the narration to ElevenLabs and can consume credits. Approval guards against accidental script changes. It is not authentication or publishing permission.
4. Inspect the individual MP3s and audio.json. Cue seconds and zero-based frames at 30 fps are relative to each scene. Duration is the sum of provider alignments before transitions. A difference above 10% is flagged. Verify the actual decoded media before export.

Outputs and the audio cache stay local and are ignored by Git. Repeated generation with the same inputs reopens local edits. If a draft is incomplete, restore the missing file before retrying. Reviewing or narrating a changed or invalid plan marks previous audio stale and incomplete. Identical audio requests reuse validated cached results. Invalid cached responses move to .json.invalid before a fresh request, which can consume credits. If an ambiguous provider failure leaves a .pending marker without a cached result, reconcile usage before removing that marker and retrying. Preserve cached files when debugging. Do not run concurrent edits on the same draft.

See [the system design](docs/SYSTEM_DESIGN.md), [the PRD](docs/PRD.md) and [the pipeline strategy](docs/PIPELINE_STRATEGY.md) for the later rendering and publishing milestones.
