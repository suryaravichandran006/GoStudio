import { NextRequest, NextResponse } from "next/server";
import { toApiErrorResponse } from "@/lib/server/errors";
import { listOwnedLibraryArtifacts } from "@/lib/server/repositories";
import { limitRequests } from "@/lib/server/request";
import { requireSession } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = requireSession(req);
    limitRequests(`api:${session.id}`, 120);
    const limitRaw = req.nextUrl.searchParams.get("limit");
    const limit = limitRaw ? Number.parseInt(limitRaw, 10) : 60;
    const artifacts = listOwnedLibraryArtifacts(session.id, Number.isFinite(limit) ? limit : 60);
    return NextResponse.json({ artifacts });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
