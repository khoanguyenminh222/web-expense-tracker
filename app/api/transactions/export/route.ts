import { getAuthenticatedUser } from "@/lib/auth";
import { ensureDefaultCategories, type UserCategory } from "@/lib/categories";
import { getMonthWindow } from "@/lib/finance";
import { database } from "@/lib/mongodb";
import { consumePersistentRateLimit, rateLimitExceededResponse } from "@/lib/rateLimitStore";
import { RATE_POLICIES } from "@/lib/security";
import type { NextRequest } from "next/server";

function csvCell(val: unknown): string {
  let s = String(val ?? "");
  // Prevent CSV/Excel formula injection (=, +, -, @, tab, CR at cell start)
  if (/^[\t\r\n]*[=+\-@]/.test(s)) {
    s = `'${s}`;
  }
  return `"${s.replace(/"/g, '""')}"`;
}

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return Response.json({ error: "Unauthenticated." }, { status: 401 });

    const monthParam = request.nextUrl.searchParams.get("month");
    const yearParam = request.nextUrl.searchParams.get("year");
    const offset = 7 * 60 * 60 * 1000;

    let start: Date;
    let end: Date;
    let fileLabel: string;

    if (yearParam && /^\d{4}$/.test(yearParam)) {
      const y = Number(yearParam);
      start = new Date(Date.UTC(y, 0, 1) - offset);
      end = new Date(Date.UTC(y + 1, 0, 1) - offset);
      fileLabel = `nam-${y}`;
    } else {
      const win = getMonthWindow(monthParam);
      start = win.monthStart;
      end = win.nextMonthStart;
      fileLabel = win.month;
    }

    const db = await database();
    const rl = await consumePersistentRateLimit(
      db,
      `export:${user.id.toHexString()}`,
      RATE_POLICIES.heavy,
    );
    if (!rl.allowed) {
      return rateLimitExceededResponse(rl, "Bạn xuất báo cáo quá nhanh. Vui lòng thử lại sau ít giây.");
    }
    await ensureDefaultCategories(db, user.id);
    const [rows, cats] = await Promise.all([
      db
        .collection("transactions")
        .find({ userId: user.id, occurredAt: { $gte: start, $lt: end } })
        .sort({ occurredAt: -1 })
        .limit(5000)
        .toArray(),
      db.collection<UserCategory>("categories").find({ userId: user.id }).toArray(),
    ]);

    const catMap = new Map(cats.map((c) => [c.id, c.label]));
    const dirLabel = (dir: string, transferKind?: unknown) => {
      if (dir === "income") return "Tiền vào";
      if (dir === "transfer") {
        if (transferKind === "lend") return "Ứng hộ / Cho vay";
        if (transferKind === "repay") return "Hoàn tiền / Thu nợ";
        if (transferKind === "borrow") return "Đi vay / Mượn tiền";
        if (transferKind === "payback") return "Trả nợ đã vay";
        if (transferKind === "hold_in") return "Nhận cầm hộ / Rút hộ";
        if (transferKind === "hold_out") return "Giao lại / Chuyển hộ";
        if (transferKind === "hold_keep") return "Giữ lại tiền cầm hộ (không trừ ví)";
        if (transferKind === "exclude") return "Không tính Thu/Chi";
        return "Chuyển nội bộ";
      }
      return "Tiền ra";
    };

    const dtFmt = new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });

    const header = [
      "Ngày giờ",
      "Loại",
      "Số tiền (VND)",
      "Danh mục",
      "Ngân hàng / Ví",
      "Đối tượng",
      "Nội dung tin nhắn",
      "Ghi chú",
    ].join(",");

    const lines = rows.map((r) => {
      const dateStr = r.occurredAt instanceof Date ? dtFmt.format(r.occurredAt) : String(r.occurredAt ?? "");
      return [
        csvCell(dateStr),
        csvCell(dirLabel(String(r.direction), r.transferKind)),
        Number(r.amount) || 0,
        csvCell(catMap.get(String(r.category ?? "other")) ?? String(r.category ?? "Khác")),
        csvCell(r.source ?? ""),
        csvCell(r.counterpartyName ?? ""),
        csvCell(r.message ?? ""),
        csvCell(r.note ?? ""),
      ].join(",");
    });

    // UTF-8 BOM so Excel displays Vietnamese characters cleanly
    const csv = "\uFEFF" + [header, ...lines].join("\r\n");

    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="chi-tieu-${fileLabel}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("CSV export failed", error);
    return Response.json({ error: "Could not export CSV." }, { status: 500 });
  }
}
