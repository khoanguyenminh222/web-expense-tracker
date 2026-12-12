import { getAuthenticatedUser } from "@/lib/auth";
import { ensureDefaultCategories } from "@/lib/categories";
import { isBudgetKey, TOTAL_BUDGET_KEY } from "@/lib/finance";
import { database } from "@/lib/mongodb";
import type { NextRequest } from "next/server";

export async function PUT(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return Response.json({ error: "Unauthenticated." }, { status: 401 });

    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return Response.json({ error: "Invalid JSON." }, { status: 400 });
    }
    if (!payload || typeof payload !== "object") {
      return Response.json({ error: "Invalid budget." }, { status: 400 });
    }

    const { category, monthlyLimit } = payload as Record<string, unknown>;
    if (
      !isBudgetKey(category) ||
      !Number.isSafeInteger(monthlyLimit) ||
      Number(monthlyLimit) < 0 ||
      Number(monthlyLimit) > 1_000_000_000_000
    ) {
      return Response.json({ error: "Budget values are invalid." }, { status: 400 });
    }

    const db = await database();
    await ensureDefaultCategories(db, user.id);
    if (
      category !== TOTAL_BUDGET_KEY &&
      !(await db.collection("categories").findOne({ userId: user.id, id: category }))
    ) {
      return Response.json({ error: "Category not found." }, { status: 404 });
    }

    const collection = db.collection("budgets");
    await collection.createIndex({ userId: 1, category: 1 }, { unique: true, name: "user_category_budget_unique" });
    if (Number(monthlyLimit) === 0) {
      await collection.deleteOne({ userId: user.id, category });
    } else {
      await collection.updateOne(
        { userId: user.id, category },
        { $set: { monthlyLimit: Number(monthlyLimit), updatedAt: new Date() } },
        { upsert: true },
      );
    }
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Budget update failed", error);
    return Response.json({ error: "Could not save budget." }, { status: 500 });
  }
}
