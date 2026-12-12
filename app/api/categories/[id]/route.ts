import { getAuthenticatedUser } from "@/lib/auth";
import { ensureDefaultCategories, type UserCategory } from "@/lib/categories";
import { isValidCategoryDirection, isValidCategoryIcon } from "@/lib/finance";
import { database } from "@/lib/mongodb";
import type { NextRequest } from "next/server";

function validLabel(value: unknown): value is string {
  return typeof value === "string" && value.trim().length >= 2 && value.trim().length <= 32;
}

function validColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return Response.json({ error: "Unauthenticated." }, { status: 401 });
    const { id } = await context.params;
    if (!/^[a-z][a-z0-9_-]{0,63}$/.test(id)) {
      return Response.json({ error: "Category not found." }, { status: 404 });
    }

    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return Response.json({ error: "Invalid JSON." }, { status: 400 });
    }
    if (!payload || typeof payload !== "object") {
      return Response.json({ error: "Invalid category." }, { status: 400 });
    }
    const { label, color, icon, direction } = payload as Record<string, unknown>;
    if (!validLabel(label) || !validColor(color)) {
      return Response.json({ error: "Tên danh mục (2–32 ký tự) hoặc màu sắc không hợp lệ." }, { status: 400 });
    }

    const db = await database();
    await ensureDefaultCategories(db, user.id);
    const collection = db.collection<UserCategory>("categories");
    const cleanLabel = label.trim();
    const labelKey = cleanLabel.toLocaleLowerCase("vi-VN");
    if (await collection.findOne({ userId: user.id, id: { $ne: id }, labelKey })) {
      return Response.json({ error: "Tên danh mục này đã tồn tại." }, { status: 409 });
    }

    const updateSet: Partial<UserCategory> = {
      label: cleanLabel,
      labelKey,
      color,
      updatedAt: new Date(),
    };
    if (isValidCategoryIcon(icon)) updateSet.icon = icon;
    if (isValidCategoryDirection(direction)) updateSet.direction = direction;

    const result = await collection.updateOne({ userId: user.id, id }, { $set: updateSet });
    if (result.matchedCount === 0) {
      return Response.json({ error: "Category not found." }, { status: 404 });
    }
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Category update failed", error);
    return Response.json({ error: "Could not update category." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return Response.json({ error: "Unauthenticated." }, { status: 401 });
    const { id } = await context.params;
    if (!id.startsWith("custom_") || !/^custom_[a-f0-9]{24}$/.test(id)) {
      return Response.json({ error: "Default categories cannot be deleted." }, { status: 400 });
    }

    const db = await database();
    await ensureDefaultCategories(db, user.id);
    const result = await db
      .collection<UserCategory>("categories")
      .deleteOne({ userId: user.id, id, system: false });
    if (result.deletedCount === 0) {
      return Response.json({ error: "Category not found." }, { status: 404 });
    }
    await Promise.all([
      db
        .collection("transactions")
        .updateMany({ userId: user.id, category: id }, { $set: { category: "other" } }),
      db.collection("budgets").deleteOne({ userId: user.id, category: id }),
    ]);
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Category deletion failed", error);
    return Response.json({ error: "Could not delete category." }, { status: 500 });
  }
}
