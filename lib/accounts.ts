import "server-only";

import { ObjectId, type Db } from "mongodb";
import { inferAccountMeta, PRESET_ACCOUNTS, type AccountType } from "@/lib/sources";

export type UserAccountDoc = {
  _id: ObjectId;
  userId: ObjectId;
  id: string;
  name: string;
  nameKey: string;
  type: AccountType;
  color: string;
  initialBalance?: number;
  isDefault?: boolean;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export function toNameKey(name: string): string {
  return name.trim().toLocaleLowerCase("vi-VN");
}

function normalizeViText(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

export function inferTransferSideFromText(message?: string): "in" | "out" | null {
  if (!message) return null;
  const raw = message.trim();
  const norm = normalizeViText(raw);

  // 1. Explicit +/- sign before currency amount (e.g. "VCB -1,000,000 VND" or "MoMo +1.000.000d")
  const hasExplicitPlus = /(?:^|[\s:(\[])\+\s*\d{1,3}(?:[.,]\d{3})+/.test(raw);
  const hasExplicitMinus = /(?:^|[\s:(\[])-\s*\d{1,3}(?:[.,]\d{3})+/.test(raw);
  if (hasExplicitPlus && !hasExplicitMinus) return "in";
  if (hasExplicitMinus && !hasExplicitPlus) return "out";

  // 2. Clear Vietnamese directional phrases
  const inCues = [
    "nap tien vao vi",
    "nhan tu ",
    "nhan tien",
    "nhan duoc",
    "duoc cong",
    "ghi co",
    "tien vao",
    "vao vi",
    "chuyen den",
  ];
  const outCues = [
    "chuyen sang ",
    "chuyen den vi",
    "chuyen tien",
    "chuyen khoan",
    "nap vi ",
    "da tru",
    "ghi no",
    "rut tien",
    "tien ra",
    "thanh toan",
  ];
  const isIn = inCues.some((c) => norm.includes(c));
  const isOut = outCues.some((c) => norm.includes(c));
  if (isIn && !isOut) return "in";
  if (isOut && !isIn) return "out";

  return null;
}

const PHONE_OR_GAME_TOPUP_CUES = [
  "nap dien thoai",
  "nap tien dien thoai",
  "nap tien vao dien thoai",
  "nap the",
  "nap data",
  "nap game",
  "cuoc dien thoai",
];

const MERCHANT_SPEND_CUES = [
  "mua hang",
  "don hang",
  "hoa don",
  "highlands",
  "phuc long",
  "starbucks",
  "grab",
  "be ",
  "circle k",
  "winmart",
  "bach hoa",
  "coffee",
  "cafe",
  "tra sua",
  "tiem ",
  "nha hang",
  "sieu thi",
];

function containsToken(haystack: string, keyword: string): boolean {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, "i").test(haystack);
}

/**
 * Detects when an auto-captured Bank <-> E-wallet notification (e.g. "MBBank -500.000 Nap tien vi MoMo"
 * or "MoMo +500.000 Nap tien tu Vietcombank") is an internal transfer and identifies the other wallet,
 * so the server can create both legs automatically even if only one app emitted a push notification.
 */
export function inferCounterpartyWalletFromMessage(
  source: string,
  direction: "income" | "expense" | "transfer",
  message?: string,
  explicitSide?: "in" | "out",
): { counterpartySource: string; side: "in" | "out" } | null {
  if (!message || !source) return null;
  const norm = normalizeViText(message);
  if (!norm) return null;
  if (PHONE_OR_GAME_TOPUP_CUES.some((c) => norm.includes(c))) return null;

  const srcMeta = inferAccountMeta(source);
  const srcKey = toNameKey(source);

  const hasExplicitWalletTopup =
    norm.includes("nap tien") ||
    norm.includes("nap vi") ||
    norm.includes("da nap") ||
    norm.includes("vao vi") ||
    norm.includes("chuyen vao vi") ||
    norm.includes("chuyen sang vi") ||
    norm.includes("lien ket vi") ||
    norm.includes("nap tu ");
  const hasWithdrawCue =
    norm.includes("rut tien") ||
    norm.includes("rut ve") ||
    norm.includes("chuyen ve tk") ||
    norm.includes("chuyen ve tai khoan") ||
    norm.includes("chuyen ve ngan hang");
  const hasDirectWalletPhrase =
    norm.includes("vi momo") ||
    norm.includes("vi zalopay") ||
    norm.includes("vi shopeepay") ||
    norm.includes("vi vnpay") ||
    norm.includes("vi viettel") ||
    norm.includes("vi vnpt") ||
    norm.includes("vi dien tu") ||
    norm.includes("m_service") ||
    norm.includes("mservice");

  const hasMerchantCue = MERCHANT_SPEND_CUES.some((c) => norm.includes(c));
  if (!hasExplicitWalletTopup && !hasWithdrawCue) {
    if (!hasDirectWalletPhrase || hasMerchantCue) return null;
  }

  // Determine which preset types can be the counterparty:
  // - Bank notification -> look for an E-wallet (e.g. MoMo, ZaloPay, ShopeePay, VNPay)
  // - E-wallet notification -> look for a Bank (or another E-wallet)
  const allowedTypes: AccountType[] =
    srcMeta.type === "wallet" ? ["bank", "wallet"] : ["wallet"];

  let matchedName: string | null = null;
  for (const preset of PRESET_ACCOUNTS) {
    if (!allowedTypes.includes(preset.type)) continue;
    if (toNameKey(preset.name) === srcKey) continue;
    const presetNorm = normalizeViText(preset.name);
    const terms = [presetNorm, ...preset.aliases.filter((a) => a.length >= 3)];
    if (terms.some((term) => containsToken(norm, term))) {
      matchedName = preset.name;
      break;
    }
  }
  if (!matchedName) return null;

  const side: "in" | "out" =
    explicitSide ??
    (direction === "income"
      ? "in"
      : direction === "expense"
        ? "out"
        : inferTransferSideFromText(message) ??
          (srcMeta.type === "wallet" && hasExplicitWalletTopup && !hasWithdrawCue ? "in" : "out"));

  return { counterpartySource: matchedName, side };
}

/**
 * Repairs legacy `direction: "transfer"` rows that were saved without `transferSide`
 * (e.g. before `transferSide` was added) so wallet `currentBalance` calculations stay exact.
 */
export async function backfillMissingTransferSides(db: Db, userId: ObjectId) {
  const collection = db.collection("transactions");
  const missing = await collection
    .find({
      userId,
      direction: "transfer",
      transferSide: { $nin: ["in", "out"] },
    })
    .limit(200)
    .toArray();

  if (missing.length === 0) return;

  const updates: {
    _id: ObjectId;
    side: "in" | "out";
    pairId?: string;
    counterpartySource?: string;
  }[] = [];

  const resolvedSideById = new Map<string, "in" | "out">();

  // Pass 1: infer directly from message or from existing linked pair
  for (const doc of missing) {
    let side = inferTransferSideFromText(typeof doc.message === "string" ? doc.message : undefined);
    if (!side && typeof doc.transferPairId === "string" && doc.transferPairId) {
      const pair = await collection.findOne(
        { userId, sourceEventId: doc.transferPairId },
        { projection: { transferSide: 1, message: 1 } },
      );
      if (pair?.transferSide === "in") side = "out";
      else if (pair?.transferSide === "out") side = "in";
      else {
        const pairInferred = inferTransferSideFromText(
          typeof pair?.message === "string" ? pair.message : undefined,
        );
        if (pairInferred === "in") side = "out";
        else if (pairInferred === "out") side = "in";
      }
    }
    if (side) {
      resolvedSideById.set(String(doc.sourceEventId ?? doc._id), side);
      updates.push({ _id: doc._id, side });
    }
  }

  // Pass 2: link unlinked opposite-side transfers with same amount within +-3 minutes
  for (const u of updates) {
    const doc = missing.find((m) => m._id.equals(u._id));
    if (!doc || (typeof doc.transferPairId === "string" && doc.transferPairId)) continue;
    const docTime = doc.occurredAt instanceof Date ? doc.occurredAt.getTime() : new Date(doc.occurredAt).getTime();
    const mate = missing.find((other) => {
      if (other._id.equals(doc._id)) return false;
      if (Number(other.amount) !== Number(doc.amount)) return false;
      if (String(other.source ?? "").toLowerCase() === String(doc.source ?? "").toLowerCase()) return false;
      const otherSide = resolvedSideById.get(String(other.sourceEventId ?? other._id));
      if (!otherSide || otherSide === u.side) return false;
      const otherTime =
        other.occurredAt instanceof Date ? other.occurredAt.getTime() : new Date(other.occurredAt).getTime();
      return Math.abs(otherTime - docTime) <= 3 * 60 * 1000;
    });
    if (mate && typeof mate.sourceEventId === "string") {
      u.pairId = mate.sourceEventId;
      if (typeof mate.source === "string") u.counterpartySource = mate.source;
    }
  }

  if (updates.length > 0) {
    await collection.bulkWrite(
      updates.map((u) => ({
        updateOne: {
          filter: { _id: u._id },
          update: {
            $set: {
              transferSide: u.side,
              ...(u.pairId ? { transferPairId: u.pairId } : {}),
              ...(u.counterpartySource ? { counterpartySource: u.counterpartySource } : {}),
            },
          },
        },
      })),
      { ordered: false },
    );
  }
}

export async function ensureDefaultAccounts(db: Db, userId: ObjectId) {
  await backfillMissingTransferSides(db, userId);
  const collection = db.collection<UserAccountDoc>("accounts");
  await Promise.all([
    collection.createIndex({ userId: 1, nameKey: 1 }, { unique: true, name: "user_account_name_unique" }),
    collection.createIndex({ userId: 1, id: 1 }, { unique: true, name: "user_account_id_unique" }),
  ]);

  const now = new Date();

  // Always ensure "Tiền mặt" exists as the default cash wallet
  await collection.updateOne(
    { userId, nameKey: toNameKey("Tiền mặt") },
    {
      $setOnInsert: {
        _id: new ObjectId(),
        userId,
        id: "acc_cash",
        name: "Tiền mặt",
        nameKey: toNameKey("Tiền mặt"),
        type: "cash",
        color: "#258750",
        initialBalance: 0,
        isDefault: true,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
    },
    { upsert: true },
  );

  // Auto-discover any bank/wallet sources already present in user's transactions (e.g., from Android notifications)
  const existingAccounts = await collection
    .find({ userId }, { projection: { nameKey: 1 } })
    .toArray();
  const knownKeys = new Set(existingAccounts.map((a) => a.nameKey));

  const txSources = (await db
    .collection("transactions")
    .distinct("source", { userId })) as unknown[];

  const missingSources = txSources
    .filter((s): s is string => typeof s === "string" && s.trim().length >= 2)
    .map((s) => s.trim().slice(0, 60))
    .filter((name) => {
      const key = toNameKey(name);
      if (knownKeys.has(key)) return false;
      knownKeys.add(key);
      return true;
    });

  if (missingSources.length > 0) {
    await collection.bulkWrite(
      missingSources.map((name) => {
        const meta = inferAccountMeta(name);
        return {
          updateOne: {
            filter: { userId, nameKey: toNameKey(name) },
            update: {
              $setOnInsert: {
                _id: new ObjectId(),
                userId,
                id: `acc_${new ObjectId().toHexString()}`,
                name,
                nameKey: toNameKey(name),
                type: meta.type,
                color: meta.color,
                isDefault: false,
                active: true,
                createdAt: now,
                updatedAt: now,
              },
            },
            upsert: true,
          },
        };
      }),
      { ordered: false },
    );
  }
}

export async function ensureAccountForSource(db: Db, userId: ObjectId, sourceName: string) {
  const clean = sourceName.trim().slice(0, 60);
  if (clean.length < 2) return;
  const key = toNameKey(clean);
  const collection = db.collection<UserAccountDoc>("accounts");
  const meta = inferAccountMeta(clean);
  const now = new Date();
  await collection.updateOne(
    { userId, nameKey: key },
    {
      $setOnInsert: {
        _id: new ObjectId(),
        userId,
        id: clean === "Tiền mặt" ? "acc_cash" : `acc_${new ObjectId().toHexString()}`,
        name: clean,
        nameKey: key,
        type: meta.type,
        color: meta.color,
        isDefault: clean === "Tiền mặt",
        active: true,
        createdAt: now,
        updatedAt: now,
      },
    },
    { upsert: true },
  );
}
