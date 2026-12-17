import { ensureDefaultAccounts, type UserAccountDoc } from "@/lib/accounts";
import { getAuthenticatedUser } from "@/lib/auth";
import { ensureDefaultCategories, type UserCategory } from "@/lib/categories";
import { DEFAULT_CATEGORY_MAP, getMonthWindow } from "@/lib/finance";
import { buildLendingReport } from "@/lib/lending";
import { database } from "@/lib/mongodb";
import { consumePersistentRateLimit, rateLimitExceededResponse } from "@/lib/rateLimitStore";
import { RATE_POLICIES } from "@/lib/security";
import type { NextRequest } from "next/server";

type TotalRow = { _id: string; amount: number; count: number };
type CategoryAggRow = { _id: { category: string; direction: string }; amount: number; count: number };
type SourceAggRow = { _id: { source: string; direction: string }; amount: number; count: number };
type MonthTrendAggRow = { _id: { month: string; direction: string }; amount: number };

function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function shortMonthLabel(monthKey: string): string {
  const [, m] = monthKey.split("-").map(Number);
  return `T${m}`;
}

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return Response.json({ error: "Unauthenticated." }, { status: 401 });

    const offset = 7 * 60 * 60 * 1000; // Vietnam UTC+7
    const { month, monthStart, nextMonthStart, prevMonthStart } = getMonthWindow(
      request.nextUrl.searchParams.get("month"),
    );

    const [year, monthNum] = month.split("-").map(Number);
    const localNow = new Date(Date.now() + offset);
    const currentMonthKey = `${localNow.getUTCFullYear()}-${String(localNow.getUTCMonth() + 1).padStart(2, "0")}`;
    const daysInSelectedMonth = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
    const daysInPrevMonth = new Date(Date.UTC(year, monthNum - 1, 0)).getUTCDate();

    // Month-to-Date (cùng kỳ đến ngày hiện tại) window
    const dayCutoff =
      month === currentMonthKey
        ? Math.min(localNow.getUTCDate(), daysInSelectedMonth)
        : daysInSelectedMonth;
    const mtdCurrentEnd = new Date(Date.UTC(year, monthNum - 1, dayCutoff + 1) - offset);
    const prevCutoff = Math.min(dayCutoff, daysInPrevMonth);
    const mtdPrevEnd = new Date(Date.UTC(year, monthNum - 2, prevCutoff + 1) - offset);

    // Year-over-Year (cùng kỳ năm trước) window
    const yoyMonth = `${year - 1}-${String(monthNum).padStart(2, "0")}`;
    const yoyStart = new Date(Date.UTC(year - 1, monthNum - 1, 1) - offset);
    const yoyEnd = new Date(Date.UTC(year - 1, monthNum, 1) - offset);

    // 6-month trend window (5 months prior through selected month)
    const sixMonthStart = new Date(Date.UTC(year, monthNum - 6, 1) - offset);
    const trendMonthKeys = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5));

    const db = await database();
    const rl = await consumePersistentRateLimit(
      db,
      `dashboard:${user.id.toHexString()}`,
      RATE_POLICIES.read,
    );
    if (!rl.allowed) {
      return rateLimitExceededResponse(rl);
    }
    await Promise.all([
      ensureDefaultCategories(db, user.id),
      ensureDefaultAccounts(db, user.id),
    ]);
    const collection = db.collection("transactions");

    const [
      monthRows,
      totals,
      prevTotals,
      mtdCurrentTotals,
      mtdPrevTotals,
      yoyTotals,
      trendAgg,
      categoryAgg,
      prevCategoryAgg,
      sourceAgg,
    ] = await Promise.all([
      collection
        .find({ userId: user.id, occurredAt: { $gte: monthStart, $lt: nextMonthStart } })
        .sort({ occurredAt: -1 })
        .limit(500)
        .toArray(),
      collection
        .aggregate<TotalRow>([
          { $match: { userId: user.id, occurredAt: { $gte: monthStart, $lt: nextMonthStart } } },
          { $group: { _id: "$direction", amount: { $sum: "$amount" }, count: { $sum: 1 } } },
        ])
        .toArray(),
      collection
        .aggregate<TotalRow>([
          { $match: { userId: user.id, occurredAt: { $gte: prevMonthStart, $lt: monthStart } } },
          { $group: { _id: "$direction", amount: { $sum: "$amount" }, count: { $sum: 1 } } },
        ])
        .toArray(),
      collection
        .aggregate<TotalRow>([
          { $match: { userId: user.id, occurredAt: { $gte: monthStart, $lt: mtdCurrentEnd } } },
          { $group: { _id: "$direction", amount: { $sum: "$amount" }, count: { $sum: 1 } } },
        ])
        .toArray(),
      collection
        .aggregate<TotalRow>([
          { $match: { userId: user.id, occurredAt: { $gte: prevMonthStart, $lt: mtdPrevEnd } } },
          { $group: { _id: "$direction", amount: { $sum: "$amount" }, count: { $sum: 1 } } },
        ])
        .toArray(),
      collection
        .aggregate<TotalRow>([
          { $match: { userId: user.id, occurredAt: { $gte: yoyStart, $lt: yoyEnd } } },
          { $group: { _id: "$direction", amount: { $sum: "$amount" }, count: { $sum: 1 } } },
        ])
        .toArray(),
      collection
        .aggregate<MonthTrendAggRow>([
          {
            $match: {
              userId: user.id,
              direction: { $in: ["income", "expense"] },
              occurredAt: { $gte: sixMonthStart, $lt: nextMonthStart },
            },
          },
          {
            $group: {
              _id: {
                month: {
                  $dateToString: { format: "%Y-%m", date: "$occurredAt", timezone: "+07:00" },
                },
                direction: "$direction",
              },
              amount: { $sum: "$amount" },
            },
          },
        ])
        .toArray(),
      collection
        .aggregate<CategoryAggRow>([
          {
            $match: {
              userId: user.id,
              direction: { $in: ["income", "expense"] },
              occurredAt: { $gte: monthStart, $lt: nextMonthStart },
            },
          },
          {
            $group: {
              _id: { category: { $ifNull: ["$category", "other"] }, direction: "$direction" },
              amount: { $sum: "$amount" },
              count: { $sum: 1 },
            },
          },
        ])
        .toArray(),
      collection
        .aggregate<CategoryAggRow>([
          {
            $match: {
              userId: user.id,
              direction: { $in: ["income", "expense"] },
              occurredAt: { $gte: prevMonthStart, $lt: monthStart },
            },
          },
          {
            $group: {
              _id: { category: { $ifNull: ["$category", "other"] }, direction: "$direction" },
              amount: { $sum: "$amount" },
              count: { $sum: 1 },
            },
          },
        ])
        .toArray(),
      collection
        .aggregate<SourceAggRow>([
          {
            $match: {
              userId: user.id,
              direction: { $in: ["income", "expense"] },
              occurredAt: { $gte: monthStart, $lt: nextMonthStart },
            },
          },
          {
            $group: {
              _id: { source: { $ifNull: ["$source", "Khác"] }, direction: "$direction" },
              amount: { $sum: "$amount" },
              count: { $sum: 1 },
            },
          },
        ])
        .toArray(),
    ]);

    const [rawBudgets, categories, accounts, allTimeAccountFlows, rulesCount, recurringDocs, lendingReport] = await Promise.all([
      db
        .collection("budgets")
        .find(
          { userId: user.id, $or: [{ month }, { month: "" }, { month: null }, { month: { $exists: false } }] },
          { projection: { _id: 0, userId: 0 } },
        )
        .toArray(),
      db
        .collection<UserCategory>("categories")
        .find({ userId: user.id }, { projection: { _id: 0, userId: 0, labelKey: 0, createdAt: 0, updatedAt: 0 } })
        .sort({ system: -1, label: 1 })
        .toArray(),
      db
        .collection<UserAccountDoc>("accounts")
        .find(
          { userId: user.id, active: { $ne: false } },
          { projection: { _id: 0, userId: 0, nameKey: 0, createdAt: 0, updatedAt: 0 } },
        )
        .sort({ isDefault: -1, name: 1 })
        .toArray(),
      collection
        .aggregate<{ _id: string; netFlow: number; totalIn: number; totalOut: number }>([
          { $match: { userId: user.id } },
          {
            $group: {
              _id: { $ifNull: ["$source", "Khác"] },
              totalIn: {
                $sum: {
                  $cond: [
                    {
                      $or: [
                        { $eq: ["$direction", "income"] },
                        {
                          $and: [
                            { $eq: ["$direction", "transfer"] },
                            { $eq: ["$transferSide", "in"] },
                          ],
                        },
                      ],
                    },
                    "$amount",
                    0,
                  ],
                },
              },
              totalOut: {
                $sum: {
                  $cond: [
                    {
                      $or: [
                        { $eq: ["$direction", "expense"] },
                        {
                          $and: [
                            { $eq: ["$direction", "transfer"] },
                            { $eq: ["$transferSide", "out"] },
                          ],
                        },
                      ],
                    },
                    "$amount",
                    0,
                  ],
                },
              },
            },
          },
          { $project: { _id: 1, totalIn: 1, totalOut: 1, netFlow: { $subtract: ["$totalIn", "$totalOut"] } } },
        ])
        .toArray(),
      db.collection("category_rules").countDocuments({ userId: user.id }),
      db
        .collection("recurring")
        .find({ userId: user.id })
        .sort({ dayOfMonth: 1, title: 1 })
        .toArray(),
      buildLendingReport(db, user.id, { includeTransactions: false }),
    ]);

    const flowBySourceKey = new Map(
      allTimeAccountFlows.map((row) => [row._id.trim().toLocaleLowerCase("vi-VN"), row]),
    );
    const enrichedAccounts = accounts.map((acc) => {
      const flow = flowBySourceKey.get(acc.name.trim().toLocaleLowerCase("vi-VN"));
      const initialBalance = Number(acc.initialBalance ?? 0);
      const netFlow = flow?.netFlow ?? 0;
      return {
        ...acc,
        initialBalance,
        currentBalance: initialBalance + netFlow,
      };
    });

    const totalFor = (rows: TotalRow[], direction: string) =>
      rows.find((item) => item._id === direction)?.amount ?? 0;
    const countFor = (rows: TotalRow[], direction: string) =>
      rows.find((item) => item._id === direction)?.count ?? 0;

    const income = totalFor(totals, "income");
    const expenses = totalFor(totals, "expense");

    // Merge per-month budgets cleanly: global defaults first, then selected-month overrides
    const budgetMap = new Map<string, { category: string; monthlyLimit: number; month?: string }>();
    for (const b of rawBudgets) {
      const cat = String(b.category ?? "");
      if (!cat) continue;
      if (!b.month) {
        budgetMap.set(cat, { category: cat, monthlyLimit: Number(b.monthlyLimit ?? 0), month: "" });
      }
    }
    for (const b of rawBudgets) {
      const cat = String(b.category ?? "");
      if (!cat) continue;
      if (b.month === month) {
        budgetMap.set(cat, { category: cat, monthlyLimit: Number(b.monthlyLimit ?? 0), month });
      }
    }
    const budgets = Array.from(budgetMap.values()).filter((b) => b.monthlyLimit > 0);

    // Deduplicate paired 2-wallet transfer legs so 1 transfer between two wallets
    // isn't counted twice in transferCount / transferTotal, and separate lend/repay/borrow/payback totals.
    let transferTotal = 0;
    let transferCount = 0;
    let lentTotal = 0;
    let repaidTotal = 0;
    let borrowedTotal = 0;
    let paidBackTotal = 0;
    let heldTotal = 0;
    let disbursedTotal = 0;
    const seenTransferIds = new Set<string>();
    for (const row of monthRows) {
      if (row.direction !== "transfer") continue;
      const amt = Number(row.amount ?? 0);
      if (row.transferKind === "lend") {
        lentTotal += amt;
        continue;
      }
      if (row.transferKind === "repay") {
        repaidTotal += amt;
        continue;
      }
      if (row.transferKind === "borrow") {
        borrowedTotal += amt;
        continue;
      }
      if (row.transferKind === "payback") {
        paidBackTotal += amt;
        continue;
      }
      if (row.transferKind === "hold_in") {
        heldTotal += amt;
        continue;
      }
      if (row.transferKind === "hold_out") {
        disbursedTotal += amt;
        continue;
      }
      if (row.transferKind === "hold_keep" || row.transferKind === "exclude") {
        continue;
      }
      const evId = typeof row.sourceEventId === "string" ? row.sourceEventId : "";
      const pairId = typeof row.transferPairId === "string" ? row.transferPairId : "";
      if (evId && seenTransferIds.has(evId)) continue;
      if (pairId && seenTransferIds.has(pairId)) continue;
      if (evId) seenTransferIds.add(evId);
      if (pairId) seenTransferIds.add(pairId);
      transferCount += 1;
      transferTotal += amt;
    }

    const prevIncome = totalFor(prevTotals, "income");
    const prevExpenses = totalFor(prevTotals, "expense");

    const mtdCurIncome = totalFor(mtdCurrentTotals, "income");
    const mtdCurExpenses = totalFor(mtdCurrentTotals, "expense");
    const mtdPrevIncome = totalFor(mtdPrevTotals, "income");
    const mtdPrevExpenses = totalFor(mtdPrevTotals, "expense");

    const yoyIncome = totalFor(yoyTotals, "income");
    const yoyExpenses = totalFor(yoyTotals, "expense");

    const trend6Months = trendMonthKeys.map((mKey) => {
      const inc =
        trendAgg.find((r) => r._id.month === mKey && r._id.direction === "income")?.amount ?? 0;
      const exp =
        trendAgg.find((r) => r._id.month === mKey && r._id.direction === "expense")?.amount ?? 0;
      return {
        month: mKey,
        label: shortMonthLabel(mKey),
        income: inc,
        expenses: exp,
        net: inc - exp,
      };
    });

    const sourceMap = new Map<string, { source: string; income: number; expenses: number; count: number }>();
    for (const row of sourceAgg) {
      const name = row._id.source || "Khác";
      const cur = sourceMap.get(name) ?? { source: name, income: 0, expenses: 0, count: 0 };
      if (row._id.direction === "income") cur.income += row.amount;
      else cur.expenses += row.amount;
      cur.count += row.count;
      sourceMap.set(name, cur);
    }
    const sources = Array.from(sourceMap.values())
      .map((item) => ({ ...item, net: item.income - item.expenses }))
      .sort((a, b) => b.expenses + b.income - (a.expenses + a.income));

    return Response.json({
      month,
      summary: {
        income,
        expenses,
        net: income - expenses,
        savingsRate: income > 0 ? Math.round(((income - expenses) / income) * 100) : 0,
        transactionCount: countFor(totals, "income") + countFor(totals, "expense"),
        transferTotal,
        transferCount,
        lentTotal,
        repaidTotal,
        borrowedTotal,
        paidBackTotal,
        heldTotal,
        disbursedTotal,
      },
      prevSummary: {
        month: shiftMonth(month, -1),
        income: prevIncome,
        expenses: prevExpenses,
        net: prevIncome - prevExpenses,
        transactionCount: countFor(prevTotals, "income") + countFor(prevTotals, "expense"),
      },
      mtdComparison: {
        dayCutoff,
        current: { income: mtdCurIncome, expenses: mtdCurExpenses, net: mtdCurIncome - mtdCurExpenses },
        previous: { income: mtdPrevIncome, expenses: mtdPrevExpenses, net: mtdPrevIncome - mtdPrevExpenses },
      },
      yoySummary: {
        month: yoyMonth,
        income: yoyIncome,
        expenses: yoyExpenses,
        net: yoyIncome - yoyExpenses,
        transactionCount: countFor(yoyTotals, "income") + countFor(yoyTotals, "expense"),
      },
      trend6Months,
      categories: categories.map((category) => {
        const expRow = categoryAgg.find(
          (item) => item._id.category === category.id && item._id.direction === "expense",
        );
        const incRow = categoryAgg.find(
          (item) => item._id.category === category.id && item._id.direction === "income",
        );
        const prevExp =
          prevCategoryAgg.find(
            (item) => item._id.category === category.id && item._id.direction === "expense",
          )?.amount ?? 0;
        const prevInc =
          prevCategoryAgg.find(
            (item) => item._id.category === category.id && item._id.direction === "income",
          )?.amount ?? 0;
        const spent = expRow?.amount ?? 0;
        const earned = incRow?.amount ?? 0;
        const def = DEFAULT_CATEGORY_MAP.get(category.id);
        return {
          ...category,
          icon: category.icon ?? def?.icon ?? "pricetag-outline",
          direction: category.direction ?? def?.direction ?? "expense",
          spent,
          earned,
          prevSpent: prevExp,
          prevEarned: prevInc,
          spentDeltaPct: prevExp > 0 ? Math.round(((spent - prevExp) / prevExp) * 100) : null,
          earnedDeltaPct: prevInc > 0 ? Math.round(((earned - prevInc) / prevInc) * 100) : null,
          count: (expRow?.count ?? 0) + (incRow?.count ?? 0),
        };
      }),
      sources,
      accounts: enrichedAccounts,
      budgets: budgets.map((budget) => ({ category: budget.category, monthlyLimit: budget.monthlyLimit })),
      rulesCount,
      lendingSummary: lendingReport.summary,
      borrowingSummary: lendingReport.borrowingSummary,
      holdingSummary: lendingReport.holdingSummary,
      counterpartyHints: lendingReport.counterpartyHints,
      borrowingHints: lendingReport.borrowingHints,
      holdingHints: lendingReport.holdingHints,
      counterpartySuggestions: lendingReport.counterpartySuggestions,
      recurring: recurringDocs.map((doc) => ({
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
        appliedInMonth: monthRows.some(
          (tx) => tx.sourceEventId === `recurring_${doc._id.toHexString()}_${month}`,
        ),
      })),
      transactions: monthRows.map((row) => ({
        ...row,
        _id: undefined,
        userId: undefined,
        occurredAt: row.occurredAt instanceof Date ? row.occurredAt.toISOString() : row.occurredAt,
        category: row.category ?? "other",
        message: typeof row.message === "string" ? row.message : undefined,
        note: typeof row.note === "string" ? row.note : undefined,
        isManual: Boolean(row.isManual),
        isRecurring: Boolean(row.isRecurring),
      })),
    });
  } catch (error) {
    console.error("Dashboard load failed", error);
    return Response.json({ error: "Could not load dashboard." }, { status: 500 });
  }
}
