import { getAuthenticatedUser } from "@/lib/auth";
import { getMonthWindow } from "@/lib/finance";
import { database } from "@/lib/mongodb";
import { consumePersistentRateLimit, rateLimitExceededResponse } from "@/lib/rateLimitStore";
import { RATE_POLICIES } from "@/lib/security";
import type { AnyBulkWriteOperation } from "mongodb";
import type { NextRequest } from "next/server";

function normalizeVi(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

export async function POST(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return Response.json({ error: "Unauthenticated." }, { status: 401 });

    let body: Record<string, unknown> = {};
    try {
      const raw = await request.json();
      if (raw && typeof raw === "object") body = raw as Record<string, unknown>;
    } catch {
      // Optional JSON body
    }

    const scope = body.scope === "all" ? "all" : "month";
    const monthParam = typeof body.month === "string" ? body.month : null;

    const db = await database();
    const rl = await consumePersistentRateLimit(
      db,
      `rules_apply:${user.id.toHexString()}`,
      RATE_POLICIES.write,
    );
    if (!rl.allowed) {
      return rateLimitExceededResponse(rl);
    }

    const rules = await db
      .collection("category_rules")
      .find({ userId: user.id })
      .sort({ updatedAt: -1 })
      .toArray();

    if (rules.length === 0) {
      return Response.json({ ok: true, updatedCount: 0 });
    }

    const normalizedRules = rules
      .map((r) => ({
        kw: normalizeVi(String(r.keyword ?? "").trim()),
        category: String(r.category ?? ""),
        direction: r.direction === "income" || r.direction === "expense" ? r.direction : "both",
      }))
      .filter((r) => r.kw.length >= 2 && r.category && r.category !== "other");

    if (normalizedRules.length === 0) {
      return Response.json({ ok: true, updatedCount: 0 });
    }

    const filter: Record<string, unknown> = {
      userId: user.id,
      direction: { $in: ["income", "expense"] },
      $or: [{ category: "other" }, { category: { $exists: false } }, { category: "" }],
    };
    if (scope === "month") {
      const { monthStart, nextMonthStart } = getMonthWindow(monthParam);
      filter.occurredAt = { $gte: monthStart, $lt: nextMonthStart };
    }

    const txCol = db.collection("transactions");
    const candidates = await txCol
      .find(filter, { projection: { _id: 1, direction: 1, source: 1, message: 1, note: 1 } })
      .limit(1000)
      .toArray();

    const ops: AnyBulkWriteOperation[] = [];
    const now = new Date();
    for (const tx of candidates) {
      const haystack = normalizeVi(
        `${tx.message ?? ""} ${tx.source ?? ""} ${tx.note ?? ""}`,
      );
      if (!haystack.trim()) continue;
      const matched = normalizedRules.find(
        (r) =>
          (r.direction === "both" || r.direction === tx.direction) &&
          haystack.includes(r.kw),
      );
      if (matched) {
        ops.push({
          updateOne: {
            filter: { _id: tx._id, userId: user.id },
            update: { $set: { category: matched.category, updatedAt: now } },
          },
        });
      }
    }

    let updatedCount = 0;
    if (ops.length > 0) {
      const bulkRes = await txCol.bulkWrite(ops, { ordered: false });
      updatedCount = bulkRes.modifiedCount ?? ops.length;
    }

    return Response.json({ ok: true, updatedCount, scannedCount: candidates.length });
  } catch (error) {
    console.error("Apply rules to existing transactions failed", error);
    return Response.json({ error: "Không thể áp dụng quy tắc cho giao dịch cũ." }, { status: 500 });
  }
}
