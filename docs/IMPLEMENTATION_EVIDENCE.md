# FRAME — Implementation Evidence & Verification Record

**Date:** 25 December 2026  
**Environment:** macOS, Node.js `v24.18.0`, npm `11.16.0`, Next.js `15.5.31`, `@fal-ai/client@1.11.0-alpha.4`  
**API spend:** **$0.00** (read-only Agent check returned **HTTP 403 — Account restricted/locked**)

## Verification Categories (Strictly Separated)
- **Automated unit & integration tests:** real SQLite (`node:sqlite`) + isolated `FalAgentAdapter` test double (no live calls).
- **Browser verification:** real Chromium desktop (`1440×900`) and mobile (`390×844`) running against `next start` (`E2E_PRODUCTION=1`).
- **Fixture-based UI state previews:** clearly labeled `docs/screenshots/qa/*.png` generated via Playwright route interception for visual QA only — **never** claimed as real fal outputs.
- **Real SDK verification:** `@fal-ai/client@1.11.0-alpha.4` package exports/types verified in `node_modules` and `tests/integration/sdk.test.ts`; live `check:agent` blocked by HTTP 403.

## Quality Gate Results

| Check | Command | Status | Result |
|---|---|---|---|
| Clean dependency audit | `npm audit` | PASS | 0 vulnerabilities after installing `@fontsource/*` |
| TypeScript strict | `npm run typecheck` | PASS | 0 errors |
| ESLint | `npm run lint` | PASS | 0 warnings, 0 errors |
| Unit + SQLite integration | `npm run test` | PASS | **6 files, 30/30 passed** |
| Production build | `npm run build` | PASS | Next.js 15.5.31 compiled cleanly (18 routes + `/icon.svg`) |
| Playwright E2E + axe WCAG | `E2E_PRODUCTION=1 npm run test:e2e` | PASS | **17 passed, 1 mobile-only skip** on desktop (`next start`, 14.0s) |
| Read-only fal SDK check | `npm run check:agent` | BLOCKED | HTTP 403 — fal account restricted/locked |
| Paid live smoke (`R1–R8`) | `RUN_LIVE_SMOKE=1 npm run smoke:agent` | NOT RUN | $0 budget & HTTP 403 blocker |

## Visual QA Screenshots
- **Real empty states (no key, no fake history):**
  - [docs/screenshots/desktop.png](screenshots/desktop.png) (1440×900)
  - [docs/screenshots/mobile.png](screenshots/mobile.png) (390×844)
- **Test-fixture state previews (visual QA only, NOT live fal outputs):**
  - `docs/screenshots/qa/03-desktop-active.png`, `04-mobile-active.png`, `07-lightbox.png`, `08-refine-chip.png`, `09-clarification.png`, `10-approval.png`, `11-activity-recovery.png`, `13-error.png`, `15-desktop-library.png`

## Deliberate Visual Refinement Pass
After inspecting initial Phase III captures, 5 concrete issues were fixed:
1. **Above-the-fold desktop composition:** Tightened hero scale (`50px` single-line `Instrument Serif`) and plate aspect (`4/3.6`) so all 4 inspiration plates, captions, and the full composer sit cleanly above the fold at `1440×900`.
2. **Mobile contact sheet:** Switched mobile empty grid from 1-column to crisp `2×2` so all 4 plates read as a photography contact sheet.
3. **Eliminated duplicate unavailable notice:** Kept the calm collapsible `Creative engine unavailable` strip and simplified the composer helper line below.
4. **Lightbox & card framing:** Removed fade-in opacity delay on the lightbox panel and capped inline `ArtifactCard` image height to `420px` so single portrait plates fit with their `PLATE 01 · Refine` bar visible.
5. **Contrast-safe motion + idempotency fix:** Removed opacity interpolation from `.fade-in` so WCAG contrast stays >= 4.5:1 on frame 0; fixed `pendingCommandIdRef` fingerprinting in `StudioWorkspace.tsx` to use the resolved `targetConversationId` so retrying a failed first submit reuses the exact same `commandId`.

## Acceptance Matrix

| ID | Status | Evidence |
|---|---|---|
| A01 | PASS | Pinned `@fal-ai/client@1.11.0-alpha.4`, verified `src/agent/*` & `sdk.test.ts` |
| A02 | BLOCKED | Live image generation requires unlocked fal account & approved budget |
| A03 | PASS locally | Server-only `FAL_KEY`, `.gitignore`, redaction tests, zero secrets in browser bundle |
| A04 | PASS locally | Session isolation across conversations, responses, artifacts, **recipes & library** |
| A05 | PASS locally | Journal-before-create, idempotency replay fix verified by `journey.spec.ts`, SQLite reopen recovery |
| A06 | PASS locally | Monotonic `sequence_number`, duplicate SSE frame handling, artifact retention |
| A07 | PASS with fixtures | Honest status labels, elapsed time, no fake percentages/progress |
| A08 | PASS with fixtures | Clarification & approval cards, validation, same-key recovery |
| A09 | PASS with fixtures | Explicit `Stop` calls provider cancel; local disconnect never fakes cancel |
| A10 | PASS with fixtures | Lost ack, stream drop polling fallback, expired media refresh, calm error states |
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
| A21 | PASS locally | Typecheck, ESLint, 30 unit/integration tests, production build |
| A22 | PASS | Updated `README.md` with V1, V2, screenshots, setup, SDK rationale |
| A23 | PASS | Updated `docs/PRODUCT_WRITEUP.md` |
| A24 | NOT RUN | Repo not pushed/published (per instruction) |
| A25 | READY | `docs/DEMO_SCRIPT.md` prepared; recording awaits unlocked fal account |
| A26 | PASS | `docs/DECISIONS.md` updated |
| A27 | PASS | All 4 inspiration plates & saved recipes draft-only (never auto-spend) |
| A28 | BLOCKED live | All local controls verified; provider-dependent actions await HTTP 403 resolution |
