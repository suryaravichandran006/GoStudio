# FRAME

FRAME lets creators describe a visual, inspect the result and refine a selected image in the same conversation using the fal Agent SDK.

## Version 1 — Local prototype

**Release status** · The browser and server paths have deterministic test coverage. A read-only Agent API check returned HTTP 403. Live generation, editing and playback remain unverified. See the [acceptance matrix](docs/IMPLEMENTATION_EVIDENCE.md) and the [product note](docs/PRODUCT_WRITEUP.md).

[Desktop workspace](docs/screenshots/desktop.png) · [Mobile workspace](docs/screenshots/mobile.png) · Both show the actual first-run state without a key.

### Implemented
- **Real fal Agent SDK adapter (`@fal-ai/client@1.11.0-alpha.4`)** — server-only wrapper using `agent.responses.create`, `retrieve`, `stream`, `answer`, `cancel`, `artifacts.retrieve`, and `storage.upload`. Zero fake providers or sample substitutions in production.
- **Conversational thread & persistent history** — create, reopen, rename, and remove conversations from history, scoped to an opaque HttpOnly session cookie backed by SQLite (`node:sqlite`, WAL mode).
- **Separate create and observe lifecycle** — `POST /api/conversations/:id/messages` journals the exact SDK request and idempotency key inside a transaction *before* calling the provider; `GET /api/responses/:id/stream` observes existing responses via SSE (`snapshot`, `observation_error`, `heartbeat`, `end`) without ever starting paid work.
- **Duplicate-safe recovery & cancellation** — identical command replays return the original job; mismatched replays return `409 Conflict`; lost acknowledgements recover with the exact saved request and idempotency key; `Stop` triggers explicit provider cancellation rather than faking local termination.
- **Clarification & approval handling** — renders real `fal.input_request` payloads (single-select, multi-select, free text, and explicit approve/reject), validates answers server-side against fresh state, persists exact answers before submission, and supports `pending_submission` recovery.
- **Iterative refinement & media inspection** — inline image/video cards preserving aspect ratio (`object-contain`), native video controls (`playsInline`, `preload="metadata"`), expandable lightbox modal (Escape/focus restoration), expired-link refresh, partial-error reporting, and **Refine** chips sending `fal.input_artifact` in the same fal conversation.
- **Image upload & HTTPS reference URLs** — PNG/JPEG/WebP upload with magic-byte verification (`fal.storage.upload`, 1-day lifecycle) and validated HTTPS-only reference URLs (rejecting obvious private address literals, localhost and embedded credentials).
- **Spend & access guardrails** — server-only `FAL_KEY`, production `DEMO_ACCESS_CODE` gate, per-session concurrency lock, global concurrency cap, durable daily start quotas (`quota_ledger`), and sanitized error redaction.
- **Editorial studio UI** — responsive desktop (1440px) and mobile (320px–390px drawer) workspace, keyboard navigation, visible focus rings, draft-only starter prompts, smart auto-scroll with "Jump to latest", and honest status indicators.

### Not yet live-verified / limited
- **Live text-to-image (R1), refresh recovery (R2), artifact refinement (R3), video generation (R4), upload/URL edit (R5), live clarification (R6), live cancellation (R7)** — require a configured restricted `FAL_KEY` and approved test credit budget.
- **Video starter prompt** — hidden by default (`NEXT_PUBLIC_ENABLE_VIDEO_STARTER=false`) until video access and budget are verified.
- **Video file attachments** — deferred to V2 until supported storage/input paths are live-tested.

---

## Version 2 — What Comes Next (Priority Order)

1. **Expanded media inputs and editing controls** — verified video uploads, cropping, masks, trim, and aspect controls once core iteration is live-validated.
2. **Durable asset library and export** — cross-thread organisation, metadata search, longer retention, and reliable export beyond thread history.
3. **Explicit model and generation settings** — optional speed/quality and resolution controls for experienced creators without overwhelming first-time users.
4. **Saved skills and recipes** — reusable creative workflow templates for repeated campaign production.
5. **Rich OpenUI forms, editable plans, and approvals** — visual multi-stage planning UI once native clarification/approval flows are validated.
6. **User accounts, cross-device sync, and deletion controls** — stronger authentication, per-user billing caps, and explicit provider-side deletion tools before public launch.
7. **Batch variations, comparison, and final selections** — side-by-side selection leveraging `selectFinalArtifacts` when comparing multiple concepts.
8. **Audio / 3D and multimodal project workflows** — expand beyond image and video once those pipelines are dependable.
9. **Collaboration and team sharing** — shared review links, comments, and team approvals.

