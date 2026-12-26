import "server-only";
import { DEFAULT_MAX_UPLOAD_BYTES, DEFAULT_MAX_VIDEO_UPLOAD_BYTES } from "@/lib/shared/validation";

export interface ServerEnv {
  falKey: string | null;
  sessionSecret: string | null;
  databasePath: string;
  demoAccessCode: string | null;
  maxActiveGenerations: number;
  sessionDailyStartLimit: number;
  globalDailyStartLimit: number;
  uploadMaxBytes: number;
  uploadMaxVideoBytes: number;
  videoStarterEnabled: boolean;
  isProduction: boolean;
}

function parsePositiveInt(raw: string | undefined, fallback: number, min = 1, max = 10_000): number {
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < min || n > max) return fallback;
  return n;
}

export function getServerEnv(): ServerEnv {
  const falKey = process.env.FAL_KEY?.trim() || null;
  const sessionSecret = process.env.SESSION_SECRET?.trim() || null;
  const databasePath = process.env.DATABASE_PATH?.trim() || "./data/frame.db";
  const demoAccessCode = process.env.DEMO_ACCESS_CODE?.trim() || null;

  return {
    falKey,
    sessionSecret,
    databasePath,
    demoAccessCode,
    maxActiveGenerations: parsePositiveInt(process.env.MAX_ACTIVE_GENERATIONS, 2, 1, 20),
    sessionDailyStartLimit: parsePositiveInt(process.env.SESSION_DAILY_START_LIMIT, 5, 1, 500),
    globalDailyStartLimit: parsePositiveInt(process.env.GLOBAL_DAILY_START_LIMIT, 15, 1, 5000),
    uploadMaxBytes: parsePositiveInt(process.env.UPLOAD_MAX_BYTES, DEFAULT_MAX_UPLOAD_BYTES, 1024, 50 * 1024 * 1024),
    uploadMaxVideoBytes: parsePositiveInt(process.env.UPLOAD_MAX_VIDEO_BYTES, DEFAULT_MAX_VIDEO_UPLOAD_BYTES, 1024, 100 * 1024 * 1024),
    videoStarterEnabled: process.env.NEXT_PUBLIC_ENABLE_VIDEO_STARTER === "true",
    isProduction: process.env.NODE_ENV === "production",
  };
}

export function isFalConfigured(): boolean {
  const env = getServerEnv();
  return Boolean(env.falKey && (!env.isProduction || (env.demoAccessCode && (env.sessionSecret?.length ?? 0) >= 32)));
}
