import type { Db, ObjectId } from "mongodb";

export type LendingStatus = "open" | "settled" | "overpaid";

export interface LendingTransactionItem {
  sourceEventId: string;
  source: string;
  amount: number;
  transferKind: "lend" | "repay";
  counterpartyName?: string;
  occurredAt: string;
  message?: string;
  note?: string;
  isManual: boolean;
}

export interface LendingPersonSummary {
  key: string;
  name: string;
  isUnnamed: boolean;
  lent: number;
  repaid: number;
  remaining: number;
  status: LendingStatus;
  count: number;
  lastActivityAt: string;
  hasMoreTransactions: boolean;
  transactions: LendingTransactionItem[];
}

export interface CounterpartyHint {
  name: string;
  lent: number;
  repaid: number;
  remaining: number;
  status: LendingStatus;
  lastActivityAt: string;
}

export interface LendingOverviewStats {
  totalLent: number;
  totalRepaid: number;
  outstanding: number;
  netBalance: number;
  openCount: number;
  settledCount: number;
  overpaidCount: number;
  totalPeople: number;
  totalTransactions: number;
}

export interface LendingReport {
  summary: LendingOverviewStats;
  people: LendingPersonSummary[];
  counterpartyHints: CounterpartyHint[];
  counterpartySuggestions: string[];
}

export const UNNAMED_COUNTERPARTY_KEY = "__unnamed__";
export const UNNAMED_COUNTERPARTY_LABEL = "Chưa gắn tên";
export const DEFAULT_RECENT_TX_PER_PERSON = 10;

export function sanitizeCounterpartyName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\s+/g, " ").trim().slice(0, 80);
}

export function normalizeCounterpartyKey(name?: string): string {
  const clean = sanitizeCounterpartyName(name);
  if (!clean) return UNNAMED_COUNTERPARTY_KEY;
  return clean.toLocaleLowerCase("vi-VN");
}

interface RawAggTx {
  sourceEventId?: unknown;
  source?: unknown;
  amount?: unknown;
  transferKind?: unknown;
  counterpartyName?: unknown;
  occurredAt?: unknown;
  message?: unknown;
  note?: unknown;
  isManual?: unknown;
}

interface AggGroupRow {
  _id: string;
  sampleName?: string;
  lent: number;
  repaid: number;
  count: number;
  lastActivityAt?: Date | string;
  recentTransactions?: RawAggTx[];
}

function toLendingTxItem(row: RawAggTx): LendingTransactionItem {
  const kind = row.transferKind === "repay" ? "repay" : "lend";
  const cleanName = sanitizeCounterpartyName(row.counterpartyName);
  const occurredIso =
    row.occurredAt instanceof Date
      ? row.occurredAt.toISOString()
      : typeof row.occurredAt === "string"
        ? row.occurredAt
        : new Date().toISOString();
  return {
    sourceEventId: String(row.sourceEventId ?? ""),
    source: String(row.source ?? "Khác"),
    amount: Number(row.amount ?? 0),
    transferKind: kind,
    counterpartyName: cleanName || undefined,
    occurredAt: occurredIso,
    message: typeof row.message === "string" ? row.message : undefined,
    note: typeof row.note === "string" ? row.note : undefined,
    isManual: Boolean(row.isManual),
  };
}

