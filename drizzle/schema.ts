import {
  int,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  username: varchar("username", { length: 64 }).unique(),
  passwordHash: varchar("passwordHash", { length: 255 }),
  name: text("name"),
  familyName: varchar("familyName", { length: 120 }),
  birthDate: varchar("birthDate", { length: 20 }),
  country: varchar("country", { length: 80 }),
  phone: varchar("phone", { length: 40 }),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  accountStatus: mysqlEnum("accountStatus", ["pending", "active", "blocked"])
    .default("pending")
    .notNull(),
  subscriptionPlan: mysqlEnum("subscriptionPlan", [
    "monthly",
    "quarterly",
    "yearly",
  ]),
  subscriptionExpiresAt: timestamp("subscriptionExpiresAt"),
  permissions: text("permissions"),
  deviceId: varchar("deviceId", { length: 160 }),
  deviceApprovalCode: varchar("deviceApprovalCode", { length: 32 }),
  activationCode: varchar("activationCode", { length: 32 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const activationRequests = mysqlTable("activationRequests", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  plan: mysqlEnum("plan", ["monthly", "quarterly", "yearly"]),
  durationDays: int("durationDays").default(30).notNull(),
  priceUsd: varchar("priceUsd", { length: 12 }),
  status: mysqlEnum("status", ["pending", "approved", "rejected"])
    .default("pending")
    .notNull(),
  requestedAt: timestamp("requestedAt").defaultNow().notNull(),
  processedAt: timestamp("processedAt"),
  processedBy: varchar("processedBy", { length: 64 }),
});

export const deviceRequests = mysqlTable("deviceRequests", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  deviceId: varchar("deviceId", { length: 160 }).notNull(),
  status: mysqlEnum("status", ["pending", "approved", "rejected"])
    .default("pending")
    .notNull(),
  requestedAt: timestamp("requestedAt").defaultNow().notNull(),
  processedAt: timestamp("processedAt"),
});

export const passwordResetRequests = mysqlTable("passwordResetRequests", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  codeHash: varchar("codeHash", { length: 128 }).notNull(),
  codeForAdmin: varchar("codeForAdmin", { length: 32 }).notNull(),
  status: mysqlEnum("status", ["pending", "approved", "used", "expired"])
    .default("pending")
    .notNull(),
  requestedAt: timestamp("requestedAt").defaultNow().notNull(),
  expiresAt: timestamp("expiresAt").notNull(),
  processedAt: timestamp("processedAt"),
  processedBy: varchar("processedBy", { length: 64 }),
});

export const syncSpaces = mysqlTable("syncSpaces", {
  id: varchar("id", { length: 36 }).primaryKey(),
  inviteCode: varchar("inviteCode", { length: 12 }).notNull().unique(),
  name: varchar("name", { length: 120 }).notNull(),
  ownerOpenId: varchar("ownerOpenId", { length: 64 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const syncMembers = mysqlTable(
  "syncMembers",
  {
    id: int("id").autoincrement().primaryKey(),
    spaceId: varchar("spaceId", { length: 36 }).notNull(),
    openId: varchar("openId", { length: 64 }).notNull(),
    role: mysqlEnum("role", ["owner", "member"]).default("member").notNull(),
    joinedAt: timestamp("joinedAt").defaultNow().notNull(),
    lastSeenAt: timestamp("lastSeenAt").defaultNow().notNull(),
  },
  (table) => ({
    memberSpaceUnique: uniqueIndex("syncMembers_space_open_unique").on(
      table.spaceId,
      table.openId,
    ),
  }),
);

export const syncSnapshots = mysqlTable("syncSnapshots", {
  spaceId: varchar("spaceId", { length: 36 }).primaryKey(),
  version: int("version").default(0).notNull(),
  payload: text("payload").notNull(),
  updatedBy: varchar("updatedBy", { length: 64 }).notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

type AccountFields =
  | "username"
  | "passwordHash"
  | "familyName"
  | "birthDate"
  | "country"
  | "phone"
  | "accountStatus"
  | "subscriptionPlan"
  | "subscriptionExpiresAt"
  | "permissions"
  | "deviceId"
  | "deviceApprovalCode"
  | "activationCode";
export type User = Omit<typeof users.$inferSelect, AccountFields> &
  Partial<Pick<typeof users.$inferSelect, AccountFields>>;
export type InsertUser = typeof users.$inferInsert;
export type ActivationRequest = typeof activationRequests.$inferSelect;
export type PasswordResetRequest = typeof passwordResetRequests.$inferSelect;
