import { NextRequest, NextResponse } from "next/server";
import { uuidSchema } from "@/lib/shared/validation";
import { recoverResponseCommand } from "@/lib/server/commands";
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

    const snapshot = await recoverResponseCommand(session.id, id);
    return NextResponse.json({ response: snapshot });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
