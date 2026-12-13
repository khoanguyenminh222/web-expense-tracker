import "server-only";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { Collection, CreateIndexesOptions, Db, IndexSpecification, MongoClient } from "mongodb";

const APP_INDEXES_VERSION = 3;

const globalMongo = globalThis as typeof globalThis & {
  mongoClientPromise?: Promise<MongoClient>;
  appIndexesVersion?: number;
};

const requestClients = new WeakMap<object, Promise<MongoClient>>();

function isCloudflareWorkersRuntime(): boolean {
  return (
    typeof (globalThis as { WebSocketPair?: unknown }).WebSocketPair !== "undefined" ||
    (typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers")
  );
}

function createMongoClient(uri: string, isWorker: boolean): MongoClient {
  return new MongoClient(uri, {
    maxPoolSize: isWorker ? 3 : 10,
    minPoolSize: 0,
    maxIdleTimeMS: isWorker ? 5_000 : 30_000,
    connectTimeoutMS: 5_000,
    serverSelectionTimeoutMS: 5_000,
    socketTimeoutMS: 15_000,
    ...(isWorker
      ? {
          serverMonitoringMode: "poll" as const,
          heartbeatFrequencyMS: 60_000,
        }
      : {}),
  });
}

async function ensureIndexSafe(
  col: Collection,
  spec: IndexSpecification,
  options?: CreateIndexesOptions,
) {
  try {
    await col.createIndex(spec, options);
  } catch (err) {
    const code = err && typeof err === "object" && "code" in err ? (err as { code?: number }).code : undefined;
    // Code 85 (IndexOptionsConflict): an index with the exact same keys already exists under another name
    if (code === 85) return;
    throw err;
  }
}

async function ensureAppIndexes(db: Db) {
  if (globalMongo.appIndexesVersion === APP_INDEXES_VERSION) return;
  try {
    const txCol = db.collection("transactions");
    try {
      const existingIndexes = await txCol.indexes();
      for (const idx of existingIndexes) {
        const keys = Object.keys(idx.key ?? {});
        if (idx.name && keys.length === 1 && keys[0] === "sourceEventId") {
          await txCol.dropIndex(idx.name);
        }
      }
    } catch (err) {
      // Collection may not exist yet (NamespaceNotFound code 26)
      const code = err && typeof err === "object" && "code" in err ? (err as { code?: number }).code : undefined;
      if (code !== 26) {
        console.warn("Inspect/drop legacy sourceEventId index warning", err);
      }
    }

    const budgetsCol = db.collection("budgets");
    try {
      const budgetIndexes = await budgetsCol.indexes();
      for (const idx of budgetIndexes) {
        const keys = Object.keys(idx.key ?? {});
        if (idx.name && keys.length === 2 && keys.includes("userId") && keys.includes("category")) {
          await budgetsCol.dropIndex(idx.name);
        }
      }
    } catch (err) {
      const code = err && typeof err === "object" && "code" in err ? (err as { code?: number }).code : undefined;
      if (code !== 26) {
        console.warn("Inspect/drop legacy budget index warning", err);
      }
    }

    await Promise.all([
      ensureIndexSafe(
        txCol,
        { userId: 1, sourceEventId: 1 },
        { unique: true, name: "tx_user_sourceEventId_unique" },
      ),
      ensureIndexSafe(txCol, { userId: 1, occurredAt: -1 }, { name: "tx_user_occurredAt_desc" }),
      ensureIndexSafe(
        txCol,
        { userId: 1, direction: 1, occurredAt: -1 },
        { name: "tx_user_direction_occurredAt_desc" },
      ),
      ensureIndexSafe(
        txCol,
        { userId: 1, direction: 1, transferKind: 1, occurredAt: -1 },
        { name: "tx_user_dir_kind_occurredAt_desc" },
      ),
      ensureIndexSafe(txCol, { userId: 1, transferPairId: 1 }, { name: "tx_user_transferPairId" }),
      ensureIndexSafe(
        db.collection("category_rules"),
        { userId: 1, keywordKey: 1 },
        { unique: true, name: "user_rule_keyword_unique" },
      ),
      ensureIndexSafe(
        db.collection("recurring"),
        { userId: 1, dayOfMonth: 1 },
        { name: "recurring_user_day" },
      ),
      ensureIndexSafe(
        budgetsCol,
        { userId: 1, month: 1, category: 1 },
        { unique: true, name: "user_month_category_budget_unique" },
      ),
      ensureIndexSafe(
        db.collection("rate_limits"),
        { expiresAt: 1 },
        { expireAfterSeconds: 0, name: "rate_limits_ttl" },
      ),
      ensureIndexSafe(
        db.collection("web_handoffs"),
        { expiresAt: 1 },
        { expireAfterSeconds: 0, name: "web_handoffs_ttl" },
      ),
      ensureIndexSafe(
        db.collection("web_handoffs"),
        { codeHash: 1 },
        { unique: true, name: "web_handoffs_codeHash_unique" },
      ),
    ]);
    globalMongo.appIndexesVersion = APP_INDEXES_VERSION;
  } catch (err) {
    console.error("Ensure app indexes failed", err);
  }
}

function readRuntimeEnv(key: string): string | undefined {
  const fromProcess = process.env[key];
  if (typeof fromProcess === "string" && fromProcess.trim()) {
    return fromProcess.trim();
  }
  try {
    const cfEnv = getCloudflareContext().env as Record<string, unknown> | undefined;
    const fromCf = cfEnv?.[key];
    if (typeof fromCf === "string" && fromCf.trim()) {
      return fromCf.trim();
    }
  } catch {
    // Outside Cloudflare Workers request context
  }
  return undefined;
}

export async function database(): Promise<Db> {
  const uri = readRuntimeEnv("MONGODB_URI");
  if (!uri) throw new Error("MONGODB_URI is not configured in Worker runtime Variables and Secrets.");

  const dbName = readRuntimeEnv("MONGODB_DB") ?? "expense_tracker";
  const isWorker = isCloudflareWorkersRuntime();

  let client: MongoClient;
  if (isWorker) {
    // On Cloudflare Workers (workerd), TCP sockets cannot safely be shared across
    // different HTTP requests. Scope the MongoClient per-request via ExecutionContext
    // so auth + rate-limit + route handler share 1 connection within the same request.
    let ctxKey: object | null = null;
    try {
      ctxKey = getCloudflareContext().ctx as unknown as object;
    } catch {
      ctxKey = null;
    }

    if (ctxKey) {
      let pending = requestClients.get(ctxKey);
      if (!pending) {
        const fresh = createMongoClient(uri, true);
        pending = fresh.connect().catch((err) => {
          requestClients.delete(ctxKey!);
          throw err;
        });
        requestClients.set(ctxKey, pending);
      }
      client = await pending;
    } else {
      client = await createMongoClient(uri, true).connect();
    }
  } else {
    if (!globalMongo.mongoClientPromise) {
      globalMongo.mongoClientPromise = createMongoClient(uri, false)
        .connect()
        .catch((err) => {
          globalMongo.mongoClientPromise = undefined;
          throw err;
        });
    }
    client = await globalMongo.mongoClientPromise;
  }

  const db = client.db(dbName);
  await ensureAppIndexes(db);
  return db;
}

export async function transactionsCollection() {
  return (await database()).collection("transactions");
}
