import "server-only";

import type { Db } from "mongodb";
import {
  clearRateLimitKey,
  consumeRateLimit,
  isRateLimitExceeded,
  type RateLimitPolicy,
  type RateLimitResult,
} from "@/lib/security";

type RateLimitDoc = {
  _id: string;
  count: number;
  expiresAt: Date;
  updatedAt: Date;
};

/**
 * Distributed MongoDB-backed fixed-window rate limiter.
 * Backed by the `rate_limits` collection with a TTL index on `expiresAt`
 * (created automatically in `lib/mongodb.ts`), so limits survive restarts
 * and are shared across multiple server instances / serverless workers.
 */
export async function consumePersistentRateLimit(
  db: Db,
  key: string,
  policy: RateLimitPolicy,
): Promise<RateLimitResult> {
  const col = db.collection<RateLimitDoc>("rate_limits");
  const now = new Date();
  const nextExpiresAt = new Date(now.getTime() + policy.windowMs);

  const runUpdate = () =>
    col.findOneAndUpdate(
      { _id: key },
      [
        {
          $set: {
            isExpired: {
              $or: [
                { $eq: [{ $type: "$expiresAt" }, "missing"] },
                { $lte: ["$expiresAt", now] },
              ],
            },
          },
        },
        {
          $set: {
            count: {
              $cond: ["$isExpired", 1, { $add: [{ $ifNull: ["$count", 0] }, 1] }],
            },
            expiresAt: {
              $cond: ["$isExpired", nextExpiresAt, "$expiresAt"],
            },
            updatedAt: now,
          },
        },
        { $unset: "isExpired" },
      ],
      { upsert: true, returnDocument: "after" },
    );

  try {
    let doc: RateLimitDoc | null = null;
    try {
      doc = await runUpdate();
    } catch (err) {
      // Concurrent upsert on a brand-new key can race with E11000; retry once
      const code =
        err && typeof err === "object" && "code" in err ? (err as { code?: number }).code : undefined;
      if (code === 11000) {
        doc = await runUpdate();
      } else {
        throw err;
      }
    }

    const count = doc?.count ?? 1;
    const expiresAtMs = doc?.expiresAt instanceof Date ? doc.expiresAt.getTime() : nextExpiresAt.getTime();
    const retryAfterSeconds = Math.max(1, Math.ceil((expiresAtMs - now.getTime()) / 1000));
    const allowed = count <= policy.limit;

    return {
      allowed,
      limit: policy.limit,
      remaining: Math.max(0, policy.limit - count),
      retryAfterSeconds,
    };
  } catch (err) {
    console.error("Persistent rate limit fallback to in-memory", err);
    return consumeRateLimit(key, policy);
  }
}

export async function isPersistentRateLimitExceeded(
  db: Db,
  key: string,
  policy: RateLimitPolicy,
): Promise<RateLimitResult> {
  try {
    const col = db.collection<RateLimitDoc>("rate_limits");
    const nowMs = Date.now();
    const doc = await col.findOne({ _id: key });

    if (!doc || !(doc.expiresAt instanceof Date) || doc.expiresAt.getTime() <= nowMs || doc.count < policy.limit) {
      const currentCount = doc && doc.expiresAt instanceof Date && doc.expiresAt.getTime() > nowMs ? doc.count : 0;
      return {
        allowed: true,
        limit: policy.limit,
        remaining: Math.max(0, policy.limit - currentCount),
        retryAfterSeconds: 0,
      };
    }

    return {
      allowed: false,
      limit: policy.limit,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((doc.expiresAt.getTime() - nowMs) / 1000)),
    };
  } catch (err) {
    console.error("Persistent rate limit check fallback to in-memory", err);
    return isRateLimitExceeded(key, policy);
  }
}

export async function clearPersistentRateLimit(db: Db, key: string): Promise<void> {
  clearRateLimitKey(key);
  try {
    await db.collection<RateLimitDoc>("rate_limits").deleteOne({ _id: key });
  } catch (err) {
    console.error("Clear persistent rate limit failed", err);
  }
}

export function rateLimitExceededResponse(
  rl: RateLimitResult,
  message = "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít giây.",
): Response {
  return Response.json(
    { error: message },
    {
      status: 429,
      headers: {
        "Retry-After": String(rl.retryAfterSeconds),
        "X-RateLimit-Limit": String(rl.limit),
        "X-RateLimit-Remaining": "0",
      },
    },
  );
}
