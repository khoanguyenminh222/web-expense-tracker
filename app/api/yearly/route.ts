import { getAuthenticatedUser } from "@/lib/auth";
import { ensureDefaultCategories, type UserCategory } from "@/lib/categories";
import { DEFAULT_CATEGORY_MAP } from "@/lib/finance";
import { database } from "@/lib/mongodb";
import { consumePersistentRateLimit, rateLimitExceededResponse } from "@/lib/rateLimitStore";
import { RATE_POLICIES } from "@/lib/security";
import type { NextRequest } from "next/server";

type MonthAggRow = { _id: { month: number; direction: string }; amount: number; count: number };
type CatAggRow = { _id: { category: string; direction: string }; amount: number; count: number };
type SourceAggRow = { _id: { source: string; direction: string }; amount: number; count: number };

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return Response.json({ error: "Unauthenticated." }, { status: 401 });

    const offset = 7 * 60 * 60 * 1000; // Vietnam UTC+7
    const localNow = new Date(Date.now() + offset);
    const yearParam = request.nextUrl.searchParams.get("year");
    const year =
      yearParam && /^\d{4}$/.test(yearParam) ? Number(yearParam) : localNow.getUTCFullYear();

    const yearStart = new Date(Date.UTC(year, 0, 1) - offset);
    const nextYearStart = new Date(Date.UTC(year + 1, 0, 1) - offset);

    const db = await database();
    const rl = await consumePersistentRateLimit(
      db,
      `yearly:${user.id.toHexString()}`,
      RATE_POLICIES.heavy,
    );
    if (!rl.allowed) {
      return rateLimitExceededResponse(rl);
    }
    await ensureDefaultCategories(db, user.id);
    const collection = db.collection("transactions");

    const [monthAgg, catAgg, sourceAgg, categories] = await Promise.all([
      collection
        .aggregate<MonthAggRow>([
          {
            $match: {
              userId: user.id,
              direction: { $in: ["income", "expense"] },
              occurredAt: { $gte: yearStart, $lt: nextYearStart },
            },
          },
          {
            $group: {
              _id: {
                month: { $month: { date: "$occurredAt", timezone: "Asia/Ho_Chi_Minh" } },
                direction: "$direction",
              },
              amount: { $sum: "$amount" },
              count: { $sum: 1 },
            },
          },
        ])
        .toArray(),
      collection
        .aggregate<CatAggRow>([
          {
            $match: {
              userId: user.id,
              direction: { $in: ["income", "expense"] },
              occurredAt: { $gte: yearStart, $lt: nextYearStart },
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
              occurredAt: { $gte: yearStart, $lt: nextYearStart },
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
      db
        .collection<UserCategory>("categories")
        .find({ userId: user.id }, { projection: { _id: 0, userId: 0, labelKey: 0 } })
        .toArray(),
    ]);

    let totalIncome = 0;
    let totalExpenses = 0;
    let transactionCount = 0;
    let activeMonths = 0;

    const months = Array.from({ length: 12 }, (_, idx) => {
      const m = idx + 1;
      const incRow = monthAgg.find((r) => r._id.month === m && r._id.direction === "income");
      const expRow = monthAgg.find((r) => r._id.month === m && r._id.direction === "expense");
      const income = incRow?.amount ?? 0;
      const expenses = expRow?.amount ?? 0;
      const count = (incRow?.count ?? 0) + (expRow?.count ?? 0);
      totalIncome += income;
      totalExpenses += expenses;
      transactionCount += count;
      if (income > 0 || expenses > 0) activeMonths += 1;
      return {
        month: `${year}-${String(m).padStart(2, "0")}`,
        label: `T${m}`,
        income,
        expenses,
        net: income - expenses,
        count,
      };
    });

    const catById = new Map(categories.map((c) => [c.id, c]));
    const topExpenseCategories = catAgg
      .filter((r) => r._id.direction === "expense" && r.amount > 0)
      .map((r) => {
        const meta = catById.get(r._id.category);
        const def = DEFAULT_CATEGORY_MAP.get(r._id.category);
        return {
          id: r._id.category,
          label: meta?.label ?? def?.label ?? r._id.category,
          color: meta?.color ?? def?.color ?? "#6b7c74",
          icon: meta?.icon ?? def?.icon ?? "apps-outline",
          amount: r.amount,
          count: r.count,
          percentage: totalExpenses > 0 ? Math.round((r.amount / totalExpenses) * 100) : 0,
        };
      })
      .sort((a, b) => b.amount - a.amount);

    const sourceMap = new Map<string, { source: string; income: number; expenses: number; count: number }>();
    for (const r of sourceAgg) {
      const name = r._id.source || "Khác";
      const cur = sourceMap.get(name) ?? { source: name, income: 0, expenses: 0, count: 0 };
      if (r._id.direction === "income") cur.income += r.amount;
      else cur.expenses += r.amount;
      cur.count += r.count;
      sourceMap.set(name, cur);
    }
    const topSources = Array.from(sourceMap.values())
      .map((s) => ({ ...s, net: s.income - s.expenses }))
      .sort((a, b) => b.expenses + b.income - (a.expenses + a.income));

    const totalNet = totalIncome - totalExpenses;
    const savingsRate = totalIncome > 0 ? Math.round((totalNet / totalIncome) * 100) : 0;
    const avgMonthlyExpense = activeMonths > 0 ? Math.round(totalExpenses / activeMonths) : 0;

    return Response.json({
      year,
      summary: {
        totalIncome,
        totalExpenses,
        totalNet,
        savingsRate,
        avgMonthlyExpense,
        activeMonths,
        transactionCount,
      },
      months,
      topExpenseCategories,
      topSources,
    });
  } catch (error) {
    console.error("Yearly report failed", error);
    return Response.json({ error: "Could not load yearly report." }, { status: 500 });
  }
}
