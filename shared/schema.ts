import { pgTable, text, serial, integer, boolean, timestamp, numeric, unique, uniqueIndex, index, jsonb, date, primaryKey, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { PlanFeatures } from "./saas";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";


// ---------------------------------------------------------------------------
// SaaS multi-tenancy. DOMAIN: each SHOP is a separate business with
// BRANCHES. Internal mapping: tenants row = shop/business (subscription
// owner); shops row = branch (operating location). Existing shops rows map
// to a business + its default/main branch in migration 0002.
// Business tables stay shop_id-scoped (tenant derived via shop) to avoid
// money-flow drift; direct tenant_id only on the tables below + shops/users.
// Platform super-admin is users.is_platform_admin (env-seeded), completely
// separate from tenant admins; the legacy super_admin/superadmin roles confer
// NO cross-tenant access.
// ---------------------------------------------------------------------------
export const tenants = pgTable("tenants", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  ownerName: text("owner_name"),
  email: text("email"),
  mobile: text("mobile"),
  gstNumber: text("gst_number"),
  address: text("address"),
  city: text("city"),
  state: text("state"),
  logoUrl: text("logo_url"),
  brandColor: text("brand_color"),
  // Trade type: fish/fruit/vegetable/flower/... commission market (shared/trade-types.ts)
  tradeType: text("trade_type").default("general_commission").notNull(),
  customTradeName: text("custom_trade_name"),
  productLabel: text("product_label"),
  status: text("status", { enum: ["active", "suspended"] }).default("active").notNull(),
  suspendedReason: text("suspended_reason"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const plans = pgTable("plans", {
  code: text("code", { enum: ["trial", "starter", "growth", "enterprise"] }).primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  // PLACEHOLDER prices (paise) until Karthick confirms; platform-editable.
  priceMonthlyPaise: integer("price_monthly_paise").default(0).notNull(),
  priceYearlyPaise: integer("price_yearly_paise").default(0).notNull(),
  maxShops: integer("max_shops"), // null = unlimited
  maxUsers: integer("max_users"),
  maxBillsPerMonth: integer("max_bills_per_month"),
  maxWhatsappPerMonth: integer("max_whatsapp_per_month"),
  features: jsonb("features").$type<PlanFeatures>().default({ multiShop: false, whatsappWeb: false, reportsPdf: false, ocr: false }).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  sortOrder: integer("sort_order").default(0).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const subscriptions = pgTable("subscriptions", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id").references(() => tenants.id).notNull().unique(),
  planCode: text("plan_code", { enum: ["trial", "starter", "growth", "enterprise"] })
    .references(() => plans.code).notNull(),
  status: text("status", { enum: ["trial", "active", "past_due", "suspended", "cancelled"] })
    .default("trial").notNull(),
  billingCycle: text("billing_cycle", { enum: ["monthly", "yearly"] }),
  trialEndsAt: timestamp("trial_ends_at"),
  currentPeriodStart: timestamp("current_period_start"),
  currentPeriodEnd: timestamp("current_period_end"),
  graceEndsAt: timestamp("grace_ends_at"),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").default(false).notNull(),
  cancelledAt: timestamp("cancelled_at"),
  suspendedAt: timestamp("suspended_at"),
  suspendedReason: text("suspended_reason"),
  razorpayCustomerId: text("razorpay_customer_id"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("subscriptions_status_period_end_idx").on(table.status, table.currentPeriodEnd),
]);

export const usageCounters = pgTable("usage_counters", {
  tenantId: integer("tenant_id").references(() => tenants.id).notNull(),
  periodStart: date("period_start").notNull(), // IST calendar month, YYYY-MM-01
  billsCount: integer("bills_count").default(0).notNull(),
  whatsappCount: integer("whatsapp_count").default(0).notNull(),
  ocrCount: integer("ocr_count").default(0).notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  primaryKey({ columns: [table.tenantId, table.periodStart] }),
]);

export const billingInvoices = pgTable("billing_invoices", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id").references(() => tenants.id).notNull(),
  invoiceNumber: text("invoice_number").notNull().unique(),
  planCode: text("plan_code", { enum: ["trial", "starter", "growth", "enterprise"] })
    .references(() => plans.code).notNull(),
  billingCycle: text("billing_cycle", { enum: ["monthly", "yearly"] }).notNull(),
  amountPaise: integer("amount_paise").notNull(),
  taxPaise: integer("tax_paise").default(0).notNull(),
  totalPaise: integer("total_paise").notNull(),
  currency: text("currency").default("INR").notNull(),
  status: text("status", { enum: ["pending", "paid", "failed", "void"] }).default("pending").notNull(),
  periodStart: timestamp("period_start"),
  periodEnd: timestamp("period_end"),
  razorpayOrderId: text("razorpay_order_id").unique(),
  idempotencyKey: text("idempotency_key").unique(),
  dueAt: timestamp("due_at"),
  paidAt: timestamp("paid_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("billing_invoices_tenant_created_idx").on(table.tenantId, table.createdAt),
]);

export const billingPayments = pgTable("billing_payments", {
  id: serial("id").primaryKey(),
  invoiceId: integer("invoice_id").references(() => billingInvoices.id).notNull(),
  tenantId: integer("tenant_id").references(() => tenants.id).notNull(),
  provider: text("provider", { enum: ["razorpay", "manual"] }).notNull(),
  providerPaymentId: text("provider_payment_id").unique(),
  providerOrderId: text("provider_order_id"),
  amountPaise: integer("amount_paise").notNull(),
  status: text("status", { enum: ["captured", "failed", "refunded"] }).notNull(),
  method: text("method"),
  recordedByUserId: integer("recorded_by_user_id"),
  raw: jsonb("raw").$type<Record<string, unknown>>(), // sanitized, never secrets
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("billing_payments_tenant_created_idx").on(table.tenantId, table.createdAt),
]);

export const auditLog = pgTable("audit_log", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id").references(() => tenants.id),
  actorUserId: integer("actor_user_id"),
  actorRole: text("actor_role"),
  action: text("action").notNull(),
  entityType: text("entity_type"),
  entityId: text("entity_id"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>(), // sanitized
  ip: text("ip"),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("audit_log_tenant_created_idx").on(table.tenantId, table.createdAt),
  index("audit_log_actor_created_idx").on(table.actorUserId, table.createdAt),
]);

// Schema only for now (no invite UI/flow yet).
export const tenantInvites = pgTable("tenant_invites", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id").references(() => tenants.id).notNull(),
  email: text("email"),
  mobile: text("mobile"),
  role: text("role").notNull().default("cashier"),
  shopIds: integer("shop_ids").array().default([]).notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  acceptedAt: timestamp("accepted_at"),
  invitedBy: integer("invited_by"),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("tenant_invites_tenant_idx").on(table.tenantId),
]);

// Platform-admin console (migration 0013): announcements shown to shops,
// global platform settings (signup/maintenance/WhatsApp switches), and
// per-tenant feature/limit overrides merged over the tenant's plan.
export const platformAnnouncements = pgTable("platform_announcements", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  level: text("level", { enum: ["info", "warning", "critical"] }).default("info").notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  startsAt: timestamp("starts_at"),
  endsAt: timestamp("ends_at"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("platform_announcements_active_window_idx").on(table.isActive, table.startsAt, table.endsAt),
]);

export const platformSettings = pgTable("platform_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<unknown>().notNull(),
  updatedBy: integer("updated_by"),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// flags: partial PlanFeatures overrides (only present keys win).
// limits: partial PlanLimits overrides; a present key with null = unlimited.
export const tenantFeatureFlags = pgTable("tenant_feature_flags", {
  tenantId: integer("tenant_id").references(() => tenants.id).primaryKey(),
  flags: jsonb("flags").$type<Record<string, boolean>>().default({}).notNull(),
  limits: jsonb("limits").$type<Record<string, number | null>>().default({}).notNull(),
  updatedBy: integer("updated_by"),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const shops = pgTable("shops", {
  tenantId: integer("tenant_id").references(() => tenants.id).notNull(),
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  tamilName: text("tamil_name").notNull(),
  city: text("city"),
  proprietorName: text("proprietor_name"),
  address: text("address").notNull(),
  phone: text("phone"),
  email: text("email"),
  gstNumber: text("gst_number"),
  businessType: text("business_type").default("general_commission").notNull(),
  // DEPRECATED legacy per-shop subscription fields: superseded by tenant
  // subscriptions/plans. Kept (not dropped) for existing DBs; never written
  // or exposed by new code.
  subscriptionType: text("subscription_type", { enum: ["basic", "premium", "enterprise"] }).default("basic").notNull(),
  subscriptionExpiresAt: timestamp("subscription_expires_at"),
  maxUsers: integer("max_users").default(5).notNull(),
  currentUserCount: integer("current_user_count").default(0).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  // WhatsApp Web integration (QR-paired shop number; session in
  // whatsapp_web_sessions, settings in whatsapp_settings)
  whatsappProvider: text("whatsapp_provider", { enum: ["whatsapp_web", "none"] }).default("whatsapp_web"),
  whatsappEnabled: boolean("whatsapp_enabled").default(false),
  whatsappTestMode: boolean("whatsapp_test_mode").default(true),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("shops_tenant_id_idx").on(table.tenantId),
]);

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  // Null ONLY for the platform admin (is_platform_admin). Tenant users always
  // belong to exactly one tenant (enforced by CHECK below).
  tenantId: integer("tenant_id").references(() => tenants.id),
  isPlatformAdmin: boolean("is_platform_admin").default(false).notNull(),
  email: text("email"),
  mobile: text("mobile"), // normalized 10-digit Indian mobile when set
  fullName: text("full_name"),
  username: text("username").notNull(),
  password: text("password").notNull(),
  shopId: integer("shop_id").references(() => shops.id),
  role: text("role", { enum: ["superadmin", "super_admin", "admin", "manager", "accountant", "cashier", "salesman", "purchase", "collection", "viewer"] }).notNull().default("cashier"),
  permissions: text("permissions").array().default([]).notNull(), // JSON array of permissions
  canAccessMultipleShops: boolean("can_access_multiple_shops").default(false).notNull(),
  accessibleShopIds: integer("accessible_shop_ids").array().default([]).notNull(), // Array of shop IDs user can access
  isActive: boolean("is_active").default(true).notNull(),
  mustChangePassword: boolean("must_change_password").default(false).notNull(),
  failedLoginAttempts: integer("failed_login_attempts").default(0).notNull(),
  lockedUntil: timestamp("locked_until"),
  lastLoginAt: timestamp("last_login_at"),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  unique("users_tenant_username_unique").on(table.tenantId, table.username),
  uniqueIndex("users_email_unique").on(table.email).where(sql`${table.email} IS NOT NULL`),
  uniqueIndex("users_mobile_unique").on(table.mobile).where(sql`${table.mobile} IS NOT NULL`),
  index("users_tenant_idx").on(table.tenantId),
  index("users_tenant_active_idx").on(table.tenantId, table.isActive),
  check("users_tenant_or_platform_check", sql`${table.isPlatformAdmin} OR ${table.tenantId} IS NOT NULL`),
]);

// Cities table - shop contains cities
export const cities = pgTable("cities", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  name: text("name").notNull(),
  tamilName: text("tamil_name").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

// Places table - city contains places
export const places = pgTable("places", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  cityId: integer("city_id").references(() => cities.id),
  tamilName: text("tamil_name").notNull(),
  englishName: text("english_name").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("places_shop_id_idx").on(table.shopId),
  index("places_city_id_idx").on(table.cityId),
]);

export const parties = pgTable("parties", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  name: text("name").notNull(),
  mobile: text("mobile"),
  address: text("address"),
  bankName: text("bank_name"),
  accountNumber: text("account_number"),
  ifscCode: text("ifsc_code"),
  // Signed opening balance: positive = payable TO supplier (we owe them),
  // negative = advance already paid to supplier. Excluded from P&L.
  openingBalance: numeric("opening_balance", { precision: 12, scale: 2 }).default("0").notNull(),
  // Shop's own-named supplier: unsold stock transferred here stays physical
  // stock; its internal bill is excluded from P&L (cost already booked to
  // the actual supplier at transfer price).
  isOwnSupplier: boolean("is_own_supplier").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("parties_shop_id_idx").on(table.shopId),
]);

// Shop-specific customer opening balances
export const customerOpeningBalances = pgTable("customer_opening_balances", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  customerId: integer("customer_id").references(() => customers.id).notNull(),
  openingBalance: numeric("opening_balance", { precision: 10, scale: 2 }).default("0").notNull(),
  // DEPRECATED: balances are ledger-derived (opening + sales - collections).
  // Column kept only so existing databases don't break; never read or written.
  currentBalance: numeric("current_balance", { precision: 10, scale: 2 }).default("0").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  unique("customer_opening_balances_shop_customer_unique").on(table.shopId, table.customerId),
  index("customer_opening_balances_customer_idx").on(table.customerId),
]);

// Shop-specific print headers for bill printing
export const shopPrintHeaders = pgTable("shop_print_headers", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  headerText: text("header_text"), // HTML/formatted text for bill header
  footerText: text("footer_text"), // HTML/formatted text for bill footer
  logoUrl: text("logo_url"), // URL to shop logo
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const customers = pgTable("customers", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  name: text("name").notNull(),
  englishName: text("english_name"),
  placeId: integer("place_id").references(() => places.id),
  aadhaar: text("aadhaar"),
  mobile: text("mobile"),
  address: text("address"),
  referredBy: text("referred_by"),
  creditLimit: numeric("credit_limit", { precision: 10, scale: 2 }).default("0"),
  // Photo and document fields
  profilePhoto: text("profile_photo"), // Base64 encoded photo
  aadhaarFrontPhoto: text("aadhaar_front_photo"), // Base64 encoded Aadhar front
  aadhaarBackPhoto: text("aadhaar_back_photo"), // Base64 encoded Aadhar back
  dateOfBirth: text("date_of_birth"), // From Aadhar or manual entry
  fatherName: text("father_name"), // From Aadhar or manual entry
  gender: text("gender", { enum: ["male", "female", "other"] }), // From Aadhar or manual entry
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("customers_shop_id_idx").on(table.shopId),
  index("customers_place_id_idx").on(table.placeId),
]);

export const products = pgTable("products", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  tamilName: text("tamil_name").notNull(),
  englishName: text("english_name").notNull(),
  price: numeric("price", { precision: 10, scale: 2 }).notNull(),
  unit: text("unit").notNull().default("kg"),
  reorderLevel: numeric("reorder_level", { precision: 10, scale: 3 }).default("0").notNull(),
  category: text("category"),
  // Archived (inactive) products stay for transaction history but are
  // hidden from POS/Masters/dropdowns (see storage.getAllProducts).
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("products_shop_id_idx").on(table.shopId),
]);

// Purchase Vouchers (tentative/mock entries before sales)
export const purchaseVouchers = pgTable("purchase_vouchers", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  partyId: integer("party_id").references(() => parties.id).notNull(),
  productId: integer("product_id").references(() => products.id).notNull(),
  estimatedQuantity: numeric("estimated_quantity", { precision: 10, scale: 3 }).notNull(),
  estimatedPrice: numeric("estimated_price", { precision: 10, scale: 2 }).notNull(),
  estimatedTotal: numeric("estimated_total", { precision: 10, scale: 2 }).notNull(),
  voucherDate: timestamp("voucher_date").notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

// Actual Purchase Bills (post-sale with real quantities and prices)
export const purchases = pgTable("purchases", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  partyId: integer("party_id").references(() => parties.id).notNull(),
  productId: integer("product_id").references(() => products.id).notNull(),
  quantity: numeric("quantity", { precision: 10, scale: 3 }).notNull(),
  wastageQuantity: numeric("wastage_quantity", { precision: 10, scale: 3 }).default("0"),
  unit: text("unit"),
  price: numeric("price", { precision: 10, scale: 2 }).notNull(),
  total: numeric("total", { precision: 10, scale: 2 }).notNull(),
  commissionPercent: numeric("commission_percent", { precision: 5, scale: 2 }).default("0"),
  commission: numeric("commission", { precision: 10, scale: 2 }).default("0"),
  marketFee: numeric("market_fee", { precision: 10, scale: 2 }).default("0"),
  transport: numeric("transport", { precision: 10, scale: 2 }).default("0"),
  iceCharges: numeric("ice_charges", { precision: 10, scale: 2 }).default("0"),
  boxCharges: numeric("box_charges", { precision: 10, scale: 2 }).default("0"),
  netAmount: numeric("net_amount", { precision: 10, scale: 2 }).default("0").notNull(),
  purchaseDate: timestamp("purchase_date").notNull(),
  billNumber: text("bill_number"),
  // sold = normal payable line; stock = unsold qty on the bill, zero value,
  // payment not due now; transferred_stock = unsold qty transferred to the
  // shop's own supplier at a price — payable to the ACTUAL supplier as sold,
  // while the goods remain physical stock under the own supplier.
  // waste_adjustment = supplier-borne rotten/waste loss: negative netAmount
  // deducts supplier payable, zero gross/commission/charges (no P&L effect).
  lineType: text("line_type", { enum: ["sold", "stock", "transferred_stock", "waste_adjustment"] }).default("sold").notNull(),
  idempotencyKey: text("idempotency_key"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  uniqueIndex("purchases_shop_idempotency_unique").on(table.shopId, table.idempotencyKey),
  index("purchases_shop_id_idx").on(table.shopId),
  index("purchases_party_id_idx").on(table.partyId),
  index("purchases_date_idx").on(table.purchaseDate),
  index("purchases_shop_date_idx").on(table.shopId, table.purchaseDate),
  index("purchases_shop_party_bill_idx").on(table.shopId, table.partyId, table.billNumber, table.purchaseDate),
  index("purchases_shop_product_date_idx").on(table.shopId, table.productId, table.purchaseDate),
]);

export const sales = pgTable("sales", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  billNo: text("bill_no").notNull(),
  customerId: integer("customer_id").references(() => customers.id).notNull(),
  partyId: integer("party_id").references(() => parties.id).notNull(),
  productId: integer("product_id").references(() => products.id).notNull(),
  voucherId: integer("voucher_id").references(() => purchaseVouchers.id), // Track which voucher this sale comes from
  quantity: numeric("quantity", { precision: 10, scale: 3 }).notNull(),
  wastageQuantity: numeric("wastage_quantity", { precision: 10, scale: 3 }).default("0"),
  unit: text("unit"),
  price: numeric("price", { precision: 10, scale: 2 }).notNull(),
  total: numeric("total", { precision: 10, scale: 2 }).notNull(),
  saleDate: timestamp("sale_date").notNull(),
  isPrinted: boolean("is_printed").default(false),
  isIncludedInSupplierBill: boolean("is_included_in_supplier_bill").default(false),
  supplierBillDate: timestamp("supplier_bill_date"),
  idempotencyKey: text("idempotency_key"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  // NOTE: no unique(shop_id, bill_no): one bill legitimately has many sale rows.
  uniqueIndex("sales_shop_idempotency_unique").on(table.shopId, table.idempotencyKey),
  index("sales_shop_id_idx").on(table.shopId),
  index("sales_sale_date_idx").on(table.saleDate),
  index("sales_customer_id_idx").on(table.customerId),
  index("sales_party_id_idx").on(table.partyId),
  index("sales_shop_date_idx").on(table.shopId, table.saleDate),
  index("sales_shop_bill_idx").on(table.shopId, table.billNo),
  index("sales_shop_party_date_idx").on(table.shopId, table.partyId, table.saleDate),
  index("sales_shop_customer_date_idx").on(table.shopId, table.customerId, table.saleDate),
  index("sales_shop_product_date_idx").on(table.shopId, table.productId, table.saleDate),
]);

export const collections = pgTable("collections", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  customerId: integer("customer_id").references(() => customers.id).notNull(),
  placeId: integer("place_id").references(() => places.id),
  amount: numeric("amount", { precision: 10, scale: 2 }).notNull(),
  paymentType: text("payment_type").default("cash").notNull(),
  collectionDate: timestamp("collection_date").notNull(),
  notes: text("notes"),
  idempotencyKey: text("idempotency_key"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  uniqueIndex("collections_shop_idempotency_unique").on(table.shopId, table.idempotencyKey),
  index("collections_shop_id_idx").on(table.shopId),
  index("collections_customer_id_idx").on(table.customerId),
  index("collections_date_idx").on(table.collectionDate),
  index("collections_shop_date_idx").on(table.shopId, table.collectionDate),
  index("collections_shop_customer_date_idx").on(table.shopId, table.customerId, table.collectionDate),
]);

// Supplier Payments
export const supplierPayments = pgTable("supplier_payments", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  partyId: integer("party_id").references(() => parties.id).notNull(),
  amount: numeric("amount", { precision: 10, scale: 2 }).notNull(),
  paymentDate: timestamp("payment_date").notNull(),
  paymentMethod: text("payment_method").default("cash").notNull(), // cash, bank, upi, etc.
  notes: text("notes"),
  idempotencyKey: text("idempotency_key"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  uniqueIndex("supplier_payments_shop_idempotency_unique").on(table.shopId, table.idempotencyKey),
  index("supplier_payments_shop_id_idx").on(table.shopId),
  index("supplier_payments_party_id_idx").on(table.partyId),
  index("supplier_payments_shop_party_date_idx").on(table.shopId, table.partyId, table.paymentDate),
]);



// Supplier payment allocations: which purchase bill(s) a supplier payment
// settles. A bill is the purchase-row group shop+party+billNumber+date;
// billKey = `${partyId}|${billNumber}|${yyyy-mm-dd}` (see
// server/supplier-allocation.ts). Unallocated payment remainder = advance.
export const supplierPaymentAllocations = pgTable("supplier_payment_allocations", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  paymentId: integer("payment_id").references(() => supplierPayments.id, { onDelete: "cascade" }).notNull(),
  partyId: integer("party_id").references(() => parties.id).notNull(),
  billNumber: text("bill_number").notNull(),
  billDate: text("bill_date").notNull(),
  billKey: text("bill_key").notNull(),
  amount: numeric("amount", { precision: 10, scale: 2 }).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  uniqueIndex("supplier_payment_allocations_payment_bill_unique").on(table.paymentId, table.billKey),
  index("supplier_payment_allocations_shop_id_idx").on(table.shopId),
  index("supplier_payment_allocations_party_id_idx").on(table.partyId),
  index("supplier_payment_allocations_bill_key_idx").on(table.shopId, table.billKey),
]);

// Staff Management: profile/attendance/advances/payroll linked to users
// (login identity stays in users; branch access = users.shopId +
// accessibleShopIds). Aadhaar/bank stored AES-encrypted, masked in API.
export const staffProfiles = pgTable("staff_profiles", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id").references(() => tenants.id).notNull(),
  userId: integer("user_id").references(() => users.id).notNull().unique(),
  nameTa: text("name_ta"),
  photoUrl: text("photo_url"),
  joiningDate: date("joining_date"),
  salaryType: text("salary_type", { enum: ["monthly", "daily"] }).default("monthly").notNull(),
  salaryAmount: numeric("salary_amount", { precision: 12, scale: 2 }).default("0").notNull(),
  address: text("address"),
  emergencyName: text("emergency_name"),
  emergencyPhone: text("emergency_phone"),
  aadhaarEncrypted: text("aadhaar_encrypted"),
  aadhaarLast4: text("aadhaar_last4"),
  bankEncrypted: text("bank_encrypted"),
  bankMasked: text("bank_masked"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => [index("staff_profiles_tenant_idx").on(t.tenantId)]);

export const staffAttendance = pgTable("staff_attendance", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id").references(() => tenants.id).notNull(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  userId: integer("user_id").references(() => users.id).notNull(),
  attendanceDate: date("attendance_date").notNull(),
  status: text("status", { enum: ["present", "absent", "half_day", "leave"] }).notNull(),
  checkInAt: timestamp("check_in_at"),
  checkOutAt: timestamp("check_out_at"),
  notes: text("notes"),
  markedBy: integer("marked_by"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => [
  unique("staff_attendance_user_date_unique").on(t.userId, t.attendanceDate),
  index("staff_attendance_tenant_date_idx").on(t.tenantId, t.attendanceDate),
  index("staff_attendance_shop_date_idx").on(t.shopId, t.attendanceDate),
]);

export const staffAdvances = pgTable("staff_advances", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id").references(() => tenants.id).notNull(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  userId: integer("user_id").references(() => users.id).notNull(),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  advanceDate: date("advance_date").notNull(),
  notes: text("notes"),
  status: text("status", { enum: ["outstanding", "recovered"] }).default("outstanding").notNull(),
  recoveredPayrollId: integer("recovered_payroll_id"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [index("staff_advances_tenant_user_idx").on(t.tenantId, t.userId)]);

export const staffPayrolls = pgTable("staff_payrolls", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id").references(() => tenants.id).notNull(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  userId: integer("user_id").references(() => users.id).notNull(),
  period: text("period").notNull(), // YYYY-MM
  presentDays: numeric("present_days", { precision: 6, scale: 2 }).default("0").notNull(),
  halfDays: numeric("half_days", { precision: 6, scale: 2 }).default("0").notNull(),
  absentDays: numeric("absent_days", { precision: 6, scale: 2 }).default("0").notNull(),
  leaveDays: numeric("leave_days", { precision: 6, scale: 2 }).default("0").notNull(),
  payableDays: numeric("payable_days", { precision: 6, scale: 2 }).default("0").notNull(),
  grossAmount: numeric("gross_amount", { precision: 12, scale: 2 }).default("0").notNull(),
  advancesDeducted: numeric("advances_deducted", { precision: 12, scale: 2 }).default("0").notNull(),
  deductions: numeric("deductions", { precision: 12, scale: 2 }).default("0").notNull(),
  overtime: numeric("overtime", { precision: 12, scale: 2 }).default("0").notNull(),
  bonus: numeric("bonus", { precision: 12, scale: 2 }).default("0").notNull(),
  netAmount: numeric("net_amount", { precision: 12, scale: 2 }).default("0").notNull(),
  paymentMode: text("payment_mode", { enum: ["cash", "upi", "bank", "cheque"] }).default("cash").notNull(),
  status: text("status", { enum: ["draft", "paid"] }).default("draft").notNull(),
  expenseId: integer("expense_id"),
  paidAt: timestamp("paid_at"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => [
  unique("staff_payrolls_user_period_unique").on(t.userId, t.period),
  index("staff_payrolls_tenant_period_idx").on(t.tenantId, t.period),
]);


// Daily-wage labourers: NO login required (loading/unloading/cleaning etc).
export const labourers = pgTable("labourers", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id").references(() => tenants.id).notNull(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  name: text("name").notNull(),
  nameTa: text("name_ta"),
  mobile: text("mobile"),
  place: text("place"),
  workType: text("work_type").default("helper").notNull(),
  dailyWage: numeric("daily_wage", { precision: 12, scale: 2 }).default("0").notNull(),
  halfDayWage: numeric("half_day_wage", { precision: 12, scale: 2 }),
  overtimePerHour: numeric("overtime_per_hour", { precision: 12, scale: 2 }).default("0").notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => [index("labourers_tenant_idx").on(t.tenantId), index("labourers_shop_idx").on(t.shopId)]);

export const labourMuster = pgTable("labour_muster", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id").references(() => tenants.id).notNull(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  labourerId: integer("labourer_id").references(() => labourers.id).notNull(),
  musterDate: date("muster_date").notNull(),
  status: text("status", { enum: ["present", "half_day", "absent"] }).notNull(),
  workType: text("work_type"),
  wageRate: numeric("wage_rate", { precision: 12, scale: 2 }).default("0").notNull(),
  overtimeHours: numeric("overtime_hours", { precision: 6, scale: 2 }).default("0").notNull(),
  overtimeRate: numeric("overtime_rate", { precision: 12, scale: 2 }).default("0").notNull(),
  advanceGiven: numeric("advance_given", { precision: 12, scale: 2 }).default("0").notNull(),
  netPayable: numeric("net_payable", { precision: 12, scale: 2 }).default("0").notNull(),
  notes: text("notes"),
  markedBy: integer("marked_by"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => [
  unique("labour_muster_labourer_date_unique").on(t.labourerId, t.musterDate),
  index("labour_muster_tenant_date_idx").on(t.tenantId, t.musterDate),
]);

export const labourAdvances = pgTable("labour_advances", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id").references(() => tenants.id).notNull(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  labourerId: integer("labourer_id").references(() => labourers.id).notNull(),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  advanceDate: date("advance_date").notNull(),
  notes: text("notes"),
  status: text("status", { enum: ["outstanding", "recovered"] }).default("outstanding").notNull(),
  recoveredPaymentId: integer("recovered_payment_id"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [index("labour_advances_tenant_labourer_idx").on(t.tenantId, t.labourerId)]);

export const labourPayments = pgTable("labour_payments", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id").references(() => tenants.id).notNull(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  labourerId: integer("labourer_id").references(() => labourers.id).notNull(),
  fromDate: date("from_date").notNull(),
  toDate: date("to_date").notNull(),
  grossAmount: numeric("gross_amount", { precision: 12, scale: 2 }).default("0").notNull(),
  advanceDeducted: numeric("advance_deducted", { precision: 12, scale: 2 }).default("0").notNull(),
  amountPaid: numeric("amount_paid", { precision: 12, scale: 2 }).default("0").notNull(),
  paymentMode: text("payment_mode", { enum: ["cash", "upi", "bank", "cheque"] }).default("cash").notNull(),
  expenseId: integer("expense_id"),
  idempotencyKey: text("idempotency_key"),
  notes: text("notes"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [
  uniqueIndex("labour_payments_idempotency_unique").on(t.tenantId, t.idempotencyKey),
  index("labour_payments_tenant_labourer_idx").on(t.tenantId, t.labourerId),
]);


// Vehicles & Loads: vehicle master, load trips, fuel + maintenance logs.
export const vehicles = pgTable("vehicles", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id").references(() => tenants.id).notNull(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  vehicleNo: text("vehicle_no").notNull(),
  vehicleType: text("vehicle_type").default("mini_truck").notNull(),
  ownership: text("ownership", { enum: ["own", "hired"] }).default("own").notNull(),
  ownerName: text("owner_name"), ownerMobile: text("owner_mobile"),
  driverName: text("driver_name"), driverMobile: text("driver_mobile"),
  driverUserId: integer("driver_user_id"), driverLabourerId: integer("driver_labourer_id"),
  capacityKg: numeric("capacity_kg", { precision: 10, scale: 2 }),
  capacityBoxes: integer("capacity_boxes"),
  fuelType: text("fuel_type").default("diesel"),
  rcExpiry: date("rc_expiry"), insuranceExpiry: date("insurance_expiry"),
  permitExpiry: date("permit_expiry"), fitnessExpiry: date("fitness_expiry"),
  status: text("status", { enum: ["available", "on_trip", "maintenance", "inactive"] }).default("available").notNull(),
  photoUrl: text("photo_url"), notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow(), updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => [index("vehicles_tenant_idx").on(t.tenantId), unique("vehicles_tenant_no_unique").on(t.tenantId, t.vehicleNo)]);

export const loadTrips = pgTable("load_trips", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id").references(() => tenants.id).notNull(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  vehicleId: integer("vehicle_id").references(() => vehicles.id).notNull(),
  tripDate: timestamp("trip_date").notNull(),
  driverName: text("driver_name"), driverMobile: text("driver_mobile"),
  fromPlace: text("from_place"), toPlace: text("to_place"),
  items: jsonb("items").$type<Array<{ product?: string; boxes?: number; kg?: number }>>().default([]).notNull(),
  purchaseId: integer("purchase_id"), saleBillNo: text("sale_bill_no"),
  freightCharge: numeric("freight_charge", { precision: 12, scale: 2 }).default("0").notNull(),
  loadingCharge: numeric("loading_charge", { precision: 12, scale: 2 }).default("0").notNull(),
  unloadingCharge: numeric("unloading_charge", { precision: 12, scale: 2 }).default("0").notNull(),
  iceCharge: numeric("ice_charge", { precision: 12, scale: 2 }).default("0").notNull(),
  boxCharge: numeric("box_charge", { precision: 12, scale: 2 }).default("0").notNull(),
  driverAdvance: numeric("driver_advance", { precision: 12, scale: 2 }).default("0").notNull(),
  tollCharge: numeric("toll_charge", { precision: 12, scale: 2 }).default("0").notNull(),
  fuelCharge: numeric("fuel_charge", { precision: 12, scale: 2 }).default("0").notNull(),
  otherCharge: numeric("other_charge", { precision: 12, scale: 2 }).default("0").notNull(),
  totalCost: numeric("total_cost", { precision: 12, scale: 2 }).default("0").notNull(),
  hireCharge: numeric("hire_charge", { precision: 12, scale: 2 }).default("0").notNull(),
  payableTo: text("payable_to"),
  amountPaid: numeric("amount_paid", { precision: 12, scale: 2 }).default("0").notNull(),
  expenseId: integer("expense_id"),
  status: text("status", { enum: ["planned", "loaded", "in_transit", "delivered", "cancelled"] }).default("planned").notNull(),
  deliveredAt: timestamp("delivered_at"), receivedBy: text("received_by"),
  notes: text("notes"), createdBy: integer("created_by"),
  createdAt: timestamp("created_at").defaultNow(), updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => [index("load_trips_tenant_date_idx").on(t.tenantId, t.tripDate), index("load_trips_vehicle_idx").on(t.vehicleId)]);

export const fuelLogs = pgTable("fuel_logs", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id").references(() => tenants.id).notNull(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  vehicleId: integer("vehicle_id").references(() => vehicles.id).notNull(),
  fuelDate: date("fuel_date").notNull(),
  litres: numeric("litres", { precision: 10, scale: 2 }).notNull(),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  odometerKm: numeric("odometer_km", { precision: 12, scale: 2 }),
  expenseId: integer("expense_id"), notes: text("notes"), createdBy: integer("created_by"),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [index("fuel_logs_tenant_vehicle_idx").on(t.tenantId, t.vehicleId)]);

export const maintenanceLogs = pgTable("maintenance_logs", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id").references(() => tenants.id).notNull(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  vehicleId: integer("vehicle_id").references(() => vehicles.id).notNull(),
  serviceDate: date("service_date").notNull(),
  serviceType: text("service_type").notNull(),
  cost: numeric("cost", { precision: 12, scale: 2 }).default("0").notNull(),
  odometerKm: numeric("odometer_km", { precision: 12, scale: 2 }),
  nextServiceKm: numeric("next_service_km", { precision: 12, scale: 2 }),
  nextServiceDate: date("next_service_date"),
  expenseId: integer("expense_id"), notes: text("notes"), createdBy: integer("created_by"),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [index("maintenance_logs_tenant_vehicle_idx").on(t.tenantId, t.vehicleId)]);

// Expense management: categories are per shop/branch (seeded defaults,
// shop-editable); expenses feed Profit & Loss operating expenses.
// Purchase charges (market/transport/ice/box deducted from supplier) are
// NOT expenses again — see shared/profit-loss.ts.
export const expenseCategories = pgTable("expense_categories", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  key: text("key").notNull(),
  nameEn: text("name_en").notNull(),
  nameTa: text("name_ta").notNull(),
  isPurchaseCharge: boolean("is_purchase_charge").default(false).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  unique("expense_categories_shop_key_unique").on(table.shopId, table.key),
  index("expense_categories_shop_idx").on(table.shopId),
]);

export const expenses = pgTable("expenses", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  categoryId: integer("category_id").references(() => expenseCategories.id),
  category: text("category").notNull(),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  expenseDate: timestamp("expense_date").notNull(),
  paidTo: text("paid_to"),
  paymentMode: text("payment_mode", { enum: ["cash", "upi", "bank", "cheque"] }).default("cash").notNull(),
  billNo: text("bill_no"),
  notes: text("notes"),
  attachmentUrl: text("attachment_url"),
  attachmentName: text("attachment_name"),
  status: text("status", { enum: ["pending", "approved", "rejected"] }).default("approved").notNull(),
  recurringId: integer("recurring_id"),
  periodKey: text("period_key"),
  createdBy: integer("created_by"),
  approvedBy: integer("approved_by"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  uniqueIndex("expenses_recurring_period_unique").on(table.recurringId, table.periodKey),
  index("expenses_shop_idx").on(table.shopId),
  index("expenses_shop_date_idx").on(table.shopId, table.expenseDate),
  index("expenses_category_idx").on(table.category),
]);

export const recurringExpenses = pgTable("recurring_expenses", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  categoryId: integer("category_id").references(() => expenseCategories.id),
  category: text("category").notNull(),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  dayOfMonth: integer("day_of_month").default(1).notNull(),
  paidTo: text("paid_to"),
  paymentMode: text("payment_mode", { enum: ["cash", "upi", "bank", "cheque"] }).default("cash").notNull(),
  notes: text("notes"),
  isActive: boolean("is_active").default(true).notNull(),
  lastGeneratedPeriod: text("last_generated_period"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("recurring_expenses_shop_idx").on(table.shopId),
]);

// Bill counters for auto-incrementing bill numbers
export const billCounters = pgTable("bill_counters", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  billType: text("bill_type").notNull(), // 'supplier_bill', 'sale_bill', etc.
  prefix: text("prefix").notNull().default(""), // e.g., 'SB-', 'SALE-'
  currentNumber: integer("current_number").notNull().default(0),
  nextNumber: integer("next_number").notNull().default(1),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  unique("bill_counters_shop_type_unique").on(table.shopId, table.billType),
]);

// Bank statement transactions for online payment processing
export const bankStatementTransactions = pgTable("bank_statement_transactions", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  transactionDate: text("transaction_date").notNull(),
  transactionTime: text("transaction_time"),
  amount: numeric("amount", { precision: 10, scale: 2 }).notNull(),
  transactionNote: text("transaction_note").notNull(),
  extractedCustomerId: integer("extracted_customer_id"),
  extractedCustomerName: text("extracted_customer_name"),
  isProcessed: boolean("is_processed").default(false).notNull(),
  collectionId: integer("collection_id").references(() => collections.id),
  bankReference: text("bank_reference"),
  paymentMode: text("payment_mode").default("upi").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("bank_statement_shop_id_idx").on(table.shopId),
]);

// WhatsApp settings management (one row per shop)
export const whatsappSettings = pgTable("whatsapp_settings", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  provider: text("provider", { enum: ["whatsapp_web", "none"] }).notNull().default("whatsapp_web"),
  // Common Settings
  isEnabled: boolean("is_enabled").default(false),
  isTestMode: boolean("is_test_mode").default(true),
  defaultLanguage: text("default_language", { enum: ["tamil", "english"] }).default("tamil"),
  // Activity toggles (which shop activities send WhatsApp messages)
  billNotificationEnabled: boolean("bill_notification_enabled").default(true),
  consolidatedBillEnabled: boolean("consolidated_bill_enabled").default(true),
  collectionConfirmationEnabled: boolean("collection_confirmation_enabled").default(true),
  customerReminderEnabled: boolean("customer_reminder_enabled").default(true),
  supplierBillEnabled: boolean("supplier_bill_enabled").default(true),
  supplierPaymentReminderEnabled: boolean("supplier_payment_reminder_enabled").default(true),
  dailySummaryEnabled: boolean("daily_summary_enabled").default(true),
  // Customer bot: reply to incoming customer WhatsApp (text/voice). Opt-in.
  botEnabled: boolean("bot_enabled").default(false),
  // Admin mobiles (10-digit) allowed to query ANY customer by name via
  // the bot. Shop admin logins are also recognized automatically.
  botAdminMobiles: text("bot_admin_mobiles").array().default([]).notNull(),
  // Sending safety: spacing between messages + daily cap (anti-ban pacing)
  sendDelayMs: integer("send_delay_ms").default(5000).notNull(),
  dailyCap: integer("daily_cap").default(200).notNull(),
  // WhatsApp Web linked-device identity (set when QR pairing succeeds;
  // the session credentials themselves live encrypted in whatsapp_web_sessions)
  webConnectedNumber: text("web_connected_number"),
  webConnectedName: text("web_connected_name"),
  webLastConnectedAt: timestamp("web_last_connected_at"),
  // Connection Status
  lastConnectionTest: timestamp("last_connection_test"),
  connectionStatus: text("connection_status", { enum: ["connected", "failed", "untested"] }).default("untested"),
  lastError: text("last_error"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  uniqueIndex("whatsapp_settings_shop_unique").on(table.shopId),
]);

// WhatsApp Web (Baileys) linked-device auth state, per shop.
// One row per Signal key: (shop_id, key_type, key_id). Values are
// AES-256-GCM encrypted with ENCRYPTION_KEY (see server/encryption.ts) —
// this table is equivalent to full access to the shop's WhatsApp account,
// so it is never exposed through any API.
export const whatsappWebSessions = pgTable("whatsapp_web_sessions", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  keyType: text("key_type").notNull(), // 'creds' | SignalDataTypeMap key
  keyId: text("key_id").notNull(),
  valueEncrypted: text("value_encrypted").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  uniqueIndex("whatsapp_web_sessions_shop_type_key_unique").on(table.shopId, table.keyType, table.keyId),
  index("whatsapp_web_sessions_shop_idx").on(table.shopId),
]);

// Single-owner socket lease per shop. Exactly one server instance may
// hold the Baileys socket; acquisition/heartbeat/release are atomic SQL
// updates fenced by (owner, generation) so serverless instances cannot
// open duplicate sockets and trigger WhatsApp 440 "conflict" replaces.
// Status JSON (incl. QR data URL) is stored encrypted, like session keys.
export const whatsappSocketLeases = pgTable("whatsapp_socket_leases", {
  shopId: integer("shop_id").references(() => shops.id).primaryKey(),
  owner: text("owner"),
  generation: integer("generation").notNull().default(0),
  expiresAt: timestamp("expires_at"),
  state: text("state").notNull().default("disconnected"),
  statusEncrypted: text("status_encrypted"),
  conflictUntil: timestamp("conflict_until"),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// WhatsApp message queue + log. Every send (any provider) is enqueued here
// first and processed asynchronously, so POS/sale/collection flows never
// block or fail because WhatsApp is down. Message body/media URL are stored
// encrypted; the settings UI only ever sees masked recipient + status.
export const whatsappMessageLog = pgTable("whatsapp_message_log", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  activity: text("activity", {
    enum: [
      "sale_bill", "consolidated_bill", "collection_receipt", "customer_reminder",
      "supplier_bill", "supplier_payment_reminder", "daily_summary", "customer_bot", "test", "custom",
    ],
  }).notNull(),
  provider: text("provider", { enum: ["whatsapp_web", "none"] }).notNull(),
  recipient: text("recipient").notNull(), // normalized international digits
  messageEncrypted: text("message_encrypted").notNull(),
  mediaUrlEncrypted: text("media_url_encrypted"),
  mediaFilename: text("media_filename"),
  status: text("status", { enum: ["queued", "sending", "sent", "failed", "skipped"] })
    .default("queued").notNull(),
  attempts: integer("attempts").default(0).notNull(),
  error: text("error"),
  providerMessageId: text("provider_message_id"),
  dedupeKey: text("dedupe_key"), // sha256 of shop|activity|recipient|message|media
  nextAttemptAt: timestamp("next_attempt_at").defaultNow().notNull(),
  queuedAt: timestamp("queued_at").defaultNow().notNull(),
  sentAt: timestamp("sent_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  index("whatsapp_message_log_shop_created_idx").on(table.shopId, table.createdAt),
  index("whatsapp_message_log_status_next_idx").on(table.status, table.nextAttemptAt),
  index("whatsapp_message_log_shop_status_idx").on(table.shopId, table.status),
]);

// Incoming customer-bot messages already handled. The socket may be
// re-opened every minute by the always-on hold loop (serverless), and
// WhatsApp then re-delivers recent messages as "append" — this table is
// the cross-instance dedupe + rate-limit record so a customer never gets
// the same reply twice. Sender stored only as a hash.
export const whatsappBotIncoming = pgTable("whatsapp_bot_incoming", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  messageId: text("message_id").notNull(),
  senderHash: text("sender_hash").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  uniqueIndex("whatsapp_bot_incoming_shop_msg_unique").on(table.shopId, table.messageId),
  index("whatsapp_bot_incoming_sender_idx").on(table.shopId, table.senderHash, table.createdAt),
]);

// Admin WhatsApp entry awaiting confirm ("yes / சரி") before saving.
// One pending entry per shop+admin sender; expires in 15 minutes so a
// stray "ok" later can never post stale money. Sender stored as hash.
export const whatsappBotPending = pgTable("whatsapp_bot_pending", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  senderHash: text("sender_hash").notNull(),
  payload: jsonb("payload").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  uniqueIndex("whatsapp_bot_pending_shop_sender_unique").on(table.shopId, table.senderHash),
]);

// Shop-specific WhatsApp templates
export const whatsappTemplates = pgTable("whatsapp_templates", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  templateId: text("template_id").notNull(), // e.g., 'bill_confirmation', 'payment_reminder'
  englishTemplate: text("english_template").notNull(),
  tamilTemplate: text("tamil_template").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  uniqueIndex("whatsapp_templates_shop_template_unique").on(table.shopId, table.templateId),
]);

// Insert schemas
export const insertShopSchema = createInsertSchema(shops).omit({
  id: true,
  createdAt: true,
  // Tenant is forced server-side from the authenticated context.
  tenantId: true,
  // Deprecated legacy subscription fields are never client-writable.
  subscriptionType: true,
  subscriptionExpiresAt: true,
  maxUsers: true,
  currentUserCount: true,
});

export const insertWhatsappSettingsSchema = createInsertSchema(whatsappSettings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  lastConnectionTest: true,
  connectionStatus: true,
  lastError: true,
  // Set by the server when WhatsApp Web pairing succeeds, never by clients.
  webConnectedNumber: true,
  webConnectedName: true,
  webLastConnectedAt: true,
});

export const insertWhatsappTemplateSchema = createInsertSchema(whatsappTemplates).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertUserSchema = createInsertSchema(users).omit({
  id: true,
  createdAt: true,
  lastLoginAt: true,
  // Forced server-side; a client can never create a platform admin.
  tenantId: true,
  isPlatformAdmin: true,
});

export const insertPlaceSchema = createInsertSchema(places).omit({
  id: true,
  createdAt: true,
});

export const insertCustomerOpeningBalanceSchema = createInsertSchema(customerOpeningBalances).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertShopPrintHeaderSchema = createInsertSchema(shopPrintHeaders).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertPartySchema = createInsertSchema(parties).omit({
  id: true,
  createdAt: true,
}).extend({
  openingBalance: z.union([z.string(), z.number()]).optional(),
});

export const insertCustomerSchema = createInsertSchema(customers).omit({
  id: true,
  createdAt: true,
}).extend({
  // Stored in customer_opening_balances; currentBalance is ledger-derived and
  // accepted only for client compatibility (ignored on write).
  openingBalance: z.union([z.string(), z.number()]).optional(),
  currentBalance: z.union([z.string(), z.number()]).optional(),
});

export const insertProductSchema = createInsertSchema(products).omit({
  id: true,
  createdAt: true,
});

export const insertPurchaseVoucherSchema = createInsertSchema(purchaseVouchers).omit({
  id: true,
  createdAt: true,
});

export const insertPurchaseSchema = createInsertSchema(purchases, {
  quantity: z.string(),
  price: z.string(), 
  total: z.string(),
  commissionPercent: z.string().optional(),
  commission: z.string().optional(),
  marketFee: z.string().optional(),
  transport: z.string().optional(),
  iceCharges: z.string().optional(),
  boxCharges: z.string().optional(),
  netAmount: z.string().optional(),
}).omit({
  id: true,
  createdAt: true,
});

export const insertSaleSchema = createInsertSchema(sales, {
  quantity: z.string(),
  price: z.string(), 
  total: z.string(),
}).omit({
  id: true,
  createdAt: true,
  isPrinted: true,
});

export const insertCollectionSchema = createInsertSchema(collections, {
  amount: z.string().min(1, "Amount is required"),
  collectionDate: z.union([z.date(), z.string()]).transform((val) => 
    val instanceof Date ? val : new Date(val)
  ),
}).omit({
  id: true,
  createdAt: true,
});

export const insertSupplierPaymentSchema = createInsertSchema(supplierPayments).omit({
  id: true,
  createdAt: true,
});

export const insertBillCounterSchema = createInsertSchema(billCounters).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertBankStatementTransactionSchema = createInsertSchema(bankStatementTransactions).omit({
  id: true,
  createdAt: true,
});

// Types
export type Shop = typeof shops.$inferSelect;
export type InsertShop = z.infer<typeof insertShopSchema>;

export type User = typeof users.$inferSelect;
export type InsertUser = z.infer<typeof insertUserSchema>;

export type Place = typeof places.$inferSelect;
export type InsertPlace = z.infer<typeof insertPlaceSchema>;

export type Party = typeof parties.$inferSelect;
export type InsertParty = z.infer<typeof insertPartySchema>;

// openingBalance/currentBalance are computed server-side (ledger-derived:
// opening + sales - collections); they are not columns on customers.
export type Customer = typeof customers.$inferSelect & {
  openingBalance: string;
  currentBalance: string;
};
export type InsertCustomer = z.infer<typeof insertCustomerSchema>;

export type Product = typeof products.$inferSelect;
export type InsertProduct = z.infer<typeof insertProductSchema>;

export type PurchaseVoucher = typeof purchaseVouchers.$inferSelect;
export type InsertPurchaseVoucher = z.infer<typeof insertPurchaseVoucherSchema>;


// ---------------------------------------------------------------------------
// Customer payment links: Free UPI (manual UTR verification) + Razorpay
// Payment Links (shop's own keys, encrypted). Money goes to shop account.
// ---------------------------------------------------------------------------
export const paymentSettings = pgTable("payment_settings", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  upiEnabled: boolean("upi_enabled").default(false).notNull(),
  upiId: text("upi_id"),
  payeeName: text("payee_name"),
  razorpayEnabled: boolean("razorpay_enabled").default(false).notNull(),
  razorpayKeyId: text("razorpay_key_id"),
  razorpayKeySecretEncrypted: text("razorpay_key_secret_encrypted"),
  razorpayWebhookSecretEncrypted: text("razorpay_webhook_secret_encrypted"),
  minAmountPaise: integer("min_amount_paise").default(10000).notNull(),
  expiryDays: integer("expiry_days").default(7).notNull(),
  uniquePaise: boolean("unique_paise").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [uniqueIndex("payment_settings_shop_unique").on(table.shopId)]);

export const paymentLinks = pgTable("payment_links", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  customerId: integer("customer_id").references(() => customers.id).notNull(),
  token: text("token").notNull(),
  reference: text("reference").notNull(),
  provider: text("provider", { enum: ["upi", "razorpay"] }).notNull(),
  amountDuePaise: integer("amount_due_paise").notNull(),
  minAmountPaise: integer("min_amount_paise").default(10000).notNull(),
  paidPaise: integer("paid_paise").default(0).notNull(),
  status: text("status", { enum: ["active", "partial", "paid", "expired", "cancelled"] }).default("active").notNull(),
  providerLinkId: text("provider_link_id"),
  shortUrl: text("short_url"),
  testMode: boolean("test_mode").default(false).notNull(),
  expiresAt: timestamp("expires_at"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  uniqueIndex("payment_links_token_unique").on(table.token),
  index("payment_links_shop_idx").on(table.shopId),
  index("payment_links_customer_idx").on(table.customerId),
]);

export const paymentLinkPayments = pgTable("payment_link_payments", {
  id: serial("id").primaryKey(),
  paymentLinkId: integer("payment_link_id").references(() => paymentLinks.id).notNull(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  customerId: integer("customer_id").references(() => customers.id).notNull(),
  amountPaise: integer("amount_paise").notNull(),
  method: text("method").notNull(), // upi | razorpay | card | netbanking | wallet
  status: text("status", { enum: ["pending_verification", "approved", "rejected", "captured", "captured_pending_settlement", "settling", "refunded", "failed"] }).notNull(),
  utr: text("utr"),
  providerPaymentId: text("provider_payment_id"),
  collectionId: integer("collection_id").references(() => collections.id),
  excessPaise: integer("excess_paise").default(0).notNull(),
  note: text("note"),
  verifiedBy: integer("verified_by"),
  verifiedAt: timestamp("verified_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  uniqueIndex("payment_link_payments_shop_utr_unique").on(table.shopId, table.utr),
  uniqueIndex("payment_link_payments_provider_unique").on(table.providerPaymentId),
  index("payment_link_payments_shop_idx").on(table.shopId),
  index("payment_link_payments_status_idx").on(table.status),
]);

// Stock / Inventory (migration 0014). Auto stock is derived on read from
// vouchers (active supplier lot in) + purchases (supplier bill in) + sales
// (out) — see shared/stock.ts. Only MANUAL movements are stored here:
// opening, wastage, shortage, adjustments, branch transfers, returns.
export const stockSettings = pgTable("stock_settings", {
  tenantId: integer("tenant_id").references(() => tenants.id).primaryKey(),
  enabled: boolean("enabled").default(true).notNull(),
  allowNegative: boolean("allow_negative").default(true).notNull(),
  updatedBy: integer("updated_by"),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const stockMovements = pgTable("stock_movements", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  productId: integer("product_id").references(() => products.id).notNull(),
  partyId: integer("party_id").references(() => parties.id),
  stockType: text("stock_type", { enum: ["own", "supplier_lot"] }).default("own").notNull(),
  movementType: text("movement_type", { enum: ["opening", "wastage", "shortage", "adjustment_in", "adjustment_out", "transfer_in", "transfer_out", "return_to_supplier"] }).notNull(),
  quantity: numeric("quantity", { precision: 12, scale: 3 }).notNull(), // signed
  unit: text("unit"),
  rate: numeric("rate", { precision: 10, scale: 2 }).default("0").notNull(),
  movementDate: timestamp("movement_date").notNull(),
  refNo: text("ref_no"),
  transferGroup: text("transfer_group"),
  notes: text("notes"),
  idempotencyKey: text("idempotency_key"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  uniqueIndex("stock_movements_shop_idempotency_unique").on(table.shopId, table.idempotencyKey),
  index("stock_movements_shop_product_idx").on(table.shopId, table.productId),
  index("stock_movements_date_idx").on(table.movementDate),
  index("stock_movements_shop_date_idx").on(table.shopId, table.movementDate),
  index("stock_movements_shop_product_date_idx").on(table.shopId, table.productId, table.movementDate),
]);

// Unsold-stock transfers to the shop's own-named supplier (migration 0015).
// The money line is a purchases row (lineType transferred_stock, same bill
// number/date as the original bill, party = actual supplier); physical
// stock reclassifies via paired stock_movements (transferGroup OWN-TRF-<id>).
export const stockTransfers = pgTable("stock_transfers", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  stockPurchaseId: integer("stock_purchase_id").references(() => purchases.id).notNull(),
  transferredPurchaseId: integer("transferred_purchase_id").references(() => purchases.id),
  fromPartyId: integer("from_party_id").references(() => parties.id).notNull(),
  toPartyId: integer("to_party_id").references(() => parties.id).notNull(),
  productId: integer("product_id").references(() => products.id).notNull(),
  quantity: numeric("quantity", { precision: 12, scale: 3 }).notNull(),
  unit: text("unit"),
  price: numeric("price", { precision: 10, scale: 2 }).notNull(),
  commissionPercent: numeric("commission_percent", { precision: 5, scale: 2 }).default("0").notNull(),
  transferDate: timestamp("transfer_date").notNull(),
  status: text("status", { enum: ["active", "reversed"] }).default("active").notNull(),
  idempotencyKey: text("idempotency_key"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  uniqueIndex("stock_transfers_shop_idempotency_unique").on(table.shopId, table.idempotencyKey),
  index("stock_transfers_shop_idx").on(table.shopId),
  index("stock_transfers_stock_purchase_idx").on(table.stockPurchaseId),
]);

export type StockTransfer = typeof stockTransfers.$inferSelect;

// Retained (unsold) stock rotten/waste losses (migration 0023).
// lossBearer "supplier": adjustment purchase line deducts supplier payable,
// no shop P&L loss. "shop": no payable change, amount reduces P&L net.
export const stockLosses = pgTable("stock_losses", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  stockPurchaseId: integer("stock_purchase_id").references(() => purchases.id).notNull(),
  partyId: integer("party_id").references(() => parties.id).notNull(),
  productId: integer("product_id").references(() => products.id).notNull(),
  quantity: numeric("quantity", { precision: 12, scale: 3 }).notNull(),
  unit: text("unit"),
  rate: numeric("rate", { precision: 10, scale: 2 }).notNull(),
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  lossBearer: text("loss_bearer", { enum: ["supplier", "shop"] }).notNull(),
  reason: text("reason").default("rotten").notNull(),
  lossDate: timestamp("loss_date").notNull(),
  status: text("status", { enum: ["active", "reversed"] }).default("active").notNull(),
  movementId: integer("movement_id").references(() => stockMovements.id),
  adjustmentPurchaseId: integer("adjustment_purchase_id").references(() => purchases.id),
  notes: text("notes"),
  idempotencyKey: text("idempotency_key"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (table) => [
  uniqueIndex("stock_losses_shop_idempotency_unique").on(table.shopId, table.idempotencyKey),
  index("stock_losses_shop_idx").on(table.shopId),
  index("stock_losses_stock_purchase_idx").on(table.stockPurchaseId),
  index("stock_losses_shop_date_idx").on(table.shopId, table.lossDate),
]);
export type StockLoss = typeof stockLosses.$inferSelect;
export type Purchase = typeof purchases.$inferSelect;
export type InsertPurchase = z.infer<typeof insertPurchaseSchema>;

export type Sale = typeof sales.$inferSelect;
export type InsertSale = z.infer<typeof insertSaleSchema>;

export type Collection = typeof collections.$inferSelect;
export type InsertCollection = z.infer<typeof insertCollectionSchema>;

export type SupplierPayment = typeof supplierPayments.$inferSelect;
export type SupplierPaymentAllocation = typeof supplierPaymentAllocations.$inferSelect;
export type InsertSupplierPayment = z.infer<typeof insertSupplierPaymentSchema>;

export type BillCounter = typeof billCounters.$inferSelect;
export type InsertBillCounter = z.infer<typeof insertBillCounterSchema>;

export type BankStatementTransaction = typeof bankStatementTransactions.$inferSelect;
export type InsertBankStatementTransaction = z.infer<typeof insertBankStatementTransactionSchema>;

export type CustomerOpeningBalance = typeof customerOpeningBalances.$inferSelect;
export type InsertCustomerOpeningBalance = z.infer<typeof insertCustomerOpeningBalanceSchema>;

export type ShopPrintHeader = typeof shopPrintHeaders.$inferSelect;
export type InsertShopPrintHeader = z.infer<typeof insertShopPrintHeaderSchema>;

export type WhatsappTemplate = typeof whatsappTemplates.$inferSelect;
export type InsertWhatsappTemplate = z.infer<typeof insertWhatsappTemplateSchema>;

export type WhatsappSettings = typeof whatsappSettings.$inferSelect;
export type InsertWhatsappSettings = z.infer<typeof insertWhatsappSettingsSchema>;
export type WhatsappWebSession = typeof whatsappWebSessions.$inferSelect;
export type WhatsappMessageLog = typeof whatsappMessageLog.$inferSelect;

export type Tenant = typeof tenants.$inferSelect;
export type Plan = typeof plans.$inferSelect;
export type Subscription = typeof subscriptions.$inferSelect;
export type UsageCounter = typeof usageCounters.$inferSelect;
export type BillingInvoice = typeof billingInvoices.$inferSelect;
export type BillingPayment = typeof billingPayments.$inferSelect;
export type AuditLogEntry = typeof auditLog.$inferSelect;
export type TenantInvite = typeof tenantInvites.$inferSelect;
export type PlatformAnnouncement = typeof platformAnnouncements.$inferSelect;
export type PlatformSetting = typeof platformSettings.$inferSelect;
export type TenantFeatureFlags = typeof tenantFeatureFlags.$inferSelect;

export type ExpenseCategory = typeof expenseCategories.$inferSelect;
export type Expense = typeof expenses.$inferSelect;
export type PaymentSettings = typeof paymentSettings.$inferSelect;
export type PaymentLink = typeof paymentLinks.$inferSelect;
export type PaymentLinkPayment = typeof paymentLinkPayments.$inferSelect;
export type RecurringExpense = typeof recurringExpenses.$inferSelect;
export type StockSetting = typeof stockSettings.$inferSelect;
export type StockMovement = typeof stockMovements.$inferSelect;

// AI Collection Call (migration 0016): shop-approved batches only, no
// auto-calling. Simulation until a telephony provider is env-configured.
export const collectionCallSettings = pgTable("collection_call_settings", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull().unique(),
  enabled: boolean("enabled").default(true).notNull(),
  defaultTone: text("default_tone", { enum: ["soft", "firm", "scolding"] }).default("firm").notNull(),
  defaultVoice: text("default_voice", { enum: ["male", "female"] }).default("male").notNull(),
  callerId: text("caller_id"),
  startHourIst: integer("start_hour_ist").default(9).notNull(),
  endHourIst: integer("end_hour_ist").default(19).notNull(),
  maxAttemptsPerDay: integer("max_attempts_per_day").default(2).notNull(),
  sendWhatsappAfterCall: boolean("send_whatsapp_after_call").default(true).notNull(),
  ownerTestMobile: text("owner_test_mobile"),
  retentionDays: integer("retention_days").default(365).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});
export const collectionCallBatches = pgTable("collection_call_batches", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  status: text("status", { enum: ["draft", "approved", "calling", "completed", "cancelled"] }).default("draft").notNull(),
  tone: text("tone", { enum: ["soft", "firm", "scolding"] }).default("firm").notNull(),
  voice: text("voice", { enum: ["male", "female"] }).default("male").notNull(),
  payByDate: text("pay_by_date"),
  provider: text("provider").default("simulation").notNull(),
  simulation: boolean("simulation").default(true).notNull(),
  customerCount: integer("customer_count").default(0).notNull(),
  totalBalancePaise: integer("total_balance_paise").default(0).notNull(),
  createdBy: integer("created_by"),
  approvedBy: integer("approved_by"),
  approvedAt: timestamp("approved_at"),
  cancelledBy: integer("cancelled_by"),
  cancelledAt: timestamp("cancelled_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => [index("collection_call_batches_shop_idx").on(t.shopId, t.createdAt)]);
export const collectionCalls = pgTable("collection_calls", {
  id: serial("id").primaryKey(),
  batchId: integer("batch_id").references(() => collectionCallBatches.id),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  customerId: integer("customer_id").references(() => customers.id),
  customerName: text("customer_name").notNull(),
  mobile: text("mobile"),
  balancePaise: integer("balance_paise").default(0).notNull(),
  oldestDays: integer("oldest_days").default(0).notNull(),
  tone: text("tone", { enum: ["soft", "firm", "scolding"] }).default("firm").notNull(),
  voice: text("voice", { enum: ["male", "female"] }).default("male").notNull(),
  script: text("script").notNull(),
  provider: text("provider").default("simulation").notNull(),
  simulation: boolean("simulation").default(true).notNull(),
  providerCallId: text("provider_call_id"),
  status: text("status", { enum: ["queued", "calling", "simulated", "completed", "no_answer", "failed", "blocked", "cancelled"] }).default("queued").notNull(),
  dtmf: text("dtmf"),
  outcome: text("outcome"),
  promisedDate: text("promised_date"),
  promisedAmountPaise: integer("promised_amount_paise"),
  utr: text("utr"), escalated: boolean("escalated").default(false).notNull(),
  transcript: jsonb("transcript").$type<{ role: string; text: string }[]>(),
  recordingRef: text("recording_ref"),
  attempts: integer("attempts").default(0).notNull(),
  whatsappStatus: text("whatsapp_status"),
  notes: text("notes"),
  isTestCall: boolean("is_test_call").default(false).notNull(),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => [
  index("collection_calls_shop_customer_idx").on(t.shopId, t.customerId, t.createdAt),
  index("collection_calls_batch_idx").on(t.batchId),
]);
export const collectionCallOptouts = pgTable("collection_call_optouts", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  customerId: integer("customer_id").references(() => customers.id),
  mobile: text("mobile").notNull(),
  reason: text("reason").default("opted_out").notNull(),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [unique("collection_call_optouts_shop_mobile_unique").on(t.shopId, t.mobile)]);
export type CollectionCallSetting = typeof collectionCallSettings.$inferSelect;
export type CollectionCallBatch = typeof collectionCallBatches.$inferSelect;
export type CollectionCall = typeof collectionCalls.$inferSelect;
