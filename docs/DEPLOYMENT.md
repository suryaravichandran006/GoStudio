# Running FRAME

**Local review is the verified $0 path.** No public service has been provisioned. Use one Node 24 process with writable persistent storage. SQLite uses WAL, so mount the directory containing the database and its companion files. Multiple replicas on a shared filesystem and ephemeral serverless disks are unsuitable.

## Reproduce the container check

Run from a clean checkout with Docker running. This setup binds to loopback and omits fal credentials.

```sh
docker build -t frame-studio .
docker volume create frame_data
docker run -d --name frame-local -p 127.0.0.1:3000:3000 -v frame_data:/data frame-studio
curl -fsS http://127.0.0.1:3000/api/health
```

After startup, expect HTTP 200 with `status=ok`, `database=ready`, `providerConfigured=false` and the pinned SDK version. A database open or query failure returns 503. Health checks SQLite readability and configuration only. It cannot establish fal account access.

Visit http://127.0.0.1:3000, draft and save a recipe. Stop and replace only this test container with the same volume.

```sh
docker stop frame-local
docker rm frame-local
docker run -d --name frame-local -p 127.0.0.1:3000:3000 -v frame_data:/data frame-studio
```

Reopen Recipes in the same browser. The production process runs as UID 1001 with `DATABASE_PATH=/data/frame.db`. For a bind mount, grant that UID write access. Keep the session secret stable across restarts. Back up with a SQLite-aware backup tool and protect the backups as private data.

## Free hosting candidate

[Oracle Cloud Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) describes eligible home-region compute and persistent boot/block storage. A single eligible Ampere A1 VM with a 50 GB boot volume and local Docker volume could fit within the free allowance. Check tenancy eligibility, capacity, free image, remaining storage, outbound traffic and all network charges before provisioning. Avoid trial-only resources and paid upgrades. Oracle may reclaim idle instances. This is a conditional option with no availability guarantee. No host was tested or booked.

## Before public access

- Get explicit approval. Keep the service private until the account, abuse controls and spend limits have been reviewed. Start counts do not guarantee a dollar ceiling.
- Supply a restricted Agent-enabled `FAL_KEY`, random `DEMO_ACCESS_CODE` and a separate `SESSION_SECRET` of at least 32 characters at runtime. Generate each secret independently with `openssl rand -hex 32`. Never bake secrets into images. See [configuration](../README.md#configuration).
- Terminate HTTPS, preserve Host, set trusted forwarding headers and disable proxy buffering. Allow over 240 seconds for SSE and the configured upload size plus multipart overhead. Restrict public ingress to the reverse proxy.
- Protect session creation and uploads at the edge. Verify isolation, quota enforcement, disconnect recovery and access-code rotation in separate browser profiles. Test backups and storage after host restart. Media URLs may be accessible to anyone holding the link.
