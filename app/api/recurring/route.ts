import { getAuthenticatedUser } from "@/lib/auth";
import { ensureDefaultCategories } from "@/lib/categories";
import { getMonthWindow, isExpenseCategory } from "@/lib/finance";
import { database } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import type { NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return Response.json({ error: "Unauthenticated." }, { status: 401 });
    const db = await database();
    const docs = await db
      .collection("recurring")
      .find({ userId: user.id })
      .sort({ dayOfMonth: 1, title: 1 })
      .toArray();
    return Response.json({
      recurring: docs.map((doc) => ({
        id: doc._id.toHexString(),
        title: doc.title,
        source: doc.source,
        amount: Number(doc.amount ?? 0),
        isVariable: Boolean(doc.isVariable),
        direction: doc.direction,
        category: doc.category,
        dayOfMonth: doc.dayOfMonth,
        note: doc.note ?? "",
        active: doc.active !== false,
      })),
    });
  } catch (error) {
    console.error("Load recurring failed", error);
    return Response.json({ error: "Could not load recurring items." }, { status: 500 });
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
      return Response.json({ error: "Invalid body." }, { status: 400 });
    }
    const body = payload as Record<string, unknown>;

    // Action: apply active recurring items into a given month (idempotent via sourceEventId)
    if (body.action === "apply") {
      const monthParam = typeof body.month === "string" ? body.month : null;
      const { month } = getMonthWindow(monthParam);
      const [y, m] = month.split("-").map(Number);
      const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const targetIds = Array.isArray(body.ids)
        ? body.ids.filter((x): x is string => typeof x === "string" && ObjectId.isValid(x))
        : null;

      const rawOverrides =
        body.amountOverrides && typeof body.amountOverrides === "object"
          ? (body.amountOverrides as Record<string, unknown>)
          : {};

      const db = await database();
      const filter: Record<string, unknown> = { userId: user.id, active: { $ne: false } };
      if (targetIds && targetIds.length > 0) {
        filter._id = { $in: targetIds.map((id) => new ObjectId(id)) };
      }
      const items = await db.collection("recurring").find(filter).toArray();
      const txCol = db.collection("transactions");

      let createdCount = 0;
      let skippedVariableCount = 0;
      const offset = 7 * 60 * 60 * 1000;
      for (const item of items) {
        const idStr = item._id.toHexString();
        const overrideVal = Number(rawOverrides[idStr]);
        const hasValidOverride =
          Number.isSafeInteger(overrideVal) && overrideVal > 0 && overrideVal <= 1_000_000_000_000;
        // Variable bills must ALWAYS require an explicit monthly amount override (never silently post an estimate)
        if (Boolean(item.isVariable) && !hasValidOverride) {
          skippedVariableCount += 1;
          continue;
        }
        const effectiveAmount = hasValidOverride ? overrideVal : Number(item.amount ?? 0);
        if (!Number.isSafeInteger(effectiveAmount) || effectiveAmount <= 0) {
          skippedVariableCount += 1;
          continue;
        }

        const sourceEventId = `recurring_${idStr}_${month}`;
        const day = Math.min(Math.max(1, Number(item.dayOfMonth) || 1), daysInMonth);
        const occurredAt = new Date(Date.UTC(y, m - 1, day, 9, 0) - offset);
        const res = await txCol.updateOne(
          { userId: user.id, sourceEventId },
          {
            $setOnInsert: {
              sourceEventId,
              userId: user.id,
              source: item.source,
              amount: effectiveAmount,
              direction: item.direction,
              category: item.category ?? "other",
              currency: "VND",
              occurredAt,
              message: `[Định kỳ] ${item.title}`,
              ...(item.note ? { note: item.note } : {}),
              isManual: true,
              isRecurring: true,
              createdAt: new Date(),
            },
          },
          { upsert: true },
        );
        if (res.upsertedCount > 0) createdCount += 1;
      }
      return Response.json({ ok: true, createdCount, skippedVariableCount });
    }

    // Create a new recurring item
    const title = typeof body.title === "string" ? body.title.trim().slice(0, 80) : "";
    const source = typeof body.source === "string" ? body.source.trim().slice(0, 80) : "Tiền mặt";
    const isVariable = Boolean(body.isVariable);
    const rawAmount = body.amount === "" || body.amount === undefined || body.amount === null ? 0 : Number(body.amount);
    const amount = isVariable && (!Number.isFinite(rawAmount) || rawAmount <= 0) ? 0 : Math.round(rawAmount);
    const direction = body.direction === "income" || body.direction === "expense" ? body.direction : null;
    const dayOfMonth = Number(body.dayOfMonth);
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 200) : "";
    let category = isExpenseCategory(body.category) ? body.category : "bills";

    if (
      !title ||
      !Number.isSafeInteger(amount) ||
      (!isVariable && amount <= 0) ||
      amount < 0 ||
      amount > 1_000_000_000_000 ||
      !direction ||
      !Number.isInteger(dayOfMonth) ||
      dayOfMonth < 1 ||
      dayOfMonth > 31
    ) {
      return Response.json({ error: "Thông tin khoản định kỳ chưa hợp lệ." }, { status: 400 });
    }

    const db = await database();
    await ensureDefaultCategories(db, user.id);
    const recCount = await db.collection("recurring").countDocuments({ userId: user.id });
    if (recCount >= 100) {
      return Response.json(
        { error: "Đã đạt giới hạn tối đa 100 khoản định kỳ." },
        { status: 400 },
      );
    }
    if (!(await db.collection("categories").findOne({ userId: user.id, id: category }))) {
      category = "other";
    }

    const doc = {
      _id: new ObjectId(),
      userId: user.id,
      title,
      source: source || "Tiền mặt",
      amount,
      isVariable,
      direction,
      category,
      dayOfMonth,
      note,
      active: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    await db.collection("recurring").insertOne(doc);
    return Response.json({ ok: true, id: doc._id.toHexString() }, { status: 201 });
  } catch (error) {
    console.error("Create/apply recurring failed", error);
    return Response.json({ error: "Could not save recurring item." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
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
      return Response.json({ error: "Invalid body." }, { status: 400 });
    }
    const body = payload as Record<string, unknown>;
    const id = typeof body.id === "string" ? body.id : "";
    if (!ObjectId.isValid(id)) {
      return Response.json({ error: "Invalid recurring id." }, { status: 400 });
    }

    const db = await database();
    const col = db.collection("recurring");
    const existing = await col.findOne({ _id: new ObjectId(id), userId: user.id });
    if (!existing) {
      return Response.json({ error: "Không tìm thấy khoản định kỳ." }, { status: 404 });
    }

    const title =
      body.title !== undefined
        ? typeof body.title === "string"
          ? body.title.trim().slice(0, 80)
          : ""
        : String(existing.title ?? "");
    const source =
      body.source !== undefined
        ? typeof body.source === "string"
          ? body.source.trim().slice(0, 80) || "Tiền mặt"
          : "Tiền mặt"
        : String(existing.source ?? "Tiền mặt");
    const isVariable = body.isVariable !== undefined ? Boolean(body.isVariable) : Boolean(existing.isVariable);
    const rawAmount =
      body.amount !== undefined
        ? body.amount === "" || body.amount === null
          ? 0
          : Number(body.amount)
        : Number(existing.amount ?? 0);
    const amount = isVariable && (!Number.isFinite(rawAmount) || rawAmount <= 0) ? 0 : Math.round(rawAmount);
    const direction =
      body.direction !== undefined
        ? body.direction === "income" || body.direction === "expense"
          ? body.direction
          : null
        : existing.direction;
    const dayOfMonth =
      body.dayOfMonth !== undefined ? Number(body.dayOfMonth) : Number(existing.dayOfMonth ?? 1);
    const note =
      body.note !== undefined
        ? typeof body.note === "string"
          ? body.note.trim().slice(0, 200)
          : ""
        : String(existing.note ?? "");
    let category =
      body.category !== undefined && isExpenseCategory(body.category)
        ? body.category
        : String(existing.category ?? "bills");

    if (
      !title ||
      !Number.isSafeInteger(amount) ||
      (!isVariable && amount <= 0) ||
      amount < 0 ||
      amount > 1_000_000_000_000 ||
      (direction !== "income" && direction !== "expense") ||
      !Number.isInteger(dayOfMonth) ||
      dayOfMonth < 1 ||
      dayOfMonth > 31
    ) {
      return Response.json({ error: "Thông tin khoản định kỳ chưa hợp lệ." }, { status: 400 });
    }

    await ensureDefaultCategories(db, user.id);
    if (!(await db.collection("categories").findOne({ userId: user.id, id: category }))) {
      category = "other";
    }

    await col.updateOne(
      { _id: existing._id, userId: user.id },
      {
        $set: {
          title,
          source,
          amount,
          isVariable,
          direction,
          category,
          dayOfMonth,
          note,
          ...(body.active !== undefined ? { active: Boolean(body.active) } : {}),
          updatedAt: new Date(),
        },
      },
    );

    return Response.json({ ok: true });
  } catch (error) {
    console.error("Update recurring failed", error);
    return Response.json({ error: "Could not update recurring item." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return Response.json({ error: "Unauthenticated." }, { status: 401 });
    const id = request.nextUrl.searchParams.get("id") ?? "";
    if (!ObjectId.isValid(id)) {
      return Response.json({ error: "Invalid recurring id." }, { status: 400 });
    }
    const db = await database();
    await db.collection("recurring").deleteOne({ _id: new ObjectId(id), userId: user.id });
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Delete recurring failed", error);
    return Response.json({ error: "Could not delete recurring item." }, { status: 500 });
  }
}
