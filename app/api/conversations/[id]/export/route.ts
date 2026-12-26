import { NextRequest, NextResponse } from "next/server";
import { sanitizeDisplayFilename, uuidSchema } from "@/lib/shared/validation";
import { AppError, toApiErrorResponse } from "@/lib/server/errors";
import { getOwnedConversationDetail } from "@/lib/server/repositories";
import { limitRequests } from "@/lib/server/request";
import { requireSession } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = requireSession(req);
    limitRequests(`api:${session.id}`, 60);
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      throw new AppError({ status: 404, code: "CONVERSATION_NOT_FOUND", message: "Conversation not found." });
    }
    const detail = getOwnedConversationDetail(session.id, id);
    const manifest = {
      schema: "frame.export.v1",
      exportedAt: new Date().toISOString(),
      note: "Media links reflect provider retention policies and may expire over time.",
      conversation: {
        title: detail.title,
        createdAt: detail.createdAt,
        updatedAt: detail.updatedAt,
        messages: detail.messages.map((m) => ({
          role: m.role,
          text: m.text,
          attachments: m.attachments.map((a) => ({ kind: a.kind, name: a.name, mimeType: a.mimeType })),
          createdAt: m.createdAt,
        })),
        artifacts: detail.artifacts.map((a) => ({
          kind: a.kind,
          title: a.title ?? null,
          isFinal: Boolean(a.isFinal),
          mimeType: a.primaryFile?.mimeType ?? null,
          url: a.primaryFile?.url ?? null,
          expiresAt: a.primaryFile?.expiresAt ?? null,
          createdAt: a.createdAt,
        })),
      },
    };
    const filename = sanitizeDisplayFilename(`${detail.title}.frame.json`, "frame-export.json");
    return new NextResponse(JSON.stringify(manifest, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
