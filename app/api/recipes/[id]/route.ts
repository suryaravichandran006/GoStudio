import { NextRequest, NextResponse } from "next/server";
import { updateRecipeSchema, uuidSchema } from "@/lib/shared/validation";
import { AppError, toApiErrorResponse } from "@/lib/server/errors";
import { deleteOwnedRecipe, updateOwnedRecipe } from "@/lib/server/repositories";
import { limitRequests, readJson } from "@/lib/server/request";
import { assertSameOrigin, requireSession } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const session = requireSession(req);
    limitRequests(`api:${session.id}`, 120);
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      throw new AppError({ status: 404, code: "RECIPE_NOT_FOUND", message: "Saved recipe not found." });
    }
    const json = await readJson(req);
    const parsed = updateRecipeSchema.safeParse(json);
    if (!parsed.success) {
      throw new AppError({
        status: 422,
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid recipe update.",
      });
    }
    const recipe = updateOwnedRecipe(session.id, id, parsed.data);
    return NextResponse.json({ recipe });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const session = requireSession(req);
    limitRequests(`api:${session.id}`, 120);
    const { id } = await context.params;
    if (!uuidSchema.safeParse(id).success) {
      throw new AppError({ status: 404, code: "RECIPE_NOT_FOUND", message: "Saved recipe not found." });
    }
    deleteOwnedRecipe(session.id, id);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return toApiErrorResponse(err);
  }
}
