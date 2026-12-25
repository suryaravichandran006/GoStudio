# FRAME

A conversational AI creative studio for creating images, directing motion, and refining every detail in one continuous conversation — powered by the **fal Agent SDK**.

> Make something worth a second look.

![FRAME desktop workspace](docs/screenshots/desktop.png)

---

## Version 1 — What Ships

**Release status:** Engineering, visual design, accessibility, and deterministic test suites pass against the production build (`E2E_PRODUCTION=1`). A read-only fal Agent API check returned **HTTP 403 (account restricted/locked)**. Testing stayed at **$0.00**, so live generation, editing, and playback remain unverified until account access is restored. See [docs/IMPLEMENTATION_EVIDENCE.md](docs/IMPLEMENTATION_EVIDENCE.md).

[Desktop workspace](docs/screenshots/desktop.png) · [Mobile workspace](docs/screenshots/mobile.png) · Both show the actual first-run state without a live key. Inspiration plates in the empty contact sheet are locally bundled static imagery (see [public/inspiration/PROVENANCE.md](public/inspiration/PROVENANCE.md)) and are clearly labeled as example inspiration — never as FRAME generations.

### Implemented
- **Real fal Agent SDK adapter (`@fal-ai/client@1.11.0-alpha.4`)** — server-only wrapper calling `agent.responses.create`, `retrieve`, `stream`, `answer`, `cancel`, `artifacts.retrieve`, and `storage.upload`. Zero fake providers or mock substitutions in production.
- **Editorial contact-sheet workspace** — warm bone-paper canvas (`#F6F3EC`), charcoal gallery media matting (`#161513`), darkroom vermilion accent (`#C83E26`), locally bundled `Instrument Serif` + `DM Sans` + `JetBrains Mono` typography (`@fontsource`, zero external font CDN), and Swiss viewfinder aperture mark + SVG favicon.
- **4-plate visual inspiration contact sheet** — draft-only starter plates (product campaign, editorial still life, image transformation, cinematic motion) that populate the composer without auto-spending.
- **Creative brief composer** — multiline auto-grow input, lightweight `Auto | Image | Video` intent selector (transparently framing natural-language intent sent to fal), PNG/JPEG/WebP image upload with magic-byte checks, validated HTTPS reference URLs, drag-and-drop sheet, contextual refinement banner, and one-click save-as-recipe.
- **Conversational thread & persistent history** — create, reopen, rename, and remove conversations from history, scoped to an opaque HttpOnly session cookie in SQLite (`node:sqlite`, WAL mode), displaying real artifact thumbnails when available.
- **Creative Library & Saved Recipes (session-scoped)** — inspect real generated plates across conversations (never fictional gallery items), and save/edit/delete reusable prompt recipes that draft into the composer without spending credits.
- **Separate create & observe lifecycle** — `POST /api/conversations/:id/messages` journals the exact SDK request and idempotency key inside a transaction *before* calling the provider; `GET /api/responses/:id/stream` observes existing responses via SSE (`snapshot`, `observation_error`, `heartbeat`, `end`) with bounded polling fallback.
- **Duplicate-safe recovery, cancellation & input requests** — identical replays return the original job; mismatched payloads return `409`; lost acknowledgements recover with the exact saved request and idempotency key; `Stop` triggers explicit provider cancellation; native `fal.input_request` clarification & approval cards validate server-side and support `pending_submission` recovery.
- **Spend, access & security guardrails** — server-only `FAL_KEY`, production `DEMO_ACCESS_CODE` gate, same-origin CSRF checks, bounded request bodies, fixed-window rate limits, per-session active lock, global concurrency cap, durable daily start quotas (`quota_ledger`), and credential redaction.
- **Responsive & accessible** — tested across `360`, `390`, `768`, `1024`, `1440`, and `1920px`, with axe-core WCAG 2 A/AA and 2.1 AA checks, mobile drawer with Escape/focus restore, lightbox modal with Escape/focus restore, and reduced-motion support.

### Optional Assignment Features Status

| Feature | Status | Rationale |
|---|---|---|
| Streaming, image/video presentation, live activity, attachments, URLs, history, refinement, questions/approvals, download | Implemented (live verification blocked by fal HTTP 403) | Core creative workflow |
| Saved creative recipes | **Implemented & verified locally** | High user value for repeatable briefs; zero paid spend |
| Creative library | **Implemented & verified locally** | Reuses real artifact rows with session isolation |
| Intent selector (`Auto` / `Image` / `Video`) | **Implemented & verified locally** | Lightweight natural-language framing sent honestly to Agent SDK |
| Video attachments | **Deferred / live verification blocked** | Needs live testing of fal storage & video MIME limits |
| Explicit model selection | **Deferred** | SDK exposes `agent.models.listAgentModels()`, currently HTTP 403; Auto default prevents premature complexity |
| OpenUI forms | **Deferred to V2** | Custom accessible cards cover real `fal.input_request` shapes cleanly |
| User accounts / login | **Deferred to V2** | Adds evaluator friction; session cookies + `DEMO_ACCESS_CODE` fit demo scope |
| Audio / 3D generation | **Deferred to V2** | Kept outside V1 to protect image/video workflow focus |

