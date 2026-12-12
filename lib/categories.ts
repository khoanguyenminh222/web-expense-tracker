import "server-only";

import { ObjectId, type Db } from "mongodb";
import { EXPENSE_CATEGORIES, type CategoryDirection } from "@/lib/finance";

export type UserCategory = {
  _id: ObjectId;
  userId: ObjectId;
  id: string;
  label: string;
  labelKey: string;
  color: string;
  icon?: string;
  direction?: CategoryDirection;
  system: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export async function ensureDefaultCategories(db: Db, userId: ObjectId) {
  const collection = db.collection<UserCategory>("categories");
  await Promise.all([
    collection.createIndex({ userId: 1, id: 1 }, { unique: true, name: "user_category_id_unique" }),
    collection.createIndex({ userId: 1, labelKey: 1 }, { unique: true, name: "user_category_label_unique" }),
  ]);

  const now = new Date();
  await collection.bulkWrite(
    EXPENSE_CATEGORIES.map((category) => ({
      updateOne: {
        filter: { userId, id: category.id },
        update: {
          $setOnInsert: {
            _id: new ObjectId(),
            userId,
            id: category.id,
            label: category.label,
            labelKey: category.label.toLowerCase(),
            color: category.color,
            icon: category.icon,
            direction: category.direction,
            system: true,
            createdAt: now,
            updatedAt: now,
          },
        },
        upsert: true,
      },
    })),
  );
}
