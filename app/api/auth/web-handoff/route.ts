import { createHash, randomBytes } from "node:crypto";
import { createSession, getAuthenticatedUser, setSessionCookie } from "@/lib/auth";
import { database } from "@/lib/mongodb";
import { consumePersistentRateLimit, rateLimitExceededResponse } from "@/lib/rateLimitStore";
import { RATE_POLICIES } from "@/lib/security";
import { ObjectId } from "mongodb";
import type { NextRequest } from "next/server";

const HANDOFF_TTL_MS = 60_000; // 60 seconds, single-use

type WebHandoffDoc = {
  _id: ObjectId;
  userId: ObjectId;
  codeHash: string;
  createdAt: Date;
  expiresAt: Date;
};

function hashCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

function resolvePublicOrigin(request: NextRequest): string {
  const fwdHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = fwdHost || request.headers.get("host")?.trim();
  const fwdProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const proto = fwdProto || (request.nextUrl.protocol === "https:" ? "https" : "http");
  if (host) return `${proto}://${host}`;
  return request.nextUrl.origin;
}

/**
 * POST /api/auth/web-handoff
 * Authenticated mobile app requests a short-lived (60s), single-use handoff code
 * to open the web dashboard already signed in without exposing the Bearer token in a URL.
 */
export async function POST(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return Response.json({ error: "Unauthenticated." }, { status: 401 });

    const db = await database();
    const rl = await consumePersistentRateLimit(
      db,
      `web_handoff:${user.id.toHexString()}`,
      RATE_POLICIES.auth,
    );
    if (!rl.allowed) {
      return rateLimitExceededResponse(rl, "Bạn tạo liên kết đăng nhập quá nhanh. Thử lại sau ít giây.");
    }

    const code = randomBytes(32).toString("base64url");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + HANDOFF_TTL_MS);

    await db.collection<WebHandoffDoc>("web_handoffs").insertOne({
      _id: new ObjectId(),
      userId: user.id,
      codeHash: hashCode(code),
      createdAt: now,
      expiresAt,
    });

    return Response.json(
      {
        code,
        expiresInSeconds: Math.floor(HANDOFF_TTL_MS / 1000),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Create web handoff failed:", error instanceof Error ? error.message : String(error));
    return Response.json({ error: "Không tạo được liên kết mở web." }, { status: 500 });
  }
}

/**
 * GET /api/auth/web-handoff?code=<one-time-code>
 * Atomically burns the single-use code, sets the HttpOnly Secure session cookie,
 * and redirects cleanly to `/` so no code or token remains in the browser URL bar.
 */
export async function GET(request: NextRequest) {
  const origin = resolvePublicOrigin(request);
  const redirectHome = () =>
    new Response(null, {
      status: 302,
      headers: {
        Location: `${origin}/`,
        "Cache-Control": "no-store, private",
        "Referrer-Policy": "no-referrer",
      },
    });

  const code = (request.nextUrl.searchParams.get("code") ?? "").trim();
  if (code.length < 32 || code.length > 128 || !/^[A-Za-z0-9_-]+$/.test(code)) {
    return redirectHome();
  }

  try {
    const db = await database();
    const consumed = await db.collection<WebHandoffDoc>("web_handoffs").findOneAndDelete({
      codeHash: hashCode(code),
      expiresAt: { $gt: new Date() },
    });

    if (!consumed) {
      return redirectHome();
    }

    const { token } = await createSession(consumed.userId);
    const response = redirectHome();
    return setSessionCookie(response, token);
  } catch (error) {
    console.error("Consume web handoff failed:", error instanceof Error ? error.message : String(error));
    return redirectHome();
  }
}
