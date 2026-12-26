import { NextRequest, NextResponse } from "next/server";
import { selectFinalArtifactsSchema, uuidSchema } from "@/lib/shared/validation";
import { selectFinalArtifactsCommand } from "@/lib/server/commands";
import { AppError, toApiErrorResponse } from "@/lib/server/errors";
import { limitRequests, readJson } from "@/lib/server/request";
import { assertSameOrigin, requirePaidAccess, requireSession } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const session = requireSession(req);
    requirePaidAccess(session);
    limitRequests(`api:${session.id}`, 120);

    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      throw new AppError({ status: 404, code: "RESPONSE_NOT_FOUND", message: "Generation not found." });
    }

    const json = await readJson(req);
    const parsed = selectFinalArtifactsSchema.safeParse(json);
    if (!parsed.success) {
      throw new AppError({
        status: 422,
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid final artifact selection.",
      });
    }

    const snapshot = await selectFinalArtifactsCommand({
      ownerSessionId: session.id,
      localResponseId: id,
      localArtifactIds: parsed.data.artifactIds,
      expectedSequenceNumber: parsed.data.expectedSequenceNumber,
    });

    return NextResponse.json({ response: snapshot });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
