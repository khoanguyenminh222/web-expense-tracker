import { NextResponse, type NextRequest } from "next/server";
import {
  MAX_API_BODY_BYTES,
  RATE_POLICIES,
  consumeRateLimit,
  extractClientIp,
  isSameOriginWriteAllowed,
} from "@/lib/security";

const isProd = process.env.NODE_ENV === "production";

function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function buildPageCsp(nonce: string, isHttps: boolean): string {
  // Production: strict nonce + strict-dynamic (NO 'unsafe-inline', NO 'unsafe-eval' in script-src).
  // Development: allow HMR / Fast Refresh eval & inline scripts locally only.
  const scriptSrc = isProd
    ? `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`
    : `script-src 'self' 'nonce-${nonce}' 'unsafe-eval' 'unsafe-inline'`;

  return [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isProd && isHttps ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

const API_CSP = "default-src 'none'; frame-ancestors 'none'";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (!pathname.startsWith("/api/")) {
    const nonce = generateNonce();
    const isHttps =
      request.nextUrl.protocol === "https:" ||
      request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https";
    const cspHeader = buildPageCsp(nonce, isHttps);
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-nonce", nonce);
    requestHeaders.set("content-security-policy", cspHeader);

    const response = NextResponse.next({
      request: {
        headers: requestHeaders,
      },
    });
    response.headers.set("Content-Security-Policy", cspHeader);
    return response;
  }

  const method = request.method.toUpperCase();

  // 1. CSRF Origin check for cookie-based state-changing browser requests
  if (!isSameOriginWriteAllowed(request.headers, method)) {
    return NextResponse.json(
      { error: "Yêu cầu không hợp lệ (Origin không khớp)." },
      { status: 403, headers: { "Content-Security-Policy": API_CSP } },
    );
  }

  // 2. Reject oversized request payloads early to prevent memory exhaustion / DoS
  if (method === "POST" || method === "PUT" || method === "PATCH") {
    const contentLength = Number(request.headers.get("content-length") ?? 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_API_BODY_BYTES) {
      return NextResponse.json(
        { error: "Dữ liệu gửi lên quá lớn (tối đa 64 KB)." },
        { status: 413, headers: { "Content-Security-Policy": API_CSP } },
      );
    }
  }

  // 3. L1 fast per-process burst shield (L2 distributed MongoDB rate limits run in API route handlers)
  const ip = extractClientIp(request.headers);
  let bucket = "read";
  let policy: { limit: number; windowMs: number } = RATE_POLICIES.read;

  if (pathname === "/api/auth/login" || pathname === "/api/auth/register") {
    bucket = "auth";
    policy = RATE_POLICIES.auth;
  } else if (pathname === "/api/transactions/export" || pathname === "/api/yearly") {
    bucket = "heavy";
    policy = RATE_POLICIES.heavy;
  } else if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    bucket = "write";
    policy = RATE_POLICIES.write;
  }

  const rl = consumeRateLimit(`${bucket}:${ip}`, policy);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít giây." },
      {
        status: 429,
        headers: {
          "Retry-After": String(rl.retryAfterSeconds),
          "X-RateLimit-Limit": String(rl.limit),
          "X-RateLimit-Remaining": "0",
          "Content-Security-Policy": API_CSP,
        },
      },
    );
  }

  const response = NextResponse.next();
  response.headers.set("X-RateLimit-Limit", String(rl.limit));
  response.headers.set("X-RateLimit-Remaining", String(rl.remaining));
  response.headers.set("Content-Security-Policy", API_CSP);
  return response;
}

export const config = {
  matcher: [
    "/api/:path*",
    {
      source: "/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
