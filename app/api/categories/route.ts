import { getAuthenticatedUser } from "@/lib/auth";
import { ensureDefaultCategories, type UserCategory } from "@/lib/categories";
import {
  isValidCategoryDirection,
  isValidCategoryIcon,
  type CategoryDirection,
} from "@/lib/finance";
import { database } from "@/lib/mongodb";
import { ObjectId } from "mongodb";
import type { NextRequest } from "next/server";

function validLabel(value: unknown): value is string {
  return typeof value === "string" && value.trim().length >= 2 && value.trim().length <= 32;
}

function validColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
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
      return Response.json({ error: "Invalid category." }, { status: 400 });
    }
    const { label, color, icon, direction } = payload as Record<string, unknown>;
    if (!validLabel(label) || !validColor(color)) {
      return Response.json({ error: "Tên danh mục (2–32 ký tự) hoặc màu sắc không hợp lệ." }, { status: 400 });
    }

    const safeIcon = isValidCategoryIcon(icon) ? icon : "pricetag-outline";
    const safeDirection: CategoryDirection = isValidCategoryDirection(direction) ? direction : "expense";

    const db = await database();
    await ensureDefaultCategories(db, user.id);
    const collection = db.collection<UserCategory>("categories");
    const customCount = await collection.countDocuments({ userId: user.id, system: false });
    if (customCount >= 80) {
      return Response.json(
        { error: "Đã đạt giới hạn tối đa 80 danh mục tùy chỉnh." },
        { status: 400 },
      );
    }
    const cleanLabel = label.trim();
    const labelKey = cleanLabel.toLocaleLowerCase("vi-VN");
    if (await collection.findOne({ userId: user.id, labelKey })) {
      return Response.json({ error: "Tên danh mục này đã tồn tại." }, { status: 409 });
    }

    const category = {
      _id: new ObjectId(),
      userId: user.id,
      id: `custom_${new ObjectId().toHexString()}`,
      label: cleanLabel,
      labelKey,
      color,
      icon: safeIcon,
      direction: safeDirection,
      system: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    } satisfies UserCategory;

    await collection.insertOne(category);
    return Response.json(
      {
        category: {
          id: category.id,
          label: category.label,
          color: category.color,
          icon: category.icon,
          direction: category.direction,
          system: false,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Category creation failed", error);
    return Response.json({ error: "Could not create category." }, { status: 500 });
  }
}
