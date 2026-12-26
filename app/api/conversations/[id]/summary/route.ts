import { NextRequest, NextResponse } from "next/server";
import { uuidSchema } from "@/lib/shared/validation";
import { getConversationSummaryCommand } from "@/lib/server/commands";
import { AppError, toApiErrorResponse } from "@/lib/server/errors";
import { limitRequests } from "@/lib/server/request";
import { requireSession } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = requireSession(req);
    limitRequests(`api:${session.id}`, 120);
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      throw new AppError({ status: 404, code: "CONVERSATION_NOT_FOUND", message: "Conversation not found." });
    }
    const summary = await getConversationSummaryCommand(session.id, id);
    return NextResponse.json({ summary });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
