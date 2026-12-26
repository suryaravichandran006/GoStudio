import { NextRequest, NextResponse } from "next/server";
import { uuidSchema } from "@/lib/shared/validation";
import { AppError, toApiErrorResponse } from "@/lib/server/errors";
import { limitRequests } from "@/lib/server/request";
import { assertSameOrigin, requireSession } from "@/lib/server/session";
import { createOrReuseShareLink, getShareLinkForConversation, revokeShareLink } from "@/lib/server/shares";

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
    const share = getShareLinkForConversation(session.id, id);
    return NextResponse.json({ share });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const session = requireSession(req);
    limitRequests(`api:${session.id}`, 60);
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      throw new AppError({ status: 404, code: "CONVERSATION_NOT_FOUND", message: "Conversation not found." });
    }
    const share = createOrReuseShareLink(session.id, id);
    return NextResponse.json({ share }, { status: 201 });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const session = requireSession(req);
    limitRequests(`api:${session.id}`, 60);
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      throw new AppError({ status: 404, code: "CONVERSATION_NOT_FOUND", message: "Conversation not found." });
    }
    revokeShareLink(session.id, id);
    return NextResponse.json({ revoked: true });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
