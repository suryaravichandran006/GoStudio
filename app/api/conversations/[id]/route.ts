import { readJson } from "@/lib/server/request";
import { NextRequest, NextResponse } from "next/server";
import { patchConversationSchema, uuidSchema } from "@/lib/shared/validation";
import { getDb } from "@/lib/server/db";
import { AppError, toApiErrorResponse } from "@/lib/server/errors";
import { getOwnedConversationDetail, getOwnedConversationRow } from "@/lib/server/repositories";
import { assertSameOrigin, requireSession } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = requireSession(req);
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      throw new AppError({ status: 404, code: "CONVERSATION_NOT_FOUND", message: "Conversation not found." });
    }
    const detail = getOwnedConversationDetail(session.id, id);
    return NextResponse.json({ conversation: detail });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const session = requireSession(req);
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      throw new AppError({ status: 404, code: "CONVERSATION_NOT_FOUND", message: "Conversation not found." });
    }
    const existing = getOwnedConversationRow(session.id, id);

    const json = await readJson(req);
    const parsed = patchConversationSchema.safeParse(json);
    if (!parsed.success) {
      throw new AppError({
        status: 422,
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid conversation update.",
      });
    }

    const db = getDb();
    const now = new Date().toISOString();
    const newTitle = parsed.data.title ?? existing.title;
    const archivedAt = parsed.data.archived ? now : parsed.data.archived === false ? null : existing.archived_at;

    if (archivedAt && getOwnedConversationDetail(session.id, id).activeResponseId) {
      throw new AppError({ status: 409, code: "ACTIVE_RESPONSE_EXISTS", message: "Finish or stop the generation before removing this conversation." });
    }
    db.prepare(
      "UPDATE conversations SET title = ?, archived_at = ?, updated_at = ? WHERE local_id = ? AND owner_session_id = ?",
    ).run(newTitle, archivedAt, now, id, session.id);

    return NextResponse.json({
      conversation: {
        localId: id,
        title: newTitle,
        archived: Boolean(archivedAt),
        updatedAt: now,
      },
    });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
