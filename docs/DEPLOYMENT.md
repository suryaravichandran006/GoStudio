# Deployment Readiness & Hosting Evaluation

**Current status:** Local-only review configuration prepared. **No hosted service has been created or deployed** (respecting zero unauthorized spend and awaiting fal account unlock).

## Requirements for FRAME

Because FRAME stores session mappings, command journals, idempotency keys, recipes, and daily quota counters in SQLite (`node:sqlite`), any host must provide:
- Node.js `22.22+` (recommended `24.x`)
- A **persistent writable volume** mounted at `/data` (`DATABASE_PATH=/data/frame.db`)
- Long-lived HTTP streaming (SSE responses up to ~240s without aggressive proxy buffering)
- HTTPS termination & server-side environment variables
- Single active instance (SQLite should not be shared concurrently across multiple replicas)

## Hosting Option Comparison

| Platform | Persistent SQLite | Node 24 | SSE Streaming | Free-Tier Caveat | Verdict |
|---|---|---|---|---|---|
| **Local review (`npm start`)** | Yes (local disk) | Yes | Yes | $0, requires reviewer to run locally | **Recommended today** |
| **Fly.io (1 machine + volume)** | Yes (`1 GB` volume) | Yes (Docker) | Yes | No permanent free allowance for always-on volumes; small paid usage applies | Best low-cost hosted option when authorized |
| **Railway (1 service + volume)** | Yes | Yes (Docker) | Yes | Trial credit only; ongoing billing after trial | Viable temporary demo host |
| **Render (Web Service + Disk)** | Yes | Yes (Docker) | Yes | Persistent disks require a paid instance plan | Viable paid option |
| **Vercel (Serverless)** | **No** | Partial | Timeout-constrained | Ephemeral filesystem loses SQLite state on cold start | **Not compatible without replacing SQLite with managed Postgres** |

## Required Environment Variables

```bash
FAL_KEY=<restricted_agent_key>
SESSION_SECRET=<openssl rand -hex 32>
DEMO_ACCESS_CODE=<openssl rand -hex 24>
DATABASE_PATH=/data/frame.db
MAX_ACTIVE_GENERATIONS=2
SESSION_DAILY_START_LIMIT=5
GLOBAL_DAILY_START_LIMIT=15
UPLOAD_MAX_BYTES=10485760
NEXT_PUBLIC_ENABLE_VIDEO_STARTER=false
```

## Build, Start & Health Check

- **Container build:** `docker build -t frame-studio .`
- **Container run:**
  ```bash
  docker run -p 3000:3000 \
    -v frame_data:/data \
    -e FAL_KEY="$FAL_KEY" \
    -e SESSION_SECRET="$SESSION_SECRET" \
    -e DEMO_ACCESS_CODE="$DEMO_ACCESS_CODE" \
    frame-studio
  ```
- **Health endpoint:** `GET /api/health` — returns `{ status: "ok", database: "ready", providerConfigured: boolean, sdkVersion: "1.11.0-alpha.4" }` with HTTP `200`, or `503` if SQLite cannot be read. Never exposes secrets or account identifiers.

## Security Checklist Before Public Hosting
1. Confirm fal account access is restored and configure provider-side spending caps/alerts.
2. Require `DEMO_ACCESS_CODE` (minimum 16+ random characters) and communicate it privately to evaluators.
3. Ensure reverse proxy preserves `X-Forwarded-Proto: https` and disables buffering (`X-Accel-Buffering: no`) for `/api/responses/*/stream`.
4. Test session isolation, SSE reconnect, upload size limits, and quota enforcement against the actual hosted URL in a fresh incognito browser window.
