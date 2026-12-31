// SaaS lifecycle service: plan seeding, platform-admin seeding, public
// signup (one transaction), onboarding checklist.
import { and, eq, or, sql } from "drizzle-orm";
import { db } from "./db";
import {
  billCounters, customers, plans, products, sales, shopPrintHeaders, shops,
  subscriptions, tenants, users, whatsappMessageLog, whatsappSettings,
} from "@shared/schema";
import {
  addDays, GRACE_DAYS, PLAN_SEEDS, slugify, TRIAL_DAYS, validatePassword, validateSignup,
} from "@shared/saas";
import { seedCitiesForShopTx, seedPlacesForShopTx } from "./cities-seed";
import { tradeInfo } from "@shared/trade-types";
import { invalidateEntitlements, writeAudit } from "./entitlements";
import { comparePasswords, hashPassword, HttpError } from "./security";

/** Idempotent plan seed: never overwrites platform-edited prices/limits. */
export async function seedPlans(): Promise<void> {
  for (const p of PLAN_SEEDS) {
    await db.insert(plans).values({
      code: p.code, name: p.name, description: p.description,
      priceMonthlyPaise: p.priceMonthlyPaise, priceYearlyPaise: p.priceYearlyPaise,
      maxShops: p.maxShops, maxUsers: p.maxUsers,
      maxBillsPerMonth: p.maxBillsPerMonth, maxWhatsappPerMonth: p.maxWhatsappPerMonth,
      features: p.features, isActive: p.isActive, sortOrder: p.sortOrder,
    }).onConflictDoNothing({ target: plans.code });
  }
}

/**
 * Platform admin seed from PLATFORM_ADMIN_USERNAME/PASSWORD, falling back to
 * legacy ADMIN_USERNAME/PASSWORD for one release. A pre-SaaS orphan admin
 * (no tenant/shop) with that username is promoted instead of duplicated.
 * A TENANT user with that username is NEVER promoted/cleared: a shop could
 * otherwise register the platform username and be elevated at next boot —
 * seeding aborts with an operator error instead.
 * On a fresh DB this creates ONLY the platform admin (no tenant/shop);
 * businesses arrive via /api/signup. A demo tenant is created only when
 * SEED_DEMO_TENANT=true is set explicitly (never silently in production).
 */
export async function seedPlatformAdmin(): Promise<void> {
  await seedPlans();
  const username = process.env.PLATFORM_ADMIN_USERNAME || process.env.ADMIN_USERNAME;
  const password = process.env.PLATFORM_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD;
  if (!username) {
    console.warn("[saas] PLATFORM_ADMIN_USERNAME not set; no platform admin seeded.");
    return;
  }
  const existing = await db.select().from(users).where(eq(users.username, username));
  const platform = existing.find((u) => u.isPlatformAdmin);
  if (platform && password) {
    // Env is the operator's source of truth for the platform admin password:
    // rotating PLATFORM_ADMIN_PASSWORD + redeploy must actually change login.
    if (validatePassword(password)) throw new Error("PLATFORM_ADMIN_PASSWORD/ADMIN_PASSWORD must be at least 8 characters");
    if (!(await comparePasswords(password, platform.password))) {
      await db.update(users).set({
        password: await hashPassword(password),
        failedLoginAttempts: 0, lockedUntil: null, isActive: true,
      } as any).where(eq(users.id, platform.id));
      await writeAudit({
        actorUserId: platform.id, actorRole: "platform_admin",
        action: "platform.admin_password_synced_from_env", entityType: "user", entityId: platform.id,
        metadata: { username },
      });
      console.warn(`[saas] Platform admin "${username}" password synced from environment.`);
    }
  }
  if (!platform) {
    const candidate = existing[0];
    if (candidate && (candidate.tenantId != null || candidate.shopId != null ||
        (candidate.accessibleShopIds?.length ?? 0) > 0)) {
      console.error(
        `[saas] PLATFORM_ADMIN_USERNAME "${username}" collides with an existing ` +
        `tenant user (id ${candidate.id}); refusing to promote a tenant account ` +
        `to platform admin. Set a distinct PLATFORM_ADMIN_USERNAME and redeploy.`);
      return;
    }
    if (candidate) {
      await db.update(users).set({
        isPlatformAdmin: true, tenantId: null, shopId: null,
        accessibleShopIds: [], canAccessMultipleShops: false, role: "admin",
        isActive: true,
      }).where(eq(users.id, candidate.id));
      await writeAudit({
        actorUserId: candidate.id, actorRole: "platform_admin",
        action: "platform.admin_promoted", entityType: "user", entityId: candidate.id,
        metadata: { username },
      });
      console.warn(`[saas] Promoted existing user "${username}" to platform admin.`);
    } else if (password) {
      if (validatePassword(password)) throw new Error("PLATFORM_ADMIN_PASSWORD/ADMIN_PASSWORD must be at least 8 characters");
      const [created] = await db.insert(users).values({
        username, password: await hashPassword(password), role: "admin",
        tenantId: null, shopId: null, isPlatformAdmin: true,
        fullName: process.env.PLATFORM_ADMIN_NAME || process.env.ADMIN_NAME || "Platform Admin",
        permissions: [], accessibleShopIds: [], isActive: true,
      }).returning();
      await writeAudit({
        actorUserId: created.id, actorRole: "platform_admin",
        action: "platform.admin_created", entityType: "user", entityId: created.id,
        metadata: { username },
      });
      console.warn(`[saas] Created platform admin "${username}". Remove the seed password from the environment now.`);
    } else {
      console.warn("[saas] Platform admin username set but no password and no existing user; skipping.");
      return;
    }
  }
  if (process.env.SEED_DEMO_TENANT === "true") {
    await seedDemoTenant();
  }
}

