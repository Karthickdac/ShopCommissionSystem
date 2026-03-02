import { pgTable, text, serial, integer, boolean, timestamp, numeric, unique, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const shops = pgTable("shops", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  tamilName: text("tamil_name").notNull(),
  city: text("city"),
  proprietorName: text("proprietor_name"),
  address: text("address").notNull(),
  phone: text("phone"),
  email: text("email"),
  gstNumber: text("gst_number"),
  businessType: text("business_type").default("fish_trading").notNull(),
  subscriptionType: text("subscription_type", { enum: ["basic", "premium", "enterprise"] }).default("basic").notNull(),
  subscriptionExpiresAt: timestamp("subscription_expires_at"),
  maxUsers: integer("max_users").default(5).notNull(),
  currentUserCount: integer("current_user_count").default(0).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  // WhatsApp Integration Settings
  whatsappProvider: text("whatsapp_provider", { enum: ["mtech", "gupshup", "none"] }).default("mtech"),
  whatsappApiKey: text("whatsapp_api_key"), // Encrypted
  whatsappInstanceId: text("whatsapp_instance_id"), // MTech Instance ID or Gupshup App ID
  whatsappAccessToken: text("whatsapp_access_token"), // Encrypted - MTech Access Token
  whatsappSource: text("whatsapp_source"), // Phone number for Gupshup
  whatsappWabaId: text("whatsapp_waba_id"), // WhatsApp Business Account ID
  whatsappBmId: text("whatsapp_bm_id"), // Business Manager ID
  whatsappEnabled: boolean("whatsapp_enabled").default(false),
  whatsappTestMode: boolean("whatsapp_test_mode").default(true),
  createdAt: timestamp("created_at").defaultNow(),
});

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  username: text("username").notNull(),
  password: text("password").notNull(),
  shopId: integer("shop_id").references(() => shops.id),
  role: text("role", { enum: ["superadmin", "super_admin", "admin", "manager", "accountant", "cashier", "salesman"] }).notNull().default("cashier"),
  permissions: text("permissions").array().default([]).notNull(), // JSON array of permissions
  canAccessMultipleShops: boolean("can_access_multiple_shops").default(false).notNull(),
  accessibleShopIds: integer("accessible_shop_ids").array().default([]).notNull(), // Array of shop IDs user can access
  isActive: boolean("is_active").default(true).notNull(),
  lastLoginAt: timestamp("last_login_at"),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  // Username unique per shop
  unique("users_username_shop_unique").on(table.username, table.shopId),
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
  cityId: integer("city_id").references(() => cities.id),
  tamilName: text("tamil_name").notNull(),
  englishName: text("english_name").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const parties = pgTable("parties", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  mobile: text("mobile"),
  address: text("address"),
  bankName: text("bank_name"),
  accountNumber: text("account_number"),
  ifscCode: text("ifsc_code"),
  createdAt: timestamp("created_at").defaultNow(),
});

// Shop-specific customer opening balances
export const customerOpeningBalances = pgTable("customer_opening_balances", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  customerId: integer("customer_id").references(() => customers.id).notNull(),
  openingBalance: numeric("opening_balance", { precision: 10, scale: 2 }).default("0").notNull(),
  currentBalance: numeric("current_balance", { precision: 10, scale: 2 }).default("0").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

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
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("purchases_shop_id_idx").on(table.shopId),
  index("purchases_party_id_idx").on(table.partyId),
  index("purchases_date_idx").on(table.purchaseDate),
  index("purchases_shop_date_idx").on(table.shopId, table.purchaseDate),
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
  price: numeric("price", { precision: 10, scale: 2 }).notNull(),
  total: numeric("total", { precision: 10, scale: 2 }).notNull(),
  saleDate: timestamp("sale_date").notNull(),
  isPrinted: boolean("is_printed").default(false),
  isIncludedInSupplierBill: boolean("is_included_in_supplier_bill").default(false),
  supplierBillDate: timestamp("supplier_bill_date"),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("sales_shop_id_idx").on(table.shopId),
  index("sales_sale_date_idx").on(table.saleDate),
  index("sales_customer_id_idx").on(table.customerId),
  index("sales_party_id_idx").on(table.partyId),
  index("sales_shop_date_idx").on(table.shopId, table.saleDate),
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
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("collections_shop_id_idx").on(table.shopId),
  index("collections_customer_id_idx").on(table.customerId),
  index("collections_date_idx").on(table.collectionDate),
  index("collections_shop_date_idx").on(table.shopId, table.collectionDate),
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
  createdAt: timestamp("created_at").defaultNow(),
});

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
});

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
});

// WhatsApp settings management
export const whatsappSettings = pgTable("whatsapp_settings", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  provider: text("provider", { enum: ["mtech", "gupshup"] }).notNull().default("mtech"),
  // MTech Configuration
  mtechInstanceId: text("mtech_instance_id"),
  mtechAccessToken: text("mtech_access_token"), // Encrypted
  mtechApiUrl: text("mtech_api_url").default("https://wa.mtechlivedemo.com/api/send"),
  // Gupshup Configuration  
  gupshupApiKey: text("gupshup_api_key"), // Encrypted
  gupshupAppName: text("gupshup_app_name"),
  gupshupSource: text("gupshup_source"), // Phone number
  gupshupWabaId: text("gupshup_waba_id"),
  gupshupBmId: text("gupshup_bm_id"),
  // Common Settings
  isEnabled: boolean("is_enabled").default(false),
  isTestMode: boolean("is_test_mode").default(true),
  defaultLanguage: text("default_language", { enum: ["tamil", "english"] }).default("tamil"),
  // Template Settings
  billNotificationEnabled: boolean("bill_notification_enabled").default(true),
  collectionConfirmationEnabled: boolean("collection_confirmation_enabled").default(true),
  // Connection Status
  lastConnectionTest: timestamp("last_connection_test"),
  connectionStatus: text("connection_status", { enum: ["connected", "failed", "untested"] }).default("untested"),
  lastError: text("last_error"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Shop-specific WhatsApp templates
export const whatsappTemplates = pgTable("whatsapp_templates", {
  id: serial("id").primaryKey(),
  shopId: integer("shop_id").references(() => shops.id).notNull(),
  templateId: text("template_id").notNull(), // e.g., 'bill_confirmation', 'payment_reminder'
  englishTemplate: text("english_template").notNull(),
  tamilTemplate: text("tamil_template").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Insert schemas
export const insertShopSchema = createInsertSchema(shops).omit({
  id: true,
  createdAt: true,
});

export const insertWhatsappSettingsSchema = createInsertSchema(whatsappSettings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  lastConnectionTest: true,
  connectionStatus: true,
  lastError: true,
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
});

export const insertCustomerSchema = createInsertSchema(customers).omit({
  id: true,
  createdAt: true,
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

export type Customer = typeof customers.$inferSelect;
export type InsertCustomer = z.infer<typeof insertCustomerSchema>;

export type Product = typeof products.$inferSelect;
export type InsertProduct = z.infer<typeof insertProductSchema>;

export type PurchaseVoucher = typeof purchaseVouchers.$inferSelect;
export type InsertPurchaseVoucher = z.infer<typeof insertPurchaseVoucherSchema>;

export type Purchase = typeof purchases.$inferSelect;
export type InsertPurchase = z.infer<typeof insertPurchaseSchema>;

export type Sale = typeof sales.$inferSelect;
export type InsertSale = z.infer<typeof insertSaleSchema>;

export type Collection = typeof collections.$inferSelect;
export type InsertCollection = z.infer<typeof insertCollectionSchema>;

export type SupplierPayment = typeof supplierPayments.$inferSelect;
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
