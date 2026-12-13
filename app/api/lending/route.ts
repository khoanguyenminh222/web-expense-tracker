import { getAuthenticatedUser } from "@/lib/auth";
import { buildLendingReport, fetchPersonLendingTransactions } from "@/lib/lending";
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
      const transactions = await fetchPersonLendingTransactions(
        db,
        user.id,
        personKey,
        Number.isFinite(limitParam) ? limitParam : 200,
      );
      return Response.json({ personKey, transactions });
    }

    const report = await buildLendingReport(db, user.id, { includeTransactions: true });
    return Response.json(report);
  } catch (error) {
    console.error("Lending report load failed", error);
    return Response.json({ error: "Không tải được báo cáo ứng hộ / thu nợ." }, { status: 500 });
  }
}
