import { readJson } from "@/lib/server/request";
import { z } from "zod";
import { NextRequest, NextResponse } from "next/server";
import { conversationTitleSchema } from "@/lib/shared/validation";
import { AppError, toApiErrorResponse } from "@/lib/server/errors";
import { createConversation, listOwnedConversations } from "@/lib/server/repositories";
import { assertSameOrigin, requireSession } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = requireSession(req);
    const limitRaw = req.nextUrl.searchParams.get("limit");
    const limit = limitRaw ? Number.parseInt(limitRaw, 10) : 50;
    const conversations = listOwnedConversations(session.id, Number.isFinite(limit) ? limit : 50);
    return NextResponse.json({ conversations });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const session = requireSession(req);
    const parsed = z.object({ title: conversationTitleSchema.optional() }).strict().safeParse(await readJson(req, true));
    if (!parsed.success) throw new AppError({ status: 422, code: "INVALID_TITLE", message: "Invalid conversation request." });
    const title = parsed.data.title ?? "New conversation";
    const created = createConversation(session.id, title);
    return NextResponse.json(
      {
        conversation: {
          localId: created.local_id,
          title: created.title,
          hasActiveResponse: false,
          activeStatus: null,
          createdAt: created.created_at,
          updatedAt: created.updated_at,
        },
      },
      { status: 201 },
    );
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
