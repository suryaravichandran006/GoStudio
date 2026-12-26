import { NextRequest, NextResponse } from "next/server";
import { loginAccountSchema, registerAccountSchema } from "@/lib/shared/validation";
import {
  deleteAccountDataForSession,
  getAccountForSession,
  loginAccountForSession,
  logoutAccountFromSession,
  registerAccountForSession,
} from "@/lib/server/accounts";
import { AppError, toApiErrorResponse } from "@/lib/server/errors";
import { limitRequests, readJson } from "@/lib/server/request";
import { assertSameOrigin, requireSession } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = requireSession(req);
    return NextResponse.json({ account: getAccountForSession(session.id) });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const session = requireSession(req);
    limitRequests(`account:${session.id}`, 20);
    const body = await readJson(req);
    if (!body || typeof body !== "object" || !("action" in body)) {
      throw new AppError({ status: 400, code: "INVALID_REQUEST", message: "Missing account action." });
    }
    const action = (body as { action: unknown }).action;

    if (action === "logout") {
      logoutAccountFromSession(session.id);
      return NextResponse.json({ account: null });
    }

    if (action === "register") {
      const parsed = registerAccountSchema.safeParse({
        email: (body as Record<string, unknown>).email,
        displayName: (body as Record<string, unknown>).displayName,
        password: (body as Record<string, unknown>).password,
      });
      if (!parsed.success) {
        throw new AppError({
          status: 422,
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid account details.",
        });
      }
      const account = registerAccountForSession(session.id, parsed.data);
      return NextResponse.json({ account }, { status: 201 });
    }

    if (action === "login") {
      const parsed = loginAccountSchema.safeParse({
        email: (body as Record<string, unknown>).email,
        password: (body as Record<string, unknown>).password,
      });
      if (!parsed.success) {
        throw new AppError({
          status: 422,
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid sign-in details.",
        });
      }
      const account = loginAccountForSession(session.id, parsed.data);
      return NextResponse.json({ account });
    }

    throw new AppError({ status: 400, code: "INVALID_ACTION", message: "Unsupported account action." });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const session = requireSession(req);
    limitRequests(`account:${session.id}`, 10);
    const result = deleteAccountDataForSession(session.id);
    return NextResponse.json({ deleted: true, ...result });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