---

## Version 2 — Prioritised Roadmap

1. **Verified video attachments & editing controls** — crop, mask, trim, and video-input support once fal access is restored.
2. **Explicit model & generation settings** — optional speed/quality and resolution controls for experienced creators.
3. **Rich OpenUI forms & editable plans** — visual multi-stage planning UI once native clarification/approval flows are live-validated.
4. **User accounts, cross-device sync & deletion controls** — stronger identity, billing limits, and explicit provider-side deletion tools.
5. **Batch variations, comparison & final selections** — side-by-side comparison leveraging `selectFinalArtifacts`.
6. **Audio / 3D & multimodal workflows** — broaden beyond image and video once those pipelines are dependable.
7. **Collaboration & team sharing** — shared review links, comments, and team approvals.

---

## Quick Start

### Prerequisites
- **Node.js** `22.22+` (tested on `v24.18.0`, built-in `node:sqlite`)
- **npm** `10+`
- Restricted **fal Agent API key** for live generation (UI, recipes, library, and tests run at $0 without one)

### Setup & Run
```bash
npm ci
test -f .env.local || cp .env.example .env.local
npm run dev -- --hostname 127.0.0.1   # http://127.0.0.1:3000
```

Production build locally:
```bash
npm run build
npm start -- --hostname 127.0.0.1
```

Optional SDK checks (requires active fal account):
```bash
npm run check:agent                  # read-only model list check (no paid job)
RUN_LIVE_SMOKE=1 npm run smoke:agent # paid single-image opt-in (bypasses app quota)
```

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

**Why `@fal-ai/client@1.11.0-alpha.4`?** During verification, `latest` (`1.11.0`) and `alpha` (`1.11.0-alpha.6`) did **not** include `src/agent/`. Pinning `1.11.0-alpha.4` (matching official Agent SDK guides) provides the genuine typed Agent runtime.

**Key endpoints:** `/api/health`, `/api/session`, `/api/conversations`, `/api/conversations/[id]`, `/api/conversations/[id]/messages`, `/api/responses/[id]`, `/api/responses/[id]/stream`, `/api/responses/[id]/answer`, `/api/responses/[id]/cancel`, `/api/responses/[id]/recover`, `/api/artifacts`, `/api/artifacts/[id]`, `/api/recipes`, `/api/recipes/[id]`, `/api/uploads`.

---

## Configuration

| Variable | Purpose | Default |
|---|---|---|
| `FAL_KEY` | Restricted server-side Agent API key | *(empty — UI shows calm unavailable state)* |
| `SESSION_SECRET` | HMAC secret for session cookie hashing | required in prod for paid actions |
| `DEMO_ACCESS_CODE` | Evaluator access gate | required in prod for paid actions |
| `DATABASE_PATH` | Persistent SQLite path | `./data/frame.db` |
| `MAX_ACTIVE_GENERATIONS` | Global concurrent active response cap | `2` |
| `SESSION_DAILY_START_LIMIT` | Per-session daily generation starts | `5` |
| `GLOBAL_DAILY_START_LIMIT` | Global daily generation starts | `15` |
| `UPLOAD_MAX_BYTES` | Max image upload size in bytes | `10485760` (10 MiB) |
| `NEXT_PUBLIC_ENABLE_VIDEO_STARTER` | Legacy flag (video motion plate is now labeled `Motion`) | `false` |
| `RUN_LIVE_SMOKE` | Must equal `1` for paid `smoke:agent` | `0` |

---

## Testing & Deployment

```bash
npm run typecheck
npm run lint
npm run test
npm run build
E2E_PRODUCTION=1 npm run test:e2e
npm audit
```

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the prepared `Dockerfile`, `/api/health` check, and persistent-disk hosting comparison, and [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md) for the 3–5 minute recording plan.

---

## Documentation

- [One-page Product Engineering Write-up](docs/PRODUCT_WRITEUP.md)
- [Implementation Evidence & Acceptance Matrix](docs/IMPLEMENTATION_EVIDENCE.md)
- [Architecture Decisions & Interview Walkthrough](docs/DECISIONS.md)
- [Deployment Readiness](docs/DEPLOYMENT.md)
- [Demo Video Script](docs/DEMO_SCRIPT.md)
- [Inspiration Asset Provenance](public/inspiration/PROVENANCE.md)
