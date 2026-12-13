import {
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { TRPCError } from "@trpc/server";
import { getSessionCookieName, getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import {
  adminProcedure,
  publicProcedure,
  protectedProcedure,
  router,
} from "./_core/trpc";
import { sdk } from "./_core/sdk";
import * as db from "./db";

function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}
function verifyPassword(password: string, stored: string) {
  const [salt, digest] = stored.split(":");
  if (!salt || !digest) return false;
  const actual = scryptSync(password, salt, 64);
  return timingSafeEqual(actual, Buffer.from(digest, "hex"));
}
function normalizeUsername(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.-]/g, "");
}
function hasActiveSubscription(user: any) {
  return (
    user.accountStatus === "active" &&
    (user.role === "admin" ||
      !user.subscriptionExpiresAt ||
      new Date(user.subscriptionExpiresAt).getTime() > Date.now())
  );
}
function publicUser(user: any) {
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    familyName: user.familyName,
    email: user.email,
    phone: user.phone,
    country: user.country,
    accountStatus: hasActiveSubscription(user)
      ? "active"
      : user.accountStatus === "active"
        ? "pending"
        : user.accountStatus,
    subscriptionPlan: user.subscriptionPlan,
    subscriptionExpiresAt: user.subscriptionExpiresAt,
    permissions: user.permissions ? JSON.parse(user.permissions) : [],
    deviceId: user.deviceId,
  };
}

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query((opts) =>
      opts.ctx.user ? publicUser(opts.ctx.user) : null,
    ),
    logout: publicProcedure.mutation(({ ctx }) => {
      const options = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(getSessionCookieName(ctx.req), {
        ...options,
        maxAge: -1,
      });
      return { success: true };
    }),
    register: publicProcedure
      .input(
        (value: unknown) =>
          value as {
            username: string;
            name: string;
            familyName: string;
            birthDate: string;
            country: string;
            phone: string;
            email?: string;
            password: string;
            deviceId: string;
          },
      )
      .mutation(async ({ input, ctx }) => {
        const username = normalizeUsername(input.username);
        if (username.length < 3 || input.password.length < 8)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "اسم المستخدم وكلمة المرور من 8 أحرف على الأقل مطلوبان",
          });
        if (await db.getUserByUsername(username))
          throw new TRPCError({
            code: "CONFLICT",
            message: "الحساب موجود مسبقًا",
          });
        const user = await db.createLocalUser({
          openId: `local_${randomBytes(20).toString("hex")}`,
          username,
          passwordHash: hashPassword(input.password),
          name: input.name,
          familyName: input.familyName,
          birthDate: input.birthDate,
          country: input.country,
          phone: input.phone,
          email: input.email?.trim().toLowerCase() || null,
          loginMethod: "local",
          accountStatus: "pending",
          permissions: "[]",
          deviceId: input.deviceId,
        });
        if (!user)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "تعذر إنشاء الحساب",
          });
        const token = await sdk.signSession({
          openId: user.openId,
          appId: "local-account",
          name: `${user.name ?? ""} ${user.familyName ?? ""}`.trim(),
        });
        ctx.res.cookie(getSessionCookieName(ctx.req), token, {
          ...getSessionCookieOptions(ctx.req),
          maxAge: 1000 * 60 * 60 * 24 * 365,
        });
        return { user: publicUser(user), username, status: "pending" as const };
      }),
    login: publicProcedure
      .input(
        (value: unknown) =>
          value as { username: string; password: string; deviceId: string },
      )
      .mutation(async ({ input, ctx }) => {
        const user = await db.getUserByUsername(
          normalizeUsername(input.username),
        );
        if (
          !user?.passwordHash ||
          !verifyPassword(input.password, user.passwordHash)
        )
          throw new TRPCError({
            code: "UNAUTHORIZED",
            message: "اسم المستخدم أو كلمة المرور غير صحيحين",
          });
        if (user.accountStatus === "blocked")
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "تم إيقاف الحساب من الإدارة",
          });
        if (
          user.role !== "admin" &&
          user.accountStatus === "active" &&
          user.subscriptionExpiresAt &&
          new Date(user.subscriptionExpiresAt).getTime() <= Date.now()
        ) {
          await db.updateUser(user.id, { accountStatus: "pending" });
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "انتهت مدة الاشتراك، يرجى طلب تفعيل جديد من الإدارة",
          });
        }
        if (user.deviceId && user.deviceId !== input.deviceId) {
          await db.createDeviceRequest(user.id, input.deviceId);
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "هذا الجهاز يحتاج إلى موافقة المدير",
          });
        }
        if (!user.deviceId)
          await db.updateUser(user.id, { deviceId: input.deviceId });
        const token = await sdk.signSession(
          {
            openId: user.openId,
            appId: "local-account",
            name: `${user.name ?? ""} ${user.familyName ?? ""}`.trim(),
          },
          { expiresInMs: 1000 * 60 * 60 * 24 * 365 },
        );
        ctx.res.cookie(getSessionCookieName(ctx.req), token, {
          ...getSessionCookieOptions(ctx.req),
          maxAge: 1000 * 60 * 60 * 24 * 365,
        });
        return {
          user: publicUser(user),
          requiresActivation: !hasActiveSubscription(user),
        };
      }),
    approveDeviceWithCode: publicProcedure
      .input(
        (value: unknown) =>
          value as { username: string; approvalCode: string; deviceId: string },
      )
      .mutation(async ({ input, ctx }) => {
        const user = await db.getUserByUsername(
          normalizeUsername(input.username),
        );
        if (
          !user ||
          user.deviceApprovalCode !== input.approvalCode.trim().toUpperCase()
        )
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "رمز اعتماد الجهاز غير صحيح",
          });
        const updated = await db.updateUser(user.id, {
          deviceId: input.deviceId,
          deviceApprovalCode: null,
        });
        const token = await sdk.signSession(
          {
            openId: user.openId,
            appId: "local-account",
            name: `${user.name ?? ""} ${user.familyName ?? ""}`.trim(),
          },
          { expiresInMs: 1000 * 60 * 60 * 24 * 365 },
        );
        ctx.res.cookie(getSessionCookieName(ctx.req), token, {
          ...getSessionCookieOptions(ctx.req),
          maxAge: 1000 * 60 * 60 * 24 * 365,
        });
        return {
          user: updated && publicUser(updated),
          requiresActivation: !updated || !hasActiveSubscription(updated),
        };
      }),
    requestActivation: protectedProcedure
      .input((value: unknown) => value as { durationDays: number })
      .mutation(async ({ input, ctx }) => {
        const durationDays = Math.floor(Number(input.durationDays));
        if (
          !Number.isInteger(durationDays) ||
          durationDays < 1 ||
          durationDays > 365
        )
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "مدة الاشتراك يجب أن تكون بين يوم و365 يومًا",
          });
        await db.createActivationRequest(ctx.user.id, durationDays);
        return {
          success: true,
          days: durationDays,
          username: ctx.user.username,
          email: ctx.user.email,
        };
      }),
    activateWithCode: protectedProcedure
      .input((value: unknown) => value as { code: string })
      .mutation(async ({ input, ctx }) => {
        if (
          ctx.user.activationCode !== input.code.trim().toUpperCase() ||
          !hasActiveSubscription(ctx.user)
        )
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "كود التفعيل غير صحيح أو لم تتم الموافقة بعد",
          });
        return { success: true, user: publicUser(ctx.user) };
      }),
    requestPasswordReset: publicProcedure
      .input((value: unknown) => value as { identifier: string })
      .mutation(async ({ input }) => {
        const identifier = input.identifier.trim();
        const user = identifier.includes("@")
          ? await db.getUserByEmail(identifier)
          : await db.getUserByUsername(normalizeUsername(identifier));
        if (user) {
          const code = randomBytes(6).toString("hex").toUpperCase();
          await db.createPasswordResetRequest(
            user.id,
            createHash("sha256").update(code).digest("hex"),
            code,
            new Date(Date.now() + 15 * 60 * 1000),
          );
        }
        return {
          success: true,
          message:
            "إذا كان الحساب موجودًا، سيظهر رمز الاستعادة في لوحة الإدارة. اطلبه من المدير لإكمال التغيير.",
        };
      }),
    completePasswordReset: publicProcedure
      .input(
        (value: unknown) =>
          value as { identifier: string; code: string; newPassword: string },
      )
      .mutation(async ({ input }) => {
        if (input.newPassword.length < 8)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "كلمة المرور يجب أن تحتوي على 8 أحرف على الأقل",
          });
        const identifier = input.identifier.trim();
        const user = identifier.includes("@")
          ? await db.getUserByEmail(identifier)
          : await db.getUserByUsername(normalizeUsername(identifier));
        if (!user)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "رمز الاستعادة أو بيانات الحساب غير صحيحة",
          });
        const requests = await db.listPendingPasswordResetRequests();
        const request = requests.find(
          (row) =>
            row.request.userId === user.id &&
            row.request.expiresAt.getTime() > Date.now() &&
            timingSafeEqual(
              Buffer.from(row.request.codeHash, "hex"),
              createHash("sha256")
                .update(input.code.trim().toUpperCase())
                .digest(),
            ),
        );
        if (!request)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "رمز الاستعادة غير صحيح أو منتهي",
          });
        await db.updateUser(user.id, {
          passwordHash: hashPassword(input.newPassword),
        });
        await db.updatePasswordResetRequest(request.request.id, {
          status: "used",
          processedAt: new Date(),
        });
        return {
          success: true,
          message: "تم تغيير كلمة المرور. يمكنك تسجيل الدخول الآن.",
        };
      }),
  }),
  admin: router({
    createAdmin: adminProcedure
      .input(
        (value: unknown) =>
          value as { username: string; password: string; name?: string },
      )
      .mutation(async ({ input }) => {
        const username = normalizeUsername(input.username);
        if (username.length < 3)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "اسم المستخدم يجب أن يحتوي على 3 أحرف على الأقل",
          });
        if (input.password.length < 8)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "كلمة المرور يجب أن تحتوي على 8 أحرف على الأقل",
          });
        if (await db.getUserByUsername(username))
          throw new TRPCError({
            code: "CONFLICT",
            message: "اسم المستخدم مستخدم مسبقًا",
          });
        const user = await db.createLocalUser({
          openId: `local_${randomBytes(20).toString("hex")}`,
          username,
          passwordHash: hashPassword(input.password),
          name: input.name?.trim() || username,
          loginMethod: "local",
          role: "admin",
          accountStatus: "active",
          permissions: JSON.stringify(["*"]),
        });
        if (!user)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "تعذر إنشاء الحساب الإداري",
          });
        return { user: publicUser(user) };
      }),
    pendingRequests: adminProcedure.query(async () =>
      (await db.listActivationRequests()).map(({ request, user }) => ({
        ...request,
        username: user?.username ?? null,
        email: user?.email ?? null,
        name: user?.name ?? null,
        familyName: user?.familyName ?? null,
      })),
    ),
    rejectActivationRequest: adminProcedure
      .input((value: unknown) => value as { requestId: number })
      .mutation(async ({ input, ctx }) => {
        const request = await db.getActivationRequest(input.requestId);
        if (!request || request.status !== "pending")
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "طلب التفعيل غير موجود أو تمت معالجته",
          });
        await db.updateActivationRequest(input.requestId, {
          status: "rejected",
          processedAt: new Date(),
          processedBy: ctx.user.username,
        });
        return { success: true };
      }),
    activate: adminProcedure
      .input(
        (value: unknown) =>
          value as {
            userId: number;
            durationDays: number;
            permissions: string[];
          },
      )
      .mutation(async ({ input }) => {
        const durationDays = Math.floor(Number(input.durationDays));
        if (
          !Number.isInteger(durationDays) ||
          durationDays < 1 ||
          durationDays > 365
        )
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "مدة التفعيل يجب أن تكون بين يوم و365 يومًا",
          });
        const expiry = new Date(Date.now() + durationDays * 86400000);
        const code = `HS-${randomBytes(5).toString("hex").toUpperCase()}`;
        const user = await db.updateUser(input.userId, {
          accountStatus: "active",
          subscriptionExpiresAt: expiry,
          activationCode: code,
          permissions: JSON.stringify(input.permissions),
        });
        return {
          user: user && publicUser(user),
          activationCode: code,
          durationDays,
        };
      }),
    pendingDeviceRequests: adminProcedure.query(async () =>
      (await db.listPendingDeviceRequests()).map(({ request, user }) => ({
        requestId: request.id,
        userId: request.userId,
        deviceId: request.deviceId,
        requestedAt: request.requestedAt,
        user: user
          ? {
              name: user.name,
              familyName: user.familyName,
              username: user.username,
              email: user.email,
              accountStatus: user.accountStatus,
            }
          : null,
      })),
    ),
    pendingPasswordResetRequests: adminProcedure.query(async () =>
      (await db.listPendingPasswordResetRequests()).map(
        ({ request, user }) => ({
          requestId: request.id,
          requestedAt: request.requestedAt,
          expiresAt: request.expiresAt,
          resetCode: request.codeForAdmin,
          user: user
            ? {
                id: user.id,
                name: user.name,
                familyName: user.familyName,
                username: user.username,
                email: user.email,
              }
            : null,
        }),
      ),
    ),
    rejectPasswordResetRequest: adminProcedure
      .input((value: unknown) => value as { requestId: number })
      .mutation(async ({ input, ctx }) => {
        const request = await db.getPasswordResetRequest(input.requestId);
        if (!request || !["pending", "approved"].includes(request.status))
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "طلب الاستعادة غير موجود أو تمت معالجته",
          });
        await db.updatePasswordResetRequest(input.requestId, {
          status: "expired",
          processedAt: new Date(),
          processedBy: ctx.user.username,
        });
        return { success: true };
      }),
    approvePasswordResetRequest: adminProcedure
      .input((value: unknown) => value as { requestId: number })
      .mutation(async ({ input, ctx }) => {
        const request = await db.getPasswordResetRequest(input.requestId);
        if (!request || request.status !== "pending")
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "طلب الاستعادة غير موجود أو تمت معالجته",
          });
        await db.updatePasswordResetRequest(input.requestId, {
          status: "approved",
          processedAt: new Date(),
          processedBy: ctx.user.username,
        });
        return { success: true };
      }),
    approveDeviceRequest: adminProcedure
      .input(
        (value: unknown) =>
          value as {
            requestId: number;
            userId: number;
            deviceId: string;
            permissions?: string[];
          },
      )
      .mutation(async ({ input, ctx }) => {
        const request = await db.getDeviceRequest(input.requestId);
        if (
          !request ||
          request.userId !== input.userId ||
          request.deviceId !== input.deviceId ||
          request.status !== "pending"
        )
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "طلب الجهاز غير موجود أو تمت معالجته",
          });
        const approvalCode = `DV-${randomBytes(5).toString("hex").toUpperCase()}`;
        await db.updateDeviceRequest(request.id, {
          status: "approved",
          processedAt: new Date(),
        });
        const user = await db.updateUser(input.userId, {
          deviceApprovalCode: approvalCode,
          permissions: input.permissions
            ? JSON.stringify(input.permissions)
            : undefined,
        });
        return { success: true, approvalCode, user: user && publicUser(user) };
      }),
    rejectDeviceRequest: adminProcedure
      .input((value: unknown) => value as { requestId: number })
      .mutation(async ({ input }) => {
        const request = await db.getDeviceRequest(input.requestId);
        if (!request || request.status !== "pending")
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "طلب الجهاز غير موجود أو تمت معالجته",
          });
        await db.updateDeviceRequest(request.id, {
          status: "rejected",
          processedAt: new Date(),
        });
        return { success: true };
      }),
    updatePermissions: adminProcedure
      .input(
        (value: unknown) => value as { userId: number; permissions: string[] },
      )
      .mutation(async ({ input }) => {
        const user = await db.updateUser(input.userId, {
          permissions: JSON.stringify(input.permissions),
        });
        return { user: user && publicUser(user) };
      }),
    freezeAccount: adminProcedure
      .input((value: unknown) => value as { userId: number })
      .mutation(async ({ input }) => {
        const user = await db.updateUser(input.userId, {
          accountStatus: "blocked",
        });
        return { user: user && publicUser(user) };
      }),
    unfreezeAccount: adminProcedure
      .input((value: unknown) => value as { userId: number })
      .mutation(async ({ input }) => {
        const user = await db.updateUser(input.userId, {
          accountStatus: "active",
        });
        return { user: user && publicUser(user) };
      }),
  }),
});
export type AppRouter = typeof appRouter;
