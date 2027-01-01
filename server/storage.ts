import session from "express-session";
import createMemoryStore from "memorystore";
import connectPg from "connect-pg-simple";
import { db } from "./db";
import { eq, sql, and, or, gte, lt, inArray, isNull, type SQL } from "drizzle-orm";
import {
  shops, users, places, parties, customers, products, purchases, sales, collections,
  purchaseVouchers, supplierPayments, supplierPaymentAllocations, billCounters, cities, customerOpeningBalances,
  tenants, stockLosses, stockTransfers, expenses,
} from "@shared/schema";
import type {
  Shop, InsertShop, User, InsertUser, Place, InsertPlace, Party, InsertParty,
  Customer, InsertCustomer, Product, InsertProduct,
  Purchase, InsertPurchase, Sale, InsertSale,
  Collection, InsertCollection, PurchaseVoucher, InsertPurchaseVoucher,
  SupplierPayment, InsertSupplierPayment, BillCounter,
} from "@shared/schema";
import {
  getContext, hashPassword, HttpError, isLegacySuperRole, money, numField,
  planLimitError, round2,
} from "./security";
import { claimUsageTx, getEntitlements, invalidateEntitlements } from "./entitlements";
import { computePurchaseAmounts, ledgerBalance } from "./money";
import { unsoldRemaining, istDayKey } from "@shared/stock";
import { sortProducts } from "@shared/product-sort";
import { splitBillCharges, validateBillCharges, coveredSaleIds, unbilledCostRows } from "@shared/supplier-bill";
import {
  allocatePaymentAmount, fromPaise, groupPurchaseBills, planAllocations,
  summarizePurchaseBills, toPaise, type ExplicitAllocationRequest,
} from "./supplier-allocation";

const MemoryStore = createMemoryStore(session);
const PostgresSessionStore = connectPg(session);

// ---------------------------------------------------------------------------
// Tenant + shop scoping. The auth guard (server/routes.ts) puts the
// authenticated user, their tenant (from the DB user, never client input)
// and effective shop into AsyncLocalStorage; every query below is then
// scoped automatically, so a handler that forgets a check still cannot cross
// tenants. No context = boot/seed/internal only. Platform admin must select
// a tenant shop first; with none selected, business queries see nothing.
// parties/places shop_id is NOT NULL since migration 0002.
// ---------------------------------------------------------------------------
function scopeIds(): number[] | null {
  const ctx = getContext();
  if (!ctx) return null;
  const ids = [ctx.shopId, ...ctx.accessibleShopIds].filter(
    (v): v is number => typeof v === "number",
  );
  return ids.length ? Array.from(new Set(ids)) : [-1];
}
function scopeCond(col: any): SQL | undefined {
  const ids = scopeIds();
  if (!ids) return undefined;
  return inArray(col, ids);
}
function whereAll(...conds: (SQL | undefined)[]): SQL | undefined {
  const c = conds.filter(Boolean) as SQL[];
  return c.length ? and(...c) : undefined;
}
/** Stamp/force shopId on a create payload; writes go to the effective shop. */
function forceShop<T extends Record<string, any>>(data: T, required = true): T {
  const ctx = getContext();
  const out: any = { ...data };
  if (ctx) {
    if (ctx.shopId == null) {
      throw new HttpError(400, ctx.isPlatformAdmin
        ? "Select a tenant shop before creating records"
        : "User is not assigned to a shop");
    }
    // A payload shopId is honoured only when it is an accessible shop;
    // otherwise the effective shop wins (guard already 403s explicit
    // cross-tenant shopIds in query/body).
    if (!(typeof out.shopId === "number" && ctx.accessibleShopIds.includes(out.shopId))) {
      out.shopId = ctx.shopId;
    }
  }
  if (required && (out.shopId == null || out.shopId === 0)) {
    throw new HttpError(400, "Select a shop before creating records");
  }
  return out;
}
/** Updates may never move a row to another shop/tenant. */
function stripShopMove<T extends Record<string, any>>(updates: T): T {
  const out: any = { ...updates };
  delete out.shopId;
  delete out.tenantId;
  delete out.id;
  delete out.createdAt;
  return out;
}
const isUniqueViolation = (e: any) =>
  e?.code === "23505" || /unique|duplicate key/i.test(String(e?.message || ""));

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Opt-in list window: limit/offset + IST date range. Absent = legacy
 *  full list (existing screens unchanged); new/large-data callers pass a
 *  window so payloads stay bounded as history grows. */
export interface ListOpts { limit?: number; offset?: number; from?: Date; to?: Date }
export function parseListOpts(query: any): ListOpts {
  const out: ListOpts = {};
  const lim = parseInt(String(query?.limit ?? ""), 10);
  if (Number.isFinite(lim) && lim > 0) out.limit = Math.min(lim, 5000);
  const off = parseInt(String(query?.offset ?? ""), 10);
  if (Number.isFinite(off) && off > 0) out.offset = off;
  const day = (v: any) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
  const from = day(query?.from), to = day(query?.to);
  // IST inclusive bounds (stored timestamps are UTC).
  if (from) out.from = new Date(Date.parse(from + "T00:00:00Z") - 330 * 60000);
  if (to) out.to = new Date(Date.parse(to + "T00:00:00Z") + 86400000 - 330 * 60000);
  return out;
}
function windowed(q: any, opts?: ListOpts) {
  if (opts?.limit != null) q = q.limit(opts.limit);
  if (opts?.offset) q = q.offset(opts.offset);
  return q;
}

export class DatabaseStorage {
  public sessionStore: session.Store;

  constructor() {
    // Postgres-backed sessions whenever a database is configured (survives
    // restarts, works behind Render/Railway); memory only as a dev fallback.
    this.sessionStore = process.env.DATABASE_URL
      ? new PostgresSessionStore({
          // Cap session pool like the app pool (Vercel: 1/instance) so warm
          // instances cannot multiply Neon connections ~10x via sessions.
          conObject: { connectionString: process.env.DATABASE_URL,
            max: process.env.VERCEL ? 1 : 5,
            ssl: /sslmode=require/.test(process.env.DATABASE_URL) ? { rejectUnauthorized: false } : undefined },
          createTableIfMissing: true,
          tableName: "session",
        })
      : new MemoryStore({ checkPeriod: 86400000, max: 1000 });
  }

  // ---- Shops -------------------------------------------------------------
  /** Tenant shops visible to the context: tenant user -> own accessible
   *  shops; platform with selected shop -> that tenant's shops; platform
   *  without selection -> none (use /api/platform/*); no context -> all. */
  async getAllShops(): Promise<Shop[]> {
    const ctx = getContext();
    if (!ctx) return db.select().from(shops).orderBy(shops.name);
    if (ctx.tenantId != null && ctx.isPlatformAdmin) {
      return db.select().from(shops).where(eq(shops.tenantId, ctx.tenantId)).orderBy(shops.name);
    }
    const ids = scopeIds();
    if (!ids) return db.select().from(shops).orderBy(shops.name);
    return db.select().from(shops).where(inArray(shops.id, ids)).orderBy(shops.name);
  }
  async getShops(): Promise<Shop[]> {
    return this.getAllShops();
  }
  async getTenantShops(tenantId: number): Promise<Shop[]> {
    return db.select().from(shops).where(eq(shops.tenantId, tenantId)).orderBy(shops.name);
  }
  async getShopsForUser(userId: number): Promise<Shop[]> {
    const user = await this.getUser(userId);
    if (!user) return [];
    if (user.isPlatformAdmin) {
      const ctx = getContext();
      return ctx?.tenantId ? this.getTenantShops(ctx.tenantId) : [];
    }
    if (!user.tenantId) return [];
    const tenantShops = await this.getTenantShops(user.tenantId);
    const allowed = new Set([user.shopId, ...(user.accessibleShopIds || [])]);
    // Tenant admins see all their tenant's shops; others only assigned ones.
    if (user.role === "admin") return tenantShops;
    return tenantShops.filter((shop) => allowed.has(shop.id));
  }
  async getShop(id: number): Promise<Shop | undefined> {
    if (!Number.isInteger(id) || id <= 0) return undefined;
    const ctx = getContext();
    const [shop] = await db.select().from(shops).where(eq(shops.id, id)).limit(1);
    if (!shop) return undefined;
    if (!ctx) return shop;
    if (ctx.isPlatformAdmin) return ctx.shopId === id || ctx.tenantId === shop.tenantId ? shop : undefined;
    return shop.tenantId === ctx.tenantId && scopeIds()!.includes(id) ? shop : undefined;
  }
  /** Unscoped shop lookup for internal/platform paths (caller authorizes). */
  async getShopUnscoped(id: number): Promise<Shop | undefined> {
    if (!Number.isInteger(id) || id <= 0) return undefined;
    const [shop] = await db.select().from(shops).where(eq(shops.id, id)).limit(1);
    return shop || undefined;
  }
  async createShop(insertShop: InsertShop & { tenantId?: number }): Promise<Shop> {
    const ctx = getContext();
    const tenantId = ctx?.tenantId ?? insertShop.tenantId;
    if (!tenantId) throw new HttpError(400, "Select a tenant shop / sign in as a tenant admin before creating a shop");
    const { tenantId: _t, subscriptionType: _st, subscriptionExpiresAt: _se,
      maxUsers: _mu, currentUserCount: _cuc, ...rest } = insertShop as any;
    const [shop] = await db.insert(shops).values({ ...rest, tenantId }).returning();
    invalidateEntitlements(tenantId);
    return shop;
  }
  async updateShop(id: number, updates: Partial<InsertShop>): Promise<Shop | undefined> {
    const existing = await this.getShop(id);
    if (!existing) return undefined;
    const { id: _id, createdAt: _c, tenantId: _t, subscriptionType: _st,
      subscriptionExpiresAt: _se, maxUsers: _mu, currentUserCount: _cuc,
      ...safe } = updates as any;
    const [shop] = await db.update(shops).set(safe).where(eq(shops.id, id)).returning();
    if (shop) invalidateEntitlements(shop.tenantId);
    return shop || undefined;
  }
  async getUserShop(userId: number): Promise<Shop | undefined> {
    const [shop] = await db
      .select({ shop: shops })
      .from(users)
      .innerJoin(shops, eq(users.shopId, shops.id))
      .where(eq(users.id, userId));
    return shop?.shop || undefined;
  }
  /** @deprecated legacy current_user_count is no longer maintained. */
  async updateShopUserCount(_shopId: number): Promise<void> { /* no-op */ }

