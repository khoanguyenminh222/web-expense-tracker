import { ensureAccountForSource, inferTransferSideFromText } from "@/lib/accounts";
import { getAuthenticatedUser } from "@/lib/auth";
import { ensureDefaultCategories } from "@/lib/categories";
import { getMonthWindow, isExpenseCategory, isValidSourceEventId } from "@/lib/finance";
import { sanitizeCounterpartyName } from "@/lib/lending";
import { database, transactionsCollection } from "@/lib/mongodb";
import { consumePersistentRateLimit, rateLimitExceededResponse } from "@/lib/rateLimitStore";
import { RATE_POLICIES } from "@/lib/security";
import { ObjectId } from "mongodb";
import type { NextRequest } from "next/server";

const VI_CHAR_MAP: Record<string, string> = {
  a: "[aàáảãạăằắẳẵặâầấẩẫậ]",
  e: "[eèéẻẽẹêềếểễệ]",
  i: "[iìíỉĩị]",
  o: "[oòóỏõọôồốổỗộơờớởỡợ]",
  u: "[uùúủũụưừứửữự]",
  y: "[yỳýỷỹỵ]",
  d: "[dđ]",
};

function normalizeVi(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

function buildVietnameseRegex(query: string): RegExp {
  const folded = normalizeVi(query);
  let pattern = "";
  for (const ch of folded) {
    if (VI_CHAR_MAP[ch]) {
      pattern += VI_CHAR_MAP[ch];
    } else {
      pattern += ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }
  }
  return new RegExp(pattern, "i");
}

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return Response.json({ error: "Unauthenticated." }, { status: 401 });
    const collection = await transactionsCollection();
    const monthParam = request.nextUrl.searchParams.get("month");
    const scopeParam = request.nextUrl.searchParams.get("scope");
    const qParam = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 60);

    const filter: Record<string, unknown> = { userId: user.id };
    if (scopeParam !== "all" && monthParam) {
      const { monthStart, nextMonthStart } = getMonthWindow(monthParam);
      filter.occurredAt = { $gte: monthStart, $lt: nextMonthStart };
    }
    if (qParam) {
      const rx = buildVietnameseRegex(qParam);
      const numVal = Number(qParam.replace(/[^0-9]/g, ""));
      const db = await database();
      const userCats = await db
        .collection("categories")
        .find({ userId: user.id }, { projection: { id: 1, label: 1 } })
        .toArray();
      const qFold = normalizeVi(qParam);
      const matchedCatIds = userCats
        .filter((c) => typeof c.label === "string" && normalizeVi(c.label).includes(qFold))
        .map((c) => String(c.id));

      const orClauses: Record<string, unknown>[] = [
        { source: rx },
        { message: rx },
        { note: rx },
        { counterpartyName: rx },
        { category: rx },
      ];
      if (matchedCatIds.length > 0) {
        orClauses.push({ category: { $in: matchedCatIds } });
      }
      if (Number.isFinite(numVal) && numVal > 0 && /^\d[\d.,\s]*$/.test(qParam)) {
        orClauses.push({ amount: numVal });
      }
      filter.$or = orClauses;
    }

    const rows = await collection
      .find(filter, { projection: { _id: 0, userId: 0 } })
      .sort({ occurredAt: -1 })
      .limit(500)
      .toArray();
    return Response.json({
      transactions: rows.map((row) => ({
        ...row,
        occurredAt: row.occurredAt instanceof Date ? row.occurredAt.toISOString() : row.occurredAt,
      })),
    });
  } catch (error) {
    console.error("Transaction list failed", error);
    return Response.json({ error: "Could not load transactions." }, { status: 500 });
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
      return Response.json({ error: "Invalid transaction." }, { status: 400 });
    }
    const body = payload as Record<string, unknown>;
    const source = typeof body.source === "string" ? body.source.trim().slice(0, 80) : "";
    const toSource = typeof body.toSource === "string" ? body.toSource.trim().slice(0, 80) : "";
    const amount = Number(body.amount);
    const direction =
      body.direction === "income" || body.direction === "expense" || body.direction === "transfer"
        ? body.direction
        : null;
    const transferKind =
      body.transferKind === "lend" ||
      body.transferKind === "repay" ||
      body.transferKind === "borrow" ||
      body.transferKind === "payback" ||
      body.transferKind === "hold_in" ||
      body.transferKind === "hold_out" ||
      body.transferKind === "hold_keep" ||
      body.transferKind === "exclude" ||
      body.transferKind === "internal"
        ? body.transferKind
        : undefined;
    const counterpartyName = sanitizeCounterpartyName(body.counterpartyName);
    const rawDate = body.occurredAt;
    const occurredDate =
      typeof rawDate === "number"
        ? new Date(rawDate)
        : typeof rawDate === "string" && rawDate.trim()
          ? new Date(rawDate)
          : new Date();
    const message = typeof body.message === "string" ? body.message.trim().slice(0, 500) : "";
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 200) : "";
    let category = isExpenseCategory(body.category) ? body.category : "other";

    if (
      !source ||
      !Number.isSafeInteger(amount) ||
      amount <= 0 ||
      amount > 1_000_000_000_000 ||
      !direction ||
      Number.isNaN(occurredDate.getTime())
    ) {
      return Response.json({ error: "Thông tin giao dịch chưa hợp lệ." }, { status: 400 });
    }
    if (direction === "transfer" && toSource && toSource.toLowerCase() === source.toLowerCase()) {
      return Response.json(
        { error: "Ví nguồn và ví đích không được trùng nhau." },
        { status: 400 },
      );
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
    await ensureDefaultCategories(db, user.id);
    if (typeof body.source === "string" && body.source.trim().length >= 2) {
      await ensureAccountForSource(db, user.id, body.source.trim());
    }
    if (direction === "transfer" && toSource.length >= 2) {
      await ensureAccountForSource(db, user.id, toSource);
    }
    if (!(await db.collection("categories").findOne({ userId: user.id, id: category }))) {
      category = "other";
    }

    const sourceEventId = isValidSourceEventId(body.sourceEventId)
      ? body.sourceEventId
      : `manual_${new ObjectId().toHexString()}`;

    const collection = db.collection("transactions");

    // If manual internal transfer has a destination wallet (toSource != source),
    // record BOTH legs (out from source, in to toSource) so both wallet balances update accurately!
    if (
      direction === "transfer" &&
      (!transferKind || transferKind === "internal") &&
      toSource &&
      toSource.toLowerCase() !== source.toLowerCase()
    ) {
      const pairEventId = `${sourceEventId}_in`.slice(0, 100);
      const outDoc = {
        sourceEventId,
        userId: user.id,
        source,
        counterpartySource: toSource,
        amount,
        direction: "transfer" as const,
        transferKind: "internal" as const,
        transferSide: "out" as const,
        transferPairId: pairEventId,
        category: "other",
        currency: "VND" as const,
        occurredAt: occurredDate,
        message: message || `Chuyển sang ${toSource}`,
        note: note || undefined,
        isManual: true,
        createdAt: new Date(),
      };
      const inDoc = {
        sourceEventId: pairEventId,
        userId: user.id,
        source: toSource,
        counterpartySource: source,
        amount,
        direction: "transfer" as const,
        transferKind: "internal" as const,
        transferSide: "in" as const,
        transferPairId: sourceEventId,
        category: "other",
        currency: "VND" as const,
        occurredAt: occurredDate,
        message: message || `Nhận từ ${source}`,
        note: note || undefined,
        isManual: true,
        createdAt: new Date(),
      };
      await collection.insertMany([outDoc, inDoc]);
      return Response.json(
        {
          ok: true,
          transaction: {
            ...outDoc,
            userId: undefined,
            occurredAt: outDoc.occurredAt.toISOString(),
          },
          paired: true,
        },
        { status: 201 },
      );
    }

    const singleTransferSide =
      direction === "transfer"
        ? transferKind === "hold_keep"
          ? undefined
          : transferKind === "lend" || transferKind === "payback" || transferKind === "hold_out"
            ? "out"
            : transferKind === "repay" || transferKind === "borrow" || transferKind === "hold_in"
              ? "in"
              : body.transferSide === "in" || body.transferSide === "out"
                ? body.transferSide
                : inferTransferSideFromText(message) ?? "out"
        : undefined;

    const isTrackedCounterpartyTransfer =
      transferKind === "lend" ||
      transferKind === "repay" ||
      transferKind === "borrow" ||
      transferKind === "payback" ||
      transferKind === "hold_in" ||
      transferKind === "hold_out" ||
      transferKind === "hold_keep";

    const doc = {
      sourceEventId,
      userId: user.id,
      source,
      amount,
      direction,
      ...(singleTransferSide ? { transferSide: singleTransferSide } : {}),
      ...(direction === "transfer" && transferKind ? { transferKind } : {}),
      ...(direction === "transfer" && isTrackedCounterpartyTransfer && counterpartyName
        ? { counterpartyName }
        : {}),
      category,
      currency: "VND" as const,
      occurredAt: occurredDate,
      message: message || undefined,
      note: note || undefined,
      isManual: true,
      createdAt: new Date(),
    };

    await collection.insertOne(doc);

    return Response.json(
      {
        ok: true,
        transaction: {
          ...doc,
          userId: undefined,
          occurredAt: doc.occurredAt.toISOString(),
        },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Manual transaction creation failed", error);
    return Response.json({ error: "Không lưu được giao dịch." }, { status: 500 });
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
      return Response.json({ error: "Invalid transaction." }, { status: 400 });
    }

    const body = payload as Record<string, unknown>;
    const sourceEventId = body.sourceEventId;
    if (!isValidSourceEventId(sourceEventId)) {
      return Response.json({ error: "Transaction ID is invalid." }, { status: 400 });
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
    await ensureDefaultCategories(db, user.id);
    if (typeof body.source === "string" && body.source.trim().length >= 2) {
      await ensureAccountForSource(db, user.id, body.source.trim());
    }

    const updates: Record<string, unknown> = { updatedAt: new Date() };

    if (body.category !== undefined) {
      if (!isExpenseCategory(body.category)) {
        return Response.json({ error: "Transaction category is invalid." }, { status: 400 });
      }
      if (!(await db.collection("categories").findOne({ userId: user.id, id: body.category }))) {
        return Response.json({ error: "Category not found." }, { status: 404 });
      }
      updates.category = body.category;
    }

    if (body.direction !== undefined) {
      if (body.direction !== "income" && body.direction !== "expense" && body.direction !== "transfer") {
        return Response.json({ error: "Direction is invalid." }, { status: 400 });
      }
      updates.direction = body.direction;
    }

    if (body.amount !== undefined) {
      const amount = Number(body.amount);
      if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 1_000_000_000_000) {
        return Response.json({ error: "Amount is invalid." }, { status: 400 });
      }
      updates.amount = amount;
    }

    if (body.source !== undefined) {
      const source = typeof body.source === "string" ? body.source.trim().slice(0, 80) : "";
      if (!source) return Response.json({ error: "Source is invalid." }, { status: 400 });
      updates.source = source;
    }

    if (body.message !== undefined) {
      updates.message = typeof body.message === "string" ? body.message.trim().slice(0, 500) : "";
    }

    if (body.note !== undefined) {
      updates.note = typeof body.note === "string" ? body.note.trim().slice(0, 200) : "";
    }

    const unsetFields: Record<string, ""> = {};
    if (body.counterpartyName !== undefined) {
      const cleanCp = sanitizeCounterpartyName(body.counterpartyName);
      if (cleanCp) {
        updates.counterpartyName = cleanCp;
      } else {
        unsetFields.counterpartyName = "";
      }
    }

    if (body.occurredAt !== undefined) {
      const d = new Date(body.occurredAt as string | number);
      if (Number.isNaN(d.getTime())) {
        return Response.json({ error: "Date is invalid." }, { status: 400 });
      }
      updates.occurredAt = d;
    }

    const collection = db.collection("transactions");
    const existing = await collection.findOne({ userId: user.id, sourceEventId });
    if (!existing) {
      return Response.json({ error: "Transaction not found." }, { status: 404 });
    }

    const pairId =
      typeof existing.transferPairId === "string" && existing.transferPairId
        ? existing.transferPairId
        : "";
    const pairDoc = pairId
      ? await collection.findOne({ userId: user.id, sourceEventId: pairId })
      : null;

    const toSource = typeof body.toSource === "string" ? body.toSource.trim().slice(0, 80) : "";
    const effectiveDirection = (updates.direction ?? existing.direction) as string;
    const effectiveTransferKind =
      typeof body.transferKind === "string" &&
      (body.transferKind === "internal" ||
        body.transferKind === "lend" ||
        body.transferKind === "repay" ||
        body.transferKind === "borrow" ||
        body.transferKind === "payback" ||
        body.transferKind === "hold_in" ||
        body.transferKind === "hold_out" ||
        body.transferKind === "hold_keep" ||
        body.transferKind === "exclude")
        ? body.transferKind
        : typeof existing.transferKind === "string"
          ? existing.transferKind
          : "internal";

    const isInternalTwoWalletEdit =
      effectiveDirection === "transfer" &&
      effectiveTransferKind === "internal" &&
      Boolean(toSource);

    if (isInternalTwoWalletEdit) {
      const fromSource =
        typeof updates.source === "string" && updates.source
          ? updates.source
          : typeof existing.source === "string"
            ? existing.source
            : "";
      if (!fromSource) {
        return Response.json({ error: "Chọn ví gửi hợp lệ." }, { status: 400 });
      }
      if (fromSource.toLowerCase() === toSource.toLowerCase()) {
        return Response.json(
          { error: "Ví nguồn và ví đích không được trùng nhau." },
          { status: 400 },
        );
      }

      await Promise.all([
        ensureAccountForSource(db, user.id, fromSource),
        ensureAccountForSource(db, user.id, toSource),
      ]);

      const isAutoTransferMsg = (m: unknown): boolean => {
        if (typeof m !== "string" || !m.trim()) return true;
        return /^(?:chuyển sang|nhận từ)\s+/i.test(m.trim());
      };

      const nextAmount =
        typeof updates.amount === "number" ? updates.amount : Number(existing.amount);
      const nextOccurredAt =
        updates.occurredAt instanceof Date
          ? updates.occurredAt
          : existing.occurredAt instanceof Date
            ? existing.occurredAt
            : new Date(existing.occurredAt as string);
      const hasNoteUpdate = updates.note !== undefined;
      const nextNote = hasNoteUpdate ? updates.note : existing.note;
      const hasMsgUpdate = updates.message !== undefined;
      const incomingMsg = hasMsgUpdate ? String(updates.message) : "";
      const outMsg = hasMsgUpdate
        ? isAutoTransferMsg(incomingMsg)
          ? `Chuyển sang ${toSource}`
          : incomingMsg
        : isAutoTransferMsg(existing.message)
          ? `Chuyển sang ${toSource}`
          : String(existing.message);
      const inMsg = hasMsgUpdate
        ? isAutoTransferMsg(incomingMsg)
          ? `Nhận từ ${fromSource}`
          : incomingMsg
        : isAutoTransferMsg(pairDoc?.message ?? existing.message)
          ? `Nhận từ ${fromSource}`
          : String(pairDoc?.message ?? existing.message);

      if (pairDoc) {
        const outDoc =
          existing.transferSide === "in" && pairDoc.transferSide !== "in" ? pairDoc : existing;
        const inDoc = outDoc._id.equals(existing._id) ? pairDoc : existing;
        const now = new Date();
        const outSet: Record<string, unknown> = {
          direction: "transfer",
          transferKind: "internal",
          transferSide: "out",
          category: "other",
          source: fromSource,
          counterpartySource: toSource,
          amount: nextAmount,
          occurredAt: nextOccurredAt,
          message: outMsg,
          updatedAt: now,
        };
        const inSet: Record<string, unknown> = {
          direction: "transfer",
          transferKind: "internal",
          transferSide: "in",
          category: "other",
          source: toSource,
          counterpartySource: fromSource,
          amount: nextAmount,
          occurredAt: nextOccurredAt,
          message: inMsg,
          updatedAt: now,
        };
        if (hasNoteUpdate) {
          outSet.note = nextNote;
          inSet.note = nextNote;
        }
        await Promise.all([
          collection.updateOne(
            { _id: outDoc._id },
            { $set: outSet, $unset: { counterpartyName: "" } },
          ),
          collection.updateOne(
            { _id: inDoc._id },
            { $set: inSet, $unset: { counterpartyName: "" } },
          ),
        ]);
        return Response.json({ ok: true, paired: true });
      }

      // Existing transaction was unpaired (single-leg or converted from expense/income/debt):
      // convert existing to the "out" leg and create the paired "in" leg on toSource.
      const newPairEventId = `pair_${new ObjectId().toHexString()}`;
      const now = new Date();
      const outSet: Record<string, unknown> = {
        direction: "transfer",
        transferKind: "internal",
        transferSide: "out",
        transferPairId: newPairEventId,
        category: "other",
        source: fromSource,
        counterpartySource: toSource,
        amount: nextAmount,
        occurredAt: nextOccurredAt,
        message: outMsg,
        updatedAt: now,
      };
      if (hasNoteUpdate) outSet.note = nextNote;
      const inDoc = {
        sourceEventId: newPairEventId,
        userId: user.id,
        source: toSource,
        counterpartySource: fromSource,
        amount: nextAmount,
        direction: "transfer" as const,
        transferKind: "internal" as const,
        transferSide: "in" as const,
        transferPairId: String(existing.sourceEventId),
        category: "other",
        currency: "VND" as const,
        occurredAt: nextOccurredAt,
        message: inMsg,
        ...(typeof nextNote === "string" && nextNote ? { note: nextNote } : {}),
        isManual: true,
        createdAt: now,
      };
      await Promise.all([
        collection.updateOne(
          { _id: existing._id },
          { $set: outSet, $unset: { counterpartyName: "" } },
        ),
        collection.insertOne(inDoc),
      ]);
      return Response.json({ ok: true, paired: true });
    }

    if (
      pairDoc &&
      typeof updates.source === "string" &&
      typeof pairDoc.source === "string" &&
      updates.source.toLowerCase() === pairDoc.source.toLowerCase()
    ) {
      return Response.json(
        { error: "Ví nguồn và ví đích không được trùng nhau." },
        { status: 400 },
      );
    }

    const leavingTransfer =
      existing.direction === "transfer" &&
      updates.direction !== undefined &&
      updates.direction !== "transfer";

    const switchingToSingleWalletTransfer =
      effectiveDirection === "transfer" &&
      (effectiveTransferKind === "lend" ||
        effectiveTransferKind === "repay" ||
        effectiveTransferKind === "borrow" ||
        effectiveTransferKind === "payback" ||
        effectiveTransferKind === "hold_in" ||
        effectiveTransferKind === "hold_out" ||
        effectiveTransferKind === "exclude");

    // Preserve wallet direction when converting expense/income -> transfer via PATCH
    if (updates.direction === "transfer" && existing.direction !== "transfer") {
      updates.transferSide =
        body.transferSide === "in" || body.transferSide === "out"
          ? body.transferSide
          : existing.direction === "income"
            ? "in"
            : "out";
    } else if (
      (existing.direction === "transfer" || updates.direction === "transfer") &&
      (body.transferSide === "in" || body.transferSide === "out")
    ) {
      updates.transferSide = body.transferSide;
    }

    if (body.transferKind !== undefined) {
      if (
        body.transferKind === "internal" ||
        body.transferKind === "lend" ||
        body.transferKind === "repay" ||
        body.transferKind === "borrow" ||
        body.transferKind === "payback" ||
        body.transferKind === "hold_in" ||
        body.transferKind === "hold_out" ||
        body.transferKind === "hold_keep" ||
        body.transferKind === "exclude"
      ) {
        updates.transferKind = body.transferKind;
        if (body.transferKind === "hold_keep") {
          delete updates.transferSide;
          unsetFields.transferSide = "";
        } else if (
          body.transferKind === "lend" ||
          body.transferKind === "payback" ||
          body.transferKind === "hold_out"
        ) {
          updates.transferSide = "out";
        } else if (
          body.transferKind === "repay" ||
          body.transferKind === "borrow" ||
          body.transferKind === "hold_in"
        ) {
          updates.transferSide = "in";
        } else if (body.transferKind === "internal" || body.transferKind === "exclude") {
          delete updates.counterpartyName;
          unsetFields.counterpartyName = "";
        }
      }
    }

    if (leavingTransfer) {
      delete updates.counterpartyName;
      unsetFields.counterpartyName = "";
      unsetFields.transferKind = "";
    }

    if (switchingToSingleWalletTransfer && pairDoc) {
      unsetFields.transferPairId = "";
      unsetFields.counterpartySource = "";
      await Promise.all([
        collection.updateOne(
          { _id: existing._id },
          { $set: updates, $unset: unsetFields },
        ),
        collection.deleteOne({ _id: pairDoc._id }),
      ]);
      return Response.json({ ok: true, unpaired: true });
    }

    if (leavingTransfer && pairDoc) {
      // Preserve pairDoc's transferSide (in/out) so wallet balance math stays accurate!
      const preservedPairSide =
        pairDoc.transferSide === "in" || pairDoc.transferSide === "out"
          ? pairDoc.transferSide
          : existing.transferSide === "out"
            ? "in"
            : "out";
      await Promise.all([
        collection.updateOne(
          { _id: existing._id },
          {
            $set: updates,
            $unset: {
              transferPairId: "",
              transferSide: "",
              counterpartySource: "",
              transferKind: "",
              counterpartyName: "",
            },
          },
        ),
        collection.updateOne(
          { _id: pairDoc._id },
          {
            $set: { updatedAt: new Date(), transferSide: preservedPairSide },
            $unset: { transferPairId: "", counterpartySource: "" },
          },
        ),
      ]);
      return Response.json({ ok: true, unpaired: true });
    }

    const updateOp: Record<string, unknown> = { $set: updates };
    if (Object.keys(unsetFields).length > 0) {
      updateOp.$unset = unsetFields;
    }
    await collection.updateOne({ _id: existing._id }, updateOp);

    // Keep paired 2-wallet transfer leg synchronized for amount, occurredAt, note, and counterpartySource
    if (pairDoc && (existing.direction === "transfer" || updates.direction === "transfer")) {
      const pairUpdates: Record<string, unknown> = { updatedAt: new Date() };
      if (updates.amount !== undefined) pairUpdates.amount = updates.amount;
      if (updates.occurredAt !== undefined) pairUpdates.occurredAt = updates.occurredAt;
      if (updates.note !== undefined) pairUpdates.note = updates.note;
      if (typeof updates.source === "string") pairUpdates.counterpartySource = updates.source;
      if (Object.keys(pairUpdates).length > 1) {
        await collection.updateOne({ _id: pairDoc._id }, { $set: pairUpdates });
      }
    }

    return Response.json({ ok: true });
  } catch (error) {
    console.error("Transaction update failed", error);
    return Response.json({ error: "Could not update transaction." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return Response.json({ error: "Unauthenticated." }, { status: 401 });

    let sourceEventId = request.nextUrl.searchParams.get("sourceEventId") ?? "";
    if (!sourceEventId) {
      try {
        const body = (await request.json()) as Record<string, unknown>;
        if (typeof body?.sourceEventId === "string") sourceEventId = body.sourceEventId;
      } catch {
        // Ignore empty body
      }
    }

    if (!isValidSourceEventId(sourceEventId)) {
      return Response.json({ error: "Transaction ID is invalid." }, { status: 400 });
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
    const col = db.collection("transactions");
    const target = await col.findOne({ userId: user.id, sourceEventId });
    if (!target) {
      return Response.json({ error: "Transaction not found." }, { status: 404 });
    }
    await col.deleteOne({ _id: target._id });
    if (typeof target.transferPairId === "string" && target.transferPairId) {
      await col.deleteOne({ userId: user.id, sourceEventId: target.transferPairId });
    }
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Transaction delete failed", error);
    return Response.json({ error: "Could not delete transaction." }, { status: 500 });
  }
}
