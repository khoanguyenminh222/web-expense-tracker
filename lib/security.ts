type BucketEntry = {
  count: number;
  resetAt: number;
};

export type RateLimitPolicy = {
  limit: number;
  windowMs: number;
};

export type RateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
};

const MAX_BUCKETS = 10_000;

const globalSec = globalThis as typeof globalThis & {
  __kashRateBuckets?: Map<string, BucketEntry>;
  __kashLastPrune?: number;
};

function getBuckets(): Map<string, BucketEntry> {
  if (!globalSec.__kashRateBuckets) {
    globalSec.__kashRateBuckets = new Map<string, BucketEntry>();
  }
  return globalSec.__kashRateBuckets;
}

function pruneExpiredBuckets(now: number) {
  const buckets = getBuckets();
  const lastPrune = globalSec.__kashLastPrune ?? 0;
  if (now - lastPrune < 30_000 && buckets.size < MAX_BUCKETS) return;
  globalSec.__kashLastPrune = now;

  for (const [key, entry] of buckets) {
    if (entry.resetAt <= now) {
      buckets.delete(key);
    }
  }

  // Hard cap protection against memory exhaustion from rotated spoofed IPs
  if (buckets.size >= MAX_BUCKETS) {
    const excess = buckets.size - Math.floor(MAX_BUCKETS * 0.75);
    let removed = 0;
    for (const key of buckets.keys()) {
      buckets.delete(key);
      removed += 1;
      if (removed >= excess) break;
    }
  }
}

export function consumeRateLimit(key: string, policy: RateLimitPolicy): RateLimitResult {
  const now = Date.now();
  pruneExpiredBuckets(now);

  const buckets = getBuckets();
  const existing = buckets.get(key);

  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + policy.windowMs });
    return {
      allowed: true,
      limit: policy.limit,
      remaining: Math.max(0, policy.limit - 1),
      retryAfterSeconds: Math.ceil(policy.windowMs / 1000),
    };
  }

  if (existing.count >= policy.limit) {
    return {
      allowed: false,
      limit: policy.limit,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    limit: policy.limit,
    remaining: Math.max(0, policy.limit - existing.count),
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

export function isRateLimitExceeded(key: string, policy: RateLimitPolicy): RateLimitResult {
  const now = Date.now();
  const existing = getBuckets().get(key);
  if (!existing || existing.resetAt <= now || existing.count < policy.limit) {
    return {
      allowed: true,
      limit: policy.limit,
      remaining: Math.max(0, policy.limit - (existing && existing.resetAt > now ? existing.count : 0)),
      retryAfterSeconds: 0,
    };
  }
  return {
    allowed: false,
    limit: policy.limit,
    remaining: 0,
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

export function clearRateLimitKey(key: string) {
  getBuckets().delete(key);
}

export function extractClientIp(headers: Headers): string {
  const cfIp = headers.get("cf-connecting-ip");
  if (cfIp && cfIp.trim()) return cfIp.trim().slice(0, 64);
  const realIp = headers.get("x-real-ip");
  if (realIp && realIp.trim()) return realIp.trim().slice(0, 64);
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  return "local";
}

export function isSameOriginWriteAllowed(headers: Headers, method: string): boolean {
  const upper = method.toUpperCase();
  if (upper === "GET" || upper === "HEAD" || upper === "OPTIONS") return true;

  // Mobile native clients authenticate via Authorization: Bearer (not browser cookies)
  const auth = headers.get("authorization") ?? "";
  if (auth.toLowerCase().startsWith("bearer ")) return true;

  const origin = headers.get("origin");
  if (!origin) return true; // Non-browser clients / same-origin server fetches without Origin

  const host = (headers.get("x-forwarded-host") || headers.get("host") || "").trim().toLowerCase();
  if (!host) return false;

  try {
    const originHost = new URL(origin).host.toLowerCase();
    return originHost === host;
  } catch {
    return false;
  }
}

export const RATE_POLICIES = {
  auth: { limit: 12, windowMs: 60_000 },
  register: { limit: 10, windowMs: 60 * 60_000 },
  loginFailPerEmail: { limit: 8, windowMs: 15 * 60_000 },
  heavy: { limit: 18, windowMs: 60_000 },
  write: { limit: 75, windowMs: 60_000 },
  read: { limit: 150, windowMs: 60_000 },
} as const;

export const MAX_API_BODY_BYTES = 64 * 1024; // 64 KB
