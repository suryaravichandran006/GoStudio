import { NextRequest, NextResponse } from "next/server";
import { uuidSchema } from "@/lib/shared/validation";
import { refreshArtifactCommand } from "@/lib/server/commands";
import { AppError, toApiErrorResponse } from "@/lib/server/errors";
import { requirePaidAccess, requireSession } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const session = requireSession(req);
    requirePaidAccess(session);

    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      throw new AppError({ status: 404, code: "ARTIFACT_NOT_FOUND", message: "Media artifact not found." });
    }

    const artifact = await refreshArtifactCommand(session.id, id);
    return NextResponse.json({ artifact });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