/** Explicit local/demo tenant only (SEED_DEMO_TENANT=true). */
async function seedDemoTenant(): Promise<void> {
  const mobile = process.env.DEMO_TENANT_MOBILE || "9000000001";
  const [existing] = await db.select().from(users).where(eq(users.mobile, mobile)).limit(1);
  if (existing) return;
  const password = process.env.DEMO_TENANT_PASSWORD || process.env.ADMIN_PASSWORD || "demo-password-123";
  const result = await signupTenant({
    businessName: process.env.SHOP_NAME || "Demo Commission Market",
    ownerName: "Demo Owner", mobile,
    email: process.env.DEMO_TENANT_EMAIL || "demo@example.com",
    password, city: process.env.SHOP_CITY || null,
    shopName: process.env.SHOP_NAME || "Demo Commission Market",
    tamilName: process.env.SHOP_TAMIL_NAME || process.env.SHOP_NAME || "Demo Commission Market",
    tradeType: process.env.SHOP_TRADE_TYPE || "general_commission",
  }, "127.0.0.1");
  console.warn(`[saas] Seeded demo tenant "${result.tenant.slug}" (SEED_DEMO_TENANT=true).`);
}

// ---------------------------------------------------------------------------
// Public signup — creates Shop/business + main branch + shop admin + trial,
// one transaction, rollback leaves no orphans.
// Role/tenant/plan/is_platform_admin in the body are ignored by construction
// (validateSignup only reads the documented fields).
// ---------------------------------------------------------------------------
export async function signupTenant(rawInput: Record<string, unknown>, ip?: string) {
  const validated = validateSignup(rawInput as any);
  if (!validated.ok) throw new HttpError(400, validated.error);
  const input = validated.value;
  const [dupe] = await db.select({ id: users.id }).from(users)
    .where(or(eq(users.mobile, input.mobile), eq(users.email, input.email))).limit(1);
  if (dupe) {
    throw new HttpError(409, "An account with this mobile or email already exists. Please sign in instead.");
  }
  const passwordHash = await hashPassword(input.password);
  const now = new Date();
  const trialEndsAt = addDays(now, TRIAL_DAYS);
  try {
    const result = await db.transaction(async (tx) => {
      // Unique slug with retry suffixes.
      let tenant: typeof tenants.$inferSelect | undefined;
      const baseSlug = slugify(input.businessName);
      for (let attempt = 0; attempt < 20 && !tenant; attempt++) {
        const slug = attempt === 0 ? baseSlug : `${baseSlug}-${attempt + 1}`;
        const inserted = await tx.insert(tenants).values({
          name: input.businessName, slug, ownerName: input.ownerName,
          email: input.email, mobile: input.mobile, city: input.city,
          tradeType: input.tradeType, customTradeName: input.customTradeName,
          status: "active",
        }).onConflictDoNothing({ target: tenants.slug }).returning();
        tenant = inserted[0];
      }
      if (!tenant) throw new HttpError(409, "Could not allocate a unique business URL; try a slightly different business name");
      const [shop] = await tx.insert(shops).values({
        tenantId: tenant.id, name: input.shopName, tamilName: input.tamilName,
        city: input.city, proprietorName: input.ownerName, address: "",
        phone: input.mobile, email: input.email, isActive: true,
        businessType: input.tradeType,
        whatsappProvider: "whatsapp_web", whatsappEnabled: false,
      } as any).returning();
      const [owner] = await tx.insert(users).values({
        tenantId: tenant.id, isPlatformAdmin: false,
        username: input.mobile, password: passwordHash, role: "admin",
        shopId: shop.id, email: input.email, mobile: input.mobile,
        fullName: input.ownerName, permissions: [],
        canAccessMultipleShops: false, accessibleShopIds: [shop.id], isActive: true,
      }).returning();
      await tx.insert(subscriptions).values({
        tenantId: tenant.id, planCode: "trial", status: "trial",
        trialEndsAt, currentPeriodStart: now, currentPeriodEnd: trialEndsAt,
        graceEndsAt: addDays(trialEndsAt, GRACE_DAYS),
      });
      // Trade template: seed product masters for this trade (rates editable).
      const templateProducts = tradeInfo(input.tradeType).products;
      if (templateProducts.length) {
        await tx.insert(products).values(templateProducts.map((p) => ({
          shopId: shop.id, englishName: p.englishName, tamilName: p.tamilName,
          price: "0", unit: p.unit, category: p.category,
        })));
      }
      await seedCitiesForShopTx(tx, shop.id);
      await seedPlacesForShopTx(tx, shop.id);
      for (const [billType, prefix] of [["sale_bill", "BILL-"], ["supplier_bill", "SB-"]] as const) {
        await tx.insert(billCounters).values({
          shopId: shop.id, billType, prefix, currentNumber: 0, nextNumber: 1,
        }).onConflictDoNothing({ target: [billCounters.shopId, billCounters.billType] });
      }
      await tx.insert(whatsappSettings).values({
        shopId: shop.id, provider: "whatsapp_web", isEnabled: false, isTestMode: false,
      }).onConflictDoNothing({ target: whatsappSettings.shopId });
      await tx.insert(shopPrintHeaders).values({
        shopId: shop.id, headerText: null, footerText: null, logoUrl: null,
      });
      await writeAudit({
        tenantId: tenant.id, actorUserId: owner.id, actorRole: "admin",
        action: "tenant.signup", entityType: "tenant", entityId: tenant.id,
        metadata: { slug: tenant.slug, shopId: shop.id, tradeType: input.tradeType }, ip,
      }, tx);
      return { tenant, shop, owner };
    });
    invalidateEntitlements(result.tenant.id);
    return result;
  } catch (e: any) {
    if (e?.code === "23505" && /mobile|email/.test(String(e?.detail || e?.message || ""))) {
      throw new HttpError(409, "An account with this mobile or email already exists. Please sign in instead.");
    }
    throw e;
  }
}

