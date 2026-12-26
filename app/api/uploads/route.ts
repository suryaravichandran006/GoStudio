import { boundedBody, limitRequests } from "@/lib/server/request";
import { NextRequest, NextResponse } from "next/server";
import { uploadReferenceImageCommand } from "@/lib/server/commands";
import { getServerEnv } from "@/lib/server/env";
import { AppError, toApiErrorResponse } from "@/lib/server/errors";
import { assertSameOrigin, requirePaidAccess, requireSession } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const session = requireSession(req);
    requirePaidAccess(session);

    limitRequests("uploads", 60, 86_400_000);
    limitRequests("uploads:" + session.id, 12, 86_400_000);
    const body = await boundedBody(req, Math.max(getServerEnv().uploadMaxBytes, getServerEnv().uploadMaxVideoBytes) + 64 * 1024);
    const formData = await body.formData().catch(() => {
      throw new AppError({ status: 400, code: "INVALID_FORM", message: "Invalid file upload." });
    });
    if (Array.from(formData.keys()).length !== 1) {
      throw new AppError({ status: 400, code: "INVALID_FORM", message: "Upload one file at a time." });
    }
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new AppError({
        status: 400,
        code: "MISSING_FILE",
        message: "Select an image file to upload.",
      });
    }

    const buffer = new Uint8Array(await file.arrayBuffer());
    const upload = await uploadReferenceImageCommand({
      ownerSessionId: session.id,
      bytes: buffer,
      declaredMime: file.type,
      originalFilename: file.name,
    });

    return NextResponse.json({ upload }, { status: 201 });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
