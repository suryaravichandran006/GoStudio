import { readJson } from "@/lib/server/request";
import { NextRequest, NextResponse } from "next/server";
import { sendMessageSchema, uuidSchema } from "@/lib/shared/validation";
import { sendMessageCommand } from "@/lib/server/commands";
import { AppError, toApiErrorResponse } from "@/lib/server/errors";
import { assertSameOrigin, requirePaidAccess, requireSession } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const session = requireSession(req);
    requirePaidAccess(session);

    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      throw new AppError({ status: 404, code: "CONVERSATION_NOT_FOUND", message: "Conversation not found." });
    }

    const json = await readJson(req);
    const parsed = sendMessageSchema.safeParse(json);
    if (!parsed.success) {
      throw new AppError({
        status: 422,
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid prompt submission.",
      });
    }

    const result = await sendMessageCommand({
      ownerSessionId: session.id,
      conversationId: id,
      commandId: parsed.data.commandId,
      text: parsed.data.text,
      attachments: parsed.data.attachments,
      settings: parsed.data.settings,
    });

    return NextResponse.json(result, { status: result.replayed ? 200 : 201 });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