export async function onboardingChecklist(tenantId: number) {
  const tenantShops = await db.select({ id: shops.id }).from(shops)
    .where(eq(shops.tenantId, tenantId));
  const shopIds = tenantShops.map((s) => s.id);
  const countIn = async (table: any) => {
    if (!shopIds.length) return 0;
    const [row] = await db.select({ count: sql<number>`count(*)::int` }).from(table)
      .where(sql`${table.shopId} IN (${sql.join(shopIds.map((id) => sql`${id}`), sql`, `)})`);
    return row?.count ?? 0;
  };
  const [productCount, customerCount, saleCount] = await Promise.all([
    countIn(products), countIn(customers), countIn(sales),
  ]);
  let whatsappConfigured = false;
  let whatsappConnected = false;
  if (shopIds.length) {
    const settings = await db.select().from(whatsappSettings)
      .where(sql`${whatsappSettings.shopId} IN (${sql.join(shopIds.map((id) => sql`${id}`), sql`, `)})`);
    whatsappConfigured = settings.some((s) => s.isEnabled && s.provider !== "none");
    whatsappConnected = settings.some((s) => Boolean(s.webConnectedNumber));
    if (!whatsappConnected) {
      const [sent] = await db.select({ count: sql<number>`count(*)::int` })
        .from(whatsappMessageLog)
        .where(and(
          sql`${whatsappMessageLog.shopId} IN (${sql.join(shopIds.map((id) => sql`${id}`), sql`, `)})`,
          eq(whatsappMessageLog.status, "sent"),
        ));
      whatsappConnected = (sent?.count ?? 0) > 0;
    }
  }
  return {
    hasProducts: productCount > 0,
    hasCustomers: customerCount > 0,
    whatsappConfigured,
    whatsappConnected,
    hasFirstBill: saleCount > 0,
    counts: { shops: shopIds.length, branches: shopIds.length, products: productCount, customers: customerCount, bills: saleCount },
  };
}
