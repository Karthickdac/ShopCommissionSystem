import passport from "passport";
import { Strategy as LocalStrategy } from "passport-local";
import type { Express } from "express";
import session from "express-session";
import { storage } from "./storage";
import type { User as SelectUser } from "@shared/schema";
import { normalizeIndianMobile } from "@shared/saas";
import {
  comparePasswords, csrfOriginCheck, HttpError, isPlatformAdmin,
  loginRateLimit, requireSecret,
} from "./security";
import { buildUserPayload, writeAudit } from "./entitlements";
import { signupTenant } from "./saas-service";
import { isSignupEnabled } from "./platform-admin";

declare global {
  namespace Express {
    interface User extends SelectUser {}
  }
}

// Signup rate limits (in-memory; single-instance deployment assumption).
const signupHits = new Map<string, number[]>();
function signupRateLimited(key: string, max: number, windowMs = 60 * 60_000): boolean {
  const now = Date.now();
  const hits = (signupHits.get(key) || []).filter((t) => now - t < windowMs);
  if (hits.length >= max) { signupHits.set(key, hits); return true; }
  hits.push(now);
  signupHits.set(key, hits);
  return false;
}

export function setupAuth(app: Express) {
  app.set("trust proxy", 1);
  const isProd = process.env.NODE_ENV === "production";

  app.use(
    session({
      secret: requireSecret("SESSION_SECRET"),
      resave: false,
      saveUninitialized: false,
      store: storage.sessionStore,
      name: "sid",
      proxy: true,
      rolling: true,
      cookie: {
        maxAge: 7 * 24 * 60 * 60 * 1000,
        secure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === "true" : isProd,
        httpOnly: true,
        sameSite: "lax",
        path: "/",
      },
    }),
  );
  app.use(passport.initialize());
  app.use(passport.session());
  // CSRF origin check on every mutating /api call (incl. login/signup;
  // only the Razorpay webhook is exempt — see security.csrfOriginCheck).
  app.use("/api", csrfOriginCheck);

  // Login identifier: mobile / email / username (legacy `username` field
  // still accepted). Username must match exactly one account, otherwise the
  // user is told to sign in with mobile/email.
  passport.use(
    new LocalStrategy(
      { usernameField: "identifier", passwordField: "password" },
      async (identifier, password, done) => {
        try {
          const id = String(identifier || "").trim();
          const candidates = await storage.findUsersByIdentifier(id);
          const mobile = normalizeIndianMobile(id);
          const exact = candidates.filter((u) =>
            (mobile && u.mobile === mobile) ||
            (u.email && u.email === id.toLowerCase()) ||
            u.username === id,
          );
          if (exact.length > 1) {
            return done(null, false, {
              message: "Multiple accounts match that username. Sign in with your mobile number or email.",
            } as any);
          }
          const user = exact[0];
          if (!user || !user.isActive) return done(null, false);
          if ((user as any).lockedUntil && new Date((user as any).lockedUntil) > new Date())
            return done(null, false, { message: "Account locked after failed attempts. Ask shop admin to unlock." } as any);
          if (!(await comparePasswords(password, user.password))) {
            const attempts = ((user as any).failedLoginAttempts ?? 0) + 1;
            await storage.updateUser(user.id, {
              failedLoginAttempts: attempts,
              lockedUntil: attempts >= 5 ? new Date(Date.now() + 15 * 60_000) : null,
            } as any).catch(() => undefined);
            return done(null, false);
          }
          await storage.updateUser(user.id, { failedLoginAttempts: 0, lockedUntil: null } as any).catch(() => undefined);
          await storage.updateUserLastLogin(user.id);
          return done(null, user);
        } catch (error) {
          return done(error as Error);
        }
      },
    ),
  );
  passport.serializeUser((user: any, done) => done(null, user.id));
  passport.deserializeUser(async (id: number, done) => {
    try {
      const user = await storage.getUserUnscoped(id);
      if (!user || !user.isActive) return done(null, false);
      done(null, user);
    } catch (error) {
      done(error as Error);
    }
  });

  const loginAndRespond = (req: any, res: any, next: any, user: any, selectedShopId: number | null, status = 200) => {
    req.login(user, (err: any) => {
      if (err) return next(err);
      (req.session as any).selectedShopId = selectedShopId;
      req.session.save(async (saveErr: any) => {
        if (saveErr) return next(saveErr);
        res.status(status).json(await buildUserPayload(user, selectedShopId));
      });
    });
  };

  // Legacy public registration is gone: businesses self-serve via /api/signup.
  app.post("/api/register", (_req, res) => {
    res.status(410).json({
      error: "Registration has moved. Create your business account via signup.",
      signupUrl: "/signup",
    });
  });

  // Public business signup -> tenant + first shop + owner admin + 14d trial.
  // Can never create a platform admin (role/tenant/plan fields ignored).
  app.post("/api/signup", async (req, res, next) => {
    try {
      if (process.env.ALLOW_SIGNUP === "false" || !(await isSignupEnabled())) {
        return res.status(403).json({ error: "Signup is currently closed. Please contact support." });
      }
      const mobileKey = normalizeIndianMobile(req.body?.mobile) || "invalid";
      if (signupRateLimited(`ip:${req.ip}`, 5) || signupRateLimited(`mobile:${mobileKey}`, 3)) {
        return res.status(429).json({ error: "Too many signup attempts. Try again in an hour." });
      }
      const { owner, shop } = await signupTenant(req.body || {}, req.ip);
      loginAndRespond(req, res, next, owner, shop.id, 201);
    } catch (error) {
      if (error instanceof HttpError) {
        return res.status(error.status).json({ error: error.message, message: error.message });
      }
      next(error);
    }
  });

  app.post("/api/login", (req, res, next) => {
    // Accept legacy {username} as the identifier.
    if (!req.body?.identifier && req.body?.username) req.body.identifier = req.body.username;
    loginRateLimit(req, res, () => {
      const requestedShopId = req.body?.shopId ? parseInt(String(req.body.shopId), 10) : null;
      passport.authenticate("local", (err: any, user: any, info: any) => {
        if (err) return next(err);
        if (!user) {
          return res.status(401).json({ error: info?.message || "Invalid credentials" });
        }
        // Tenant suspended still allows login (read-only/billing/export).
        let selectedShopId: number | null = null;
        if (isPlatformAdmin(user)) {
          selectedShopId = requestedShopId || null;
        } else if (requestedShopId && (user.accessibleShopIds || []).includes(requestedShopId)) {
          selectedShopId = requestedShopId;
        } else {
          selectedShopId = user.shopId ?? (user.accessibleShopIds || [])[0] ?? null;
        }
        writeAudit({
          tenantId: user.tenantId ?? null, actorUserId: user.id,
          actorRole: isPlatformAdmin(user) ? "platform_admin" : user.role,
          action: "auth.login", entityType: "user", entityId: user.id, ip: req.ip,
        }).catch(() => undefined);
        loginAndRespond(req, res, next, user, selectedShopId, 200);
      })(req, res, next);
    });
  });

  app.post("/api/logout", (req, res, next) => {
    req.logout((err) => {
      if (err) return next(err);
      req.session.destroy(() => {
        res.clearCookie("sid", { path: "/" });
        res.sendStatus(200);
      });
    });
  });

  app.get("/api/user", async (req, res) => {
    if (!req.isAuthenticated() || !req.user) return res.sendStatus(401);
    const user: any = req.user;
    let selectedShopId: number | null =
      (req.session as any).selectedShopId ?? user.shopId ?? null;
    // Reset a stale selection (shop deleted / access revoked / other tenant).
    if (selectedShopId != null && !isPlatformAdmin(user)) {
      const allowed = selectedShopId === user.shopId ||
        (user.accessibleShopIds || []).includes(selectedShopId) ||
        user.role === "admin";
      if (!allowed) {
        selectedShopId = user.shopId ?? null;
        (req.session as any).selectedShopId = selectedShopId;
      }
    }
    if (selectedShopId != null) {
      const shop = await storage.getShopUnscoped(selectedShopId).catch(() => undefined);
      if (!shop || (!isPlatformAdmin(user) && shop.tenantId !== user.tenantId)) {
        selectedShopId = isPlatformAdmin(user) ? null : user.shopId ?? null;
        (req.session as any).selectedShopId = selectedShopId;
      }
    }
    res.json(await buildUserPayload(user, selectedShopId));
  });

  app.post("/api/select-shop", async (req, res) => {
    if (!req.isAuthenticated() || !req.user) return res.sendStatus(401);
    const user: any = req.user;
    const shopId = req.body?.shopId ? parseInt(String(req.body.shopId), 10) : null;
    const previousShopId = (req.session as any).selectedShopId ?? null;
    if (shopId != null) {
      const shop = await storage.getShopUnscoped(shopId).catch(() => undefined);
      if (!shop) return res.status(404).json({ error: "Shop not found" });
      if (isPlatformAdmin(user)) {
        // Open Shop: explicit session-scoped tenant override, audited
        // entry / branch switch. Shop users can never reach this branch.
        const previous = previousShopId ? await storage.getShopUnscoped(previousShopId).catch(() => undefined) : undefined;
        await writeAudit({
          tenantId: shop.tenantId, actorUserId: user.id, actorRole: "platform_admin",
          action: previous && previous.tenantId === shop.tenantId && previous.id !== shop.id
            ? "platform.shop_branch_switch" : "platform.shop_enter",
          entityType: "shop", entityId: shopId,
          metadata: { branchName: shop.name, previousShopId: previousShopId ?? null },
          ip: req.ip,
        });
      } else {
        const allowed = shop.tenantId === user.tenantId &&
          (user.shopId === shopId || (user.accessibleShopIds || []).includes(shopId) || user.role === "admin");
        if (!allowed) return res.status(403).json({ error: "Access denied to this shop" });
      }
    } else if (!isPlatformAdmin(user)) {
      return res.status(403).json({ error: "Only the platform admin can clear shop selection" });
    } else if (previousShopId) {
      const previous = await storage.getShopUnscoped(previousShopId).catch(() => undefined);
      await writeAudit({
        tenantId: previous?.tenantId ?? null, actorUserId: user.id, actorRole: "platform_admin",
        action: "platform.shop_exit", entityType: "shop", entityId: previousShopId,
        metadata: { branchName: previous?.name ?? null }, ip: req.ip,
      });
    }
    (req.session as any).selectedShopId = shopId;
    req.session.save(async (err) => {
      if (err) return res.status(500).json({ error: "Failed to save session" });
      res.json(await buildUserPayload(user, shopId));
    });
  });
}
