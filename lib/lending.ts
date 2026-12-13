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
  transactions: LendingTransactionItem[];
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
  counterpartySuggestions: string[];
}

export const UNNAMED_COUNTERPARTY_KEY = "__unnamed__";
export const UNNAMED_COUNTERPARTY_LABEL = "Chưa gắn tên";

export function sanitizeCounterpartyName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\s+/g, " ").trim().slice(0, 80);
}

export function normalizeCounterpartyKey(name?: string): string {
  const clean = sanitizeCounterpartyName(name);
  if (!clean) return UNNAMED_COUNTERPARTY_KEY;
  return clean.toLocaleLowerCase("vi-VN");
}

export async function buildLendingReport(db: Db, userId: ObjectId): Promise<LendingReport> {
  const rows = await db
    .collection("transactions")
    .find({
      userId,
      direction: "transfer",
      transferKind: { $in: ["lend", "repay"] },
    })
    .sort({ occurredAt: -1 })
    .limit(2000)
    .toArray();

  const groups = new Map<
    string,
    {
      key: string;
      name: string;
      isUnnamed: boolean;
      lent: number;
      repaid: number;
      lastActivityMs: number;
      transactions: LendingTransactionItem[];
    }
  >();

  let totalLent = 0;
  let totalRepaid = 0;

  for (const row of rows) {
    const kind = row.transferKind === "repay" ? "repay" : "lend";
    const amount = Number(row.amount ?? 0);
    if (!Number.isFinite(amount) || amount <= 0) continue;

    const cleanName = sanitizeCounterpartyName(row.counterpartyName);
    const key = normalizeCounterpartyKey(cleanName);
    const isUnnamed = key === UNNAMED_COUNTERPARTY_KEY;
    const occurredIso =
      row.occurredAt instanceof Date
        ? row.occurredAt.toISOString()
        : typeof row.occurredAt === "string"
          ? row.occurredAt
          : new Date().toISOString();
    const occurredMs = new Date(occurredIso).getTime() || 0;

    if (kind === "lend") totalLent += amount;
    else totalRepaid += amount;

    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        name: isUnnamed ? UNNAMED_COUNTERPARTY_LABEL : cleanName,
        isUnnamed,
        lent: 0,
        repaid: 0,
        lastActivityMs: occurredMs,
        transactions: [],
      };
      groups.set(key, group);
    }

    if (kind === "lend") group.lent += amount;
    else group.repaid += amount;
    if (occurredMs > group.lastActivityMs) group.lastActivityMs = occurredMs;

    group.transactions.push({
      sourceEventId: String(row.sourceEventId ?? ""),
      source: String(row.source ?? "Khác"),
      amount,
      transferKind: kind,
      counterpartyName: cleanName || undefined,
      occurredAt: occurredIso,
      message: typeof row.message === "string" ? row.message : undefined,
      note: typeof row.note === "string" ? row.note : undefined,
      isManual: Boolean(row.isManual),
    });
  }

  let outstanding = 0;
  let openCount = 0;
  let settledCount = 0;
  let overpaidCount = 0;

  const people: LendingPersonSummary[] = Array.from(groups.values()).map((g) => {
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
      count: g.transactions.length,
      lastActivityAt: new Date(g.lastActivityMs || Date.now()).toISOString(),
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

  const counterpartySuggestions = people
    .filter((p) => !p.isUnnamed)
    .map((p) => p.name);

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
      totalTransactions: rows.length,
    },
    people,
    counterpartySuggestions,
  };
}
