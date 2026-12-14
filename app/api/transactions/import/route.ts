import { ensureAccountForSource, inferTransferSideFromText } from "@/lib/accounts";
import { getAuthenticatedUser, type AuthenticatedUser } from "@/lib/auth";
import { ensureDefaultCategories } from "@/lib/categories";
import { isExpenseCategory, isValidSourceEventId } from "@/lib/finance";
import { sanitizeCounterpartyName } from "@/lib/lending";
import { database } from "@/lib/mongodb";
import { consumePersistentRateLimit, rateLimitExceededResponse } from "@/lib/rateLimitStore";
import { RATE_POLICIES } from "@/lib/security";
import type { NextRequest } from "next/server";

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

export async function POST(request: NextRequest) {
  let user: AuthenticatedUser | null;
  try {
    user = await getAuthenticatedUser(request);
  } catch (error) {
    console.error("Session lookup failed", error);
    return Response.json({ error: "Could not verify session." }, { status: 500 });
  }
  if (!user) return Response.json({ error: "Unauthenticated." }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }

  if (!body || typeof body !== "object") {
    return Response.json({ error: "Invalid transaction." }, { status: 400 });
  }
  const transaction = body as Record<string, unknown>;
  const sourceEventId = typeof transaction.sourceEventId === "string" ? transaction.sourceEventId : "";
  const source = typeof transaction.source === "string" ? transaction.source.trim().slice(0, 80) : "";
  const toSource = typeof transaction.toSource === "string" ? transaction.toSource.trim().slice(0, 80) : "";
  const amount = transaction.amount;
  const rawDirection = String(transaction.direction);
  const transferKind: "internal" | "lend" | "repay" | "borrow" | "payback" | undefined =
    rawDirection === "transfer" &&
    (transaction.transferKind === "lend" ||
      transaction.transferKind === "repay" ||
      transaction.transferKind === "borrow" ||
      transaction.transferKind === "payback" ||
      transaction.transferKind === "internal")
      ? transaction.transferKind
      : undefined;
  const counterpartyName = sanitizeCounterpartyName(transaction.counterpartyName);
  const isInternalTwoLeg =
    rawDirection === "transfer" &&
    (!transferKind || transferKind === "internal") &&
    toSource.length >= 2;
  const occurredAt = transaction.occurredAt;
  const message = typeof transaction.message === "string" ? transaction.message.trim().slice(0, 500) : "";
  const note = typeof transaction.note === "string" ? transaction.note.trim().slice(0, 200) : "";
  const isManual = Boolean(transaction.isManual) || sourceEventId.startsWith("manual");
  let category = isExpenseCategory(transaction.category) ? transaction.category : "other";

  if (
    !isValidSourceEventId(sourceEventId) ||
    !source ||
    !Number.isSafeInteger(amount) ||
    Number(amount) <= 0 ||
    Number(amount) > 1_000_000_000_000 ||
    !["income", "expense", "transfer"].includes(rawDirection) ||
    !Number.isSafeInteger(occurredAt) ||
    Number(occurredAt) < 1
  ) {
    return Response.json({ error: "Transaction fields are invalid." }, { status: 400 });
  }
  if (isInternalTwoLeg && toSource.toLowerCase() === source.toLowerCase()) {
    return Response.json(
      { error: "Ví nguồn và ví đích không được trùng nhau." },
      { status: 400 },
    );
  }

  let direction = rawDirection as "income" | "expense" | "transfer";

  try {
    const db = await database();
    const rl = await consumePersistentRateLimit(
      db,
      `tx_import:${user.id.toHexString()}`,
      RATE_POLICIES.write,
    );
    if (!rl.allowed) {
      return rateLimitExceededResponse(rl);
    }
    await Promise.all([
      ensureDefaultCategories(db, user.id),
      ensureAccountForSource(db, user.id, source),
      ...(isInternalTwoLeg ? [ensureAccountForSource(db, user.id, toSource)] : []),
    ]);

    // 1. Apply user's learned auto-categorization rules if not a manual entry.
    if (!isManual && direction !== "transfer") {
      const rules = await db
        .collection("category_rules")
        .find({ userId: user.id })
        .sort({ updatedAt: -1 })
        .toArray();
      const hay = normalizeText(`${source} ${message}`);
      const matched = rules.find((r) => {
        const kw = typeof r.keyword === "string" ? normalizeText(r.keyword) : "";
        if (!kw) return false;
        if (r.direction && r.direction !== "both" && r.direction !== direction) return false;
        return hay.includes(kw);
      });
      if (matched && isExpenseCategory(matched.category)) {
        category = matched.category;
      }
    }

    if (!(await db.collection("categories").findOne({ userId: user.id, id: category }))) {
      category = "other";
    }

    const collection = db.collection("transactions");

    const occurredDate = new Date(Number(occurredAt));

    // Manual 2-wallet transfer from Mobile: insert BOTH out/in legs so wallet balances stay accurate!
    if (isInternalTwoLeg && toSource.toLowerCase() !== source.toLowerCase()) {
      const pairId = `${sourceEventId}_in`.slice(0, 100);
      await Promise.all([
        collection.updateOne(
          { userId: user.id, sourceEventId },
          {
            $setOnInsert: {
              sourceEventId,
              userId: user.id,
              source,
              counterpartySource: toSource,
              amount: Number(amount),
              direction: "transfer",
              transferKind: "internal",
              transferSide: "out",
              transferPairId: pairId,
              category: "other",
              currency: "VND",
              occurredAt: occurredDate,
              message: message || `Chuyển sang ${toSource}`,
              ...(note ? { note } : {}),
              isManual: true,
              createdAt: new Date(),
            },
          },
          { upsert: true },
        ),
        collection.updateOne(
          { userId: user.id, sourceEventId: pairId },
          {
            $setOnInsert: {
              sourceEventId: pairId,
              userId: user.id,
              source: toSource,
              counterpartySource: source,
              amount: Number(amount),
              direction: "transfer",
              transferKind: "internal",
              transferSide: "in",
              transferPairId: sourceEventId,
              category: "other",
              currency: "VND",
              occurredAt: occurredDate,
              message: message || `Nhận từ ${source}`,
              ...(note ? { note } : {}),
              isManual: true,
              createdAt: new Date(),
            },
          },
          { upsert: true },
        ),
      ]);
      return Response.json({ ok: true, paired: true }, { status: 200 });
    }

    // 2. Auto-detect internal transfer between two of the user's own accounts/wallets
    // (exact same amount, opposite direction, different source, within +-3 minutes).
    let matchedTransferId: string | undefined;
    let transferSide: "in" | "out" | undefined;
    if (!isManual && (direction === "income" || direction === "expense")) {
      const opposite = direction === "income" ? "expense" : "income";
      const windowMs = 3 * 60 * 1000;
      const candidate = await collection.findOne({
        userId: user.id,
        amount: Number(amount),
        direction: opposite,
        source: { $ne: source },
        occurredAt: {
          $gte: new Date(occurredDate.getTime() - windowMs),
          $lte: new Date(occurredDate.getTime() + windowMs),
        },
      });
      if (candidate && typeof candidate.sourceEventId === "string") {
        transferSide = direction === "income" ? "in" : "out";
        const candidateSide = opposite === "income" ? "in" : "out";
        direction = "transfer";
        matchedTransferId = candidate.sourceEventId;
        await collection.updateOne(
          { _id: candidate._id },
          {
            $set: {
              direction: "transfer",
              transferSide: candidateSide,
              transferPairId: sourceEventId,
            },
          },
        );
      }
    }

    if (direction === "transfer" && !transferSide) {
      if (transferKind === "lend" || transferKind === "payback") {
        transferSide = "out";
      } else if (transferKind === "repay" || transferKind === "borrow") {
        transferSide = "in";
      } else {
        transferSide =
          transaction.transferSide === "in" || transaction.transferSide === "out"
            ? transaction.transferSide
            : inferTransferSideFromText(message) ?? "out";
      }
    }

    const finalMessage =
      message ||
      (transferKind === "lend"
        ? "Ứng hộ / Cho vay"
        : transferKind === "repay"
          ? "Hoàn tiền / Thu nợ"
          : transferKind === "borrow"
            ? "Đi vay / Mượn tiền"
            : transferKind === "payback"
              ? "Trả nợ đã vay"
              : "");

    const isDebtTransfer =
      transferKind === "lend" ||
      transferKind === "repay" ||
      transferKind === "borrow" ||
      transferKind === "payback";

    const result = await collection.updateOne(
      { userId: user.id, sourceEventId },
      {
        $setOnInsert: {
          sourceEventId,
          userId: user.id,
          source,
          amount: Number(amount),
          direction,
          category,
          currency: "VND",
          occurredAt: occurredDate,
          ...(finalMessage ? { message: finalMessage } : {}),
          ...(note ? { note } : {}),
          ...(isManual ? { isManual: true } : {}),
          ...(matchedTransferId ? { transferPairId: matchedTransferId } : {}),
          ...(transferSide ? { transferSide } : {}),
          ...(direction === "transfer" && transferKind ? { transferKind } : {}),
          ...(direction === "transfer" && isDebtTransfer && counterpartyName
            ? { counterpartyName }
            : {}),
          createdAt: new Date(),
        },
      },
      { upsert: true },
    );
    return Response.json(
      { ok: true, duplicate: result.upsertedCount === 0, autoTransfer: Boolean(matchedTransferId) },
      { status: 200 },
    );
  } catch (error) {
    console.error("Transaction import failed", error);
    return Response.json({ error: "Could not save transaction." }, { status: 500 });
  }
}
