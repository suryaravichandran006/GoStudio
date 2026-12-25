import "server-only";
import { AppError } from "./errors";
import { getDb, runInTransaction } from "./db";

// Enforce the limit while reading, including requests without Content-Length.
export async function boundedBody(req: Request, limit: number) {
  const tooLarge = new AppError({ status: 413, code: "BODY_TOO_LARGE", message: "Request exceeds the size limit." });
  if (Number(req.headers.get("content-length")) > limit) throw tooLarge;
  const reader = req.body?.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      throw tooLarge;
    }
    chunks.push(new Uint8Array(value));
  }
  return new Response(new Blob(chunks), {
    headers: { "Content-Type": req.headers.get("content-type") ?? "" },
  });
}

export async function readJson(req: Request, allowEmpty = false): Promise<unknown> {
  const raw = await (await boundedBody(req, 128 * 1024)).text();
  if (!raw && allowEmpty) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new AppError({ status: 400, code: "INVALID_JSON", message: "Malformed JSON body." });
  }
}

// Fixed windows shared by all requests on this persistent demo instance.
export function limitRequests(scope: string, max: number, windowMs = 60_000) {
  const db = getDb();
  const now = Date.now();
  runInTransaction(db, () => {
    db.prepare("DELETE FROM request_limits WHERE expires_at <= ?").run(now);
    const row = db.prepare(`INSERT INTO request_limits(scope, hits, expires_at) VALUES (?, 1, ?)
      ON CONFLICT(scope) DO UPDATE SET hits = hits + 1 RETURNING hits`)
      .get(scope, (Math.floor(now / windowMs) + 1) * windowMs) as { hits: number };
    if (row.hits > max) throw new AppError({
      status: 429, code: "REQUEST_LIMIT", message: "Request limit reached. Try again after " +
        new Date((Math.floor(now / windowMs) + 1) * windowMs).toISOString() + ".", retryable: true,
    });
  });
}
