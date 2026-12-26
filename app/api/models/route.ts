import { NextRequest, NextResponse } from "next/server";
import { listAgentModelsCommand } from "@/lib/server/commands";
import { isFalConfigured } from "@/lib/server/env";
import { toApiErrorResponse } from "@/lib/server/errors";
import { limitRequests } from "@/lib/server/request";
import { requireSession } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = requireSession(req);
    limitRequests(`api:${session.id}`, 120);
    if (!isFalConfigured()) {
      return NextResponse.json({ models: [], available: false });
    }
    const models = await listAgentModelsCommand();
    return NextResponse.json({ models, available: true });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
