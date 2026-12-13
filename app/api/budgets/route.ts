import { getAuthenticatedUser } from "@/lib/auth";
import { ensureDefaultCategories } from "@/lib/categories";
import { isBudgetKey, TOTAL_BUDGET_KEY } from "@/lib/finance";
import { database } from "@/lib/mongodb";
import type { Collection, Db } from "mongodb";
import type { NextRequest } from "next/server";

async function migrateLegacyBudgetIndex(db: Db, collection: Collection) {
  try {
    const indexes = await collection.indexes();
    for (const idx of indexes) {
      const keys = Object.keys(idx.key ?? {});
      if (idx.name && keys.length === 2 && keys.includes("userId") && keys.includes("category")) {
        await collection.dropIndex(idx.name);
      }
    }
    await collection.createIndex(
      { userId: 1, month: 1, category: 1 },
      { unique: true, name: "user_month_category_budget_unique" },
    );
  } catch (err) {
    console.warn("Budget index self-heal warning", err);
  }
  void db;
}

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

    const { category, monthlyLimit, month } = payload as Record<string, unknown>;
    const monthKey =
      typeof month === "string" && /^\d{4}-\d{2}$/.test(month.trim()) ? month.trim() : "";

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
    const limitVal = Number(monthlyLimit);

    const writeBudget = async () => {
      if (limitVal === 0 && !monthKey) {
        await collection.deleteOne({ userId: user.id, category, month: { $in: ["", null] } });
      } else if (limitVal === 0 && monthKey) {
        const hasDefault = await collection.findOne({
          userId: user.id,
          category,
          month: { $in: ["", null] },
        });
        if (hasDefault) {
          // Explicit 0 override for this month so it doesn't fall back to the legacy global default
          await collection.updateOne(
            { userId: user.id, month: monthKey, category },
            { $set: { monthlyLimit: 0, month: monthKey, updatedAt: new Date() } },
            { upsert: true },
          );
        } else {
          await collection.deleteOne({ userId: user.id, month: monthKey, category });
        }
      } else {
        await collection.updateOne(
          { userId: user.id, month: monthKey, category },
          { $set: { monthlyLimit: limitVal, month: monthKey, updatedAt: new Date() } },
          { upsert: true },
        );
      }
    };

    try {
      await writeBudget();
    } catch (err) {
      const code =
        err && typeof err === "object" && "code" in err ? (err as { code?: number }).code : undefined;
      if (code === 11000) {
        await migrateLegacyBudgetIndex(db, collection);
        await writeBudget();
      } else {
        throw err;
      }
    }
    return Response.json({ ok: true, month: monthKey });
  } catch (error) {
    console.error("Budget update failed", error);
    return Response.json({ error: "Could not save budget." }, { status: 500 });
  }
}
