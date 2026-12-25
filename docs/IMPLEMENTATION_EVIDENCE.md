# FRAME — Implementation Evidence & Verification Record

**Date:** 25 December 2026  
**Environment:** macOS, Node.js `v24.18.0`, npm `11.16.0`, Next.js `15.5.31`, `@fal-ai/client@1.11.0-alpha.4`  
**API spend:** **$0.00** (read-only Agent check returned **HTTP 403 — Account restricted/locked**)

## Phase IV verification

Baseline `cc4a9eb`. The commands below target the Phase IV revision containing this document. Review the [screenshot index](screenshots/README.md) for the originals and the separate test previews.

| Check | Evidence |
|---|---|
| Dependency installation and audit | `npm ci`, `npm ls --depth=0`, `npm audit`. No reported npm vulnerabilities |
| Static checks | `npm run typecheck` and `npm run lint` passed |
| Vitest | `npm test` passed 36 tests in 7 files, including local SQLite and the installed client with a controlled fetch transport |
| Production | `npm run build` passed. Playwright starts `next start` on loopback |
| Browser and axe | `E2E_PRODUCTION=1 CAPTURE_QA=1 npm run test:e2e` passed 32 cases. One desktop skip for the mobile drawer, exercised on phone and tablet |
| Visual review | 1440×900, 768×1024 and 390×844 CSS pixels in Chromium. Additional overflow checks at 360, 1024 and 1920. Axe WCAG 2 A/AA and 2.1 AA tags on selected states. No physical-device, screen-reader or cross-engine certification |
| Container | Built locally from the allowlisted context. Two network-isolated containers reported HTTP 200 and database ready. A recipe and its owner session survived replacement using the same Docker volume |
| Live check | `npm run check:agent` returned HTTP 403, account locked. No paid smoke, uploads to fal, generation, deployment or publication |
| Scope | Tests exercise ownership, wrong-thread attachments, MIME mismatch, truncated uploads, duplicate submissions, stale snapshots, recovery and access rotation. Automated checks cannot establish live provider behavior |

## Verification boundaries

The application captures use a real local backend without a fal key. QA captures intercept requests, delay responses or use static local images. The product has no fixture mode. No screenshot demonstrates a real generated artifact. The minimum live requirement remains blocked.

After access and spending approval, use a separate review session. Verify a real image and follow-up, same-conversation refinement, upload and URL use, short video playback, reconnect, cancellation if approved, and saved history after restart. Record actual outcomes and provider charges. Do not use QA captures for the demo.

## Acceptance Matrix

| ID | Status | Evidence |
|---|---|---|
| A01 | PASS | Pinned `@fal-ai/client@1.11.0-alpha.4`, verified `src/agent/*` & `sdk.test.ts` |
| A02 | BLOCKED | Live image generation requires unlocked fal account & approved budget |
| A03 | PASS locally | Server-only `FAL_KEY`, `.gitignore`, redaction tests, secret checks limited to scanned files and history |
| A04 | PASS locally | Session isolation across conversations, responses, artifacts, **recipes & library** |
| A05 | PASS locally | Journal-before-create, idempotency replay fix verified by `journey.spec.ts`, SQLite reopen recovery |
| A06 | PASS locally | Monotonic `sequence_number`, duplicate SSE frame handling, artifact retention |
| A07 | PASS with fixtures | Honest status labels, elapsed time, no fake percentages/progress |
| A08 | PASS with fixtures | Clarification & approval cards, validation, same-key recovery |
| A09 | PASS with fixtures | Explicit `Stop` calls provider cancel; local disconnect never fakes cancel |
| A10 | PASS with fixtures | Lost ack, stream drop polling fallback, interruption and error presentation |
| A11 | PASS with fixtures | Same-conversation `fal.input_artifact` refinement chip & `Refined` lineage indicator |
| A12 | NOT RUN | Real video generation & playback (blocked by HTTP 403) |
| A13 | PASS locally | SQLite WAL persistence across reload & restart |
| A14 | PASS locally | Owner-scoped history, thumbnails, rename, confirm archive, 404 isolation |
| A15 | NOT RUN live | Magic-byte PNG/JPEG/WebP & HTTPS URL checks pass; live storage upload blocked |
| A16 | DEFERRED | Video attachments deferred until live verification |
| A17 | PASS with fixtures | Lightbox Escape/focus restore, download/open original, Refine |
| A18 | PASS locally | Verified 0 horizontal overflow at **360, 390, 768, 1024, 1440, 1920px** |
| A19 | PASS locally | Axe WCAG 2 A/AA & 2.1 AA, contrast-safe motion, keyboard focus, reduced motion |
| A20 | PASS locally | Active locks, daily quotas, request rate limits, access-code rotation |
| A21 | PASS locally | Typecheck, ESLint, 36 unit/integration tests, production build |
| A22 | PASS | Updated `README.md` with V1, V2, screenshots, setup, SDK rationale |
| A23 | PASS | Updated `docs/PRODUCT_WRITEUP.md` |
| A24 | NOT RUN | Repo not pushed/published (per instruction) |
| A25 | READY | `docs/DEMO_SCRIPT.md` prepared; recording awaits unlocked fal account |
| A26 | PASS | `docs/DECISIONS.md` updated |
| A27 | PASS | All 4 current inspiration plates & saved recipes draft-only (never auto-spend) |
| A28 | BLOCKED live | Deterministic suite passed; provider-dependent actions await HTTP 403 resolution |
