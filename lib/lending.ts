import type { Db, ObjectId } from "mongodb";

export type LendingStatus = "open" | "settled" | "overpaid";
export type DebtTransferKind =
  | "lend"
  | "repay"
  | "borrow"
  | "payback"
  | "hold_in"
  | "hold_out"
  | "hold_keep";
export type DebtSide = "lend" | "borrow" | "hold";

export interface LendingTransactionItem {
  sourceEventId: string;
  source: string;
  amount: number;
  transferKind: DebtTransferKind;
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

export interface BorrowingPersonSummary {
  key: string;
  name: string;
  isUnnamed: boolean;
  borrowed: number;
  paidBack: number;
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

export interface BorrowingCounterpartyHint {
  name: string;
  borrowed: number;
  paidBack: number;
  remaining: number;
  status: LendingStatus;
  lastActivityAt: string;
}

export interface HoldingPersonSummary {
  key: string;
  name: string;
  isUnnamed: boolean;
  held: number;
  disbursed: number;
  kept: number;
  remaining: number;
  status: LendingStatus;
  count: number;
  lastActivityAt: string;
  hasMoreTransactions: boolean;
  transactions: LendingTransactionItem[];
}

export interface HoldingCounterpartyHint {
  name: string;
  held: number;
  disbursed: number;
  kept: number;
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
  totalBorrowed: number;
  totalPaidBack: number;
  debtOutstanding: number;
  debtOpenCount: number;
  debtSettledCount: number;
  debtOverpaidCount: number;
  debtPeopleCount: number;
  debtTransactionsCount: number;
  totalHeld: number;
  totalDisbursed: number;
  totalHeldKept: number;
  holdingOutstanding: number;
  holdingOpenCount: number;
  holdingSettledCount: number;
  holdingOverpaidCount: number;
  holdingPeopleCount: number;
  holdingTransactionsCount: number;
}

export interface BorrowingOverviewStats {
  totalBorrowed: number;
  totalPaidBack: number;
  outstanding: number;
  netBalance: number;
  openCount: number;
  settledCount: number;
  overpaidCount: number;
  totalPeople: number;
  totalTransactions: number;
}

export interface HoldingOverviewStats {
  totalHeld: number;
  totalDisbursed: number;
  totalKept: number;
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
  debtPeople: LendingPersonSummary[];
  counterpartyHints: CounterpartyHint[];
  counterpartySuggestions: string[];
  borrowingSummary: BorrowingOverviewStats;
  borrowingPeople: BorrowingPersonSummary[];
  borrowingHints: BorrowingCounterpartyHint[];
  holdingSummary: HoldingOverviewStats;
  holdingPeople: HoldingPersonSummary[];
  holdingHints: HoldingCounterpartyHint[];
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
  return clean.normalize("NFC").toLowerCase();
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

interface AggSideGroupRow {
  _id: string;
  sampleName?: string;
  principal: number;
  settled: number;
  kept?: number;
  count: number;
  lastActivityAt?: Date | string;
  recentTransactions?: RawAggTx[];
}

function toDebtTxKind(raw: unknown): DebtTransferKind {
  if (
    raw === "repay" ||
    raw === "borrow" ||
    raw === "payback" ||
    raw === "hold_in" ||
    raw === "hold_out" ||
    raw === "hold_keep"
  ) {
    return raw;
  }
  return "lend";
}

function toLendingTxItem(row: RawAggTx): LendingTransactionItem {
  const kind = toDebtTxKind(row.transferKind);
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

async function aggregateDebtSide(
  db: Db,
  userId: ObjectId,
  principalKind: "lend" | "borrow" | "hold_in",
  settledKind: "repay" | "payback" | "hold_out",
  includeTransactions: boolean,
  recentPerPerson: number,
  keptKind?: "hold_keep",
) {
  const matchKinds = keptKind ? [principalKind, settledKind, keptKind] : [principalKind, settledKind];
  const pipeline: Record<string, unknown>[] = [
    {
      $match: {
        userId,
        direction: "transfer",
        transferKind: { $in: matchKinds },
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
        principal: {
          $sum: { $cond: [{ $eq: ["$transferKind", principalKind] }, "$amount", 0] },
        },
        settled: {
          $sum: { $cond: [{ $eq: ["$transferKind", settledKind] }, "$amount", 0] },
        },
        kept: keptKind
          ? { $sum: { $cond: [{ $eq: ["$transferKind", keptKind] }, "$amount", 0] } }
          : { $sum: 0 },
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
        principal: 1,
        settled: 1,
        kept: 1,
        count: 1,
        lastActivityAt: 1,
        ...(includeTransactions
          ? { recentTransactions: { $slice: ["$allTx", recentPerPerson] } }
          : {}),
      },
    },
  ];

  const aggRows = await db.collection("transactions").aggregate<AggSideGroupRow>(pipeline).toArray();

  const merged = new Map<
    string,
    {
      key: string;
      name: string;
      isUnnamed: boolean;
      principal: number;
      settled: number;
      kept: number;
      count: number;
      lastActivityMs: number;
      transactions: LendingTransactionItem[];
    }
  >();

  let totalPrincipal = 0;
  let totalSettled = 0;
  let totalKept = 0;
  let totalTransactions = 0;

  for (const row of aggRows) {
    const cleanName = sanitizeCounterpartyName(row.sampleName);
    const key = normalizeCounterpartyKey(cleanName);
    const isUnnamed = key === UNNAMED_COUNTERPARTY_KEY;
    const principal = Number(row.principal ?? 0);
    const settled = Number(row.settled ?? 0);
    const kept = Number(row.kept ?? 0);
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

    totalPrincipal += principal;
    totalSettled += settled;
    totalKept += kept;
    totalTransactions += count;

    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, {
        key,
        name: isUnnamed ? UNNAMED_COUNTERPARTY_LABEL : cleanName,
        isUnnamed,
        principal,
        settled,
        kept,
        count,
        lastActivityMs: lastMs,
        transactions: txs,
      });
    } else {
      existing.principal += principal;
      existing.settled += settled;
      existing.kept += kept;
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

  const people = Array.from(merged.values()).map((g) => {
    const remaining = g.principal - g.settled - g.kept;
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
      principal: g.principal,
      settled: g.settled,
      kept: g.kept,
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

  return {
    totalPrincipal,
    totalSettled,
    totalKept,
    outstanding,
    netBalance: totalPrincipal - totalSettled - totalKept,
    openCount,
    settledCount,
    overpaidCount,
    totalPeople: people.length,
    totalTransactions,
    people,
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
  const recentPerPerson = Math.max(
    1,
    Math.min(options?.recentPerPerson ?? DEFAULT_RECENT_TX_PER_PERSON, 50),
  );

  const [lendSide, borrowSide, holdSide] = await Promise.all([
    aggregateDebtSide(db, userId, "lend", "repay", includeTransactions, recentPerPerson),
    aggregateDebtSide(db, userId, "borrow", "payback", includeTransactions, recentPerPerson),
    aggregateDebtSide(
      db,
      userId,
      "hold_in",
      "hold_out",
      includeTransactions,
      recentPerPerson,
      "hold_keep",
    ),
  ]);

  const people: LendingPersonSummary[] = lendSide.people.map((p) => ({
    key: p.key,
    name: p.name,
    isUnnamed: p.isUnnamed,
    lent: p.principal,
    repaid: p.settled,
    remaining: p.remaining,
    status: p.status,
    count: p.count,
    lastActivityAt: p.lastActivityAt,
    hasMoreTransactions: p.hasMoreTransactions,
    transactions: p.transactions,
  }));

  const borrowingPeople: BorrowingPersonSummary[] = borrowSide.people.map((p) => ({
    key: p.key,
    name: p.name,
    isUnnamed: p.isUnnamed,
    borrowed: p.principal,
    paidBack: p.settled,
    remaining: p.remaining,
    status: p.status,
    count: p.count,
    lastActivityAt: p.lastActivityAt,
    hasMoreTransactions: p.hasMoreTransactions,
    transactions: p.transactions,
  }));

  const holdingPeople: HoldingPersonSummary[] = holdSide.people.map((p) => ({
    key: p.key,
    name: p.name,
    isUnnamed: p.isUnnamed,
    held: p.principal,
    disbursed: p.settled,
    kept: p.kept,
    remaining: p.remaining,
    status: p.status,
    count: p.count,
    lastActivityAt: p.lastActivityAt,
    hasMoreTransactions: p.hasMoreTransactions,
    transactions: p.transactions,
  }));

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

  const borrowingHints: BorrowingCounterpartyHint[] = borrowingPeople
    .filter((p) => !p.isUnnamed)
    .map((p) => ({
      name: p.name,
      borrowed: p.borrowed,
      paidBack: p.paidBack,
      remaining: p.remaining,
      status: p.status,
      lastActivityAt: p.lastActivityAt,
    }));

  const holdingHints: HoldingCounterpartyHint[] = holdingPeople
    .filter((p) => !p.isUnnamed)
    .map((p) => ({
      name: p.name,
      held: p.held,
      disbursed: p.disbursed,
      kept: p.kept,
      remaining: p.remaining,
      status: p.status,
      lastActivityAt: p.lastActivityAt,
    }));

  // Combined unique suggestions (lend, borrow, hold)
  const seenNames = new Set<string>();
  const counterpartySuggestions: string[] = [];
  for (const name of [
    ...counterpartyHints.map((h) => h.name),
    ...borrowingHints.map((h) => h.name),
    ...holdingHints.map((h) => h.name),
  ]) {
    const k = normalizeCounterpartyKey(name);
    if (!seenNames.has(k)) {
      seenNames.add(k);
      counterpartySuggestions.push(name);
    }
  }

  const debtPeople: LendingPersonSummary[] = borrowSide.people.map((p) => ({
    key: p.key,
    name: p.name,
    isUnnamed: p.isUnnamed,
    lent: p.principal,
    repaid: p.settled,
    remaining: p.remaining,
    status: p.status,
    count: p.count,
    lastActivityAt: p.lastActivityAt,
    hasMoreTransactions: p.hasMoreTransactions,
    transactions: p.transactions,
  }));

  return {
    summary: {
      totalLent: lendSide.totalPrincipal,
      totalRepaid: lendSide.totalSettled,
      outstanding: lendSide.outstanding,
      netBalance: lendSide.netBalance,
      openCount: lendSide.openCount,
      settledCount: lendSide.settledCount,
      overpaidCount: lendSide.overpaidCount,
      totalPeople: lendSide.totalPeople,
      totalTransactions: lendSide.totalTransactions,
      totalBorrowed: borrowSide.totalPrincipal,
      totalPaidBack: borrowSide.totalSettled,
      debtOutstanding: borrowSide.outstanding,
      debtOpenCount: borrowSide.openCount,
      debtSettledCount: borrowSide.settledCount,
      debtOverpaidCount: borrowSide.overpaidCount,
      debtPeopleCount: borrowSide.totalPeople,
      debtTransactionsCount: borrowSide.totalTransactions,
      totalHeld: holdSide.totalPrincipal,
      totalDisbursed: holdSide.totalSettled,
      totalHeldKept: holdSide.totalKept,
      holdingOutstanding: holdSide.outstanding,
      holdingOpenCount: holdSide.openCount,
      holdingSettledCount: holdSide.settledCount,
      holdingOverpaidCount: holdSide.overpaidCount,
      holdingPeopleCount: holdSide.totalPeople,
      holdingTransactionsCount: holdSide.totalTransactions,
    },
    people,
    debtPeople,
    counterpartyHints,
    counterpartySuggestions,
    borrowingSummary: {
      totalBorrowed: borrowSide.totalPrincipal,
      totalPaidBack: borrowSide.totalSettled,
      outstanding: borrowSide.outstanding,
      netBalance: borrowSide.netBalance,
      openCount: borrowSide.openCount,
      settledCount: borrowSide.settledCount,
      overpaidCount: borrowSide.overpaidCount,
      totalPeople: borrowSide.totalPeople,
      totalTransactions: borrowSide.totalTransactions,
    },
    borrowingPeople,
    borrowingHints,
    holdingSummary: {
      totalHeld: holdSide.totalPrincipal,
      totalDisbursed: holdSide.totalSettled,
      totalKept: holdSide.totalKept,
      outstanding: holdSide.outstanding,
      netBalance: holdSide.netBalance,
      openCount: holdSide.openCount,
      settledCount: holdSide.settledCount,
      overpaidCount: holdSide.overpaidCount,
      totalPeople: holdSide.totalPeople,
      totalTransactions: holdSide.totalTransactions,
    },
    holdingPeople,
    holdingHints,
  };
}

export async function fetchPersonLendingTransactions(
  db: Db,
  userId: ObjectId,
  personKey: string,
  limit = 200,
  side: DebtSide = "lend",
): Promise<LendingTransactionItem[]> {
  const safeLimit = Math.max(1, Math.min(limit, 500));
  const targetKey =
    personKey === UNNAMED_COUNTERPARTY_KEY
      ? UNNAMED_COUNTERPARTY_KEY
      : normalizeCounterpartyKey(personKey);

  const kinds: DebtTransferKind[] =
    side === "borrow"
      ? ["borrow", "payback"]
      : side === "hold"
        ? ["hold_in", "hold_out", "hold_keep"]
        : ["lend", "repay"];

  const query: Record<string, unknown> = {
    userId,
    direction: "transfer",
    transferKind: { $in: kinds },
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
      : rows.filter(
          (r) =>
            normalizeCounterpartyKey(sanitizeCounterpartyName(r.counterpartyName)) === targetKey,
        );

  return filtered.slice(0, safeLimit).map((r) => toLendingTxItem(r as RawAggTx));
}
