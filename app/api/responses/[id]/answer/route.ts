import { readJson } from "@/lib/server/request";
import { NextRequest, NextResponse } from "next/server";
import { answerInputSchema, uuidSchema } from "@/lib/shared/validation";
import { answerPendingInputCommand } from "@/lib/server/commands";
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
      throw new AppError({ status: 404, code: "RESPONSE_NOT_FOUND", message: "Generation not found." });
    }

    const json = await readJson(req);
    const parsed = answerInputSchema.safeParse(json);
    if (!parsed.success) {
      throw new AppError({
        status: 422,
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid input answer.",
      });
    }

    const snapshot = await answerPendingInputCommand({
      ownerSessionId: session.id,
      localResponseId: id,
      commandId: parsed.data.commandId,
      answer: parsed.data.answer,
    });

    return NextResponse.json({ response: snapshot });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
