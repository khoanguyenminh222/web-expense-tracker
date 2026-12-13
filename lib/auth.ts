import "server-only";

import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { ObjectId, type Collection, type Db } from "mongodb";
import { database } from "@/lib/mongodb";

const SESSION_COOKIE = "expense_session";
const SESSION_DAYS = 30;
const MAX_SESSIONS_PER_USER = 20;

type UserRecord = {
  _id: ObjectId;
  email: string;
  passwordHash: string;
  createdAt: Date;
};

type SessionRecord = {
  _id: ObjectId;
  userId: ObjectId;
  tokenHash: string;
  createdAt: Date;
  expiresAt: Date;
};

export type AuthenticatedUser = {
  id: ObjectId;
  email: string;
  sessionTokenHash: string;
};

const globalAuth = globalThis as typeof globalThis & {
  authIndexesReady?: boolean;
};

function usersCollection(db: Db): Collection<UserRecord> {
  return db.collection<UserRecord>("users");
}

function sessionsCollection(db: Db): Collection<SessionRecord> {
  return db.collection<SessionRecord>("sessions");
}

export async function ensureAuthIndexes(db: Db) {
  if (globalAuth.authIndexesReady) return;
  await Promise.all([
    usersCollection(db).createIndex({ email: 1 }, { unique: true, name: "email_unique" }),
    sessionsCollection(db).createIndex({ tokenHash: 1 }, { unique: true, name: "session_token_unique" }),
    sessionsCollection(db).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "session_expiration" }),
    sessionsCollection(db).createIndex({ userId: 1, createdAt: -1 }, { name: "session_user_createdAt" }),
  ]);
  globalAuth.authIndexesReady = true;
}

export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

function derivePasswordKey(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scryptCallback(password, salt, 64, (error, derivedKey) => {
      if (error) reject(error);
      else resolve(derivedKey as Buffer);
    });
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derivePasswordKey(password, salt);
  return `${salt.toString("base64url")}.${key.toString("base64url")}`;
}

export async function verifyPassword(password: string, encoded: string) {
  const [saltText, keyText] = encoded.split(".");
  if (!saltText || !keyText) return false;
  try {
    const salt = Buffer.from(saltText, "base64url");
    const expected = Buffer.from(keyText, "base64url");
    const actual = await derivePasswordKey(password, salt);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function hashSessionToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function requestSessionToken(request: NextRequest) {
  const authorization = request.headers.get("authorization") ?? "";
  if (authorization.toLowerCase().startsWith("bearer ")) return authorization.slice(7).trim();
  return request.cookies.get(SESSION_COOKIE)?.value ?? "";
}

export async function createSession(userId: ObjectId) {
  const db = await database();
  await ensureAuthIndexes(db);
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await sessionsCollection(db).insertOne({
    _id: new ObjectId(),
    userId,
    tokenHash: hashSessionToken(token),
    createdAt: now,
    expiresAt,
  });

  // Cap concurrent active sessions per user to prevent unbounded session accumulation
  const overflow = await sessionsCollection(db)
    .find({ userId }, { projection: { _id: 1 } })
    .sort({ createdAt: -1 })
    .skip(MAX_SESSIONS_PER_USER)
    .toArray();
  if (overflow.length > 0) {
    await sessionsCollection(db).deleteMany({ _id: { $in: overflow.map((s) => s._id) } });
  }

  return { token, expiresAt };
}

export async function getAuthenticatedUser(request: NextRequest): Promise<AuthenticatedUser | null> {
  const token = requestSessionToken(request);
  if (!token) return null;
  const db = await database();
  const tokenHash = hashSessionToken(token);
  const session = await sessionsCollection(db).findOne({ tokenHash, expiresAt: { $gt: new Date() } });
  if (!session) return null;
  const user = await usersCollection(db).findOne({ _id: session.userId }, { projection: { email: 1 } });
  if (!user) return null;
  return { id: user._id, email: user.email, sessionTokenHash: tokenHash };
}

export async function revokeSession(request: NextRequest) {
  const token = requestSessionToken(request);
  if (!token) return;
  const db = await database();
  await sessionsCollection(db).deleteOne({ tokenHash: hashSessionToken(token) });
}

export async function revokeUserSessions(
  userId: ObjectId,
  keepTokenHash?: string,
): Promise<number> {
  const db = await database();
  const filter: Record<string, unknown> = { userId };
  if (keepTokenHash) {
    filter.tokenHash = { $ne: keepTokenHash };
  }
  const result = await sessionsCollection(db).deleteMany(filter);
  return result.deletedCount ?? 0;
}

export function setSessionCookie(response: Response, token: string) {
  const maxAge = SESSION_DAYS * 24 * 60 * 60;
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  response.headers.append(
    "Set-Cookie",
    `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`,
  );
  return response;
}

export function clearSessionCookie(response: Response) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  response.headers.append(
    "Set-Cookie",
    `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`,
  );
  return response;
}

export function sessionAuthResponse(
  user: Pick<UserRecord, "_id" | "email">,
  token: string,
  client: unknown,
) {
  const response = Response.json({
    user: { id: user._id.toString(), email: user.email },
    ...(client === "mobile" ? { token } : {}),
  });
  return client === "mobile" ? response : setSessionCookie(response, token);
}

export async function migrateLegacyTransactions(db: Db, userId: ObjectId) {
  const users = usersCollection(db);
  if (await users.countDocuments() !== 1) return;
  await db.collection("transactions").updateMany(
    { userId: { $exists: false } },
    { $set: { userId } },
  );
}
