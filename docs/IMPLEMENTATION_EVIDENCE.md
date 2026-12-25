# FRAME verification record

**25 December 2026 · Local review · Release blocked**

The [fal SDK guide](https://fal.ai/docs/documentation/agent/sdk) and installed TypeScript declarations agree on the pinned `@fal-ai/client@1.11.0-alpha.4` interface. The adapter uses [response observation](https://fal.ai/docs/documentation/agent/sdk/responses) and [saved-answer recovery](https://fal.ai/docs/documentation/agent/sdk/inputs). It does not run models directly.

The read-only Agent model list returned HTTP 403 with an account restriction. Testing was limited to $0. No generation, upload, approval or cancellation was sent to fal. No accessible remote, hosted demo or recording has been published.

## Reproduction

macOS, Node v24.18.0, npm 11.16.0, Next.js 15.5.31. This record covers the initial local implementation snapshot. Run `git rev-parse HEAD` to identify your checkout. The pre-existing implementation had no Git history or reliable time log. Local review ran from approximately 09:29 to 09:46. Total development hours are unknown.

| Check | Observed result |
|---|---|
| `npm ci` and `npm audit` | Clean install succeeded. Audit reported zero vulnerabilities. npm warned that ESLint 9 is deprecated. |
| `npm run typecheck` and `npm run lint` | Passed |
| `npm test` | 27 passed in 5 files |
| `npm run test:e2e` | 15 passed. Mobile-only drawer case skipped on desktop and passed on mobile. |
| `npm run build` | Passed with dummy credential markers. Markers absent from browser assets. |
| `E2E_PRODUCTION=1 npm run test:e2e` | Same 15 passes and one desktop skip against `npm start` |
| `npm run check:agent` | Failed with HTTP 403. No model invocation. |
| `npm run smoke:agent` | Paid path not run |
| GitHub Actions | Workflow included, remote execution not run |

The browser suite uses Chromium desktop and mobile emulation. It exercises real session and history routes with the provider disabled. The generate-to-refine journey intercepts browser requests in Playwright. The SDK transport test replaces fetch in Vitest only. These tests do not prove that a live provider accepts a prompt or returns usable media.

[Desktop first run](screenshots/desktop.png) · [Mobile first run](screenshots/mobile.png). Captured with the provider disabled. No fixture media is presented as a generated result.

## Acceptance matrix

PASS refers to the indicated scope only. A live result remains the release gate.

| ID | Status | Evidence or gap |
|---|---|---|
| A01 | PASS | SDK pin, adapter, installed-client request and getter tests in `sdk.test.ts` |
| A02 | NOT RUN | Browser image generation needs restored access and approved spend |
| A03 | PASS locally | Git exclusions, static asset canary scan, redaction and SDK tests |
| A04 | PASS locally | Session isolation tests for thread, response, artifact, recovery and cancellation. Stream and answer use the same ownership lookup. |
| A05 | PASS locally | SQLite restart, duplicate submit, failed journal, quota and rejection tests |
| A06 | PASS locally | Stale cursor, identity mismatch, duplicate frame and artifact retention tests |
| A07 | PASS with fixtures | Phase and operation mapping, elapsed time and disconnected state |
| A08 | PASS with fixtures | Clarification UI, restricted approval decisions and same-key answer recovery |
| A09 | PASS with fixtures | Explicit cancellation remains pending until provider confirmation |
| A10 | PASS with fixtures | Lost acknowledgement, closed stream, expired response and retained media |
| A11 | PASS with fixtures | Follow-up carries conversation and artifact IDs. Live refinement unverified. |
| A12 | NOT RUN | Real video and native playback |
| A13 | PASS locally | SQLite reopen and browser reload of a known response |
| A14 | PASS locally | Session-specific create, read, unauthorized access and missing-thread UI |
| A15 | NOT RUN live | File signatures, sizes and HTTPS validation implemented. Live reference usability unknown. |
| A16 | DEFERRED | Video attachments hidden |
| A17 | PASS with fixtures | Preview, Escape, focus return, refine. Original links depend on browser and provider headers. |
| A18 | PASS locally | 320, 375, 390, 768, 1024 and 1440 CSS pixels |
| A19 | PASS locally | Focus, keyboard and axe WCAG 2 A/AA and 2.1 AA scans on selected states. No physical-device or assistive-technology certification. |
| A20 | PASS locally | Durable reservation, active lock, global and session caps, access rotation and request limits. No USD cap verified. |
| A21 | PASS | Local checks above |
| A22 | PASS | README includes setup, V1, V2 and limitations |
| A23 | PASS | [Product write-up](PRODUCT_WRITEUP.md) |
| A24 | NOT RUN | Recruiter access requires an authorized publication and an independent access check |
| A25 | DEFERRED | Optional demo requires real results |
| A26 | PASS locally | [Technical walkthrough](DECISIONS.md). Candidate rehearsal outstanding. |
| A27 | PASS | Starter drafts without a POST to generate |
| A28 | NOT RUN live | Local interaction checks pass. All provider-dependent controls still need live validation. |

## Live verification after access is restored

All eight checks are **NOT RUN**. Confirm an approved budget and account controls before starting. Use a non-sensitive prompt and keep signed URLs and full IDs out of evidence.

1. **R1** Send one still-image prompt from the browser. Confirm actual media loads and record elapsed time and a redacted response identifier.
2. **R2** Reload during R1 and verify the original response resumes without another create.
3. **R3** Refine the first image. Confirm the same conversation, a new response and the original artifact reference.
4. **R4** Request one short video and verify playback before enabling the starter.
5. **R5** Test a permitted photo and direct HTTPS image reference. Confirm storage access and inspect fidelity.
6. **R6** Answer a genuine pending question or approval if one occurs.
7. **R7** Stop an active task only within the approved budget. Verify the provider outcome.
8. **R8** Check the production build with a restricted evaluator session. Reuse earlier work where possible.
