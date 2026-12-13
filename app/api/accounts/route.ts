import { getAuthenticatedUser } from "@/lib/auth";
import { ensureDefaultAccounts, toNameKey, type UserAccountDoc } from "@/lib/accounts";
import { inferAccountMeta, isValidAccountType } from "@/lib/sources";
import { database } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import type { NextRequest } from "next/server";

function validName(value: unknown): value is string {
  return typeof value === "string" && value.trim().length >= 2 && value.trim().length <= 60;
}

function validColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return Response.json({ error: "Unauthenticated." }, { status: 401 });

    const db = await database();
    await ensureDefaultAccounts(db, user.id);

    const rows = await db
      .collection<UserAccountDoc>("accounts")
      .find(
        { userId: user.id, active: { $ne: false } },
        { projection: { _id: 0, userId: 0, nameKey: 0, createdAt: 0, updatedAt: 0 } },
      )
      .sort({ isDefault: -1, name: 1 })
      .toArray();

    return Response.json({ accounts: rows });
  } catch (error) {
    console.error("Accounts load failed", error);
    return Response.json({ error: "Could not load accounts." }, { status: 500 });
  }
}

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
      return Response.json({ error: "Invalid account payload." }, { status: 400 });
    }
    const { name, type, color, initialBalance } = payload as Record<string, unknown>;
    if (!validName(name)) {
      return Response.json({ error: "Tên tài khoản / ví phải từ 2–60 ký tự." }, { status: 400 });
    }
    const safeInitial =
      initialBalance === undefined || initialBalance === null || initialBalance === ""
        ? 0
        : Math.round(Number(initialBalance));
    if (!Number.isSafeInteger(safeInitial) || Math.abs(safeInitial) > 100_000_000_000_000) {
      return Response.json({ error: "Số dư ban đầu không hợp lệ." }, { status: 400 });
    }

    const cleanName = name.trim();
    const inferred = inferAccountMeta(cleanName);
    const safeType = isValidAccountType(type) ? type : inferred.type;
    const safeColor = validColor(color) ? color : inferred.color;
    const nameKey = toNameKey(cleanName);

    const db = await database();
    await ensureDefaultAccounts(db, user.id);
    const collection = db.collection<UserAccountDoc>("accounts");

    const existing = await collection.findOne({ userId: user.id, nameKey });
    if (!existing) {
      const accCount = await collection.countDocuments({ userId: user.id, active: { $ne: false } });
      if (accCount >= 50) {
        return Response.json(
          { error: "Đã đạt giới hạn tối đa 50 tài khoản / ví." },
          { status: 400 },
        );
      }
    }
    if (existing) {
      if (!existing.active) {
        await collection.updateOne(
          { _id: existing._id },
          { $set: { active: true, type: safeType, color: safeColor, updatedAt: new Date() } },
        );
      }
      return Response.json({
        account: {
          id: existing.id,
          name: existing.name,
          type: existing.active ? existing.type : safeType,
          color: existing.active ? existing.color : safeColor,
          isDefault: Boolean(existing.isDefault),
          active: true,
        },
        existed: true,
      });
    }

    const now = new Date();
    const doc: UserAccountDoc = {
      _id: new ObjectId(),
      userId: user.id,
      id: `acc_${new ObjectId().toHexString()}`,
      name: cleanName,
      nameKey,
      type: safeType,
      color: safeColor,
      initialBalance: safeInitial,
      isDefault: false,
      active: true,
      createdAt: now,
      updatedAt: now,
    };
    await collection.insertOne(doc);

    return Response.json(
      {
        account: {
          id: doc.id,
          name: doc.name,
          type: doc.type,
          color: doc.color,
          initialBalance: doc.initialBalance ?? 0,
          currentBalance: doc.initialBalance ?? 0,
          isDefault: false,
          active: true,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Account creation failed", error);
    return Response.json({ error: "Could not create account." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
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
      return Response.json({ error: "Invalid payload." }, { status: 400 });
    }
    const { id, initialBalance, type, color } = payload as Record<string, unknown>;
    if (typeof id !== "string" || !id) {
      return Response.json({ error: "Account ID is required." }, { status: 400 });
    }

    const updates: Partial<UserAccountDoc> = { updatedAt: new Date() };
    if (initialBalance !== undefined) {
      const num = Math.round(Number(initialBalance));
      if (!Number.isSafeInteger(num) || Math.abs(num) > 100_000_000_000_000) {
        return Response.json({ error: "Số dư ban đầu không hợp lệ." }, { status: 400 });
      }
      updates.initialBalance = num;
    }
    if (isValidAccountType(type)) updates.type = type;
    if (validColor(color)) updates.color = color;

    const db = await database();
    await ensureDefaultAccounts(db, user.id);
    const result = await db
      .collection<UserAccountDoc>("accounts")
      .updateOne({ userId: user.id, id }, { $set: updates });

    if (result.matchedCount === 0) {
      return Response.json({ error: "Account not found." }, { status: 404 });
    }
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Account update failed", error);
    return Response.json({ error: "Could not update account." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) return Response.json({ error: "Unauthenticated." }, { status: 401 });

    const id = request.nextUrl.searchParams.get("id") ?? "";
    if (!id || id === "acc_cash") {
      return Response.json({ error: "Không thể xóa ví Tiền mặt mặc định." }, { status: 400 });
    }

    const db = await database();
    const result = await db
      .collection<UserAccountDoc>("accounts")
      .updateOne(
        { userId: user.id, id, isDefault: { $ne: true }, active: { $ne: false } },
        { $set: { active: false, updatedAt: new Date() } },
      );

    if (result.matchedCount === 0) {
      return Response.json({ error: "Account not found." }, { status: 404 });
    }
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Account delete failed", error);
    return Response.json({ error: "Could not delete account." }, { status: 500 });
  }
}
