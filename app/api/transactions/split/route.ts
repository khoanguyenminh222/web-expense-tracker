import { getAuthenticatedUser } from "@/lib/auth";
import { isExpenseCategory, isValidSourceEventId } from "@/lib/finance";
import { sanitizeCounterpartyName } from "@/lib/lending";
import { database } from "@/lib/mongodb";
import { consumePersistentRateLimit, rateLimitExceededResponse } from "@/lib/rateLimitStore";
import { RATE_POLICIES } from "@/lib/security";
import { ObjectId } from "mongodb";
import type { NextRequest } from "next/server";

type SplitTransferKind =
  | "internal"
  | "lend"
  | "repay"
  | "borrow"
  | "payback"
  | "hold_in"
  | "hold_out"
  | "exclude";

function parseTransferKind(raw: unknown): SplitTransferKind | undefined {
  if (
    raw === "internal" ||
    raw === "lend" ||
    raw === "repay" ||
    raw === "borrow" ||
    raw === "payback" ||
    raw === "hold_in" ||
    raw === "hold_out" ||
    raw === "exclude"
  ) {
    return raw;
  }
  return undefined;
}

function isCounterpartyKind(kind?: SplitTransferKind): boolean {
  return (
    kind === "lend" ||
    kind === "repay" ||
    kind === "borrow" ||
    kind === "payback" ||
    kind === "hold_in" ||
    kind === "hold_out"
  );
}

