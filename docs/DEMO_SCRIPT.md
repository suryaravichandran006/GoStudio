# FRAME — Demo Video Script (3–5 Minutes)

**Recording status:** **Script ready — final recording on hold** until fal account access (HTTP 403) is restored and live generation is verified. Do **not** record a staged demo with mock outputs.

## Pre-flight Checklist
- [ ] fal account unlocked; restricted `FAL_KEY` active in `.env.local`
- [ ] Fresh `SESSION_SECRET` and a separate empty SQLite path for the demo. Preserve the existing database
- [ ] Browser window at `1440×900`, zoom 100%, bookmarks bar hidden
- [ ] Never display `.env.local`, API keys, fal billing dashboard, or full signed media URLs
- [ ] Confirm approved test budget for 1 image + 1 refinement + optional 1 short video

---

## Sequence & Narration (~4 Minutes)

### 0:00–0:25 · Introduction & First Impression
- Show the empty FRAME workspace (`/`).
- **Narration:** *"First-time creators often don't know which model, aspect ratio, or prompt syntax to choose. FRAME turns creation into a calm editorial workspace: write a creative brief, inspect the result in place, and refine it in the same conversation — powered by the fal Agent SDK."*
- Point out the 4-plate contact sheet and note explicitly that the thumbnails are static example inspiration, not generated outputs.

### 0:25–1:15 · First Real Image Generation
- Click plate `01 Product campaign` to show it drafts into the composer **without** auto-sending.
- Adjust one phrase live (e.g., lighting tone), keep Intent on `Image`, explain that it guides the wording and send once.
- Show truthful live status indicator + elapsed timer (no fake percentages).
- *(If waiting exceeds ~15s, speed up or cut with a clear caption: "Waiting for fal Agent — [actual measured time] elapsed.")*
- Inspect the returned real image card; open the full-screen lightbox (`Expand`) and close with `Escape`.

### 1:15–2:00 · Signature Refinement Flow
- Click **Refine** on the generated plate. Show the contextual vermilion refinement banner and attached artifact chip.
- Enter a natural follow-up: *"Make the morning light warmer and pull the camera slightly further back."*
- Send and show both `PLATE 01` (original) and `PLATE 02` (`Refined`) preserved inside the same conversation.

### 2:00–2:45 · History, Library, Recipes & References
- Open **Library** in the left rail to show the real session contact sheet containing the generated plates (zero fictional gallery items).
- Return to Studio and draft another brief. Click the bookmark icon in the composer to save a prompt as a reusable **Recipe**, then open **Recipes** to show editing/reloading drafts without spending credits.
- Briefly show attaching a reference image or HTTPS URL validation (rejecting `http://localhost`).
- *(If video generation was live-verified within budget, play the real generated video with native controls here; otherwise state honestly that video remains pending live verification.)*

### 2:45–3:25 · Reliability & Recovery
- Refresh the browser page during an active task (or reopen the saved thread after navigating away) to prove the conversation persists in SQLite and reattaches to the existing response without starting a second paid job.
- Mention explicit **Stop** (provider cancellation) vs. closing a tab (local disconnect only).

### 3:25–4:00 · Product Judgment & Trade-offs
- Briefly show `README.md` highlighting V1 shipped vs. V2 priorities.
- **Narration:** *"I focused V1 on keeping the original work, its refinements and recovery together. The native forms also let me validate each decision against the question fal sent. Inspecting `@fal-ai/client` also caught that `1.11.0` and `alpha.6` didn't ship `src/agent/`, so we pinned `1.11.0-alpha.4`."*
- End on the studio workspace.
