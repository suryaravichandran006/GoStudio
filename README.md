<div align="center">

<img src="app/icon.svg" alt="FRAME viewfinder mark" width="44" height="44" />

# FRAME (V1 + V2)

**A conversational AI creative studio for creating images, directing motion, generating audio/3D assets, editing multi-stage plans, comparing outputs, and sharing threads for team review — powered by the fal Agent SDK.**

*Make something worth a second look.*

[![Next.js 15](https://img.shields.io/badge/Next.js-15.5-161513?style=flat-square)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-161513?style=flat-square)](https://www.typescriptlang.org)
[![fal Agent SDK](https://img.shields.io/badge/fal%20Agent%20SDK-1.11.0--alpha.4-C83E26?style=flat-square)](https://fal.ai/docs/documentation/agent/sdk)
[![SQLite WAL](https://img.shields.io/badge/Persistence-node%3Asqlite%20WAL-4A463F?style=flat-square)](https://nodejs.org/api/sqlite.html)

[Quick Start](#quick-start) · [What Ships (V1 + V2)](#version-1--version-2--what-ships) · [Screenshots](#screenshots) · [Architecture](#architecture) · [Testing](#testing--verification) · [Write-up](docs/PRODUCT_WRITEUP.md)

</div>

---

> **Current Verification Status**  
> All engineering, visual design, accessibility, container persistence, and deterministic test suites **pass** against the production build (`E2E_PRODUCTION=1`). A read-only fal Agent API check (`npm run check:agent`) returned **HTTP 403 (account restricted/locked)**. Testing stayed at **$0.00** — no mock provider exists in production, and live generation, editing, and video playback remain unverified until fal account access is restored. See [docs/IMPLEMENTATION_EVIDENCE.md](docs/IMPLEMENTATION_EVIDENCE.md).

---

## Screenshots

| Desktop Studio (`1440×900`) | Mobile Studio (`390×844`) |
| :---: | :---: |
| <img src="docs/screenshots/application/desktop/studio.png" alt="FRAME desktop workspace — real first-run state with no FAL_KEY" width="100%" /> | <img src="docs/screenshots/application/mobile/studio.png" alt="FRAME mobile workspace — real first-run state with no FAL_KEY" width="240" /> |

<sub>Both screenshots above capture the **actual running application** backed by local SQLite without a live `FAL_KEY`. The 4-plate contact sheet uses locally bundled static inspiration imagery ([provenance](public/inspiration/PROVENANCE.md)) — explicitly labeled as example inspiration, never as FRAME-generated outputs.</sub>

<details>
<summary><strong>More views &amp; test-fixture QA previews</strong></summary>

| Actual local app | Test-fixture QA previews *(not live fal outputs)* |
| :--- | :--- |
| [Recipes](docs/screenshots/application/desktop/recipes.png) · [Save recipe](docs/screenshots/application/desktop/save.png) · [Library empty](docs/screenshots/application/desktop/library-empty.png) · [Setup details](docs/screenshots/application/desktop/setup.png) · [Missing thread](docs/screenshots/application/desktop/missing.png) | [Active plate](docs/screenshots/qa/desktop/active.png) · [Refinement chip](docs/screenshots/qa/desktop/refine.png) · [Lightbox](docs/screenshots/qa/desktop/lightbox.png) · [Clarification](docs/screenshots/qa/desktop/clarification.png) · [Approval](docs/screenshots/qa/desktop/approval.png) · [Recovery](docs/screenshots/qa/desktop/recovery.png) · [Error](docs/screenshots/qa/desktop/error.png) |

Browse the full desktop, tablet, and mobile index in [docs/screenshots/README.md](docs/screenshots/README.md).

</details>

---

## Version 1 & Version 2 — What Ships

Built around a **warm editorial contact-sheet** design system — archival bone paper (`#F6F3EC`), charcoal gallery media matting (`#161513`), darkroom vermilion (`#C83E26`), and locally bundled `Instrument Serif`, `DM Sans`, and `JetBrains Mono` typography (`@fontsource`, zero external font CDNs).

### Version 1 — Core Studio
- **Real fal Agent SDK adapter (`@fal-ai/client@1.11.0-alpha.4`)** — server-only wrapper using `agent.responses.create`, `retrieve`, `stream`, `answer`, `cancel`, `artifacts.retrieve`, and `storage.upload`.
- **4-plate visual inspiration contact sheet** — draft-only starter briefs (*Product campaign*, *Editorial poster*, *Surreal landscape*, *Cinematic motion*) that populate the composer without auto-spending.
- **Separate create & observe lifecycle** — `POST /api/conversations/:id/messages` journals the exact SDK request and idempotency key inside a `BEGIN IMMEDIATE` transaction *before* calling fal; `GET /api/responses/:id/stream` only observes existing responses via SSE with bounded polling fallback.
- **Duplicate-safe recovery, cancellation & input requests** — identical replays return the original job; mismatched payloads return `409`; lost acknowledgements replay the exact saved request and idempotency key; **Stop** triggers explicit provider cancellation; native `fal.input_request` clarification & approval cards validate server-side and support `pending_submission` recovery.
- **Saved Creative Recipes & Session History** — persistent SQLite (`node:sqlite`, WAL mode) history with real artifact thumbnails, rename/confirm-remove, and reusable draft-only recipes.
- **Guardrails & accessibility** — server-only `FAL_KEY`, opaque HttpOnly session cookies, production `DEMO_ACCESS_CODE` gate, same-origin CSRF checks, bounded bodies, rate limits, quotas, secret redaction, responsive across `360–1920px`, and axe-core WCAG 2 A/AA & 2.1 AA checks.

### Version 2 — Implemented Completely
1. **Multimodal Uploads & Media Support (`PNG`/`JPEG`/`WebP` + `MP4`/`WebM` + `MP3`/`WAV`)** — magic-byte signature verification (plus strict `sharp` decoding for still images), configurable `UPLOAD_MAX_VIDEO_BYTES`, routed cleanly via `input_image` and `input_file` with `mime_type`.
2. **Studio Generation Controls & Live Model Discovery** — collapsible **Controls** popover in the composer sending real `AgentRequest.model` (discovered via `GET /api/models` → `agent.models.listAgentModels()`) and `fal.generation_settings_overrides` (`aspect_ratio`, `resolution`, `duration`, `generate_audio`, `reviewBeforeGenerating`), with `Auto` default.
3. **Editable Multi-Stage Plans** — normalizes `fal.block` (`kind: "plan"`) into interactive [PlanCard.tsx](components/conversation/PlanCard.tsx) cards supporting inline step editing, per-step approval toggles, add/remove steps, saving via `PATCH /api/plans/[id]` (`agent.plans.update`), and execution via `POST /api/plans/[id]/run` (`agent.plans.run`).
4. **Optional Local Accounts, Cross-Device Sync & Data Deletion** — zero-friction anonymous sessions by default, plus optional `Account / sync` modal (`crypto.scryptSync` + per-user salt, `timingSafeEqual`) that adopts anonymous conversations/recipes, syncs across browsers/devices, and provides confirmed local data deletion (`DELETE /api/account`).
5. **Final Deliverable Selection & Plate Comparison** — mark outputs as **Final** via `POST /api/responses/[id]/select-final` (`agent.responses.selectFinalArtifacts`), and compare any two plates in a **Side-by-Side** or **Interactive Split Slider** modal ([CompareModal.tsx](components/media/CompareModal.tsx)).
6. **Searchable Library & JSON Export** — filter Library across `All / Images / Video / Audio / 3D / Final`, search by title/prompt/conversation, launch 2-plate comparisons, and export portable conversation manifests (`GET /api/conversations/[id]/export`).
7. **Audio & 3D Artifact Support** — native `<audio controls>` player for audio outputs, `.GLB/.GLTF` download cards for 3D assets, and `Audio` / `3D` creative intent selectors alongside `Auto` / `Image` / `Video`.
8. **Team Review & Shareable Read-Only Links** — create/revoke 128-bit read-only review links (`POST`/`DELETE /api/conversations/[id]/share`) rendered at `/share/[token]` with live reviewer feedback comments (`POST /api/share/[token]/comments`) and zero exposure of private keys or other threads.
9. **Generation Cost Summary Route** — `GET /api/conversations/[id]/summary` backed by `agent.conversations.generationSummary` (explicitly distinguishing unpriced requests and excluded LLM usage).

### Feature Verification Matrix

| Feature | Status | Notes |
| :--- | :--- | :--- |
| Core chat, streaming, recovery, cancel, clarifications & approvals | **Implemented** | Verified via SQLite & browser fixtures; live fal calls blocked by HTTP 403 |
| Multimodal uploads (`image` + `video` + `audio`) & URLs | **Implemented, live unverified** | Magic-byte checks & `input_file` forwarding tested; live storage blocked |
| Studio Controls & live model discovery | **Implemented, live unverified** | Real `generation_settings_overrides` & `listAgentModels()` wired |
| Editable Plans (`updatePlan` / `runPlan`) | **Implemented, live unverified** | Normalized `fal.block` plans & SDK calls verified in integration tests |
| Final Selection & Side-by-Side / Slider Comparison | **Implemented & verified locally** | Real `selectFinalArtifacts` + interactive `CompareModal` |
| Local Accounts, Cross-Device Sync & Local Deletion | **Implemented & verified locally** | `scrypt` auth, multi-device sync & deletion tested in Vitest + Playwright |
| Library Search, Filters & JSON Export | **Implemented & verified locally** | Cross-conversation filters & downloadable `.frame.json` manifest |
| Audio & 3D Players & Intents | **Implemented & verified locally** | Native `<audio>`, 3D `.GLB/.GLTF` card & `Audio`/`3D` intent framing |
| Revocable Share Links & Review Comments | **Implemented & verified locally** | Verified across separate authenticated/unauthenticated browser contexts |
| Live generation / video playback / hosted demo | **Blocked / Pending** | Awaits fal HTTP 403 unlock & approved test budget |

---

## Architecture

```mermaid
flowchart LR
  A["Browser · StudioWorkspace"] -->|"Validated commands"| B["Next.js API Routes"]
  B --> C["Session · Ownership · Quota"]
  C --> D[("SQLite · WAL")]
  C --> E["Server-only fal Adapter"]
  E --> F["fal Agent SDK (1.11.0-alpha.4)"]
  F -->|"Accepted ID / Snapshots"| E
  E --> D
  E -->|"Normalized DTOs"| B
  B -->|"SSE: snapshot / error / end"| A
  A -->|"Reconnect / Retrieve"| B
  A -->|"Media Preview"| G["Provider Media URL"]
```

- **Why separate create and observe?** Creating a paid task (`agent.responses.create`) and observing progress (`agent.responses.stream`) have different failure modes. Journaling the command and persisting the accepted provider ID *before* opening an SSE stream guarantees that refreshes, disconnects, and tab switches never trigger duplicate charges.
- **Why full snapshot replacement?** The fal Agent SDK emits atomic `AgentResponseView` snapshots keyed by a per-response `sequence_number`. Persisting monotonically prevents duplicate assistant text or duplicate artifact cards.
- **Why pin `@fal-ai/client@1.11.0-alpha.4`?** During verification, `latest` (`1.11.0`) and `alpha` (`1.11.0-alpha.6`) did **not** ship `src/agent/`. Pinning `1.11.0-alpha.4` (matching official Agent SDK docs) provides the genuine typed Agent runtime.
- **Why `node:sqlite`?** Zero native C++ build friction on Node 24, real ACID transactions across restarts, and clean container volume persistence — traded consciously against horizontal/serverless scaling.

### API Surface

| Endpoint | Methods | Purpose |
| :--- | :---: | :--- |
| `/api/health` | `GET` | Read-only DB readiness & non-secret config status |
| `/api/session` | `GET`, `POST` | Issue/check opaque HttpOnly session, account status & access gate |
| `/api/account` | `GET`, `POST`, `DELETE` | Optional local register/login/logout & local data deletion |
| `/api/models` | `GET` | Live fal Agent model discovery (`listAgentModels`) |
| `/api/conversations` | `GET`, `POST` | Owner/user-scoped thread list (with real thumbnails) & create |
| `/api/conversations/[id]` | `GET`, `PATCH` | Thread detail, rename, or remove from local history |
| `/api/conversations/[id]/messages` | `POST` | Transactional journal + quota reserve + `responses.create` (with settings) |
| `/api/conversations/[id]/summary` | `GET` | Provider generation summary (`generationSummary`) |
| `/api/conversations/[id]/export` | `GET` | Portable JSON brief & artifacts manifest export |
| `/api/conversations/[id]/share` | `GET`, `POST`, `DELETE` | Create, inspect, or revoke read-only review link |
| `/api/share/[token]` · `/comments` | `GET`, `POST` | Public read-only review snapshot & reviewer comments |
| `/api/responses/[id]` · `/stream` | `GET` | Retrieve/normalize or observe read-only SSE stream |
| `/api/responses/[id]/answer` · `/cancel` · `/recover` | `POST` | Clarification/approval answer, explicit cancel & safe recovery |
| `/api/responses/[id]/select-final` | `POST` | Mark final deliverables via `selectFinalArtifacts` |
| `/api/plans/[id]` · `/run` | `PATCH`, `POST` | Edit or execute multi-stage fal Agent plans |
| `/api/artifacts` · `/api/artifacts/[id]` | `GET` | Session/user library contact sheet & expired-link refresh |
| `/api/recipes` · `/api/recipes/[id]` | `GET`, `POST`, `PATCH`, `DELETE` | Session/user-owned reusable creative recipes |
| `/api/uploads` | `POST` | Validated PNG/JPEG/WebP, MP4/WebM & MP3/WAV upload via `fal.storage.upload` |

---

## Quick Start

### Prerequisites
- **Node.js** `22.22+` *(tested on `v24.18.0`, built-in `node:sqlite`)*
- **npm** `10+`
- Restricted **fal Agent API key** *(optional for reviewing the UI, recipes, library, and test suite at $0)*

### Local Run
```bash
git clone https://github.com/suryaravichandran006/GoStudio.git
cd GoStudio
npm ci
test -f .env.local || cp .env.example .env.local
npm run dev -- --hostname 127.0.0.1
```

Open `http://127.0.0.1:3000`. No key is needed to explore the workspace, draft from any starter plate, save/edit recipes, or inspect the empty library state.

### Production Build & Optional SDK Checks
```bash
npm run build
npm start -- --hostname 127.0.0.1

# Optional — requires active fal account access:
npm run check:agent                   # read-only model list check (no paid job)
RUN_LIVE_SMOKE=1 npm run smoke:agent  # paid single-image opt-in (bypasses app quota)
```

---

## Environment Variables

| Variable | Purpose | Default |
| :--- | :--- | :--- |
| `FAL_KEY` | Restricted server-side Agent API key | *(empty — calm unavailable state)* |
| `SESSION_SECRET` | HMAC secret for session cookie hashing (`32+` chars) | required in prod for paid actions |
| `DEMO_ACCESS_CODE` | Private evaluator gate | required in prod for paid actions |
| `DATABASE_PATH` | Persistent SQLite database path | `./data/frame.db` |
| `MAX_ACTIVE_GENERATIONS` | Global concurrent active response cap | `2` |
| `SESSION_DAILY_START_LIMIT` | Per-session daily generation starts | `5` |
| `GLOBAL_DAILY_START_LIMIT` | Global daily generation starts | `15` |
| `UPLOAD_MAX_BYTES` | Max image upload size (bytes) | `10485760` (10 MiB) |
| `NEXT_PUBLIC_ENABLE_VIDEO_STARTER` | Legacy flag (video motion plate is labeled `Motion`) | `false` |
| `RUN_LIVE_SMOKE` | Must equal `1` to run paid `smoke:agent` | `0` |

> **Cost note:** Quotas count generation *starts*, not guaranteed USD spend. Multi-step agent jobs and resumed approvals may incur extra provider charges — configure provider-side spending caps on the fal account directly.

---

## Testing & Verification

```bash
npm run typecheck                  # TypeScript strict check — PASS
npm run lint                       # ESLint — PASS (0 warnings, 0 errors)
npm test                           # Vitest — PASS (41 tests in 8 files)
npm run build                      # Production build — PASS
npx playwright install chromium --only-shell
E2E_PRODUCTION=1 npm run test:e2e  # Playwright + axe WCAG — PASS (34 passed, 8 conditional skips)
npm audit                          # Dependency audit — 0 vulnerabilities
```

- Tests use real local SQLite and an isolated `FalAgentAdapter` test double — never live paid endpoints.
- Container verification built from [Dockerfile](Dockerfile) confirmed HTTP `200` on `/api/health` and session + recipe persistence across container replacement using a mounted Docker volume.
- See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for persistent-disk hosting options and caveats (why ephemeral serverless platforms like Vercel cannot run SQLite as-is).

---

## Project Structure

```text
app/                  Next.js App Router pages, styles, icon & API route handlers
components/
  composer/           Brief composer, intent toggle, uploads & URL input
  conversation/       Honest activity strip, clarification & approval cards
  media/              Charcoal-matted ArtifactCard, Thumbnail & lightbox modal
  primitives/         Swiss viewfinder BrandMark
  workspace/          StudioWorkspace, HistorySidebar, LibraryView, RecipesView
lib/
  client/             Typed same-origin API client & SSE stream consumer
  server/             SQLite DB, session auth, quota ledger, commands & fal adapter
  shared/             DTO contracts, Zod validation, media helpers & SSE parser
public/inspiration/   Locally bundled static inspiration assets + PROVENANCE.md
scripts/              Read-only check-agent.ts & opt-in paid smoke-agent.ts
tests/                Vitest unit/integration & Playwright desktop/tablet/mobile E2E
docs/                 Write-up, evidence matrix, decisions, deploy & demo guides
```

---

## Documentation

- [One-page Product Engineering Write-up](docs/PRODUCT_WRITEUP.md)
- [Implementation Evidence & Acceptance Matrix](docs/IMPLEMENTATION_EVIDENCE.md)
- [Architecture Decisions & Interview Walkthrough](docs/DECISIONS.md)
- [Deployment Readiness & Docker Guide](docs/DEPLOYMENT.md)
- [Demo Video Script (3–5 min)](docs/DEMO_SCRIPT.md)
- [Visual Review & Screenshot Index](docs/screenshots/README.md)
- [Inspiration Asset Provenance](public/inspiration/PROVENANCE.md)
