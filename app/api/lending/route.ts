import { getAuthenticatedUser } from "@/lib/auth";
import { buildLendingReport, fetchPersonLendingTransactions, type DebtSide } from "@/lib/lending";
import { database } from "@/lib/mongodb";
import type { NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return Response.json({ error: "Unauthenticated." }, { status: 401 });

    const db = await database();
    const personKey = request.nextUrl.searchParams.get("person");
    if (personKey) {
      const limitParam = Number(request.nextUrl.searchParams.get("limit") ?? 200);
      const rawSide = request.nextUrl.searchParams.get("side") ?? request.nextUrl.searchParams.get("mode");
      const side: DebtSide =
        rawSide === "borrow" || rawSide === "payable"
          ? "borrow"
          : rawSide === "hold" || rawSide === "holding"
            ? "hold"
            : "lend";
      const transactions = await fetchPersonLendingTransactions(
        db,
        user.id,
        personKey,
        Number.isFinite(limitParam) ? limitParam : 200,
        side,
      );
      return Response.json({ personKey, side, transactions });
    }

    const report = await buildLendingReport(db, user.id, { includeTransactions: true });
    return Response.json(report);
  } catch (error) {
    console.error("Lending report load failed", error);
    return Response.json({ error: "Không tải được báo cáo vay & cho vay." }, { status: 500 });
  }
}