  // ---- Users (passwords always scrypt-hashed here, centrally) ------------
  /** Context-checked user lookup: tenant users only see own-tenant users;
   *  platform sees the selected tenant's users (or itself). Cross-tenant
   *  ids behave as not-found. No context = internal (auth/boot). */
  async getUser(id: number): Promise<User | undefined> {
    if (!Number.isInteger(id) || id <= 0) return undefined;
    const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!user) return undefined;
    const ctx = getContext();
    if (!ctx || ctx.userId === id) return user;
    if (ctx.isPlatformAdmin) {
      return ctx.tenantId != null && user.tenantId === ctx.tenantId ? user : undefined;
    }
    return user.tenantId === ctx.tenantId && !user.isPlatformAdmin ? user : undefined;
  }
  /** Unscoped lookup for auth/platform internals (caller authorizes). */
  async getUserUnscoped(id: number): Promise<User | undefined> {
    if (!Number.isInteger(id) || id <= 0) return undefined;
    const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    return user || undefined;
  }
  async getUsersByShop(shopId: number): Promise<User[]> {
    const shop = await this.getShop(shopId);
    if (getContext() && !shop) return [];
    return db.select().from(users).where(eq(users.shopId, shopId));
  }
  async getUserByUsername(username: string, tenantId?: number): Promise<User | undefined> {
    const conds: SQL[] = [eq(users.username, username)];
    if (tenantId) conds.push(eq(users.tenantId, tenantId));
    const rows = await db.select().from(users).where(and(...conds)).limit(2);
    return rows.length === 1 ? rows[0] : undefined;
  }
  async findUsersByIdentifier(identifier: string): Promise<User[]> {
    const id = identifier.trim();
    const mobile = id.replace(/\D/g, "");
    const conds: SQL[] = [eq(users.username, id), eq(users.email, id.toLowerCase())];
    if (mobile.length >= 10) {
      const ten = mobile.length > 10 ? mobile.slice(-10) : mobile;
      conds.push(eq(users.mobile, ten));
    }
    return db.select().from(users).where(or(...conds)).limit(10);
  }
  private async validateTenantShops(tenantId: number, shopIds: (number | null | undefined)[]) {
    const ids = Array.from(new Set(shopIds.filter((v): v is number => typeof v === "number")));
    if (!ids.length) return ids;
    const rows = await db.select({ id: shops.id }).from(shops)
      .where(and(eq(shops.tenantId, tenantId), inArray(shops.id, ids)));
    if (rows.length !== ids.length) {
      throw new HttpError(403, "Shop does not belong to your business");
    }
    return ids;
  }
  async createUser(insertUser: InsertUser & { tenantId?: number }): Promise<User> {
    const ctx = getContext();
    const tenantId = ctx && !ctx.isPlatformAdmin ? ctx.tenantId : (ctx?.tenantId ?? insertUser.tenantId ?? null);
    if (!tenantId) throw new HttpError(400, "A tenant is required to create a user");
    const role = insertUser.role || "cashier";
    if (isLegacySuperRole(role)) {
      throw new HttpError(403, "Legacy super-admin roles cannot be created; use admin");
    }
    const accessible = await this.validateTenantShops(tenantId, insertUser.accessibleShopIds || []);
    const shopId = insertUser.shopId ?? accessible[0] ?? ctx?.shopId ?? null;
    if (shopId != null) await this.validateTenantShops(tenantId, [shopId]);
    const { tenantId: _t, isPlatformAdmin: _p, ...rest } = insertUser as any;
    const [user] = await db.insert(users).values({
      ...rest,
      tenantId,
      isPlatformAdmin: false,
      email: insertUser.email ? String(insertUser.email).trim().toLowerCase() : null,
      mobile: insertUser.mobile ? String(insertUser.mobile).replace(/\D/g, "").slice(-10) : null,
      password: await hashPassword(insertUser.password),
      role,
      shopId,
      permissions: insertUser.permissions || [],
      canAccessMultipleShops: accessible.length > 1,
      accessibleShopIds: accessible.length ? accessible : shopId ? [shopId] : [],
    }).returning();
    invalidateEntitlements(tenantId);
    return user;
  }
  async deleteUser(id: number): Promise<boolean> {
    const user = await this.getUser(id);
    if (!user || user.isPlatformAdmin) return false;
    const deleted = await db.delete(users)
      .where(and(eq(users.id, id), eq(users.isPlatformAdmin, false)))
      .returning({ id: users.id });
    if (deleted.length && user.tenantId) invalidateEntitlements(user.tenantId);
    return deleted.length > 0;
  }
  async updateUser(id: number, updates: Partial<InsertUser>): Promise<User | undefined> {
    const existing = await this.getUser(id);
    if (!existing) return undefined;
    const safe: any = { ...updates };
    delete safe.id;
    delete safe.createdAt;
    delete safe.tenantId;
    delete safe.isPlatformAdmin;
    if (safe.role && isLegacySuperRole(safe.role)) {
      throw new HttpError(403, "Legacy super-admin roles cannot be granted; use admin");
    }
    if (existing.isPlatformAdmin && getContext()?.userId !== id) return undefined;
    if (existing.tenantId) {
      if (safe.shopId != null) await this.validateTenantShops(existing.tenantId, [safe.shopId]);
      if (Array.isArray(safe.accessibleShopIds)) {
        safe.accessibleShopIds = await this.validateTenantShops(existing.tenantId, safe.accessibleShopIds);
        safe.canAccessMultipleShops = safe.accessibleShopIds.length > 1;
      }
    }
    if (safe.email !== undefined) safe.email = safe.email ? String(safe.email).trim().toLowerCase() : null;
    if (safe.mobile !== undefined) safe.mobile = safe.mobile ? String(safe.mobile).replace(/\D/g, "").slice(-10) : null;
    if (safe.password) safe.password = await hashPassword(safe.password);
    const [user] = await db.update(users).set(safe).where(eq(users.id, id)).returning();
    if (user?.tenantId) invalidateEntitlements(user.tenantId);
    return user || undefined;
  }
  async getAllUsers(): Promise<User[]> {
    const ctx = getContext();
    if (!ctx) return db.select().from(users).orderBy(users.username);
    if (!ctx.tenantId) return [];
    return db.select().from(users)
      .where(and(eq(users.tenantId, ctx.tenantId), eq(users.isPlatformAdmin, false)))
      .orderBy(users.username);
  }
  async updateUserLastLogin(id: number): Promise<void> {
    await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, id));
  }
  async grantShopAccess(userId: number, shopIds: number[]): Promise<User | undefined> {
    const user = await this.getUser(userId);
    if (!user?.tenantId) return undefined;
    const valid = await this.validateTenantShops(user.tenantId, shopIds);
    const merged = Array.from(new Set([...(user.accessibleShopIds || []), ...valid]));
    const [updated] = await db.update(users)
      .set({ accessibleShopIds: merged, canAccessMultipleShops: merged.length > 1 })
      .where(eq(users.id, userId)).returning();
    return updated || undefined;
  }
  async revokeShopAccess(userId: number, shopIds: number[]): Promise<User | undefined> {
    const user = await this.getUser(userId);
    if (!user) return undefined;
    const remaining = (user.accessibleShopIds || []).filter((id) => !shopIds.includes(id));
    const [updated] = await db.update(users)
      .set({ accessibleShopIds: remaining, canAccessMultipleShops: remaining.length > 1 })
      .where(eq(users.id, userId)).returning();
    return updated || undefined;
  }
  async countUsers(): Promise<number> {
    const [row] = await db.select({ count: sql<number>`count(*)::int` }).from(users);
    return row?.count ?? 0;
  }
  async getTenant(tenantId: number) {
    const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
    return tenant || undefined;
  }

  // ---- Cities / places / parties -----------------------------------------
  async getAllCities(shopId?: number): Promise<any[]> {
    const cond = whereAll(shopId ? eq(cities.shopId, shopId) : undefined, scopeCond(cities.shopId));
    const q = db.select().from(cities);
    return cond ? q.where(cond) : q;
  }
  async getCity(id: number): Promise<any | undefined> {
    const [city] = await db
      .select()
      .from(cities)
      .where(whereAll(eq(cities.id, id), scopeCond(cities.shopId)));
    return city || undefined;
  }
  async createCity(shopId: number, name: string, tamilName: string): Promise<any> {
    const data = forceShop({ shopId, name, tamilName });
    const [city] = await db.insert(cities).values(data).returning();
    return city;
  }
  async updateCity(id: number, updates: { name?: string; tamilName?: string }): Promise<any | undefined> {
    const set: any = stripShopMove(updates as any);
    if (!Object.keys(set).length) return this.getCity(id);
    const [updated] = await db.update(cities).set(set)
      .where(whereAll(eq(cities.id, id), scopeCond(cities.shopId))).returning();
    return updated || undefined;
  }
  async deleteCity(id: number): Promise<boolean> {
    const deleted = await db.delete(cities)
      .where(whereAll(eq(cities.id, id), scopeCond(cities.shopId)))
      .returning({ id: cities.id });
    return deleted.length > 0;
  }
  async getAllPlaces(shopId?: number): Promise<Place[]> {
    const cond = whereAll(
      shopId ? eq(places.shopId, shopId) : undefined,
      scopeCond(places.shopId),
    );
    const q = db.select().from(places);
    return cond ? q.where(cond) : q;
  }
  async getPlace(id: number): Promise<Place | undefined> {
    if (!Number.isInteger(id) || id <= 0) return undefined;
    const [place] = await db
      .select()
      .from(places)
      .where(whereAll(eq(places.id, id), scopeCond(places.shopId)));
    return place || undefined;
  }
  async getPlacesByCity(cityId: number): Promise<Place[]> {
    return db
      .select()
      .from(places)
      .where(whereAll(eq(places.cityId, cityId), scopeCond(places.shopId)));
  }
  async createPlace(insertPlace: InsertPlace): Promise<Place> {
    const data = forceShop({ ...insertPlace });
    const [place] = await db.insert(places).values(data).returning();
    return place;
  }
  async updatePlace(id: number, updates: Partial<InsertPlace>): Promise<Place | undefined> {
    const existing = await this.getPlace(id);
    if (!existing) return undefined;
    const set: any = stripShopMove(updates);
    const [updated] = await db
      .update(places)
      .set(set)
      .where(whereAll(eq(places.id, id), scopeCond(places.shopId)))
      .returning();
    return updated || undefined;
  }
  async deletePlace(id: number): Promise<boolean> {
    const deleted = await db
      .delete(places)
      .where(whereAll(eq(places.id, id), scopeCond(places.shopId)))
      .returning({ id: places.id });
    return deleted.length > 0;
  }
  async getAllParties(shopId?: number): Promise<Party[]> {
    const cond = whereAll(
      shopId ? eq(parties.shopId, shopId) : undefined,
      scopeCond(parties.shopId),
    );
    const q = db.select().from(parties);
    return cond ? q.where(cond) : q;
  }
  async getParty(id: number): Promise<Party | undefined> {
    if (!Number.isInteger(id) || id <= 0) return undefined;
    const [party] = await db
      .select()
      .from(parties)
      .where(whereAll(eq(parties.id, id), scopeCond(parties.shopId)));
    return party || undefined;
  }
  async createParty(insertParty: InsertParty): Promise<Party> {
    const data: any = forceShop({ ...insertParty });
    data.openingBalance = money(numField(data.openingBalance ?? 0, "openingBalance", { min: -1e9 }));
    const [party] = await db.insert(parties).values(data).returning();
    return party;
  }
  async updateParty(id: number, updates: Partial<InsertParty>): Promise<Party | undefined> {
    const existing = await this.getParty(id);
    if (!existing) return undefined;
    const set: any = stripShopMove(updates);
    if (set.openingBalance != null && set.openingBalance !== "")
      set.openingBalance = money(numField(set.openingBalance, "openingBalance", { min: -1e9 }));
    const [updated] = await db
      .update(parties)
      .set(set)
      .where(whereAll(eq(parties.id, id), scopeCond(parties.shopId)))
      .returning();
    return updated || undefined;
  }
  async deleteParty(id: number): Promise<boolean> {
    const deleted = await db
      .delete(parties)
      .where(whereAll(eq(parties.id, id), scopeCond(parties.shopId)))
      .returning({ id: parties.id });
    return deleted.length > 0;
  }

  // ---- Customers + ledger-derived balances --------------------------------
  // currentBalance = openingBalance + sum(sales.total) - sum(collections.amount)
  private async attachBalances(rows: any[]): Promise<Customer[]> {
    if (!rows.length) return rows;
    const ids = rows.map((r) => r.id);
    const [opening, saleSums, collectionSums] = await Promise.all([
      db
        .select()
        .from(customerOpeningBalances)
        .where(inArray(customerOpeningBalances.customerId, ids)),
      db
        .select({
          customerId: sales.customerId,
          total: sql<string>`coalesce(sum(${sales.total}),0)`,
        })
        .from(sales)
        .where(inArray(sales.customerId, ids))
        .groupBy(sales.customerId),
      db
        .select({
          customerId: collections.customerId,
          total: sql<string>`coalesce(sum(${collections.amount}),0)`,
        })
        .from(collections)
        .where(inArray(collections.customerId, ids))
        .groupBy(collections.customerId),
    ]);
    const openBy = new Map(opening.map((o) => [`${o.shopId}:${o.customerId}`, parseFloat(o.openingBalance)]));
    const saleBy = new Map(saleSums.map((s) => [s.customerId, parseFloat(s.total)]));
    const collBy = new Map(collectionSums.map((c) => [c.customerId, parseFloat(c.total)]));
    return rows.map((r) => {
      const openingBalance = openBy.get(`${r.shopId}:${r.id}`) ?? 0;
      const current = openingBalance + (saleBy.get(r.id) ?? 0) - (collBy.get(r.id) ?? 0);
      return { ...r, openingBalance: money(openingBalance), currentBalance: ledgerBalance(openingBalance, saleBy.get(r.id) ?? 0, collBy.get(r.id) ?? 0) };
    });
  }
  async getAllCustomers(shopId?: number, opts?: ListOpts): Promise<Customer[]> {
    const cond = whereAll(shopId ? eq(customers.shopId, shopId) : undefined, scopeCond(customers.shopId));
    let q: any = db.select().from(customers).orderBy(customers.id);
    if (cond) q = q.where(cond);
    return this.attachBalances(await windowed(q, opts));
  }
  async getCustomer(id: number): Promise<Customer | undefined> {
    if (!Number.isInteger(id) || id <= 0) return undefined;
    const [customer] = await db
      .select()
      .from(customers)
      .where(whereAll(eq(customers.id, id), scopeCond(customers.shopId)));
    if (!customer) return undefined;
    return (await this.attachBalances([customer]))[0];
  }
  async getCustomersByPlace(placeId: number): Promise<Customer[]> {
    const rows = await db
      .select()
      .from(customers)
      .where(whereAll(eq(customers.placeId, placeId), scopeCond(customers.shopId)));
    return this.attachBalances(rows);
  }
  async createCustomer(insertCustomer: InsertCustomer): Promise<Customer> {
    const { openingBalance, currentBalance: _ignored, ...rest } = insertCustomer as any;
    const data = forceShop(rest);
    const opening = openingBalance != null && openingBalance !== ""
      ? numField(openingBalance, "openingBalance", { min: -1e9 })
      : 0;
    const created = await db.transaction(async (tx) => {
      const [customer] = await tx.insert(customers).values(data).returning();
      await tx
        .insert(customerOpeningBalances)
        .values({ shopId: customer.shopId, customerId: customer.id, openingBalance: money(opening) })
        .onConflictDoUpdate({
          target: [customerOpeningBalances.shopId, customerOpeningBalances.customerId],
          set: { openingBalance: money(opening), updatedAt: new Date() },
        });
      return customer;
    });
    return (await this.attachBalances([created]))[0];
  }
  async updateCustomer(id: number, updates: Partial<InsertCustomer>): Promise<Customer | undefined> {
    const { openingBalance, currentBalance: _ignored, ...rest } = updates as any;
    const existing = await this.getCustomer(id);
    if (!existing) return undefined;
    await db.transaction(async (tx) => {
      if (Object.keys(stripShopMove(rest)).length) {
        await tx
          .update(customers)
          .set(stripShopMove(rest))
          .where(whereAll(eq(customers.id, id), scopeCond(customers.shopId)));
      }
      if (openingBalance != null && openingBalance !== "") {
        const opening = numField(openingBalance, "openingBalance", { min: -1e9 });
        await tx
          .insert(customerOpeningBalances)
          .values({ shopId: existing.shopId, customerId: id, openingBalance: money(opening) })
          .onConflictDoUpdate({
            target: [customerOpeningBalances.shopId, customerOpeningBalances.customerId],
            set: { openingBalance: money(opening), updatedAt: new Date() },
          });
      }
    });
    return this.getCustomer(id);
  }
  async deleteCustomer(id: number): Promise<boolean> {
    const existing = await this.getCustomer(id);
    if (!existing) return false;
    // Opening-balance row is owned by the customer; remove it in the same
    // transaction (its FK previously made every customer delete fail 500).
    // Sales/collections FKs still block deletion of transacted customers.
    return db.transaction(async (tx) => {
      await tx.delete(customerOpeningBalances)
        .where(eq(customerOpeningBalances.customerId, id));
      const deleted = await tx.delete(customers)
        .where(whereAll(eq(customers.id, id), scopeCond(customers.shopId)))
        .returning({ id: customers.id });
      return deleted.length > 0;
    });
  }
  /** @deprecated Balances are ledger-derived; kept as a no-op for old callers. */
  async updateCustomerBalance(id: number, _amount: number): Promise<Customer | undefined> {
    return this.getCustomer(id);
  }

  // ---- Products ------------------------------------------------------------
  async getAllProducts(shopId?: number, includeInactive = false): Promise<Product[]> {
    const cond = whereAll(
      shopId ? eq(products.shopId, shopId) : undefined,
      includeInactive ? undefined : eq(products.isActive, true),
      scopeCond(products.shopId),
    );
    const q = db.select().from(products);
    const rows = cond ? await q.where(cond) : await q;
    return sortProducts(rows);
  }
  async getProduct(id: number): Promise<Product | undefined> {
    if (!Number.isInteger(id) || id <= 0) return undefined;
    const [product] = await db
      .select()
      .from(products)
      .where(whereAll(eq(products.id, id), scopeCond(products.shopId)));
    return product || undefined;
  }
  async createProduct(insertProduct: InsertProduct): Promise<Product> {
    const data = forceShop({ ...insertProduct, unit: insertProduct.unit || "kg" });
    numField(data.price, "price", { min: 0 });
    const [product] = await db.insert(products).values(data).returning();
    return product;
  }
  async updateProduct(id: number, updates: Partial<InsertProduct>): Promise<Product | undefined> {
    if ((updates as any).price != null) numField((updates as any).price, "price", { min: 0 });
    const [updated] = await db
      .update(products)
      .set(stripShopMove(updates))
      .where(whereAll(eq(products.id, id), scopeCond(products.shopId)))
      .returning();
    return updated || undefined;
  }
  async deleteProduct(id: number): Promise<boolean> {
    try {
      const deleted = await db
        .delete(products)
        .where(whereAll(eq(products.id, id), scopeCond(products.shopId)))
        .returning({ id: products.id });
      return deleted.length > 0;
    } catch (error: any) {
      // Referenced by sales/purchases/vouchers/stock: archive instead of
      // deleting so history keeps its product name; hidden from POS/Masters.
      const code = error?.code ?? error?.cause?.code;
      if (code !== "23503") throw error;
      const archived = await db
        .update(products)
        .set({ isActive: false })
        .where(whereAll(eq(products.id, id), scopeCond(products.shopId)))
        .returning({ id: products.id });
      return archived.length > 0;
    }
  }

  // ---- Bill counters (atomic upsert + row lock inside the caller's tx) -----
  private async nextBillNumberTx(
    tx: Tx, shopId: number, billType: string, prefix: string, pad: number,
  ): Promise<string> {
    const [existing] = await tx
      .select()
      .from(billCounters)
      .where(and(eq(billCounters.shopId, shopId), eq(billCounters.billType, billType)))
      .for("update");
    let n: number;
    // Never reuse a number already on a bill (imported/migrated data may be
    // ahead of the counter, e.g. SB-0002 with counter still at 0).
    let existingMax = 0;
    // Seed scan only when the counter is new/zero (migrated data may be
    // ahead). Once seeded, trust the counter: the regexp max() over the
    // shop's whole history ran inside the counter lock on EVERY bill.
    if ((billType === "supplier_bill" || billType === "sale_bill")
        && (!existing || existing.currentNumber === 0)) {
      const col = billType === "supplier_bill" ? purchases.billNumber : sales.billNo;
      const tbl = billType === "supplier_bill" ? purchases : sales;
      const [row] = await tx
        .select({ max: sql<number>`coalesce(max(nullif(regexp_replace(${col}, '\\D', '', 'g'), '')::int), 0)` })
        .from(tbl as any)
        .where(eq((tbl as any).shopId, shopId));
      existingMax = row?.max ?? 0;
    }
    if (existing) {
      n = Math.max(existing.currentNumber, existingMax) + 1;
      await tx
        .update(billCounters)
        .set({ currentNumber: n, nextNumber: n + 1, updatedAt: new Date() })
        .where(eq(billCounters.id, existing.id));
      prefix = existing.prefix || prefix;
    } else {
      // Seed from existing sale bills so a migrated DB doesn't reuse numbers.
      const seed = existingMax;
      n = seed + 1;
      const inserted = await tx
        .insert(billCounters)
        .values({ shopId, billType, prefix, currentNumber: n, nextNumber: n + 1 })
        .onConflictDoNothing({ target: [billCounters.shopId, billCounters.billType] })
        .returning();
      if (!inserted.length) {
        // Lost a race: retry against the now-existing row.
        return this.nextBillNumberTx(tx, shopId, billType, prefix, pad);
      }
    }
    return `${prefix}${String(n).padStart(pad, "0")}`;
  }
  async getNextBillNumber(shopId: number, billType: string, prefix = ""): Promise<string> {
    const effectivePrefix = prefix || (billType === "supplier_bill" ? "SB-" : `${billType.toUpperCase()}-`);
    return db.transaction((tx) => this.nextBillNumberTx(tx, shopId, billType, effectivePrefix, 4));
  }
  async generateBillNo(shopId?: number): Promise<string> {
    const ctx = getContext();
    const target = shopId ?? ctx?.shopId ?? undefined;
    if (!target) throw new HttpError(400, "Select a shop before generating a bill number");
    return db.transaction((tx) => this.nextBillNumberTx(tx, target, "sale_bill", "BILL-", 6));
  }
  async initializeBillCounter(shopId: number, billType: string, prefix = ""): Promise<BillCounter> {
    const effectivePrefix = prefix || (billType === "supplier_bill" ? "SB-" : `${billType.toUpperCase()}-`);
    await db
      .insert(billCounters)
      .values({ shopId, billType, prefix: effectivePrefix, currentNumber: 0, nextNumber: 1 })
      .onConflictDoNothing({ target: [billCounters.shopId, billCounters.billType] });
    const [counter] = await db
      .select()
      .from(billCounters)
      .where(and(eq(billCounters.shopId, shopId), eq(billCounters.billType, billType)));
    return counter;
  }

  // ---- Purchases (canonical commission, server-recomputed) -----------------
  private computePurchase(data: any) {
    return { ...data, ...computePurchaseAmounts(data) };
  }
  async getAllPurchases(shopId?: number, opts?: ListOpts): Promise<Purchase[]> {
    const cond = whereAll(shopId ? eq(purchases.shopId, shopId) : undefined,
      opts?.from ? gte(purchases.purchaseDate, opts.from) : undefined,
      opts?.to ? lt(purchases.purchaseDate, opts.to) : undefined,
      scopeCond(purchases.shopId));
    let q: any = db.select().from(purchases).orderBy(purchases.purchaseDate, purchases.id);
    if (cond) q = q.where(cond);
    return windowed(q, opts);
  }
  async getPurchasesByShop(shopId: number): Promise<Purchase[]> {
    return this.getAllPurchases(shopId);
  }
  async getPurchase(id: number): Promise<Purchase | undefined> {
    if (!Number.isInteger(id) || id <= 0) return undefined;
    const [purchase] = await db
      .select()
      .from(purchases)
      .where(whereAll(eq(purchases.id, id), scopeCond(purchases.shopId)));
    return purchase || undefined;
  }
  async createPurchase(insertPurchase: InsertPurchase): Promise<Purchase> {
    const data = this.computePurchase(forceShop({ ...insertPurchase, createdBy: (insertPurchase as any).createdBy ?? getContext()?.userId ?? null }));
    if (data.idempotencyKey) {
      const [existing] = await db
        .select()
        .from(purchases)
        .where(and(eq(purchases.shopId, data.shopId), eq(purchases.idempotencyKey, data.idempotencyKey)));
      if (existing) return existing;
    }
    try {
      return await db.transaction(async (tx) => {
        const [purchase] = await tx.insert(purchases).values(data).returning();
        return purchase;
      });
    } catch (e) {
      if (data.idempotencyKey && isUniqueViolation(e)) {
        const [existing] = await db
          .select()
          .from(purchases)
          .where(and(eq(purchases.shopId, data.shopId), eq(purchases.idempotencyKey, data.idempotencyKey)));
        if (existing) return existing;
      }
      throw e;
    }
  }
  async getPurchasesByParty(partyId: number): Promise<Purchase[]> {
    return db
      .select()
      .from(purchases)
      .where(whereAll(eq(purchases.partyId, partyId), scopeCond(purchases.shopId)));
  }
  async getPurchasesByProduct(productId: number): Promise<Purchase[]> {
    return db
      .select()
      .from(purchases)
      .where(whereAll(eq(purchases.productId, productId), scopeCond(purchases.shopId)));
  }
  async getPurchasesByPartyAndDate(partyId: number, date: string): Promise<Purchase[]> {
    const target = new Date(date);
    const start = new Date(target.getFullYear(), target.getMonth(), target.getDate());
    const end = new Date(target.getFullYear(), target.getMonth(), target.getDate() + 1);
    return db
      .select()
      .from(purchases)
      .where(
        whereAll(
          eq(purchases.partyId, partyId),
          gte(purchases.purchaseDate, start),
          lt(purchases.purchaseDate, end),
          scopeCond(purchases.shopId),
        ),
      );
  }
  async updatePurchase(id: number, updates: Partial<InsertPurchase>): Promise<Purchase | undefined> {
    const existing = await this.getPurchase(id);
    if (!existing) return undefined;
    if ((existing as any).lineType === "waste_adjustment") {
      throw new HttpError(409, "This line is a supplier-borne stock loss deduction. Reverse the stock loss from Stock instead.");
    }
    if ((existing as any).lineType === "transferred_stock") {
      throw new HttpError(409, "This line is transferred stock. Edit or reverse the transfer from Stock instead.");
    }
    if ((existing as any).lineType === "stock") {
      const [active] = await db.select({ id: stockTransfers.id }).from(stockTransfers)
        .where(and(eq(stockTransfers.stockPurchaseId, id), eq(stockTransfers.status, "active"))).limit(1);
      if (active) throw new HttpError(409, "Reverse the stock transfer before editing this stock line.");
    }
    const merged = this.computePurchase({ ...existing, ...stripShopMove(updates), id: undefined, createdAt: undefined });
    delete merged.id;
    delete merged.createdAt;
    const [updated] = await db
      .update(purchases)
      .set(merged)
      .where(whereAll(eq(purchases.id, id), scopeCond(purchases.shopId)))
      .returning();
    return updated || undefined;
  }
  async deletePurchasesByPartyAndDate(partyId: number, date: string): Promise<boolean> {
    const shopId = getContext()?.shopId;
    if (!shopId) throw new HttpError(400, "Select a shop first");
    return db.transaction(async (tx) => {
      await this.lockSupplierParty(tx, shopId, partyId);
      const rows = await tx.select().from(purchases).where(and(
        eq(purchases.shopId, shopId), eq(purchases.partyId, partyId)));
      const scoped = rows.filter((r: any) => istDayKey(r.purchaseDate) === date);
      if (!scoped.length) return false;
      const [active] = await tx.select({ id: stockTransfers.id }).from(stockTransfers)
        .where(and(inArray(stockTransfers.stockPurchaseId, scoped.map((r: any) => r.id)),
          eq(stockTransfers.status, "active"))).limit(1);
      if (active) throw new HttpError(409, "This bill has transferred stock. Reverse the transfer from Stock before editing/deleting the bill.");
      const [activeLoss] = await tx.select({ id: stockLosses.id }).from(stockLosses)
        .where(and(inArray(stockLosses.stockPurchaseId, scoped.map((r: any) => r.id)),
          eq(stockLosses.status, "active"))).limit(1);
      if (activeLoss) throw new HttpError(409, "This bill has a rotten/waste stock loss. Reverse the stock loss from Stock before editing/deleting the bill.");
      await tx.delete(stockLosses).where(and(
        inArray(stockLosses.stockPurchaseId, scoped.map((r: any) => r.id)),
        eq(stockLosses.status, "reversed")));
      // Reversed transfer history references the stock line (FK) — remove
      // it with the bill or the bill can never be deleted.
      await tx.delete(stockTransfers).where(and(
        inArray(stockTransfers.stockPurchaseId, scoped.map((r: any) => r.id)),
        eq(stockTransfers.status, "reversed")));
      const numbers = Array.from(new Set(scoped.map((r: any) => r.billNumber).filter(Boolean)));
      for (const billNumber of numbers) {
        await tx.delete(supplierPaymentAllocations).where(and(
          eq(supplierPaymentAllocations.shopId, shopId),
          eq(supplierPaymentAllocations.partyId, partyId),
          eq(supplierPaymentAllocations.billNumber, billNumber as string),
          eq(supplierPaymentAllocations.billDate, date)));
      }
      await tx.delete(purchases).where(inArray(purchases.id, scoped.map((r: any) => r.id)));
      // Sales billed on this date for this supplier become unbilled again,
      // so they can be re-billed instead of silently vanishing.
      const billed = await tx.select().from(sales).where(and(
        eq(sales.shopId, shopId), eq(sales.partyId, partyId),
        eq(sales.isIncludedInSupplierBill, true)));
      const toUnmark = billed.filter((r: any) => r.supplierBillDate && istDayKey(r.supplierBillDate) === date);
      if (toUnmark.length) {
        await tx.update(sales).set({ isIncludedInSupplierBill: false, supplierBillDate: null })
          .where(inArray(sales.id, toUnmark.map((r: any) => r.id)));
      }
      await this.reconcileSupplierPartyTx(tx, shopId, partyId);
      return true;
    });
  }

  /**
   * Atomic supplier-bill save (create or edit). One transaction:
   * validate -> (edit: delete only that bill's lines, reuse its number)
   * -> insert sold+stock lines with server-split charges -> mark only
   * fully-covered sales billed -> close only matching vouchers ->
   * reconcile payment allocations. A failure anywhere rolls back, so an
   * edit can never delete the old bill and leave a partial replacement.
   */
  async saveSupplierBill(input: {
    shopId: number; partyId: number; billDate: string;
    editingBillNumber?: string | null; editingBillDate?: string | null;
    /** Other same-day bill numbers loaded merged into the edit form. */
    editingBillNumbers?: string[];
    commissionPercent: unknown;
    charges: { marketFee: unknown; transport: unknown; iceCharges: unknown; boxCharges: unknown };
    soldLines: Array<{ productId: number; quantity: unknown; price: unknown; unit?: string | null }>;
    stockLines: Array<{ productId: number; quantity: unknown; unit?: string | null }>;
    saleIds?: number[]; idempotencyKey?: string | null;
  }) {
    const { shopId, partyId } = input;
    if (!input.soldLines.length && !input.stockLines.length)
      throw new HttpError(400, "Add at least one sold or stock item");
    const purchaseDate = new Date(`${input.billDate}T00:00:00+05:30`);
    if (isNaN(purchaseDate.getTime())) throw new HttpError(400, "Invalid bill date");
    if (purchaseDate.getTime() > Date.now() + 86400000)
      throw new HttpError(400, "Bill date cannot be in the future");
    // Validate + price every line before touching the DB.
    const priced = input.soldLines.map((l) => {
      const quantity = numField(l.quantity, "quantity", { exclusiveMin: true, max: 100000 });
      const price = numField(l.price, "price", { exclusiveMin: true, max: 10000000 });
      return { ...l, quantity, price, total: round2(quantity * price) };
    });
    const gross = round2(priced.reduce((s, l) => s + l.total, 0));
    const invalid = validateBillCharges({
      gross, commissionPercent: input.commissionPercent,
      charges: input.charges, hasSoldLines: priced.length > 0,
    });
    if (invalid) throw new HttpError(400, invalid);
    const splits = splitBillCharges(input.charges, priced.map((l) => l.total));
    const lineAmounts = priced.map((l, i) => computePurchaseAmounts({
      quantity: l.quantity, price: l.price,
      commissionPercent: input.commissionPercent, ...splits[i],
    }));
    for (const l of input.stockLines)
      numField(l.quantity, "stock quantity", { exclusiveMin: true, max: 100000 });

    return db.transaction(async (tx) => {
      await this.lockSupplierParty(tx, shopId, partyId);
      const [party] = await tx.select().from(parties)
        .where(and(eq(parties.id, partyId), eq(parties.shopId, shopId))).limit(1);
      if (!party) throw new HttpError(400, "Invalid supplier for this shop");
      const productIds = Array.from(new Set([
        ...input.soldLines.map((l) => l.productId),
        ...input.stockLines.map((l) => l.productId),
      ]));
      const productRows = await tx.select().from(products)
        .where(and(eq(products.shopId, shopId), inArray(products.id, productIds)));
      if (productRows.length !== productIds.length)
        throw new HttpError(400, "Invalid product for this shop");
      const unitOf = new Map(productRows.map((r: any) => [r.id, r.unit]));

      // Idempotent retry of a new bill: return the already-saved lines.
      if (input.idempotencyKey && !input.editingBillNumber) {
        const existing = await tx.select().from(purchases).where(and(
          eq(purchases.shopId, shopId),
          eq(purchases.idempotencyKey, `${input.idempotencyKey}-0`))).limit(1);
        if (existing.length) {
          const lines = await tx.select().from(purchases).where(and(
            eq(purchases.shopId, shopId), eq(purchases.partyId, partyId),
            eq(purchases.billNumber, existing[0].billNumber as string)));
          return { billNumber: existing[0].billNumber, billDate: input.billDate, lines, duplicate: true };
        }
      }

      let billNumber = input.editingBillNumber || null;
      let mergedBillNumbers: string[] = [];
      if (billNumber) {
        // The edit screen loads EVERY bill for this supplier+day merged
        // into one form (check-bill is party+date). Retiring only the
        // first bill number left the other same-day bills in place, so
        // their lines counted twice. Merge: delete all listed same-day
        // bills and re-insert the edited lines under the surviving
        // number. Lines of a listed number on any OTHER day are untouched.
        const mergeNumbers = Array.from(new Set(
          [billNumber, ...(input.editingBillNumbers || [])].filter(Boolean)));
        if (mergeNumbers.length > 1 && !input.editingBillDate)
          throw new HttpError(400, "editingBillDate is required to merge same-day bills");
        const old = await tx.select().from(purchases).where(and(
          eq(purchases.shopId, shopId), eq(purchases.partyId, partyId),
          inArray(purchases.billNumber, mergeNumbers)));
        const scoped = input.editingBillDate
          ? old.filter((r: any) => istDayKey(r.purchaseDate) === input.editingBillDate)
          : old.filter((r: any) => r.billNumber === billNumber);
        if (!scoped.some((r: any) => r.billNumber === billNumber))
          throw new HttpError(404, "Supplier bill to edit was not found");
        mergedBillNumbers = Array.from(new Set(
          scoped.map((r: any) => r.billNumber as string))).filter((n) => n !== billNumber);
        const [active] = await tx.select({ id: stockTransfers.id }).from(stockTransfers)
          .where(and(inArray(stockTransfers.stockPurchaseId, scoped.map((r: any) => r.id)),
            eq(stockTransfers.status, "active"))).limit(1);
        if (active) throw new HttpError(409, "This bill has transferred stock. Reverse the transfer from Stock before editing the bill.");
        const [activeLoss] = await tx.select({ id: stockLosses.id }).from(stockLosses)
          .where(and(inArray(stockLosses.stockPurchaseId, scoped.map((r: any) => r.id)),
            eq(stockLosses.status, "active"))).limit(1);
        if (activeLoss) throw new HttpError(409, "This bill has a rotten/waste stock loss. Reverse the stock loss from Stock before editing the bill.");
        await tx.delete(stockLosses).where(and(
          inArray(stockLosses.stockPurchaseId, scoped.map((r: any) => r.id)),
          eq(stockLosses.status, "reversed")));
        await tx.delete(stockTransfers).where(and(
          inArray(stockTransfers.stockPurchaseId, scoped.map((r: any) => r.id)),
          eq(stockTransfers.status, "reversed")));
        // Repoint explicit allocations from every merged bill (and from
        // the old date, if the edit moved it) onto the surviving bill,
        // summed per payment — unique(paymentId, billKey) forbids two
        // rows. billKey embeds the date, so it must move too or the
        // allocation orphans and reconcile FIFO-reapplies it elsewhere.
        // Reconcile below caps the total at the new net.
        if (input.editingBillDate) {
          const allocRows = await tx.select().from(supplierPaymentAllocations).where(and(
            eq(supplierPaymentAllocations.shopId, shopId),
            eq(supplierPaymentAllocations.partyId, partyId),
            inArray(supplierPaymentAllocations.billNumber, mergeNumbers),
            eq(supplierPaymentAllocations.billDate, input.editingBillDate)));
          if (allocRows.length) {
            const byPayment = new Map<number, number>();
            for (const a of allocRows)
              byPayment.set(a.paymentId, (byPayment.get(a.paymentId) ?? 0) + toPaise(a.amount));
            await tx.delete(supplierPaymentAllocations)
              .where(inArray(supplierPaymentAllocations.id, allocRows.map((a: any) => a.id)));
            await tx.insert(supplierPaymentAllocations).values(
              Array.from(byPayment.entries()).map(([paymentId, paise]) => ({
                shopId, paymentId, partyId, billNumber: billNumber as string,
                billDate: input.billDate,
                billKey: `${partyId}|${billNumber}|${input.billDate}`,
                amount: money(fromPaise(paise)),
              })));
          }
        }
        await tx.delete(purchases).where(inArray(purchases.id, scoped.map((r: any) => r.id)));
      } else {
        billNumber = await this.nextBillNumberTx(tx, shopId, "supplier_bill", "SB-", 4);
      }

      const inserted: any[] = [];
      for (let i = 0; i < priced.length; i++) {
        const [row] = await tx.insert(purchases).values({
          shopId, partyId, productId: priced[i].productId,
          unit: priced[i].unit || unitOf.get(priced[i].productId) || "kg",
          ...lineAmounts[i], wastageQuantity: "0", purchaseDate, billNumber,
          lineType: "sold" as const,
          idempotencyKey: input.idempotencyKey ? `${input.idempotencyKey}-${i}` : null,
          createdBy: getContext()?.userId ?? null,
        } as any).returning();
        inserted.push(row);
      }
      for (let i = 0; i < input.stockLines.length; i++) {
        const l = input.stockLines[i];
        const [row] = await tx.insert(purchases).values({
          shopId, partyId, productId: l.productId,
          unit: l.unit || unitOf.get(l.productId) || "kg",
          ...computePurchaseAmounts({ quantity: l.quantity, lineType: "stock" }),
          wastageQuantity: "0", purchaseDate, billNumber,
          lineType: "stock" as const,
          idempotencyKey: input.idempotencyKey ? `${input.idempotencyKey}-s${i}` : null,
          createdBy: getContext()?.userId ?? null,
        } as any).returning();
        inserted.push(row);
      }

      // Mark only sales fully covered by this bill's sold qty.
      let markedSaleIds: number[] = [];
      if (input.saleIds?.length && priced.length) {
        const saleRows = await tx.select().from(sales).where(and(
          eq(sales.shopId, shopId), eq(sales.partyId, partyId),
          inArray(sales.id, input.saleIds)));
        markedSaleIds = coveredSaleIds(saleRows as any, priced as any);
        if (markedSaleIds.length) {
          await tx.update(sales)
            .set({ isIncludedInSupplierBill: true, supplierBillDate: purchaseDate })
            .where(inArray(sales.id, markedSaleIds));
          // Close only vouchers for the billed products — never every
          // active lot of this supplier (that wiped stock-in for other lots).
          const billedProducts = Array.from(new Set(
            saleRows.filter((r: any) => markedSaleIds.includes(r.id)).map((r: any) => r.productId)));
          await tx.update(purchaseVouchers).set({ isActive: false }).where(and(
            eq(purchaseVouchers.shopId, shopId), eq(purchaseVouchers.partyId, partyId),
            eq(purchaseVouchers.isActive, true),
            inArray(purchaseVouchers.productId, billedProducts)));
        }
      }
      await this.reconcileSupplierPartyTx(tx, shopId, partyId);
      return { billNumber, billDate: input.billDate, lines: inserted, markedSaleIds,
        mergedBillNumbers, duplicate: false };
    });
  }

  /** Delete one numbered supplier bill (all its lines) in one shop and
   *  FIFO-reallocate that supplier's payments to the remaining bills.
   *  Unlike deletePurchasesByPartyAndDate this never removes another bill
   *  created for the same supplier on the same day. */
  async deletePurchaseBill(shopId: number, partyId: number, billNumber: string, billDate?: string) {
    return db.transaction(async (tx) => {
      await this.lockSupplierParty(tx, shopId, partyId);
      const rows = await tx.select().from(purchases).where(and(
        eq(purchases.shopId, shopId), eq(purchases.partyId, partyId),
        eq(purchases.billNumber, billNumber)));
      const scoped = billDate
        ? rows.filter((r: any) => istDayKey(r.purchaseDate) === billDate)
        : rows;
      if (!scoped.length) return null;
      const [activeTransfer] = await tx.select({ id: stockTransfers.id }).from(stockTransfers)
        .where(and(inArray(stockTransfers.stockPurchaseId, scoped.map((r: any) => r.id)),
          eq(stockTransfers.status, "active"))).limit(1);
      if (activeTransfer) {
        throw new HttpError(409, "This bill has transferred stock. Reverse the transfer from Stock before deleting the bill.");
      }
      const [activeLoss] = await tx.select({ id: stockLosses.id }).from(stockLosses)
        .where(and(inArray(stockLosses.stockPurchaseId, scoped.map((r: any) => r.id)),
          eq(stockLosses.status, "active"))).limit(1);
      if (activeLoss) {
        throw new HttpError(409, "This bill has a rotten/waste stock loss. Reverse the stock loss from Stock before deleting the bill.");
      }
      await tx.delete(stockLosses).where(and(
        inArray(stockLosses.stockPurchaseId, scoped.map((r: any) => r.id)),
        eq(stockLosses.status, "reversed")));
      await tx.delete(stockTransfers).where(and(
        inArray(stockTransfers.stockPurchaseId, scoped.map((r: any) => r.id)),
        eq(stockTransfers.status, "reversed")));
      const dates = Array.from(new Set(scoped.map((r: any) => istDayKey(r.purchaseDate))));
      for (const date of dates) {
        await tx.delete(supplierPaymentAllocations).where(and(
          eq(supplierPaymentAllocations.shopId, shopId),
          eq(supplierPaymentAllocations.partyId, partyId),
          eq(supplierPaymentAllocations.billNumber, billNumber),
          eq(supplierPaymentAllocations.billDate, date)));
      }
      const deleted = await tx.delete(purchases).where(and(
        eq(purchases.shopId, shopId), eq(purchases.partyId, partyId),
        eq(purchases.billNumber, billNumber),
        inArray(purchases.id, scoped.map((r: any) => r.id)))).returning();
      // Sales billed on the deleted bill's date(s) become unbilled again
      // (only when no other bill for this supplier remains that day).
      const remaining = await tx.select().from(purchases).where(and(
        eq(purchases.shopId, shopId), eq(purchases.partyId, partyId)));
      const remainingDates = new Set(remaining.map((r: any) => istDayKey(r.purchaseDate)));
      const billed = await tx.select().from(sales).where(and(
        eq(sales.shopId, shopId), eq(sales.partyId, partyId),
        eq(sales.isIncludedInSupplierBill, true)));
      const toUnmark = billed.filter((r: any) => r.supplierBillDate
        && dates.includes(istDayKey(r.supplierBillDate))
        && !remainingDates.has(istDayKey(r.supplierBillDate)));
      if (toUnmark.length) {
        await tx.update(sales).set({ isIncludedInSupplierBill: false, supplierBillDate: null })
          .where(inArray(sales.id, toUnmark.map((r: any) => r.id)));
      }
      // Re-apply payments (e.g. an amount allocated to the deleted duplicate)
      // FIFO to remaining bills; any excess stays as supplier advance.
      await this.reconcileSupplierPartyTx(tx, shopId, partyId);
      return {
        shopId, partyId, billNumber, billDates: dates,
        deletedLineIds: deleted.map((r: any) => r.id),
        gross: fromPaise(deleted.reduce((sum: number, r: any) => sum + toPaise(r.total), 0)),
        netAmount: fromPaise(deleted.reduce((sum: number, r: any) => sum + toPaise(r.netAmount), 0)),
      };
    });
  }

  /** Dashboard / reports-overview KPIs in ONE SQL aggregation. Replaces
   *  fetching the shop's entire sales+purchases+collections+payments+
   *  customers history to the browser and summing in JS (tens of MB and
   *  seconds of JS at 100k rows). Semantics match the old client math:
   *  IST today/month, customer outstanding = sum of positive ledger
   *  balances, supplier outstanding = sum over suppliers of
   *  max(opening balance + net purchases - payments, 0) — per supplier, so
   *  one supplier's advance never hides another's payable, and opening
   *  payables (no bill yet) are included.
   *  shopId undefined = all accessible branches (scope). */
  async getDashboardSummary(shopId?: number) {
    const ids = shopId ? [shopId] : (scopeIds() ?? [-1]);
    const inIds = sql.join(ids.map((i) => sql`${i}`), sql`, `);
    const nowIst = new Date(Date.now() + 330 * 60000);
    const todayKey = nowIst.toISOString().slice(0, 10);
    const monthKey = todayKey.slice(0, 7) + "-01";
    const istStart = (key: string) => new Date(Date.parse(key + "T00:00:00Z") - 330 * 60000);
    // Raw sql`` params go straight to postgres.js, which cannot bind JS
    // Date objects (prepare:false) — it throws ERR_INVALID_ARG_TYPE and
    // the whole summary 500s, so the dashboard showed ₹0 outstanding.
    // Bind ISO strings; Postgres casts them to timestamp.
    const dayStartD = istStart(todayKey);
    const dayStart = dayStartD.toISOString(), dayEnd = new Date(dayStartD.getTime() + 86400000).toISOString();
    const monthStart = istStart(monthKey).toISOString();
    const monthEnd = istStart(new Date(Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth() + 1, 1)).toISOString().slice(0, 10)).toISOString();
    const rows: any = await db.execute(sql`
      select
        (select coalesce(sum(total),0) from sales where shop_id in (${inIds}) and sale_date >= ${dayStart} and sale_date < ${dayEnd}) as today_sales,
        (select count(distinct bill_no) from sales where shop_id in (${inIds}) and sale_date >= ${dayStart} and sale_date < ${dayEnd}) as today_sales_bills,
        (select coalesce(sum(total),0) from sales where shop_id in (${inIds}) and sale_date >= ${monthStart} and sale_date < ${monthEnd}) as month_sales,
        (select count(distinct bill_no) from sales where shop_id in (${inIds}) and sale_date >= ${monthStart} and sale_date < ${monthEnd}) as month_sales_bills,
        (select coalesce(sum(net_amount),0) from purchases where shop_id in (${inIds}) and purchase_date >= ${dayStart} and purchase_date < ${dayEnd}) as today_purchases,
        (select coalesce(sum(amount),0) from collections where shop_id in (${inIds}) and collection_date >= ${dayStart} and collection_date < ${dayEnd}) as today_collections,
        (select coalesce(sum(amount),0) from collections where shop_id in (${inIds}) and collection_date >= ${monthStart} and collection_date < ${monthEnd}) as month_collections,
        (select count(*) from collections where shop_id in (${inIds}) and collection_date >= ${monthStart} and collection_date < ${monthEnd}) as month_collection_count,
        (select coalesce(sum(amount),0) from supplier_payments where shop_id in (${inIds}) and payment_date >= ${dayStart} and payment_date < ${dayEnd}) as today_supplier_paid,
        (select coalesce(sum(amount),0) from expenses where shop_id in (${inIds}) and expense_date >= ${dayStart} and expense_date < ${dayEnd} and status = 'approved') as today_expenses,
        (select coalesce(sum(amount),0) from expenses where shop_id in (${inIds}) and expense_date >= ${monthStart} and expense_date < ${monthEnd} and status = 'approved') as month_expenses,
        (select coalesce(sum(amount),0) from stock_losses where shop_id in (${inIds}) and loss_date >= ${dayStart} and loss_date < ${dayEnd} and status = 'active' and loss_bearer = 'shop') as today_shop_stock_loss,
        (select coalesce(sum(amount),0) from stock_losses where shop_id in (${inIds}) and loss_date >= ${monthStart} and loss_date < ${monthEnd} and status = 'active' and loss_bearer = 'shop') as month_shop_stock_loss,
        (select coalesce(sum(pu.total),0) from purchases pu join parties pa on pa.id = pu.party_id where pu.shop_id in (${inIds}) and pu.purchase_date >= ${dayStart} and pu.purchase_date < ${dayEnd} and pu.line_type <> 'stock' and pa.is_own_supplier = false) as today_gross_purchases,
        (select coalesce(sum(pu.commission),0) from purchases pu join parties pa on pa.id = pu.party_id where pu.shop_id in (${inIds}) and pu.purchase_date >= ${dayStart} and pu.purchase_date < ${dayEnd} and pu.line_type <> 'stock' and pa.is_own_supplier = false) as today_commission,
        (select coalesce(sum(pu.market_fee + pu.transport + pu.ice_charges + pu.box_charges),0) from purchases pu join parties pa on pa.id = pu.party_id where pu.shop_id in (${inIds}) and pu.purchase_date >= ${dayStart} and pu.purchase_date < ${dayEnd} and pu.line_type <> 'stock' and pa.is_own_supplier = false) as today_other_charges,
        (select coalesce(sum(pu.total),0) from purchases pu join parties pa on pa.id = pu.party_id where pu.shop_id in (${inIds}) and pu.purchase_date >= ${monthStart} and pu.purchase_date < ${monthEnd} and pu.line_type <> 'stock' and pa.is_own_supplier = false) as month_gross_purchases,
        (select coalesce(sum(pu.commission),0) from purchases pu join parties pa on pa.id = pu.party_id where pu.shop_id in (${inIds}) and pu.purchase_date >= ${monthStart} and pu.purchase_date < ${monthEnd} and pu.line_type <> 'stock' and pa.is_own_supplier = false) as month_commission,
        (select coalesce(sum(pu.market_fee + pu.transport + pu.ice_charges + pu.box_charges),0) from purchases pu join parties pa on pa.id = pu.party_id where pu.shop_id in (${inIds}) and pu.purchase_date >= ${monthStart} and pu.purchase_date < ${monthEnd} and pu.line_type <> 'stock' and pa.is_own_supplier = false) as month_other_charges,
        (select count(*) from customers where shop_id in (${inIds})) as customer_count,
        (select coalesce(sum(greatest(bal,0)),0) from (
           select coalesce(o.opening_balance,0)
                + coalesce((select sum(s.total) from sales s where s.customer_id = c.id),0)
                - coalesce((select sum(cl.amount) from collections cl where cl.customer_id = c.id),0) as bal
           from customers c
           left join customer_opening_balances o on o.customer_id = c.id and o.shop_id = c.shop_id
           where c.shop_id in (${inIds})) t) as customer_outstanding,
        (select coalesce(sum(greatest(bal,0)),0) from (
           select coalesce(p.opening_balance,0)
                + coalesce((select sum(pu.net_amount) from purchases pu
                            where pu.party_id = p.id and pu.shop_id in (${inIds})),0)
                - coalesce((select sum(sp.amount) from supplier_payments sp
                            where sp.party_id = p.id and sp.shop_id in (${inIds})),0) as bal
           from parties p
           where p.shop_id in (${inIds})) t) as supplier_outstanding
    `);
    const r = (rows as any[])[0] ?? {};
    const num = (v: any) => parseFloat(String(v ?? 0)) || 0;
    const r2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
    // Supplier bill not saved yet: estimate edit cost from voucher price
    // for unbilled sales, else margin becomes the whole sales amount.
    let todayEstimated = 0, monthEstimated = 0;
    try {
      const [unbilled, voucherRows, monthPurchases, productRows] = await Promise.all([
        db.select().from(sales).where(and(inArray(sales.shopId, ids),
          eq(sales.isIncludedInSupplierBill, false),
          gte(sales.saleDate, new Date(monthStart)), lt(sales.saleDate, new Date(monthEnd)))),
        db.select().from(purchaseVouchers).where(inArray(purchaseVouchers.shopId, ids)),
        db.select().from(purchases).where(and(inArray(purchases.shopId, ids),
          gte(purchases.purchaseDate, new Date(monthStart)), lt(purchases.purchaseDate, new Date(monthEnd)))),
        db.select({ id: products.id, tamilName: products.tamilName, englishName: products.englishName })
          .from(products).where(inArray(products.shopId, ids)),
      ]);
      if (unbilled.length) {
        const est = unbilledCostRows({ sales: unbilled, purchases: monthPurchases, vouchers: voucherRows, products: productRows });
        monthEstimated = r2(est.reduce((s, x) => s + x.total, 0));
        todayEstimated = r2(est.filter((x) => {
          const t = new Date(x.purchaseDate).getTime();
          return t >= dayStartD.getTime() && t < dayStartD.getTime() + 86400000;
        }).reduce((s, x) => s + x.total, 0));
      }
    } catch { /* estimate is best-effort; saved-bill math still stands */ }
    // Owner formula: Profit = Margin + Commission + Other charges, where
    // Margin = Sold total - Edit-price (gross purchase) total.
    // Overall P&L (net) = Profit - approved Expenses. Components counted
    // once only (not added again over Sales - Net payable).
    const todayMargin = r2(num(r.today_sales) - num(r.today_gross_purchases) - todayEstimated);
    const todayProfit = r2(todayMargin + num(r.today_commission) + num(r.today_other_charges));
    const monthMargin = r2(num(r.month_sales) - num(r.month_gross_purchases) - monthEstimated);
    const monthProfit = r2(monthMargin + num(r.month_commission) + num(r.month_other_charges));
    return {
      todayMargin, todayCommission: num(r.today_commission),
      todayOtherCharges: num(r.today_other_charges), todayProfit,
      todayShopStockLoss: num(r.today_shop_stock_loss),
      todayNetProfit: r2(todayProfit - num(r.today_expenses) - num(r.today_shop_stock_loss)),
      monthMargin, monthCommission: num(r.month_commission),
      monthOtherCharges: num(r.month_other_charges), monthProfit,
      monthExpenses: num(r.month_expenses),
      monthShopStockLoss: num(r.month_shop_stock_loss),
      monthNetProfit: r2(monthProfit - num(r.month_expenses) - num(r.month_shop_stock_loss)),
      todaySales: num(r.today_sales), todaySalesBills: num(r.today_sales_bills),
      monthSales: num(r.month_sales), monthSalesBills: num(r.month_sales_bills),
      todayPurchases: num(r.today_purchases), todayCollections: num(r.today_collections),
      monthCollections: num(r.month_collections), monthCollectionCount: num(r.month_collection_count),
      todaySupplierPaid: num(r.today_supplier_paid), todayExpenses: num(r.today_expenses),
      customerCount: num(r.customer_count), customerOutstanding: num(r.customer_outstanding),
      supplierOutstanding: num(r.supplier_outstanding),
    };
  }

  // ---- Sales ---------------------------------------------------------------
  private computeSale(data: any) {
    const quantity = numField(data.quantity, "quantity", { exclusiveMin: true, max: 100000 });
    const price = numField(data.price, "price", { exclusiveMin: true, max: 10000000 });
    return { ...data, quantity: String(quantity), price: money(price), total: money(quantity * price) };
  }
  async getAllSales(shopId?: number, opts?: ListOpts): Promise<Sale[]> {
    const cond = whereAll(shopId ? eq(sales.shopId, shopId) : undefined,
      opts?.from ? gte(sales.saleDate, opts.from) : undefined,
      opts?.to ? lt(sales.saleDate, opts.to) : undefined,
      scopeCond(sales.shopId));
    let q: any = db.select().from(sales).orderBy(sales.saleDate, sales.id);
    if (cond) q = q.where(cond);
    return windowed(q, opts);
  }
  async getSale(id: number): Promise<Sale | undefined> {
    if (!Number.isInteger(id) || id <= 0) return undefined;
    const [sale] = await db
      .select()
      .from(sales)
      .where(whereAll(eq(sales.id, id), scopeCond(sales.shopId)));
    return sale || undefined;
  }
  async createSale(insertSale: InsertSale): Promise<Sale> {
    const data = this.computeSale(forceShop({ ...insertSale, createdBy: (insertSale as any).createdBy ?? getContext()?.userId ?? null }));
    if (data.idempotencyKey) {
      const [existing] = await db
        .select()
        .from(sales)
        .where(and(eq(sales.shopId, data.shopId), eq(sales.idempotencyKey, data.idempotencyKey)));
      if (existing) return existing;
    }
    try {
      const sale = await db.transaction(async (tx) => {
        if (!data.billNo) {
          data.billNo = await this.nextBillNumberTx(tx, data.shopId, "sale_bill", "BILL-", 6);
        }
        // SaaS bill limit: a distinct bill (tenant + shop + billNo) counts
        // once per IST month. Extra lines on an existing bill and idempotent
        // retries (handled above) never consume usage. The claim is atomic
        // inside this transaction — at the limit the whole sale rolls back.
        const ctx = getContext();
        const tenantId = ctx?.tenantId ?? (await tx.select({ tenantId: shops.tenantId })
          .from(shops).where(eq(shops.id, data.shopId)).limit(1))[0]?.tenantId;
        if (tenantId) {
          const [existingLine] = await tx.select({ id: sales.id }).from(sales)
            .where(and(eq(sales.shopId, data.shopId), eq(sales.billNo, data.billNo))).limit(1);
          if (!existingLine) {
            const ent = await getEntitlements(tenantId);
            const claimed = await claimUsageTx(tx, tenantId, "bills_count", ent?.limits.maxBillsPerMonth ?? null);
            if (!claimed) throw planLimitError("bills this month");
          }
        }
        const [inserted] = await tx.insert(sales).values(data).returning();
        return inserted;
      });
      const tid = getContext()?.tenantId;
      if (tid) invalidateEntitlements(tid);
      return sale;
    } catch (e) {
      if (data.idempotencyKey && isUniqueViolation(e)) {
        const [existing] = await db
          .select()
          .from(sales)
          .where(and(eq(sales.shopId, data.shopId), eq(sales.idempotencyKey, data.idempotencyKey)));
        if (existing) return existing;
      }
      throw e;
    }
  }
  async updateSale(id: number, updates: Partial<InsertSale>): Promise<Sale | undefined> {
    const existing = await this.getSale(id);
    if (!existing) return undefined;
    // Whitelist (defence in depth behind the route): billNo, total,
    // supplier-bill flags, idempotencyKey, createdBy and shop can never be
    // rewritten through an edit, whoever the caller is.
    const allowed = ["customerId", "partyId", "productId", "voucherId", "quantity",
      "wastageQuantity", "unit", "price", "saleDate", "isPrinted"] as const;
    const safe: any = {};
    for (const k of allowed) if ((updates as any)?.[k] !== undefined) safe[k] = (updates as any)[k];
    if (safe.saleDate !== undefined) {
      safe.saleDate = new Date(safe.saleDate);
      if (isNaN(safe.saleDate.getTime())) throw new HttpError(400, "Invalid saleDate");
    }
    const merged = this.computeSale({ ...existing, ...safe });
    const wastage = numField(merged.wastageQuantity ?? 0, "wastageQuantity");
    if (wastage > parseFloat(merged.quantity))
      throw new HttpError(400, "Wastage cannot exceed quantity");
    merged.wastageQuantity = String(wastage);
    delete merged.id;
    delete merged.createdAt;
    return db.transaction(async (tx) => {
      // Same-shop refs, checked inside the write transaction: a ref from
      // another (even accessible) branch must not move this sale's money.
      const refChecks: Array<[any, number, string]> = [
        [customers, merged.customerId, "customer"],
        [parties, merged.partyId, "party"],
        [products, merged.productId, "product"],
      ];
      for (const [table, refId, label] of refChecks) {
        const [row] = await tx.select({ id: table.id }).from(table)
          .where(and(eq(table.id, refId), eq(table.shopId, existing.shopId))).limit(1);
        if (!row) throw new HttpError(400, `Invalid ${label} for this shop`);
      }
      if (merged.voucherId != null) {
        const [voucher] = await tx.select().from(purchaseVouchers)
          .where(and(eq(purchaseVouchers.id, merged.voucherId),
            eq(purchaseVouchers.shopId, existing.shopId))).limit(1);
        if (!voucher || voucher.partyId !== merged.partyId
          || voucher.productId !== merged.productId)
          throw new HttpError(400, "Invalid voucher for this sale");
      }
      const [updated] = await tx
        .update(sales)
        .set(merged)
        .where(whereAll(eq(sales.id, id), eq(sales.shopId, existing.shopId), scopeCond(sales.shopId)))
        .returning();
      return updated || undefined;
    });
  }
  /**
   * Atomic sale-bill edit: update kept lines, delete removed lines and
   * INSERT newly added lines on the same bill, all in one transaction.
   * Totals are recomputed server-side (qty x price); customer balance and
   * stock are derived from sale lines, so both follow automatically.
   * New lines inherit billNo/saleDate/customer from a template line of the
   * same party when one exists (else the first original line), start
   * unbilled for the supplier bill, and never trigger WhatsApp here —
   * resending a corrected bill needs the shop's explicit decision.
   */
  async editSaleBill(
    originalIds: number[],
    items: Array<{ id?: number | null; productId: number; partyId: number; quantity: number; price: number }>,
  ): Promise<Sale[]> {
    return db.transaction(async (tx) => {
      const originals = await tx.select().from(sales)
        .where(whereAll(inArray(sales.id, originalIds), scopeCond(sales.shopId)));
      if (originals.length !== originalIds.length)
        throw new HttpError(404, "Bill not found");
      const shopId = originals[0].shopId;
      const customerId = originals[0].customerId;
      if (originals.some((o) => o.shopId !== shopId || o.customerId !== customerId))
        throw new HttpError(400, "Bill lines do not belong to one customer");
      const byId = new Map(originals.map((o) => [o.id, o]));
      // Same-shop product/party refs for every line, new or edited.
      for (const item of items) {
        const [product] = await tx.select({ id: products.id, unit: products.unit }).from(products)
          .where(and(eq(products.id, item.productId), eq(products.shopId, shopId))).limit(1);
        if (!product) throw new HttpError(400, "Invalid product for this shop");
        const [party] = await tx.select({ id: parties.id }).from(parties)
          .where(and(eq(parties.id, item.partyId), eq(parties.shopId, shopId))).limit(1);
        if (!party) throw new HttpError(400, "Invalid party for this shop");
        (item as any).unit = product.unit;
      }
      const keptIds = new Set(items.filter((i) => i.id != null).map((i) => i.id as number));
      const removedIds = originalIds.filter((id) => !keptIds.has(id));
      if (removedIds.length)
        await tx.delete(sales).where(and(inArray(sales.id, removedIds), eq(sales.shopId, shopId)));
      const result: Sale[] = [];
      for (const item of items) {
        if (item.id != null) {
          const existing = byId.get(item.id)!;
          const refChanged = existing.productId !== item.productId || existing.partyId !== item.partyId;
          const merged = this.computeSale({
            ...existing,
            productId: item.productId,
            partyId: item.partyId,
            quantity: String(item.quantity),
            price: String(item.price),
            unit: (item as any).unit ?? existing.unit,
            // A changed product/party no longer belongs to its voucher lot.
            voucherId: refChanged ? null : existing.voucherId,
            wastageQuantity: String(Math.min(
              parseFloat(String(existing.wastageQuantity ?? 0)) || 0, item.quantity)),
          });
          delete merged.id; delete merged.createdAt;
          const [updated] = await tx.update(sales).set(merged)
            .where(and(eq(sales.id, item.id), eq(sales.shopId, shopId))).returning();
          result.push(updated);
        } else {
          const template = originals.find((o) => o.partyId === item.partyId) ?? originals[0];
          const data = this.computeSale({
            shopId,
            billNo: template.billNo,
            customerId,
            partyId: item.partyId,
            productId: item.productId,
            voucherId: null,
            quantity: String(item.quantity),
            wastageQuantity: "0",
            unit: (item as any).unit ?? null,
            price: String(item.price),
            total: "0",
            saleDate: template.saleDate,
            isPrinted: false,
            isIncludedInSupplierBill: false,
            supplierBillDate: null,
            idempotencyKey: null,
            createdBy: getContext()?.userId ?? null,
          });
          const [inserted] = await tx.insert(sales).values(data).returning();
          result.push(inserted);
        }
      }
      return result;
    });
  }
  async deleteSale(id: number): Promise<boolean> {
    const deleted = await db
      .delete(sales)
      .where(whereAll(eq(sales.id, id), scopeCond(sales.shopId)))
      .returning({ id: sales.id });
    return deleted.length > 0;
  }
  async getSalesByCustomer(customerId: number): Promise<Sale[]> {
    return db
      .select()
      .from(sales)
      .where(whereAll(eq(sales.customerId, customerId), scopeCond(sales.shopId)));
  }
  async getSalesByBillNo(billNo: string): Promise<Sale[]> {
    return db
      .select()
      .from(sales)
      .where(whereAll(eq(sales.billNo, billNo), scopeCond(sales.shopId)));
  }
  async getSalesByDateRange(startDate: Date, endDate: Date, shopId?: number): Promise<Sale[]> {
    return db
      .select()
      .from(sales)
      .where(
        whereAll(
          gte(sales.saleDate, startDate),
          lt(sales.saleDate, endDate),
          shopId ? eq(sales.shopId, shopId) : undefined,
          scopeCond(sales.shopId),
        ),
      )
      .orderBy(sales.saleDate);
  }
  async getSalesByParty(partyId: number): Promise<Sale[]> {
    return db.select().from(sales)
      .where(whereAll(eq(sales.partyId, partyId), scopeCond(sales.shopId)))
      .orderBy(sales.saleDate, sales.id);
  }
  async getSalesByIds(ids: number[]): Promise<Sale[]> {
    if (!ids.length) return [];
    return db.select().from(sales)
      .where(whereAll(inArray(sales.id, ids), scopeCond(sales.shopId)));
  }
  /** Customer sales on one UTC calendar day (consolidated WhatsApp bill;
   *  preserves the old toISOString().slice(0,10) === date semantics). */
  async getSalesByCustomerDay(customerId: number, date: string): Promise<Sale[]> {
    const start = new Date(date + "T00:00:00.000Z");
    if (isNaN(start.getTime())) return [];
    return db.select().from(sales)
      .where(whereAll(eq(sales.customerId, customerId),
        gte(sales.saleDate, start), lt(sales.saleDate, new Date(start.getTime() + 86400000)),
        scopeCond(sales.shopId)))
      .orderBy(sales.saleDate, sales.id);
  }
  async getSalesByPartyProduct(partyId: number, productId: number): Promise<Sale[]> {
    return db
      .select()
      .from(sales)
      .where(
        whereAll(eq(sales.partyId, partyId), eq(sales.productId, productId), scopeCond(sales.shopId)),
      );
  }
  async getUnbilledSalesByParty(partyId: number): Promise<Sale[]> {
    return db
      .select()
      .from(sales)
      .where(
        whereAll(
          eq(sales.partyId, partyId),
          eq(sales.isIncludedInSupplierBill, false),
          scopeCond(sales.shopId),
        ),
      );
  }
  async markSalesAsBilled(saleIds: number[], billDate: string): Promise<void> {
    if (!saleIds.length) return;
    await db.transaction(async (tx) => {
      await tx
        .update(sales)
        .set({ isIncludedInSupplierBill: true, supplierBillDate: new Date(billDate) })
        .where(whereAll(inArray(sales.id, saleIds), scopeCond(sales.shopId)));
    });
  }

  // ---- Collections -----------------------------------------------------------
  async getAllCollections(shopId?: number, opts?: ListOpts): Promise<Collection[]> {
    const cond = whereAll(shopId ? eq(collections.shopId, shopId) : undefined,
      opts?.from ? gte(collections.collectionDate, opts.from) : undefined,
      opts?.to ? lt(collections.collectionDate, opts.to) : undefined,
      scopeCond(collections.shopId));
    let q: any = db.select().from(collections).orderBy(collections.collectionDate, collections.id);
    if (cond) q = q.where(cond);
    return windowed(q, opts);
  }
  async getCollection(id: number): Promise<Collection | undefined> {
    if (!Number.isInteger(id) || id <= 0) return undefined;
    const [collection] = await db
      .select()
      .from(collections)
      .where(whereAll(eq(collections.id, id), scopeCond(collections.shopId)));
    return collection || undefined;
  }
  async createCollection(insertCollection: InsertCollection): Promise<Collection> {
    const data: any = forceShop({ ...insertCollection, notes: insertCollection.notes || null, createdBy: (insertCollection as any).createdBy ?? getContext()?.userId ?? null });
    data.amount = money(numField(data.amount, "amount", { exclusiveMin: true }));
    if (data.idempotencyKey) {
      const [existing] = await db
        .select()
        .from(collections)
        .where(and(eq(collections.shopId, data.shopId), eq(collections.idempotencyKey, data.idempotencyKey)));
      if (existing) return existing;
    }
    try {
      return await db.transaction(async (tx) => {
        const [collection] = await tx.insert(collections).values(data).returning();
        return collection;
      });
    } catch (e) {
      if (data.idempotencyKey && isUniqueViolation(e)) {
        const [existing] = await db
          .select()
          .from(collections)
          .where(and(eq(collections.shopId, data.shopId), eq(collections.idempotencyKey, data.idempotencyKey)));
        if (existing) return existing;
      }
      throw e;
    }
  }
  async updateCollection(id: number, updates: Partial<InsertCollection>): Promise<Collection | undefined> {
    const safe: any = stripShopMove(updates);
    if (safe.amount != null) safe.amount = money(numField(safe.amount, "amount", { exclusiveMin: true }));
    if (safe.collectionDate != null) safe.collectionDate = new Date(safe.collectionDate);
    const [updated] = await db
      .update(collections)
      .set(safe)
      .where(whereAll(eq(collections.id, id), scopeCond(collections.shopId)))
      .returning();
    return updated || undefined;
  }
  async deleteCollection(id: number): Promise<boolean> {
    const deleted = await db
      .delete(collections)
      .where(whereAll(eq(collections.id, id), scopeCond(collections.shopId)))
      .returning({ id: collections.id });
    return deleted.length > 0;
  }
  async getCollectionsByCustomer(customerId: number): Promise<Collection[]> {
    return db
      .select()
      .from(collections)
      .where(whereAll(eq(collections.customerId, customerId), scopeCond(collections.shopId)));
  }
  async getCollectionsByDateRange(startDate: Date, endDate: Date, shopId?: number): Promise<Collection[]> {
    return db
      .select()
      .from(collections)
      .where(
        whereAll(
          gte(collections.collectionDate, startDate),
          lt(collections.collectionDate, endDate),
          shopId ? eq(collections.shopId, shopId) : undefined,
          scopeCond(collections.shopId),
        ),
      )
      .orderBy(collections.collectionDate);
  }

  // ---- Purchase vouchers -----------------------------------------------------
  async getAllPurchaseVouchers(shopId?: number): Promise<PurchaseVoucher[]> {
    const cond = whereAll(
      shopId ? eq(purchaseVouchers.shopId, shopId) : undefined,
      scopeCond(purchaseVouchers.shopId),
    );
    const q = db.select().from(purchaseVouchers);
    return cond ? q.where(cond) : q;
  }
  async getPurchaseVoucher(id: number): Promise<PurchaseVoucher | undefined> {
    if (!Number.isInteger(id) || id <= 0) return undefined;
    const [voucher] = await db
      .select()
      .from(purchaseVouchers)
      .where(whereAll(eq(purchaseVouchers.id, id), scopeCond(purchaseVouchers.shopId)));
    return voucher || undefined;
  }
  async createPurchaseVoucher(insertVoucher: InsertPurchaseVoucher): Promise<PurchaseVoucher> {
    const data: any = forceShop({ ...insertVoucher });
    const qty = numField(data.estimatedQuantity, "estimatedQuantity", { exclusiveMin: true });
    const price = numField(data.estimatedPrice, "estimatedPrice", { exclusiveMin: true });
    data.estimatedQuantity = String(qty);
    data.estimatedPrice = money(price);
    data.estimatedTotal = money(qty * price);
    data.voucherDate = new Date(data.voucherDate);
    const [voucher] = await db.insert(purchaseVouchers).values(data).returning();
    return voucher;
  }
  async getPurchaseVouchersByParty(partyId: number): Promise<PurchaseVoucher[]> {
    return db
      .select()
      .from(purchaseVouchers)
      .where(whereAll(eq(purchaseVouchers.partyId, partyId), scopeCond(purchaseVouchers.shopId)));
  }
  async getActivePurchaseVouchersByParty(partyId: number): Promise<PurchaseVoucher[]> {
    return db
      .select()
      .from(purchaseVouchers)
      .where(
        whereAll(
          eq(purchaseVouchers.partyId, partyId),
          eq(purchaseVouchers.isActive, true),
          scopeCond(purchaseVouchers.shopId),
        ),
      );
  }
  async updatePurchaseVoucher(
    id: number,
    updates: Partial<InsertPurchaseVoucher>,
  ): Promise<PurchaseVoucher | undefined> {
    const existing = await this.getPurchaseVoucher(id);
    if (!existing) return undefined;
    const merged: any = { ...existing, ...stripShopMove(updates) };
    const qty = numField(merged.estimatedQuantity, "estimatedQuantity", { exclusiveMin: true });
    const price = numField(merged.estimatedPrice, "estimatedPrice", { exclusiveMin: true });
    merged.estimatedQuantity = String(qty);
    merged.estimatedPrice = money(price);
    merged.estimatedTotal = money(qty * price);
    merged.voucherDate = new Date(merged.voucherDate);
    delete merged.id;
    delete merged.createdAt;
    const [voucher] = await db
      .update(purchaseVouchers)
      .set(merged)
      .where(whereAll(eq(purchaseVouchers.id, id), scopeCond(purchaseVouchers.shopId)))
      .returning();
    return voucher || undefined;
  }
  async closePurchaseVoucher(id: number): Promise<PurchaseVoucher | undefined> {
    const [voucher] = await db
      .update(purchaseVouchers)
      .set({ isActive: false })
      .where(whereAll(eq(purchaseVouchers.id, id), scopeCond(purchaseVouchers.shopId)))
      .returning();
    return voucher || undefined;
  }

  // ---- Supplier payments + purchase-bill allocations -----------------------
  // A payment settles purchase bills via supplier_payment_allocations.
  // Explicit allocations are honoured; any remainder (including payments
  // recorded before their bill existed, i.e. advances, and legacy payments
  // with no allocations at all) is applied FIFO to the oldest unpaid bills
  // of the same shop+party by reconcile-on-read. See supplier-allocation.ts.
  private async lockSupplierParty(tx: Tx, shopId: number, partyId: number) {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`supplier-alloc:${shopId}:${partyId}`}))`);
  }

  /** Reconcile one shop+party inside a transaction (lock held by caller). */
  private async reconcileSupplierPartyTx(tx: Tx, shopId: number, partyId: number) {
    const [purchaseRows, paymentRows, allocRows] = await Promise.all([
      tx.select().from(purchases).where(and(eq(purchases.shopId, shopId), eq(purchases.partyId, partyId))),
      tx.select().from(supplierPayments).where(and(eq(supplierPayments.shopId, shopId), eq(supplierPayments.partyId, partyId))),
      tx.select().from(supplierPaymentAllocations).where(and(
        eq(supplierPaymentAllocations.shopId, shopId), eq(supplierPaymentAllocations.partyId, partyId))),
    ]);
    const bills = groupPurchaseBills(purchaseRows as any);
    const plan = planAllocations({ bills, payments: paymentRows as any, existing: allocRows as any });
    const keyOf = (a: { paymentId: number; billKey: string }) => `${a.paymentId}|${a.billKey}`;
    const desired = new Map(plan.allocations.map((a) => [keyOf(a), a]));
    const deleteIds: number[] = [];
    for (const row of allocRows) {
      const want = desired.get(keyOf(row));
      if (!want) {
        deleteIds.push(row.id);
      } else if (toPaise(row.amount) !== toPaise(want.amount)) {
        await tx.update(supplierPaymentAllocations)
          .set({ amount: money(want.amount) })
          .where(eq(supplierPaymentAllocations.id, row.id));
      }
      desired.delete(keyOf(row));
    }
    // Batched writes: one delete + one multi-row insert instead of a
    // round-trip per allocation row (reconcile runs on supplier reads).
    if (deleteIds.length) {
      await tx.delete(supplierPaymentAllocations)
        .where(inArray(supplierPaymentAllocations.id, deleteIds));
    }
    const inserts = Array.from(desired.values());
    if (inserts.length) {
      await tx.insert(supplierPaymentAllocations).values(inserts.map((a) => ({
        shopId: a.shopId, paymentId: a.paymentId, partyId: a.partyId,
        billNumber: a.billNumber, billDate: a.billDate, billKey: a.billKey,
        amount: money(a.amount),
      }))).onConflictDoNothing({
        target: [supplierPaymentAllocations.paymentId, supplierPaymentAllocations.billKey],
      });
    }
    const allocations = await tx.select().from(supplierPaymentAllocations).where(and(
      eq(supplierPaymentAllocations.shopId, shopId), eq(supplierPaymentAllocations.partyId, partyId)));
    return { bills, payments: paymentRows, allocations, advanceByPaymentId: plan.advanceByPaymentId };
  }

  /** FIFO-apply every unallocated supplier payment in scope. Idempotent. */
  async reconcileSupplierAllocations(opts: { shopId?: number; partyId?: number } = {}) {
    const ids = scopeIds();
    const shopIds = opts.shopId != null
      ? (ids && !ids.includes(opts.shopId) ? [] : [opts.shopId])
      : ids;
    const cond = whereAll(
      shopIds ? inArray(supplierPayments.shopId, shopIds) : undefined,
      opts.partyId != null ? eq(supplierPayments.partyId, opts.partyId) : undefined,
    );
    const q = db.selectDistinct({ shopId: supplierPayments.shopId, partyId: supplierPayments.partyId })
      .from(supplierPayments);
    const pairs = cond ? await q.where(cond) : await q;
    for (const pair of pairs) {
      await db.transaction(async (tx) => {
        await this.lockSupplierParty(tx, pair.shopId, pair.partyId);
        await this.reconcileSupplierPartyTx(tx, pair.shopId, pair.partyId);
      });
    }
  }

  private enrichPayments(payments: SupplierPayment[], allocations: any[]) {
    return payments.map((payment) => {
      const rows = allocations.filter((a) => a.paymentId === payment.id);
      const allocated = fromPaise(rows.reduce((sum, a) => sum + toPaise(a.amount), 0));
      return {
        ...payment,
        allocations: rows.map((a) => ({
          id: a.id, billNumber: a.billNumber, billDate: a.billDate,
          billKey: a.billKey, amount: fromPaise(toPaise(a.amount)),
        })),
        allocatedAmount: allocated,
        advanceAmount: fromPaise(Math.max(0, toPaise(payment.amount) - toPaise(allocated))),
      };
    });
  }

  async getAllSupplierPayments(shopId?: number): Promise<any[]> {
    await this.reconcileSupplierAllocations({ shopId });
    const cond = whereAll(
      shopId ? eq(supplierPayments.shopId, shopId) : undefined,
      scopeCond(supplierPayments.shopId),
    );
    const q = db.select().from(supplierPayments);
    const payments = cond ? await q.where(cond) : await q;
    if (!payments.length) return [];
    const allocations = await db.select().from(supplierPaymentAllocations)
      .where(inArray(supplierPaymentAllocations.paymentId, payments.map((p) => p.id)));
    return this.enrichPayments(payments, allocations);
  }
  async getSupplierPayment(id: number): Promise<SupplierPayment | undefined> {
    if (!Number.isInteger(id) || id <= 0) return undefined;
    const [payment] = await db
      .select()
      .from(supplierPayments)
      .where(whereAll(eq(supplierPayments.id, id), scopeCond(supplierPayments.shopId)));
    return payment || undefined;
  }
  async createSupplierPayment(
    insertPayment: InsertSupplierPayment,
    explicitAllocations?: ExplicitAllocationRequest[],
  ): Promise<any> {
    const data: any = forceShop({ ...insertPayment, notes: insertPayment.notes || null });
    data.amount = money(numField(data.amount, "amount", { exclusiveMin: true }));
    data.paymentDate = new Date(data.paymentDate);
    const run = () => db.transaction(async (tx) => {
      await this.lockSupplierParty(tx, data.shopId, data.partyId);
      if (data.idempotencyKey) {
        const [existing] = await tx.select().from(supplierPayments).where(and(
          eq(supplierPayments.shopId, data.shopId),
          eq(supplierPayments.idempotencyKey, data.idempotencyKey),
        ));
        if (existing) {
          // Retry: never double-allocate; return the original + allocations.
          const { allocations } = await this.reconcileSupplierPartyTx(tx, data.shopId, data.partyId);
          return this.enrichPayments([existing], allocations)[0];
        }
      }
      const [payment] = await tx.insert(supplierPayments).values(data).returning();
      const [purchaseRows, allocRows] = await Promise.all([
        tx.select().from(purchases).where(and(
          eq(purchases.shopId, data.shopId), eq(purchases.partyId, data.partyId))),
        tx.select().from(supplierPaymentAllocations).where(and(
          eq(supplierPaymentAllocations.shopId, data.shopId),
          eq(supplierPaymentAllocations.partyId, data.partyId))),
      ]);
      const bills = groupPurchaseBills(purchaseRows as any);
      const paidByBillKey = new Map<string, number>();
      for (const a of allocRows) {
        paidByBillKey.set(a.billKey, fromPaise(toPaise(paidByBillKey.get(a.billKey) ?? 0) + toPaise(a.amount)));
      }
      let result;
      try {
        result = allocatePaymentAmount({
          bills, paidByBillKey, amount: parseFloat(data.amount), explicit: explicitAllocations,
        });
      } catch (e) {
        throw new HttpError(400, e instanceof Error ? e.message : "Invalid allocation");
      }
      const inserted = [];
      for (const { bill, amount } of result.allocations) {
        const [row] = await tx.insert(supplierPaymentAllocations).values({
          shopId: data.shopId, paymentId: payment.id, partyId: data.partyId,
          billNumber: bill.billNumber, billDate: bill.billDate, billKey: bill.billKey,
          amount: money(amount),
        }).returning();
        inserted.push(row);
      }
      return { ...this.enrichPayments([payment], inserted)[0], advanceAmount: result.advance };
    });
    try {
      return await run();
    } catch (e) {
      if (data.idempotencyKey && isUniqueViolation(e)) {
        const [existing] = await db.select().from(supplierPayments).where(and(
          eq(supplierPayments.shopId, data.shopId),
          eq(supplierPayments.idempotencyKey, data.idempotencyKey),
        ));
        if (existing) {
          await this.reconcileSupplierAllocations({ shopId: data.shopId, partyId: data.partyId });
          const allocations = await db.select().from(supplierPaymentAllocations)
            .where(eq(supplierPaymentAllocations.paymentId, existing.id));
          return this.enrichPayments([existing], allocations)[0];
        }
      }
      throw e;
    }
  }
  async getSupplierPaymentsByParty(partyId: number): Promise<any[]> {
    await this.reconcileSupplierAllocations({ partyId });
    const payments = await db
      .select()
      .from(supplierPayments)
      .where(whereAll(eq(supplierPayments.partyId, partyId), scopeCond(supplierPayments.shopId)));
    if (!payments.length) return [];
    const allocations = await db.select().from(supplierPaymentAllocations)
      .where(inArray(supplierPaymentAllocations.paymentId, payments.map((p) => p.id)));
    return this.enrichPayments(payments, allocations);
  }
  async getSupplierPaymentsByDateRange(
    startDate: Date, endDate: Date, shopId?: number,
  ): Promise<SupplierPayment[]> {
    return db
      .select()
      .from(supplierPayments)
      .where(
        whereAll(
          gte(supplierPayments.paymentDate, startDate),
          lt(supplierPayments.paymentDate, endDate),
          shopId ? eq(supplierPayments.shopId, shopId) : undefined,
          scopeCond(supplierPayments.shopId),
        ),
      )
      .orderBy(supplierPayments.paymentDate);
  }

  /** Grouped purchase bills with paid / balance / status / payment rows. */
  async getPurchaseBills(shopId?: number, partyId?: number) {
    await this.reconcileSupplierAllocations({ shopId, partyId });
    const purchaseCond = whereAll(
      shopId ? eq(purchases.shopId, shopId) : undefined,
      partyId != null ? eq(purchases.partyId, partyId) : undefined,
      scopeCond(purchases.shopId),
    );
    const pq = db.select().from(purchases).orderBy(purchases.purchaseDate);
    const purchaseRows = purchaseCond ? await pq.where(purchaseCond) : await pq;
    const paymentCond = whereAll(
      shopId ? eq(supplierPayments.shopId, shopId) : undefined,
      partyId != null ? eq(supplierPayments.partyId, partyId) : undefined,
      scopeCond(supplierPayments.shopId),
    );
    const payQ = db.select().from(supplierPayments);
    const paymentRows = paymentCond ? await payQ.where(paymentCond) : await payQ;
    const allocations = paymentRows.length
      ? await db.select().from(supplierPaymentAllocations)
          .where(inArray(supplierPaymentAllocations.paymentId, paymentRows.map((p) => p.id)))
      : [];
    const partyRows = await this.getAllParties(shopId);
    const partyById = new Map(partyRows.map((p) => [p.id, p]));
    // Stock lines print their REMAINING unsold qty (after transfers to the
    // own supplier / later sold bills), never the original qty twice.
    const shopIdsOfRows = Array.from(new Set(purchaseRows.map((r: any) => r.shopId)));
    const [transferRows, lossRows] = purchaseRows.length
      ? await Promise.all([
          db.select().from(stockTransfers).where(inArray(stockTransfers.shopId, shopIdsOfRows)),
          db.select().from(stockLosses).where(inArray(stockLosses.shopId, shopIdsOfRows)),
        ])
      : [[], []];
    const remainingByStockId = unsoldRemaining(purchaseRows as any, transferRows as any, lossRows as any);
    const enrichedRows = purchaseRows.map((r: any) => r.lineType === "stock"
      ? { ...r, remainingQuantity: remainingByStockId.get(r.id) ?? 0 } : r);
    const bills = summarizePurchaseBills(
      groupPurchaseBills(enrichedRows as any), paymentRows as any, allocations as any,
    )
      .map((bill) => ({
        ...bill,
        party: partyById.has(bill.partyId)
          ? { id: bill.partyId, name: partyById.get(bill.partyId)!.name, mobile: partyById.get(bill.partyId)!.mobile }
          : { id: bill.partyId, name: "Unknown", mobile: null },
      }))
      .sort((a, b) => b.billDate.localeCompare(a.billDate) || b.billNumber.localeCompare(a.billNumber));
    const sum = (f: (b: (typeof bills)[number]) => number) =>
      fromPaise(bills.reduce((s, b) => s + toPaise(f(b)), 0));
    const paymentsTotal = fromPaise(paymentRows.reduce((s, p) => s + toPaise(p.amount), 0));
    const allocatedTotal = sum((b) => b.paidAmount);
    // Supplier opening balances (signed: + payable to supplier, - advance).
    // Included in payable/outstanding, never in P&L purchases.
    const openingParties = partyRows.filter((p: any) => partyId == null || p.id === partyId);
    const openingBalance = fromPaise(openingParties.reduce((s: number, p: any) => s + toPaise(p.openingBalance), 0));
    const billBalance = sum((b) => b.balancePayable);
    const unallocated = fromPaise(Math.max(0, toPaise(paymentsTotal) - toPaise(allocatedTotal)));
    // Unallocated payments first cover a positive opening payable; the rest
    // (plus a negative opening) is advance.
    const balancePayable = fromPaise(toPaise(openingBalance) + toPaise(billBalance) - toPaise(unallocated));
    return {
      bills,
      openingBalances: openingParties
        .filter((p: any) => toPaise(p.openingBalance) !== 0)
        .map((p: any) => ({ partyId: p.id, partyName: p.name, openingBalance: fromPaise(toPaise(p.openingBalance)) })),
      totals: {
        billCount: bills.length,
        gross: sum((b) => b.gross),
        commission: sum((b) => b.commission),
        netAmount: sum((b) => b.netAmount),
        openingBalance,
        totalDue: fromPaise(toPaise(openingBalance) + toPaise(sum((b) => b.netAmount))),
        paidAmount: allocatedTotal,
        balancePayable,
        paymentsTotal,
        advanceAmount: fromPaise(Math.max(0, -toPaise(balancePayable))),
      },
    };
  }

  /** One supplier's ledger: bills, payments, advance and balance payable. */
  async getSupplierLedger(partyId: number) {
    const party = await this.getParty(partyId);
    if (!party) return undefined;
    const [{ bills, totals }, payments] = await Promise.all([
      this.getPurchaseBills(undefined, partyId),
      this.getSupplierPaymentsByParty(partyId),
    ]);
    return {
      party: { id: party.id, name: party.name, mobile: party.mobile, shopId: party.shopId },
      openingBalance: totals.openingBalance,
      balanceBroughtForward: totals.openingBalance,
      totalDue: totals.totalDue,
      totalNet: totals.netAmount,
      totalPaid: totals.paymentsTotal,
      allocatedAmount: totals.paidAmount,
      advanceAmount: totals.advanceAmount,
      balancePayable: totals.balancePayable,
      bills,
      payments,
    };
  }

}

export const storage = new DatabaseStorage();
