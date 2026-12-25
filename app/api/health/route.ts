import { NextResponse } from "next/server";
import { getDb } from "@/lib/server/db";
import { isFalConfigured } from "@/lib/server/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = getDb();
    db.prepare("SELECT 1 AS ok").get();
    return NextResponse.json({
      status: "ok",
      database: "ready",
      providerConfigured: isFalConfigured(),
      sdkVersion: "1.11.0-alpha.4",
    });
  } catch {
    return NextResponse.json(
      {
        status: "error",
        database: "unavailable",
        providerConfigured: isFalConfigured(),
      },
      { status: 503 },
    );
  }
}
