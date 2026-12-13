import { randomUUID, randomBytes } from "node:crypto";
import type { Express, Request, Response } from "express";
import { and, eq } from "drizzle-orm";
import { syncMembers, syncSnapshots, syncSpaces } from "../drizzle/schema";
import { getDb } from "./db";
import { sdk } from "./_core/sdk";

type SyncPayload = { accounts?: unknown[]; transactions?: unknown[] };

function makeInviteCode() { return randomBytes(5).toString("hex").toUpperCase(); }

async function identityFor(req: Request, res: Response) {
  const deviceId = String(req.headers["x-masrofi-device-id"] || "").trim();
  if (deviceId && /^m-(android|ios|web)-[a-f0-9-]{20,80}$/.test(deviceId)) return `device:${deviceId}`;
  try {
    const user = await sdk.authenticateRequest(req);
    return `user:${user.openId}`;
  } catch {
    res.status(401).json({ error: "تعذر التعرف على هذا الجهاز. أعد فتح المزامنة لإنشاء معرّف الجهاز." });
    return null;
  }
}

async function memberOf(spaceId: string, identity: string) {
  const db = await getDb();
  if (!db) throw new Error("database_unavailable");
  const rows = await db.select({ member: syncMembers }).from(syncMembers).where(and(eq(syncMembers.spaceId, spaceId), eq(syncMembers.openId, identity))).limit(1);
  return rows[0]?.member;
}

async function stateFor(spaceId: string) {
  const db = await getDb();
  if (!db) throw new Error("database_unavailable");
  const rows = await db.select({ snapshot: syncSnapshots }).from(syncSnapshots).where(eq(syncSnapshots.spaceId, spaceId)).limit(1);
  const snapshot = rows[0]?.snapshot;
  if (!snapshot) return { version: 0, payload: { accounts: [], transactions: [] } satisfies SyncPayload };
  try { return { version: snapshot.version, payload: JSON.parse(snapshot.payload) as SyncPayload, updatedAt: snapshot.updatedAt }; }
  catch { return { version: snapshot.version, payload: { accounts: [], transactions: [] } satisfies SyncPayload, updatedAt: snapshot.updatedAt }; }
}

export function registerSyncRoutes(app: Express) {
  app.post("/api/sync/create", async (req, res) => {
    const identity = await identityFor(req, res);
    if (!identity) return;
    const db = await getDb();
    if (!db) return res.status(503).json({ error: "قاعدة البيانات غير متاحة مؤقتًا." });
    const payload = (req.body?.payload ?? { accounts: [], transactions: [] }) as SyncPayload;
    const id = randomUUID();
    const inviteCode = makeInviteCode();
    const name = String(req.body?.name || "حسابات الأسرة").slice(0, 120);
    await db.insert(syncSpaces).values({ id, inviteCode, name, ownerOpenId: identity });
    await db.insert(syncMembers).values({ spaceId: id, openId: identity, role: "owner" });
    await db.insert(syncSnapshots).values({ spaceId: id, version: 1, payload: JSON.stringify(payload), updatedBy: identity });
    return res.json({ spaceId: id, inviteCode, name, version: 1, payload });
  });

  app.post("/api/sync/join", async (req, res) => {
    const identity = await identityFor(req, res);
    if (!identity) return;
    const db = await getDb();
    if (!db) return res.status(503).json({ error: "قاعدة البيانات غير متاحة مؤقتًا." });
    const code = String(req.body?.inviteCode || "").trim().toUpperCase();
    if (!code) return res.status(400).json({ error: "أدخل كود المزامنة." });
    const spaces = await db.select({ space: syncSpaces }).from(syncSpaces).where(eq(syncSpaces.inviteCode, code)).limit(1);
    const space = spaces[0]?.space;
    if (!space) return res.status(404).json({ error: "كود المزامنة غير صحيح أو منتهي." });
    const existing = await memberOf(space.id, identity);
    if (!existing) await db.insert(syncMembers).values({ spaceId: space.id, openId: identity, role: "member" });
    const state = await stateFor(space.id);
    return res.json({ spaceId: space.id, inviteCode: space.inviteCode, name: space.name, ...state });
  });

  app.get("/api/sync/:spaceId", async (req, res) => {
    const identity = await identityFor(req, res);
    if (!identity) return;
    const member = await memberOf(req.params.spaceId, identity);
    if (!member) return res.status(403).json({ error: "هذا الجهاز غير مرتبط بهذه المساحة." });
    const state = await stateFor(req.params.spaceId);
    return res.json({ spaceId: req.params.spaceId, ...state });
  });

  app.put("/api/sync/:spaceId", async (req, res) => {
    const identity = await identityFor(req, res);
    if (!identity) return;
    const member = await memberOf(req.params.spaceId, identity);
    if (!member) return res.status(403).json({ error: "هذا الجهاز غير مرتبط بهذه المساحة." });
    const db = await getDb();
    if (!db) return res.status(503).json({ error: "قاعدة البيانات غير متاحة مؤقتًا." });
    const current = await stateFor(req.params.spaceId);
    const expectedVersion = Number(req.body?.version);
    if (!Number.isInteger(expectedVersion) || expectedVersion !== current.version) return res.status(409).json({ error: "حدث تحديث من الجهاز الآخر.", conflict: true, ...current });
    const nextVersion = current.version + 1;
    const payload = (req.body?.payload ?? {}) as SyncPayload;
    await db.update(syncSnapshots).set({ version: nextVersion, payload: JSON.stringify(payload), updatedBy: identity }).where(eq(syncSnapshots.spaceId, req.params.spaceId));
    await db.update(syncMembers).set({ lastSeenAt: new Date() }).where(and(eq(syncMembers.spaceId, req.params.spaceId), eq(syncMembers.openId, identity)));
    return res.json({ spaceId: req.params.spaceId, version: nextVersion, payload });
  });
}