---

## Quick Start

### Prerequisites
- **Node.js** `22.22+` (tested on `v24.18.0`, which ships built-in `node:sqlite`)
- **npm** `10+`
- A restricted **fal Agent API key** for live generation (UI shell and deterministic tests run without one)

### Setup
```bash
npm ci
test -f .env.local || cp .env.example .env.local
```

For a no-cost walkthrough leave `FAL_KEY` blank. The composer and examples work without a provider. Send and upload remain disabled.

For live use, create a restricted key with the **AGENT** permission preset in [fal’s SDK setup guide](https://fal.ai/docs/documentation/agent/sdk). Enter it directly in `.env.local`. Keep the file private. Generate a fresh value separately for `SESSION_SECRET` and `DEMO_ACCESS_CODE` with `openssl rand -hex 32`. The production server requires both for paid actions. Enter the demo code in the browser when prompted. Only the operator needs the provider key.

Run `npm run check:agent` to read the model list without submitting a job. If fal reports a locked account, resolve access with fal before trying a paid request. A successful read does not verify generation or storage permissions. Review [fal billing](https://fal.ai/docs/documentation/agent/access-and-pricing) first.

### Run
```bash
npm run dev -- --hostname 127.0.0.1  # http://127.0.0.1:3000
```

SQLite is created and migrated automatically at `DATABASE_PATH`. Restart after changing environment variables. Stop the development server before building locally.
```bash
npm run build
npm start -- --hostname 127.0.0.1
```

### Optional Live Smoke Check (Paid — Explicit Opt-In)
This script bypasses the app quota ledger. Use it only with explicit spending approval. Each invocation starts a separate request. It runs a text-to-image call using the exact same `@fal-ai/client@1.11.0-alpha.4` SDK surface and prints redacted metadata:
```bash
RUN_LIVE_SMOKE=1 npm run smoke:agent
```

---

## Usage

1. Open `/` — click a starter to draft a prompt (never auto-sends) or type your own instruction.
2. Optionally attach a PNG/JPEG/WebP image or an HTTPS direct image URL.
3. Submit once — follow truthful provider status and elapsed time; click **Stop** to request provider cancellation.
4. If the agent pauses for a clarification or approval, answer inline to resume the *same* response.
5. Click **Expand** to inspect full-size media, **Download** / **Open original**, or **Refine** to attach that artifact (`fal.input_artifact`) into your next prompt in the same conversation.
6. Refresh or reopen any thread from the sidebar — active responses automatically reconnect without starting a duplicate job.

---

## Architecture

```mermaid
flowchart LR
  A[Browser: StudioWorkspace] -->|Validated commands| B[Next.js API Routes]
  B --> C[Session / Ownership / Quota]
  C --> D[(SQLite: WAL)]
  C --> E[Server-only fal Adapter]
  E --> F[fal Agent SDK 1.11.0-alpha.4]
  F -->|Accepted ID / Snapshots| E
  E --> D
  E -->|Normalized DTOs| B
  B -->|SSE: snapshot / error / end| A
  A -->|Reconnect / Retrieve| B
  A -->|Media Preview| G[Provider Media URL]
```

- **Why separate create and observe?** Creating a paid task (`agent.responses.create`) and observing progress (`agent.responses.stream`) have different failure modes. Separating them lets FRAME persist the command journal, idempotency key, and accepted provider ID before opening a stream so a refresh can observe an existing request without creating another one.
- **Why full snapshot replacement?** The fal Agent SDK emits atomic `AgentResponseView` snapshots with a per-response `sequence_number`. Persisting and rendering monotonically by sequence prevents duplicate text or duplicate artifact cards.
- **Why `node:sqlite`?** Keeps the exercise self-contained with zero native build friction, transactional quota reservations, and durable command recovery across restarts. It is **not** meant for ephemeral serverless filesystems.

---

## Configuration & Spend Guardrails

| Variable | Purpose | Default |
|---|---|---|
| `FAL_KEY` | Restricted server-side Agent API key | *(empty — UI shows setup state)* |
| `SESSION_SECRET` | HMAC secret for opaque session cookie hashing | required for production generation (32+ characters) |
| `DATABASE_PATH` | Persistent SQLite database path | `./data/frame.db` |
| `DEMO_ACCESS_CODE` | Evaluator gate required for production generation | *(disabled)* |
| `MAX_ACTIVE_GENERATIONS` | Global concurrent active response cap | `2` |
| `SESSION_DAILY_START_LIMIT` | Per-session daily generation starts | `5` |
| `GLOBAL_DAILY_START_LIMIT` | Global daily generation starts | `15` |
| `UPLOAD_MAX_BYTES` | Max image upload size in bytes | `10485760` (10 MiB) |
| `NEXT_PUBLIC_ENABLE_VIDEO_STARTER` | Show video starter prompt after live verification | `false` |
| `RUN_LIVE_SMOKE` | Must equal `1` to run paid `smoke:agent` script | `0` |

> **Cost note:** Per-request quotas count *starts*, not guaranteed USD spend. Multi-step agent jobs and resumed approvals may incur additional provider charges; configure provider-side spending limits on the fal account directly.

---

The demo enforces UTC daily upload attempt limits of 12 per session and 60 globally. Per minute it accepts 120 authenticated API requests per session, 90 session POSTs and 12 unlock attempts across the instance. These fixed windows suit a small review group. Failed upload attempts count. Changing the access code invalidates previous grants.

## Recovery and deployment

If a stream drops, FRAME polls the known response up to three times. Reconnect reads the existing response. Recover reuses the saved command when acceptance is uncertain. Resume uses the exact saved answer. Stop requests cancellation, and charges may already have accrued. If a media URL expires, use Refresh link. Cross-origin downloads can open in a new tab, where you can save the original.

Local review only. No hosted URL is provided. Use one persistent Node process with a writable SQLite volume. Keep development bound to loopback. Hosting also requires HTTPS, an access code, a strong session secret, provider spending controls and a proxy that preserves streaming.

## Testing

```bash
npm run typecheck    # TypeScript strict check
npm run lint         # ESLint
npm run test         # Vitest unit + SQLite integration tests (test double adapter)
npx playwright install chromium --only-shell
npm run test:e2e     # Chromium desktop and mobile emulation
npm run build
E2E_PRODUCTION=1 npm run test:e2e  # starts the production build on port 3100
npm audit
```

Deterministic tests use an isolated test double conforming to `FalAgentAdapter` and never run against live paid endpoints. No mock provider is selectable in production.

---

## Trade-offs & Known Limitations

- **Alpha SDK pinning:** During implementation, `@fal-ai/client@1.11.0` (`latest`) and `1.11.0-alpha.6` (`alpha`) did not include `src/agent/`. We pinned `@fal-ai/client@1.11.0-alpha.4` exactly as documented in the fal Agent guides so the real Agent SDK types and runtime methods are present.
- **Single-instance persistence:** SQLite on local disk fits a controlled prototype/demo. Horizontal scaling or Vercel serverless requires migrating the store to a managed SQL database.
- **Session-scoped history:** History is tied to an HttpOnly cookie (30 days). Clearing cookies removes access; archiving from FRAME history does **not** delete provider-side resources.
- **Media retention:** Generated and uploaded media URLs depend on fal retention policies; FRAME refreshes artifact metadata via `agent.artifacts.retrieve` when links expire.
- **Data notice:** Prompts and attached images are sent to fal for generation. Files upload when selected. Only use media you have permission to share. Avoid confidential content. SQLite stores prompts, references and signed links on disk. Protect this folder and backups.

---

## Documentation

- [One-page Product Engineering Write-up](docs/PRODUCT_WRITEUP.md)
- [Implementation Evidence & Verification Matrix](docs/IMPLEMENTATION_EVIDENCE.md)
- [Architecture Decisions & Interview Walkthrough](docs/DECISIONS.md)
