import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { uuidSchema } from "@/lib/shared/validation";
import { runPlanCommand } from "@/lib/server/commands";
import { AppError, toApiErrorResponse } from "@/lib/server/errors";
import { limitRequests, readJson } from "@/lib/server/request";
import { assertSameOrigin, requirePaidAccess, requireSession } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const runPlanSchema = z.object({
  conversationId: uuidSchema,
  expectedRevision: z.number().int().min(0),
}).strict();

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const session = requireSession(req);
    requirePaidAccess(session);
    limitRequests(`api:${session.id}`, 60);

    const { id } = await context.params;
    if (!id || id.length > 160) {
      throw new AppError({ status: 404, code: "PLAN_NOT_FOUND", message: "Plan not found." });
    }

    const json = await readJson(req);
    const parsed = runPlanSchema.safeParse(json);
    if (!parsed.success) {
      throw new AppError({ status: 422, code: "VALIDATION_ERROR", message: "Invalid plan execution request." });
    }

    const snapshot = await runPlanCommand({
      ownerSessionId: session.id,
      planId: id,
      conversationId: parsed.data.conversationId,
      expectedRevision: parsed.data.expectedRevision,
    });

    return NextResponse.json({ response: snapshot }, { status: 201 });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
