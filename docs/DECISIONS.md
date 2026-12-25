# Architecture Decisions & Interview Walkthrough

## Key Decisions

### 1. Real fal Agent SDK (`@fal-ai/client@1.11.0-alpha.4`) vs. direct model inference
- **Decision:** Use `createFalClient().agent` exclusively via a narrow server-only adapter (`lib/server/fal/adapter.ts`).
- **Why:** Required by the assignment; delegates multi-step planning, model selection, conversation memory, and clarification/approval flows to the agent rather than rebuilding an orchestration layer.
- **Pinning note:** `1.11.0` and `1.11.0-alpha.6` did not ship `src/agent/`; pinning `1.11.0-alpha.4` matched the official docs and exposed the real typed Agent API.

### 2. Separate `create` and `stream` vs. `agent.stream()`
- **Decision:** `POST /api/conversations/:id/messages` calls `agent.responses.create` with a persisted `idempotencyKey`. `GET /api/responses/:id/stream` only calls `agent.responses.stream(providerResponseId)`.
- **Why:** Opening an SSE connection can drop, refresh, or reconnect. Keeping `stream` strictly read-only guarantees a browser reconnect can never create a second paid job.

### 3. SQLite (`node:sqlite`, WAL) vs. browser-only IndexedDB
- **Decision:** Persist sessions, conversations, messages, commands, normalized responses, artifacts, uploads, and quota ledger in SQLite on disk.
- **Why:** Browser storage cannot safely hold paid credentials, enforce global daily caps, isolate sessions server-side, or preserve idempotency across server restarts. Using Node 24's built-in `node:sqlite` removes native C++ compilation risk.

### 4. Atomic snapshot replacement with per-response sequence numbers
- **Decision:** `normalizeAgentResponse` materializes SDK getters (`output_text`, `artifacts`, `pending_inputs`) into plain DTOs, and `persistNormalizedSnapshot` ignores strictly lower `sequence` numbers for the same `provider_response_id`.
- **Why:** The SDK emits full snapshots rather than incremental token deltas; replacing monotonically prevents duplicated text or artifact cards.

### 5. Native clarification/approval cards vs. OpenUI
- **Decision:** Render structured `clarification` and `approval` `fal.input_request` payloads natively in React with strict server-side validation against live state.
- **Why:** Handles real agent pauses cleanly without introducing heavy schema-form dependencies for V1.

### 6. Session isolation & spend guardrails vs. full auth platform
- **Decision:** Opaque high-entropy HttpOnly cookie hashed in SQLite, production `DEMO_ACCESS_CODE`, same-origin mutation checks, active-job lock, global concurrency cap, and durable daily start quotas.
- **Why:** Appropriately scoped for a controlled demo while protecting the shared `FAL_KEY`. Full accounts and billing belong in V2.

---

## Interview Walkthrough (Quick Reference)

1. **What happens from clicking Send to seeing an image?**
   - Client builds a stable `commandId` UUID and calls `POST /api/conversations/:id/messages`.
   - Server validates session, access code, ownership, attachments, and input bounds.
   - Inside one `BEGIN IMMEDIATE` transaction, it reserves session + global quota, locks active generation in that conversation, saves optimistic user message + `starting` response, and journals the exact `AgentRequest` + `idempotencyKey`.
   - Outside the transaction, it calls `agent.responses.create`, persists `provider_response_id` + `provider_conversation_id`, commits quota, and returns the local response ID.
   - Client opens `GET /api/responses/:id/stream`, which relays normalized SSE snapshots until `terminal` or `waiting_for_input`.
2. **What if the network drops *before* `create` returns?**
   - Command remains `uncertain` and quota stays `reserved` (never silently refunded). `POST /api/responses/:id/recover` replays the exact persisted `request_json` and `idempotency_key` to recover the same logical job within the provider’s idempotency window.
3. **What if the user refreshes during generation?**
   - The page loads the thread from SQLite, sees the active `provider_response_id`, and reattaches `GET /api/responses/:id/stream`.
4. **How do cancellation, disconnects, failures, and partial results differ?**
   - Local abort stops only the browser/server SSE reader. **Stop** calls `agent.responses.cancel` and shows `cancelling` until provider confirms `cancelled`. Partial operation errors are displayed alongside any valid generated artifacts.
5. **Where is `FAL_KEY` stored?**
   - Server-only environment variable read by `lib/server/env.ts` and `lib/server/fal/client.ts` (both marked `import "server-only"`). Never returned to the browser; `sanitizeErrorText` strips the key and signed URL query params from error strings.
6. **How does `Refine` reuse media?**
   - Clicking **Refine** only attaches a chip referencing the local artifact ID (no paid call). On send, the server verifies ownership and same conversation, then passes `{ type: "fal.input_artifact", artifact_id, revision }` inside the existing fal conversation.
