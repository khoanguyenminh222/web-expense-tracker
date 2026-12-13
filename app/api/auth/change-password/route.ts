import { getAuthenticatedUser, hashPassword, verifyPassword } from "@/lib/auth";
import { database } from "@/lib/mongodb";
import { consumePersistentRateLimit, rateLimitExceededResponse } from "@/lib/rateLimitStore";
import { RATE_POLICIES } from "@/lib/security";
import type { NextRequest } from "next/server";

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
      return Response.json({ error: "Dữ liệu không hợp lệ." }, { status: 400 });
    }

    const { currentPassword, newPassword, revokeOtherSessions } = payload as Record<string, unknown>;
    if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
      return Response.json({ error: "Vui lòng nhập mật khẩu hiện tại và mật khẩu mới." }, { status: 400 });
    }
    if (newPassword.length < 10 || newPassword.length > 128) {
      return Response.json({ error: "Mật khẩu mới cần từ 10 đến 128 ký tự." }, { status: 400 });
    }
    if (newPassword === currentPassword) {
      return Response.json({ error: "Mật khẩu mới phải khác mật khẩu hiện tại." }, { status: 400 });
    }

    const db = await database();
    const rl = await consumePersistentRateLimit(
      db,
      `change_pw:${user.id.toHexString()}`,
      RATE_POLICIES.auth,
    );
    if (!rl.allowed) {
      return rateLimitExceededResponse(rl);
    }

    const userDoc = await db.collection<{ _id: typeof user.id; passwordHash: string }>("users").findOne(
      { _id: user.id },
      { projection: { passwordHash: 1 } },
    );
    if (!userDoc || !(await verifyPassword(currentPassword, userDoc.passwordHash))) {
      return Response.json({ error: "Mật khẩu hiện tại không đúng." }, { status: 400 });
    }

    const nextHash = await hashPassword(newPassword);
    await db.collection("users").updateOne(
      { _id: user.id },
      { $set: { passwordHash: nextHash, updatedAt: new Date() } },
    );

    let revokedCount = 0;
    if (revokeOtherSessions !== false) {
      const del = await db.collection("sessions").deleteMany({
        userId: user.id,
        tokenHash: { $ne: user.sessionTokenHash },
      });
      revokedCount = del.deletedCount ?? 0;
    }

    return Response.json({ ok: true, revokedCount });
  } catch (error) {
    console.error("Change password failed", error);
    return Response.json({ error: "Không thể đổi mật khẩu lúc này." }, { status: 500 });
  }
}
