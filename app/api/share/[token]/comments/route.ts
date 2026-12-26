import { NextRequest, NextResponse } from "next/server";
import { createShareCommentSchema } from "@/lib/shared/validation";
import { AppError, toApiErrorResponse } from "@/lib/server/errors";
import { limitRequests, readJson } from "@/lib/server/request";
import { assertSameOrigin } from "@/lib/server/session";
import { addShareComment } from "@/lib/server/shares";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, context: { params: Promise<{ token: string }> }) {
  try {
    assertSameOrigin(req);
    const { token } = await context.params;
    limitRequests(`share-comment:${token.slice(0, 16)}`, 30);
    const json = await readJson(req);
    const parsed = createShareCommentSchema.safeParse(json);
    if (!parsed.success) {
      throw new AppError({
        status: 422,
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid comment.",
      });
    }
    const comment = addShareComment(token, parsed.data);
    return NextResponse.json({ comment }, { status: 201 });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
