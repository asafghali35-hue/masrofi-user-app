import { and, desc, eq, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import {
  activationRequests,
  deviceRequests,
  InsertUser,
  passwordResetRequests,
  users,
} from "../drizzle/schema";
import { ENV } from "./_core/env";

let _db: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch {
      console.warn("[Database] Failed to connect");
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) return;
  const values: InsertUser = {
    openId: user.openId,
    lastSignedIn: user.lastSignedIn ?? new Date(),
  };
  const updateSet: Record<string, unknown> = {
    lastSignedIn: user.lastSignedIn ?? new Date(),
  };
  for (const field of ["name", "email", "loginMethod", "role"] as const) {
    if (user[field] !== undefined) {
      values[field] = user[field] as never;
      updateSet[field] = user[field];
    }
  }
  if (user.openId === ENV.ownerOpenId) {
    values.role = "admin";
    updateSet.role = "admin";
  }
  await db
    .insert(users)
    .values(values)
    .onDuplicateKeyUpdate({ set: updateSet });
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db
    .select()
    .from(users)
    .where(eq(users.openId, openId))
    .limit(1);
  return result[0];
}
export async function getUserByUsername(username: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db
    .select()
    .from(users)
    .where(eq(users.username, username))
    .limit(1);
  return result[0];
}
export async function getUserByEmail(email: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db
    .select()
    .from(users)
    .where(eq(users.email, email.trim().toLowerCase()))
    .limit(1);
  return result[0];
}
export async function getUserById(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return result[0];
}
export async function createLocalUser(input: InsertUser) {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable");
  await db.insert(users).values(input);
  return getUserByUsername(input.username ?? "");
}
export async function updateUser(id: number, values: Partial<InsertUser>) {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable");
  await db.update(users).set(values).where(eq(users.id, id));
  return getUserById(id);
}
export async function createActivationRequest(
  userId: number,
  durationDays: number,
) {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable");
  await db.insert(activationRequests).values({ userId, durationDays });
}
export async function listActivationRequests() {
  const db = await getDb();
  if (!db) return [];
  return db
    .select({ request: activationRequests, user: users })
    .from(activationRequests)
    .leftJoin(users, eq(activationRequests.userId, users.id))
    .orderBy(desc(activationRequests.requestedAt));
}
export async function getActivationRequest(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db
    .select()
    .from(activationRequests)
    .where(eq(activationRequests.id, id))
    .limit(1);
  return rows[0];
}
export async function updateActivationRequest(
  id: number,
  values: Partial<typeof activationRequests.$inferInsert>,
) {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable");
  await db
    .update(activationRequests)
    .set(values)
    .where(eq(activationRequests.id, id));
  return getActivationRequest(id);
}
export async function getPendingDeviceRequest(
  userId: number,
  deviceId: string,
) {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db
    .select()
    .from(deviceRequests)
    .where(
      and(
        eq(deviceRequests.userId, userId),
        eq(deviceRequests.deviceId, deviceId),
        eq(deviceRequests.status, "pending"),
      ),
    )
    .limit(1);
  return rows[0];
}
export async function createDeviceRequest(userId: number, deviceId: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable");
  await db.insert(deviceRequests).values({ userId, deviceId });
}

export async function listPendingDeviceRequests() {
  const db = await getDb();
  if (!db) return [];
  return db
    .select({ request: deviceRequests, user: users })
    .from(deviceRequests)
    .leftJoin(users, eq(deviceRequests.userId, users.id))
    .where(eq(deviceRequests.status, "pending"))
    .orderBy(desc(deviceRequests.requestedAt));
}
export async function getDeviceRequest(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db
    .select()
    .from(deviceRequests)
    .where(eq(deviceRequests.id, id))
    .limit(1);
  return rows[0];
}
export async function updateDeviceRequest(
  id: number,
  values: Partial<typeof deviceRequests.$inferInsert>,
) {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable");
  await db.update(deviceRequests).set(values).where(eq(deviceRequests.id, id));
  return getDeviceRequest(id);
}

export async function createPasswordResetRequest(
  userId: number,
  codeHash: string,
  codeForAdmin: string,
  expiresAt: Date,
) {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable");
  await db
    .insert(passwordResetRequests)
    .values({ userId, codeHash, codeForAdmin, expiresAt });
  const rows = await db
    .select()
    .from(passwordResetRequests)
    .where(
      and(
        eq(passwordResetRequests.userId, userId),
        eq(passwordResetRequests.codeHash, codeHash),
      ),
    )
    .orderBy(desc(passwordResetRequests.requestedAt))
    .limit(1);
  return rows[0];
}
export async function listPendingPasswordResetRequests() {
  const db = await getDb();
  if (!db) return [];
  return db
    .select({ request: passwordResetRequests, user: users })
    .from(passwordResetRequests)
    .leftJoin(users, eq(passwordResetRequests.userId, users.id))
    .where(
      or(
        eq(passwordResetRequests.status, "pending"),
        eq(passwordResetRequests.status, "approved"),
      ),
    )
    .orderBy(desc(passwordResetRequests.requestedAt));
}
export async function getPasswordResetRequest(id: number) {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db
    .select()
    .from(passwordResetRequests)
    .where(eq(passwordResetRequests.id, id))
    .limit(1);
  return rows[0];
}
export async function updatePasswordResetRequest(
  id: number,
  values: Partial<typeof passwordResetRequests.$inferInsert>,
) {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable");
  await db
    .update(passwordResetRequests)
    .set(values)
    .where(eq(passwordResetRequests.id, id));
  return getPasswordResetRequest(id);
}