function resolveTransferSide(
  kind: SplitTransferKind | undefined,
  explicitSide: unknown,
  fallbackSide: "in" | "out",
): "in" | "out" {
  if (kind === "lend" || kind === "payback" || kind === "hold_out") return "out";
  if (kind === "repay" || kind === "borrow" || kind === "hold_in") return "in";
  if (explicitSide === "in" || explicitSide === "out") return explicitSide;
  return fallbackSide;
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
      return Response.json({ error: "Dữ liệu tách giao dịch chưa hợp lệ." }, { status: 400 });
    }
    const body = payload as Record<string, unknown>;
    const sourceEventId = typeof body.sourceEventId === "string" ? body.sourceEventId : "";
    const splitAmount = Math.round(Number(body.splitAmount));
    if (!isValidSourceEventId(sourceEventId) || !Number.isSafeInteger(splitAmount) || splitAmount <= 0) {
      return Response.json({ error: "Số tiền tách phải là số nguyên lớn hơn 0." }, { status: 400 });
    }

    const db = await database();
    const rl = await consumePersistentRateLimit(
      db,
      `tx_write:${user.id.toHexString()}`,
      RATE_POLICIES.write,
    );
    if (!rl.allowed) {
      return rateLimitExceededResponse(rl);
    }

    const collection = db.collection("transactions");
    const existing = await collection.findOne({ userId: user.id, sourceEventId });
    if (!existing) {
      return Response.json({ error: "Không tìm thấy giao dịch gốc." }, { status: 404 });
    }
    if (typeof existing.transferPairId === "string" && existing.transferPairId) {
      return Response.json(
        { error: "Không hỗ trợ tách giao dịch chuyển nội bộ 2 ví đang ghép cặp." },
        { status: 400 },
      );
    }

    const totalAmount = Number(existing.amount ?? 0);
    if (!Number.isSafeInteger(totalAmount) || splitAmount >= totalAmount) {
      return Response.json(
        { error: "Số tiền tách phải nhỏ hơn tổng số tiền giao dịch gốc." },
        { status: 400 },
      );
    }

    const remainingAmount = totalAmount - splitAmount;
    const origFlowSide: "in" | "out" =
      existing.direction === "income"
        ? "in"
        : existing.direction === "expense"
          ? "out"
          : existing.transferSide === "in"
            ? "in"
            : "out";

    const splitDirection =
      body.splitDirection === "income" ||
      body.splitDirection === "expense" ||
      body.splitDirection === "transfer"
        ? body.splitDirection
        : (existing.direction as "income" | "expense" | "transfer");
    const splitTransferKind =
      splitDirection === "transfer"
        ? parseTransferKind(body.splitTransferKind) ?? "exclude"
        : undefined;
    const splitTransferSide =
      splitDirection === "transfer"
        ? resolveTransferSide(splitTransferKind, body.splitTransferSide, origFlowSide)
        : undefined;
    const splitCounterpartyName =
      splitDirection === "transfer" && isCounterpartyKind(splitTransferKind)
        ? sanitizeCounterpartyName(body.splitCounterpartyName)
        : "";
    const splitCategory =
      splitDirection === "transfer"
        ? "other"
        : isExpenseCategory(body.splitCategory)
          ? body.splitCategory
          : String(existing.category ?? "other");
    const splitMessage =
      typeof body.splitMessage === "string" && body.splitMessage.trim()
        ? body.splitMessage.trim().slice(0, 500)
        : typeof existing.message === "string"
          ? existing.message
          : "";
    const splitNote =
      typeof body.splitNote === "string"
        ? body.splitNote.trim().slice(0, 200)
        : typeof existing.note === "string"
          ? existing.note
          : "";

    const keepDirection =
      body.keepDirection === "income" ||
      body.keepDirection === "expense" ||
      body.keepDirection === "transfer"
        ? body.keepDirection
        : (existing.direction as "income" | "expense" | "transfer");
    const keepTransferKind =
      keepDirection === "transfer"
        ? parseTransferKind(body.keepTransferKind) ??
          parseTransferKind(existing.transferKind) ??
          "exclude"
        : undefined;
    const keepTransferSide =
      keepDirection === "transfer"
        ? resolveTransferSide(keepTransferKind, body.keepTransferSide, origFlowSide)
        : undefined;
    const keepCounterpartyName =
      keepDirection === "transfer" && isCounterpartyKind(keepTransferKind)
        ? body.keepCounterpartyName !== undefined
          ? sanitizeCounterpartyName(body.keepCounterpartyName)
          : sanitizeCounterpartyName(existing.counterpartyName)
        : "";
    const keepCategory =
      keepDirection === "transfer"
        ? "other"
        : isExpenseCategory(body.keepCategory)
          ? body.keepCategory
          : String(existing.category ?? "other");
    const keepMessage =
      typeof body.keepMessage === "string" && body.keepMessage.trim()
        ? body.keepMessage.trim().slice(0, 500)
        : typeof existing.message === "string"
          ? existing.message
          : "";
    const keepNote =
      typeof body.keepNote === "string"
        ? body.keepNote.trim().slice(0, 200)
        : typeof existing.note === "string"
          ? existing.note
          : "";

    const now = new Date();
    const keepSet: Record<string, unknown> = {
      amount: remainingAmount,
      direction: keepDirection,
      category: keepCategory,
      updatedAt: now,
    };
    const keepUnset: Record<string, ""> = {};
    if (keepDirection === "transfer") {
      if (keepTransferKind) keepSet.transferKind = keepTransferKind;
      if (keepTransferSide) keepSet.transferSide = keepTransferSide;
      if (keepCounterpartyName) keepSet.counterpartyName = keepCounterpartyName;
      else keepUnset.counterpartyName = "";
    } else {
      keepUnset.transferKind = "";
      keepUnset.transferSide = "";
      keepUnset.counterpartyName = "";
    }
    if (keepMessage) keepSet.message = keepMessage;
    if (keepNote) keepSet.note = keepNote;

    const splitEventId = `split_${new ObjectId().toHexString()}`;
    const splitDoc = {
      sourceEventId: splitEventId,
      userId: user.id,
      source: String(existing.source ?? "Tiền mặt"),
      amount: splitAmount,
      direction: splitDirection,
      ...(splitTransferKind ? { transferKind: splitTransferKind } : {}),
      ...(splitTransferSide ? { transferSide: splitTransferSide } : {}),
      ...(splitCounterpartyName ? { counterpartyName: splitCounterpartyName } : {}),
      category: splitCategory,
      currency: "VND" as const,
      occurredAt:
        existing.occurredAt instanceof Date
          ? existing.occurredAt
          : new Date(existing.occurredAt as string),
      ...(splitMessage ? { message: splitMessage } : {}),
      ...(splitNote ? { note: splitNote } : {}),
      isManual: true,
      splitFromEventId: sourceEventId,
      createdAt: now,
    };

    const keepUpdateOp: Record<string, unknown> = { $set: keepSet };
    if (Object.keys(keepUnset).length > 0) {
      keepUpdateOp.$unset = keepUnset;
    }

    await Promise.all([
      collection.updateOne({ _id: existing._id }, keepUpdateOp),
      collection.insertOne(splitDoc),
    ]);

    return Response.json(
      {
        ok: true,
        remainingAmount,
        splitAmount,
        splitEventId,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Transaction split failed", error);
    return Response.json({ error: "Không thể tách giao dịch." }, { status: 500 });
  }
}
