import { NextRequest, NextResponse } from "next/server";
import { updatePlanSchema } from "@/lib/shared/validation";
import { updatePlanCommand } from "@/lib/server/commands";
import { AppError, toApiErrorResponse } from "@/lib/server/errors";
import { limitRequests, readJson } from "@/lib/server/request";
import { assertSameOrigin, requirePaidAccess, requireSession } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const session = requireSession(req);
    requirePaidAccess(session);
    limitRequests(`api:${session.id}`, 120);

    const { id } = await context.params;
    if (!id || id.length > 160) {
      throw new AppError({ status: 404, code: "PLAN_NOT_FOUND", message: "Plan not found." });
    }

    const json = await readJson(req);
    const parsed = updatePlanSchema.safeParse(json);
    if (!parsed.success) {
      throw new AppError({
        status: 422,
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid plan update.",
      });
    }

    const plan = await updatePlanCommand({
      ownerSessionId: session.id,
      planId: id,
      ...parsed.data,
    });

    return NextResponse.json({ plan });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