export async function buildLendingReport(
  db: Db,
  userId: ObjectId,
  options?: {
    includeTransactions?: boolean;
    recentPerPerson?: number;
  },
): Promise<LendingReport> {
  const includeTransactions = options?.includeTransactions !== false;
  const recentPerPerson = Math.max(1, Math.min(options?.recentPerPerson ?? DEFAULT_RECENT_TX_PER_PERSON, 50));

  const pipeline: Record<string, unknown>[] = [
    {
      $match: {
        userId,
        direction: "transfer",
        transferKind: { $in: ["lend", "repay"] },
        amount: { $gt: 0 },
      },
    },
    { $sort: { occurredAt: -1 } },
    {
      $addFields: {
        _cpClean: { $trim: { input: { $ifNull: ["$counterpartyName", ""] } } },
      },
    },
    {
      $addFields: {
        _cpRawKey: {
          $cond: [
            { $eq: ["$_cpClean", ""] },
            UNNAMED_COUNTERPARTY_KEY,
            { $toLower: "$_cpClean" },
          ],
        },
      },
    },
    {
      $group: {
        _id: "$_cpRawKey",
        sampleName: { $first: "$_cpClean" },
        lent: {
          $sum: { $cond: [{ $eq: ["$transferKind", "lend"] }, "$amount", 0] },
        },
        repaid: {
          $sum: { $cond: [{ $eq: ["$transferKind", "repay"] }, "$amount", 0] },
        },
        count: { $sum: 1 },
        lastActivityAt: { $max: "$occurredAt" },
        ...(includeTransactions
          ? {
              allTx: {
                $push: {
                  sourceEventId: "$sourceEventId",
                  source: "$source",
                  amount: "$amount",
                  transferKind: "$transferKind",
                  counterpartyName: "$counterpartyName",
                  occurredAt: "$occurredAt",
                  message: "$message",
                  note: "$note",
                  isManual: "$isManual",
                },
              },
            }
          : {}),
      },
    },
    {
      $project: {
        _id: 1,
        sampleName: 1,
        lent: 1,
        repaid: 1,
        count: 1,
        lastActivityAt: 1,
        ...(includeTransactions
          ? { recentTransactions: { $slice: ["$allTx", recentPerPerson] } }
          : {}),
      },
    },
  ];

  const aggRows = await db.collection("transactions").aggregate<AggGroupRow>(pipeline).toArray();

  // Merge any Vietnamese uppercase/whitespace variants cleanly in JS (small number of distinct people)
  const merged = new Map<
    string,
    {
      key: string;
      name: string;
      isUnnamed: boolean;
      lent: number;
      repaid: number;
      count: number;
      lastActivityMs: number;
      transactions: LendingTransactionItem[];
    }
  >();

  let totalLent = 0;
  let totalRepaid = 0;
  let totalTransactions = 0;

  for (const row of aggRows) {
    const cleanName = sanitizeCounterpartyName(row.sampleName);
    const key = normalizeCounterpartyKey(cleanName);
    const isUnnamed = key === UNNAMED_COUNTERPARTY_KEY;
    const lent = Number(row.lent ?? 0);
    const repaid = Number(row.repaid ?? 0);
    const count = Number(row.count ?? 0);
    const lastMs =
      row.lastActivityAt instanceof Date
        ? row.lastActivityAt.getTime()
        : typeof row.lastActivityAt === "string"
          ? new Date(row.lastActivityAt).getTime() || 0
          : 0;
    const txs = includeTransactions
      ? (row.recentTransactions ?? []).map(toLendingTxItem)
      : [];

    totalLent += lent;
    totalRepaid += repaid;
    totalTransactions += count;

    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, {
        key,
        name: isUnnamed ? UNNAMED_COUNTERPARTY_LABEL : cleanName,
        isUnnamed,
        lent,
        repaid,
        count,
        lastActivityMs: lastMs,
        transactions: txs,
      });
    } else {
      existing.lent += lent;
      existing.repaid += repaid;
      existing.count += count;
      if (lastMs > existing.lastActivityMs) {
        existing.lastActivityMs = lastMs;
        if (!isUnnamed && cleanName) existing.name = cleanName;
      }
      if (includeTransactions && txs.length > 0) {
        existing.transactions = [...existing.transactions, ...txs]
          .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
          .slice(0, recentPerPerson);
      }
    }
  }

  let outstanding = 0;
  let openCount = 0;
  let settledCount = 0;
  let overpaidCount = 0;

  const people: LendingPersonSummary[] = Array.from(merged.values()).map((g) => {
    const remaining = g.lent - g.repaid;
    const status: LendingStatus =
      remaining > 0 ? "open" : remaining < 0 ? "overpaid" : "settled";
    if (status === "open") {
      openCount += 1;
      outstanding += remaining;
    } else if (status === "settled") {
      settledCount += 1;
    } else {
      overpaidCount += 1;
    }
    return {
      key: g.key,
      name: g.name,
      isUnnamed: g.isUnnamed,
      lent: g.lent,
      repaid: g.repaid,
      remaining,
      status,
      count: g.count,
      lastActivityAt: new Date(g.lastActivityMs || Date.now()).toISOString(),
      hasMoreTransactions: includeTransactions ? g.count > g.transactions.length : g.count > 0,
      transactions: g.transactions,
    };
  });

  const statusOrder: Record<LendingStatus, number> = { open: 0, overpaid: 1, settled: 2 };
  people.sort((a, b) => {
    const orderDiff = statusOrder[a.status] - statusOrder[b.status];
    if (orderDiff !== 0) return orderDiff;
    if (a.status === "open" && b.remaining !== a.remaining) {
      return b.remaining - a.remaining;
    }
    return new Date(b.lastActivityAt).getTime() - new Date(a.lastActivityAt).getTime();
  });

  const counterpartyHints: CounterpartyHint[] = people
    .filter((p) => !p.isUnnamed)
    .map((p) => ({
      name: p.name,
      lent: p.lent,
      repaid: p.repaid,
      remaining: p.remaining,
      status: p.status,
      lastActivityAt: p.lastActivityAt,
    }));

  return {
    summary: {
      totalLent,
      totalRepaid,
      outstanding,
      netBalance: totalLent - totalRepaid,
      openCount,
      settledCount,
      overpaidCount,
      totalPeople: people.length,
      totalTransactions,
    },
    people,
    counterpartyHints,
    counterpartySuggestions: counterpartyHints.map((h) => h.name),
  };
}

export async function fetchPersonLendingTransactions(
  db: Db,
  userId: ObjectId,
  personKey: string,
  limit = 200,
): Promise<LendingTransactionItem[]> {
  const safeLimit = Math.max(1, Math.min(limit, 500));
  const targetKey = personKey === UNNAMED_COUNTERPARTY_KEY
    ? UNNAMED_COUNTERPARTY_KEY
    : normalizeCounterpartyKey(personKey);

  const query: Record<string, unknown> = {
    userId,
    direction: "transfer",
    transferKind: { $in: ["lend", "repay"] },
  };
  if (targetKey === UNNAMED_COUNTERPARTY_KEY) {
    query.$or = [
      { counterpartyName: { $exists: false } },
      { counterpartyName: null },
      { counterpartyName: "" },
    ];
  }

  const rows = await db
    .collection("transactions")
    .find(query)
    .sort({ occurredAt: -1 })
    .limit(targetKey === UNNAMED_COUNTERPARTY_KEY ? safeLimit : 2000)
    .toArray();

  const filtered =
    targetKey === UNNAMED_COUNTERPARTY_KEY
      ? rows
      : rows.filter((r) => normalizeCounterpartyKey(sanitizeCounterpartyName(r.counterpartyName)) === targetKey);

  return filtered.slice(0, safeLimit).map((r) => toLendingTxItem(r as RawAggTx));
}
