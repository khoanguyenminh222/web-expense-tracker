import {
  createSession,
  ensureAuthIndexes,
  hashPassword,
  migrateLegacyTransactions,
  normalizeEmail,
  sessionAuthResponse,
} from "@/lib/auth";
import { ensureDefaultCategories } from "@/lib/categories";
import { database } from "@/lib/mongodb";
import { consumePersistentRateLimit, rateLimitExceededResponse } from "@/lib/rateLimitStore";
import { RATE_POLICIES, extractClientIp } from "@/lib/security";
import { ObjectId } from "mongodb";

type UserRecord = { _id: import("mongodb").ObjectId; email: string; passwordHash: string; createdAt: Date };

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Dữ liệu đăng ký không hợp lệ." }, { status: 400 });
  }

  if (!body || typeof body !== "object") return Response.json({ error: "Dữ liệu đăng ký không hợp lệ." }, { status: 400 });
  const payload = body as Record<string, unknown>;
  const email = normalizeEmail(payload.email);
  const password = typeof payload.password === "string" ? payload.password : "";
  if (!email) return Response.json({ error: "Email không hợp lệ." }, { status: 400 });
  if (password.length < 10 || password.length > 128) {
    return Response.json({ error: "Mật khẩu cần có từ 10 đến 128 ký tự." }, { status: 400 });
  }

  try {
    const db = await database();
    const ip = extractClientIp(request.headers);
    const rl = await consumePersistentRateLimit(db, `register_ip:${ip}`, RATE_POLICIES.register);
    if (!rl.allowed) {
      return rateLimitExceededResponse(
        rl,
        "Bạn đã tạo quá nhiều tài khoản trong thời gian ngắn. Vui lòng thử lại sau.",
      );
    }
    await ensureAuthIndexes(db);
    const user: UserRecord = {
      _id: new ObjectId(),
      email,
      passwordHash: await hashPassword(password),
      createdAt: new Date(),
    };
    try {
      await db.collection<UserRecord>("users").insertOne(user);
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === 11000) {
        return Response.json({ error: "Email này đã có tài khoản." }, { status: 409 });
      }
      throw error;
    }

    await ensureDefaultCategories(db, user._id);
    await migrateLegacyTransactions(db, user._id);
    const { token } = await createSession(user._id);
    return sessionAuthResponse(user, token, payload.client);
  } catch (error) {
    console.error("Account registration failed", error);
    return Response.json({ error: "Không thể tạo tài khoản lúc này." }, { status: 500 });
  }
}
