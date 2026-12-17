import {
  ensureAccountForSource,
  inferCounterpartyWalletFromMessage,
  inferTransferSideFromText,
} from "@/lib/accounts";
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
  const explicitCounterpartySource =
    typeof transaction.counterpartySource === "string"
      ? transaction.counterpartySource.trim().slice(0, 80)
      : "";
  const amount = transaction.amount;
  const rawDirection = String(transaction.direction);
  const transferKind:
    | "internal"
    | "lend"
    | "repay"
    | "borrow"
    | "payback"
    | "hold_in"
    | "hold_out"
    | "hold_keep"
    | "exclude"
    | undefined =
    rawDirection === "transfer" &&
    (transaction.transferKind === "lend" ||
      transaction.transferKind === "repay" ||
      transaction.transferKind === "borrow" ||
      transaction.transferKind === "payback" ||
      transaction.transferKind === "hold_in" ||
      transaction.transferKind === "hold_out" ||
      transaction.transferKind === "hold_keep" ||
      transaction.transferKind === "exclude" ||
      transaction.transferKind === "internal")
      ? transaction.transferKind
      : undefined;
  const counterpartyName = sanitizeCounterpartyName(transaction.counterpartyName);
  const occurredAt = transaction.occurredAt;
  const message = typeof transaction.message === "string" ? transaction.message.trim().slice(0, 500) : "";
  const note = typeof transaction.note === "string" ? transaction.note.trim().slice(0, 200) : "";
  const isManual = Boolean(transaction.isManual) || sourceEventId.startsWith("manual");
  const isInternalTwoLeg =
    isManual &&
    rawDirection === "transfer" &&
    (!transferKind || transferKind === "internal") &&
    toSource.length >= 2;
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
    // Handles:
    //   (a) Absorbing a second real notification when an auto-synthesized counter-leg already exists (zero double-counting)
    //   (b) Pairing two opposite-direction notifications (Bank out + MoMo in) within +-5 minutes
    //   (c) Auto-creating BOTH legs when a single Bank/MoMo notification explicitly names the other wallet
    let matchedTransferId: string | undefined;
    let matchedCounterpartySource: string | undefined;
    let transferSide: "in" | "out" | undefined;
    let resolvedTransferKind = transferKind;
    const isSingleWalletSpecialKind =
      transferKind === "lend" ||
      transferKind === "repay" ||
      transferKind === "borrow" ||
      transferKind === "payback" ||
      transferKind === "hold_in" ||
      transferKind === "hold_out" ||
      transferKind === "exclude";

    if (!isManual && !isSingleWalletSpecialKind) {
      const windowMs = 5 * 60 * 1000;
      const timeRange = {
        $gte: new Date(occurredDate.getTime() - windowMs),
        $lte: new Date(occurredDate.getTime() + windowMs),
      };

      const explicitSide: "in" | "out" | undefined =
        transaction.transferSide === "in" || transaction.transferSide === "out"
          ? transaction.transferSide
          : undefined;
      const expectedSide: "in" | "out" | undefined =
        explicitSide ??
        (direction === "income"
          ? "in"
          : direction === "expense"
            ? "out"
            : inferTransferSideFromText(message) ?? undefined);

      // 2a. If an auto-synthesized counterpart leg ALREADY exists for this exact wallet/side/amount,
      // absorb this incoming real notification into it so the wallet is NEVER credited/debited twice!
      if (expectedSide) {
        const synthesizedMatch = await collection.findOne({
          userId: user.id,
          source,
          amount: Number(amount),
          direction: "transfer",
          transferSide: expectedSide,
          autoPairedCounterpart: true,
          occurredAt: timeRange,
        });
        if (synthesizedMatch) {
          const enrichSet: Record<string, unknown> = {
            autoPairedCounterpart: false,
            updatedAt: new Date(),
          };
          if (message) enrichSet.message = message;
          await collection.updateOne({ _id: synthesizedMatch._id }, { $set: enrichSet });
          return Response.json(
            { ok: true, duplicate: true, autoTransfer: true, absorbedCounterpart: true },
            { status: 200 },
          );
        }
      }

      // Determine if the other wallet is already known (from Android listener or from notification message)
      let knownOtherWallet =
        (expectedSide === "in" ? explicitCounterpartySource || toSource : toSource || explicitCounterpartySource) ||
        "";
      let knownSide = expectedSide;
      if (!knownOtherWallet || knownOtherWallet.toLowerCase() === source.toLowerCase()) {
        const inferred = inferCounterpartyWalletFromMessage(source, direction, message, expectedSide);
        if (inferred && inferred.counterpartySource.toLowerCase() !== source.toLowerCase()) {
          knownOtherWallet = inferred.counterpartySource;
          knownSide = inferred.side;
        }
      }

      // 2b. Check if an opposite-direction unpaired transaction already arrived from the other wallet
      const oppositeDir = knownSide === "in" ? "expense" : knownSide === "out" ? "income" : null;
      if (oppositeDir && knownSide) {
        const candidateQuery: Record<string, unknown> = {
          userId: user.id,
          amount: Number(amount),
          direction: oppositeDir,
          source: knownOtherWallet ? knownOtherWallet : { $ne: source },
          occurredAt: timeRange,
        };
        let candidate = await collection.findOne(candidateQuery);
        if (!candidate && knownOtherWallet) {
          // Fallback: any other wallet with exact same amount & opposite direction within +-5 min
          candidate = await collection.findOne({
            userId: user.id,
            amount: Number(amount),
            direction: oppositeDir,
            source: { $ne: source },
            occurredAt: timeRange,
          });
        }
        if (candidate && typeof candidate.sourceEventId === "string" && typeof candidate.source === "string") {
          transferSide = knownSide;
          const candidateSide: "in" | "out" = knownSide === "in" ? "out" : "in";
          direction = "transfer";
          resolvedTransferKind = "internal";
          matchedTransferId = candidate.sourceEventId;
          matchedCounterpartySource = candidate.source;
          await collection.updateOne(
            { _id: candidate._id },
            {
              $set: {
                direction: "transfer",
                transferKind: "internal",
                transferSide: candidateSide,
                transferPairId: sourceEventId,
                counterpartySource: source,
                updatedAt: new Date(),
              },
            },
          );
        }
      }

      // 2c. No opposite leg exists yet, BUT we clearly know BOTH wallets (e.g. MBBank -> MoMo top-up).
      // Auto-create BOTH out & in legs immediately so both wallet balances stay 100% accurate even when
      // the second app does not send a notification (and tag the synthesized leg so Step 2a absorbs it if it does!).
      if (!matchedTransferId && knownOtherWallet && knownOtherWallet.toLowerCase() !== source.toLowerCase() && knownSide) {
        await ensureAccountForSource(db, user.id, knownOtherWallet);
        const pairEventId = `${sourceEventId}_pair`.slice(0, 100);
        const counterSide: "in" | "out" = knownSide === "out" ? "in" : "out";
        const primaryMsg =
          message || (knownSide === "out" ? `Chuyển sang ${knownOtherWallet}` : `Nhận từ ${knownOtherWallet}`);
        const counterMsg =
          counterSide === "in" ? `Nhận từ ${source}` : `Chuyển sang ${source}`;
        const now = new Date();
        const [primaryRes] = await Promise.all([
          collection.updateOne(
            { userId: user.id, sourceEventId },
            {
              $setOnInsert: {
                sourceEventId,
                userId: user.id,
                source,
                counterpartySource: knownOtherWallet,
                amount: Number(amount),
                direction: "transfer",
                transferKind: "internal",
                transferSide: knownSide,
                transferPairId: pairEventId,
                category: "other",
                currency: "VND",
                occurredAt: occurredDate,
                message: primaryMsg,
                ...(note ? { note } : {}),
                createdAt: now,
              },
            },
            { upsert: true },
          ),
          collection.updateOne(
            { userId: user.id, sourceEventId: pairEventId },
            {
              $setOnInsert: {
                sourceEventId: pairEventId,
                userId: user.id,
                source: knownOtherWallet,
                counterpartySource: source,
                amount: Number(amount),
                direction: "transfer",
                transferKind: "internal",
                transferSide: counterSide,
                transferPairId: sourceEventId,
                autoPairedCounterpart: true,
                category: "other",
                currency: "VND",
                occurredAt: occurredDate,
                message: counterMsg,
                ...(note ? { note } : {}),
                createdAt: now,
              },
            },
            { upsert: true },
          ),
        ]);
        return Response.json(
          { ok: true, duplicate: primaryRes.upsertedCount === 0, paired: true, autoTransfer: true },
          { status: 200 },
        );
      }
    }

    if (direction === "transfer" && !transferSide) {
      if (
        resolvedTransferKind === "lend" ||
        resolvedTransferKind === "payback" ||
        resolvedTransferKind === "hold_out"
      ) {
        transferSide = "out";
      } else if (
        resolvedTransferKind === "repay" ||
        resolvedTransferKind === "borrow" ||
        resolvedTransferKind === "hold_in"
      ) {
        transferSide = "in";
      } else if (resolvedTransferKind === "hold_keep") {
        transferSide = undefined;
      } else {
        transferSide =
          transaction.transferSide === "in" || transaction.transferSide === "out"
            ? transaction.transferSide
            : inferTransferSideFromText(message) ?? "out";
      }
    }

    const finalMessage =
      message ||
      (resolvedTransferKind === "lend"
        ? "Ứng hộ / Cho vay"
        : resolvedTransferKind === "repay"
          ? "Hoàn tiền / Thu nợ"
          : resolvedTransferKind === "borrow"
            ? "Đi vay / Mượn tiền"
            : resolvedTransferKind === "payback"
              ? "Trả nợ đã vay"
              : resolvedTransferKind === "hold_in"
                ? "Nhận cầm hộ / Rút hộ"
                : resolvedTransferKind === "hold_out"
                  ? "Giao lại / Chuyển hộ"
                  : resolvedTransferKind === "hold_keep"
                    ? "Giữ lại phần dư (cầm hộ)"
                    : resolvedTransferKind === "exclude"
                      ? "Không tính Thu/Chi"
                      : "");

    const isTrackedCounterpartyKind =
      resolvedTransferKind === "lend" ||
      resolvedTransferKind === "repay" ||
      resolvedTransferKind === "borrow" ||
      resolvedTransferKind === "payback" ||
      resolvedTransferKind === "hold_in" ||
      resolvedTransferKind === "hold_out" ||
      resolvedTransferKind === "hold_keep";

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
          ...(matchedCounterpartySource ? { counterpartySource: matchedCounterpartySource } : {}),
          ...(transferSide ? { transferSide } : {}),
          ...(direction === "transfer" && resolvedTransferKind
            ? { transferKind: resolvedTransferKind }
            : {}),
          ...(direction === "transfer" && isTrackedCounterpartyKind && counterpartyName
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
