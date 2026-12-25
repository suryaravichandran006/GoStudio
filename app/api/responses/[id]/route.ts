import { NextRequest, NextResponse } from "next/server";
import { uuidSchema } from "@/lib/shared/validation";
import { retrieveAndSyncResponse } from "@/lib/server/commands";
import { AppError, toApiErrorResponse } from "@/lib/server/errors";
import { getOwnedResponseRow, getResponseSnapshotDto } from "@/lib/server/repositories";
import { requireSession } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = requireSession(req);
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      throw new AppError({ status: 404, code: "RESPONSE_NOT_FOUND", message: "Generation not found." });
    }
    const { response } = getOwnedResponseRow(session.id, id);
    const refresh = req.nextUrl.searchParams.get("refresh") !== "false";

    if (refresh && response.provider_response_id) {
      const snapshot = await retrieveAndSyncResponse(session.id, id);
      return NextResponse.json({ response: snapshot });
    }
    const snapshot = getResponseSnapshotDto(id)!;
    return NextResponse.json({ response: snapshot });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
