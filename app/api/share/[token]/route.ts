import { NextRequest, NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/server/errors";
import { limitRequests } from "@/lib/server/request";
import { getPublicSharedConversation } from "@/lib/server/shares";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params;
    limitRequests(`share:${token.slice(0, 16)}`, 120);
    const shared = getPublicSharedConversation(token);
    return NextResponse.json({ shared });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
