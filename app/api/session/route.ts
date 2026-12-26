import { readJson, limitRequests } from "@/lib/server/request";
import { NextRequest, NextResponse } from "next/server";
import type { SessionStatusDTO } from "@/lib/shared/contracts";
import { MAX_ATTACHMENTS, MAX_PROMPT_CHARS, sessionRequestSchema } from "@/lib/shared/validation";
import { getAccountForSession } from "@/lib/server/accounts";
import { getServerEnv, isFalConfigured } from "@/lib/server/env";
import { AppError, toApiErrorResponse } from "@/lib/server/errors";
import { getQuotaUsage } from "@/lib/server/quota";
import {
  assertSameOrigin,
  createSessionRecord,
  getSessionFromRequest,
  isAccessCodeValid,
  markSessionAccessGranted,
  setSessionCookie,
} from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function buildStatus(sessionId: string, accessGranted: boolean): SessionStatusDTO {
  const env = getServerEnv();
  const usage = getQuotaUsage(sessionId);
  return {
    authenticated: true,
    configured: isFalConfigured(),
    requiresAccessCode: isFalConfigured() && Boolean(env.demoAccessCode),
    accessGranted: env.demoAccessCode ? accessGranted : true,
    videoStarterEnabled: env.videoStarterEnabled,
    account: getAccountForSession(sessionId),
    limits: {
      maxPromptChars: MAX_PROMPT_CHARS,
      maxAttachments: MAX_ATTACHMENTS,
      maxUploadBytes: env.uploadMaxBytes,
      maxVideoUploadBytes: env.uploadMaxVideoBytes,
      sessionDailyStartLimit: usage.sessionDailyStartLimit,
      sessionStartsUsed: usage.sessionStartsUsed,
      globalDailyStartLimit: usage.globalDailyStartLimit,
      globalStartsUsed: usage.globalStartsUsed,
    },
  };
}

export async function GET(req: NextRequest) {
  try {
    const existing = getSessionFromRequest(req);
    if (!existing) {
      const env = getServerEnv();
      const body: SessionStatusDTO = {
        authenticated: false,
        configured: isFalConfigured(),
        requiresAccessCode: isFalConfigured() && Boolean(env.demoAccessCode),
        accessGranted: !env.demoAccessCode,
        videoStarterEnabled: env.videoStarterEnabled,
        account: null,
        limits: {
          maxPromptChars: MAX_PROMPT_CHARS,
          maxAttachments: MAX_ATTACHMENTS,
          maxUploadBytes: env.uploadMaxBytes,
          maxVideoUploadBytes: env.uploadMaxVideoBytes,
          sessionDailyStartLimit: env.sessionDailyStartLimit,
          sessionStartsUsed: 0,
          globalDailyStartLimit: env.globalDailyStartLimit,
          globalStartsUsed: 0,
        },
      };
      return NextResponse.json(body);
    }
    return NextResponse.json(buildStatus(existing.id, existing.accessGranted));
  } catch (err) {
    return toApiErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    limitRequests("sessions", 90);
    const parsedJson = await readJson(req, true);
    const parsed = sessionRequestSchema.safeParse(parsedJson);
    if (!parsed.success) {
      throw new AppError({
        status: 400,
        code: "INVALID_REQUEST",
        message: "Malformed session request.",
      });
    }

    const env = getServerEnv();
    const accessCode = parsed.data?.accessCode;
    const codeSupplied = typeof accessCode === "string" && accessCode.length > 0;

    if (env.demoAccessCode && codeSupplied) limitRequests("unlock", 12);
    if (env.demoAccessCode && codeSupplied && !isAccessCodeValid(accessCode)) {
      throw new AppError({
        status: 401,
        code: "INVALID_ACCESS_CODE",
        message: "That access code is incorrect. Check the code provided for this demo.",
      });
    }

    const existing = getSessionFromRequest(req);
    if (existing) {
      let granted = existing.accessGranted;
      if (env.demoAccessCode && codeSupplied && isAccessCodeValid(accessCode)) {
        markSessionAccessGranted(existing.id);
        granted = true;
      }
      return NextResponse.json(buildStatus(existing.id, granted));
    }

    const accessGranted = Boolean(env.demoAccessCode && codeSupplied && isAccessCodeValid(accessCode));
    const { session, rawToken } = createSessionRecord(accessGranted);
    const res = NextResponse.json(buildStatus(session.id, session.accessGranted), { status: 201 });
    setSessionCookie(res, rawToken, req);
    return res;
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
