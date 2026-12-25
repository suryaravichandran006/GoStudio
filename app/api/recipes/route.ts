import { NextRequest, NextResponse } from "next/server";
import { createRecipeSchema } from "@/lib/shared/validation";
import { AppError, toApiErrorResponse } from "@/lib/server/errors";
import { createOwnedRecipe, listOwnedRecipes } from "@/lib/server/repositories";
import { limitRequests, readJson } from "@/lib/server/request";
import { assertSameOrigin, requireSession } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = requireSession(req);
    limitRequests(`api:${session.id}`, 120);
    const recipes = listOwnedRecipes(session.id);
    return NextResponse.json({ recipes });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const session = requireSession(req);
    limitRequests(`api:${session.id}`, 120);
    const json = await readJson(req);
    const parsed = createRecipeSchema.safeParse(json);
    if (!parsed.success) {
      throw new AppError({
        status: 422,
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid recipe.",
      });
    }
    const recipe = createOwnedRecipe(session.id, parsed.data);
    return NextResponse.json({ recipe }, { status: 201 });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
