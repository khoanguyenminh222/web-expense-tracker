import {
  createSession,
  ensureAuthIndexes,
  normalizeEmail,
  sessionAuthResponse,
  verifyPassword,
} from "@/lib/auth";
import { database } from "@/lib/mongodb";
import {
  clearPersistentRateLimit,
  consumePersistentRateLimit,
  isPersistentRateLimitExceeded,
  rateLimitExceededResponse,
} from "@/lib/rateLimitStore";
import { RATE_POLICIES, extractClientIp } from "@/lib/security";
import { ObjectId } from "mongodb";

type UserRecord = { _id: ObjectId; email: string; passwordHash: string };

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Dữ liệu đăng nhập không hợp lệ." }, { status: 400 });
  }

  if (!body || typeof body !== "object") return Response.json({ error: "Dữ liệu đăng nhập không hợp lệ." }, { status: 400 });
  const payload = body as Record<string, unknown>;
  const email = normalizeEmail(payload.email);
  const password = typeof payload.password === "string" ? payload.password : "";
  if (!email || !password || password.length > 128) {
    return Response.json({ error: "Email hoặc mật khẩu không đúng." }, { status: 401 });
  }

  try {
    const ip = extractClientIp(request.headers);
    const failKey = `login_fail:${email}:${ip}`;
    const db = await database();

    const ipRl = await consumePersistentRateLimit(db, `auth_ip:${ip}`, RATE_POLICIES.auth);
    if (!ipRl.allowed) {
      return rateLimitExceededResponse(
        ipRl,
        "Quá nhiều yêu cầu đăng nhập từ địa chỉ này. Vui lòng thử lại sau ít phút.",
      );
    }

    const preCheck = await isPersistentRateLimitExceeded(db, failKey, RATE_POLICIES.loginFailPerEmail);
    if (!preCheck.allowed) {
      return rateLimitExceededResponse(
        preCheck,
        "Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau ít phút.",
      );
    }

    await ensureAuthIndexes(db);
    const user = await db.collection<UserRecord>("users").findOne({ email });
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      const rl = await consumePersistentRateLimit(db, failKey, RATE_POLICIES.loginFailPerEmail);
      if (!rl.allowed || rl.remaining === 0) {
        return rateLimitExceededResponse(
          rl,
          "Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau 15 phút.",
        );
      }
      return Response.json({ error: "Email hoặc mật khẩu không đúng." }, { status: 401 });
    }
    await clearPersistentRateLimit(db, failKey);
    const { token } = await createSession(user._id);
    return sessionAuthResponse(user, token, payload.client);
  } catch (error) {
    const detail =
      error instanceof Error ? `${error.name}: ${error.message}\n${error.stack ?? ""}` : String(error);
    console.error("Account login failed:", detail);
    return Response.json({ error: "Không thể đăng nhập lúc này." }, { status: 500 });
  }
}
