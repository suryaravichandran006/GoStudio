# FRAME · Product engineering

## The first useful decision

A creator who wants a campaign image can usually describe the light, subject and mood before they know which model to use. I built FRAME around that first decision. Pick a photograph or illustration from the contact sheet, edit the draft and send it when ready. The examples cost nothing to explore. The bookmark saves the words and intent for another day.

The harder problem comes after the first result. “Make it warmer” can refer to any of several images. Refine puts a thumbnail beside the draft and links the next request to that exact work in its original conversation. The Library provides a visual way back to the thread. The warm paper, serif headlines and numbered captions borrow from photography contact sheets. The media keeps its proportions and the composer leaves room for the work.

## What I chose to build

I used Next.js and TypeScript with the server-side fal Agent SDK (`@fal-ai/client@1.11.0-alpha.4`). The studio covers both Version 1 and Version 2 workflows: image, motion, audio and 3D briefs; multimodal image, video and audio reference uploads; collapsible Studio Controls forwarding real `AgentRequest.model` and `generation_settings_overrides`; editable multi-stage plans (`update`/`run`); clarifications, approvals and explicit cancellation; **Final** deliverable selection with a side-by-side and split-slider plate comparison modal; searchable Library filters and JSON manifest exports; optional `scrypt` local accounts for cross-device sync and local deletion; and revocable read-only `/share/[token]` review links with reviewer comments. Auto remains the default so creators do not have to configure models to start.

I treated a lost connection as a product problem. Sending the same brief twice can cost money. FRAME records the request and its idempotency key in SQLite before contacting fal. It can observe an accepted task again or recover an uncertain submission with the same key. Closing a tab simply disconnects the viewer. Stop requests cancellation.

## Trade-offs and lessons

SQLite keeps setup small and lets a single server recover after a restart. It needs persistent disk. Evaluators land in a zero-friction anonymous session cookie (up to 30 days), and can optionally create a local account to adopt history across devices or delete local data. Provider links can still expire, so creators should download important originals or export conversation manifests.

The alpha SDK taught me to inspect installed types and exercise the actual client. Its derived fields need explicit serialization, and `1.11.0-alpha.4` exposes the typed Agent APIs (`models`, `plans`, `selectFinalArtifacts`, `generationSummary`, `input_file`) omitted from later releases. Browser testing also caught a subtle retry bug when a new thread acquired its ID and a late image decode shift that pushed the action bar out of view. FRAME now follows layout changes while the reader is at the end of the thread.

## What remains

The read-only fal check returned HTTP 403 with a locked account. All local workflows, V2 features and fixture/integration tests pass at $0 (41 Vitest tests, 34 Playwright E2E passes with 8 conditional skips, 0 audit vulnerabilities). The assignment’s live prompt-to-media requirement remains open. After access and budget approval, I would verify one image, one refinement, a short video, live model discovery and plan execution before recording the demo.
