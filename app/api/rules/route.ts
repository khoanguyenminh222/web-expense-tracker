import { getAuthenticatedUser } from "@/lib/auth";
import { ensureDefaultCategories } from "@/lib/categories";
import { isExpenseCategory } from "@/lib/finance";
import { database } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import type { NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return Response.json({ error: "Unauthenticated." }, { status: 401 });
    const db = await database();
    const rows = await db
      .collection("category_rules")
      .find({ userId: user.id })
      .sort({ updatedAt: -1 })
      .toArray();
    return Response.json({
      rules: rows.map((r) => ({
        id: r._id.toHexString(),
        keyword: r.keyword,
        category: r.category,
        direction: r.direction ?? "both",
      })),
    });
  } catch (error) {
    console.error("Load rules failed", error);
    return Response.json({ error: "Could not load rules." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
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
      return Response.json({ error: "Invalid rule." }, { status: 400 });
    }

    const body = payload as Record<string, unknown>;
    const keyword = typeof body.keyword === "string" ? body.keyword.trim().slice(0, 60) : "";
    const category = body.category;
    const direction =
      body.direction === "income" || body.direction === "expense" ? body.direction : "both";

    if (keyword.length < 2 || !isExpenseCategory(category)) {
      return Response.json({ error: "Từ khóa cần ít nhất 2 ký tự và danh mục hợp lệ." }, { status: 400 });
    }

    const db = await database();
    await ensureDefaultCategories(db, user.id);
    if (!(await db.collection("categories").findOne({ userId: user.id, id: category }))) {
      return Response.json({ error: "Category not found." }, { status: 404 });
    }

    const keywordKey = keyword.toLowerCase();
    const collection = db.collection("category_rules");
    const existingRule = await collection.findOne({ userId: user.id, keywordKey });
    if (!existingRule) {
      const ruleCount = await collection.countDocuments({ userId: user.id });
      if (ruleCount >= 200) {
        return Response.json(
          { error: "Đã đạt giới hạn tối đa 200 quy tắc tự phân loại." },
          { status: 400 },
        );
      }
    }

    const now = new Date();
    await collection.updateOne(
      { userId: user.id, keywordKey },
      {
        $set: { keyword, keywordKey, category, direction, updatedAt: now },
        $setOnInsert: { createdAt: now },
      },
      { upsert: true },
    );

    return Response.json({ ok: true }, { status: 201 });
  } catch (error) {
    console.error("Save rule failed", error);
    return Response.json({ error: "Could not save rule." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return Response.json({ error: "Unauthenticated." }, { status: 401 });
    const id = request.nextUrl.searchParams.get("id") ?? "";
    if (!ObjectId.isValid(id)) {
      return Response.json({ error: "Invalid rule id." }, { status: 400 });
    }
    const db = await database();
    await db.collection("category_rules").deleteOne({ _id: new ObjectId(id), userId: user.id });
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Delete rule failed", error);
    return Response.json({ error: "Could not delete rule." }, { status: 500 });
  }
}
