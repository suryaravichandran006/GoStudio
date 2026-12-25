import "server-only";
import { createFalClient, type FalClient } from "@fal-ai/client";
import { getServerEnv } from "../env";
import { AppError } from "../errors";

let cachedClient: FalClient | null = null;
let cachedKey: string | null = null;

export function getServerFalClient(): FalClient {
  const key = getServerEnv().falKey;
  if (!key) {
    throw new AppError({
      status: 503,
      code: "PROVIDER_NOT_CONFIGURED",
      message: "Generation requires FAL_KEY to be configured on the server.",
      retryable: false,
    });
  }
  if (cachedClient && cachedKey === key) {
    return cachedClient;
  }
  cachedClient = createFalClient({ credentials: key });
  cachedKey = key;
  return cachedClient;
}
