import session from "express-session";
import createMemoryStore from "memorystore";
import connectPg from "connect-pg-simple";
import { db, pool } from "./db";
import { eq, sql, and, gte, lt } from "drizzle-orm";
import { 
  shops, users, places, parties, customers, products, purchases, sales, collections, purchaseVouchers, supplierPayments, billCounters, bankStatementTransactions, cities
} from "@shared/schema";
import {
  Shop, InsertShop, User, InsertUser, Place, InsertPlace, Party, InsertParty,
  Customer, InsertCustomer, Product, InsertProduct,
  Purchase, InsertPurchase, Sale, InsertSale,
  Collection, InsertCollection, PurchaseVoucher, InsertPurchaseVoucher,
  SupplierPayment, InsertSupplierPayment, BillCounter, InsertBillCounter,
  BankStatementTransaction, InsertBankStatementTransaction
} from "@shared/schema";

const MemoryStore = createMemoryStore(session);
const PostgresSessionStore = connectPg(session);

export interface IStorage {
  // Shop methods
  getAllShops(): Promise<Shop[]>;
  getShopsForUser(userId: number): Promise<Shop[]>;
  getShop(id: number): Promise<Shop | undefined>;
  createShop(shop: InsertShop): Promise<Shop>;
  updateShop(id: number, shop: Partial<InsertShop>): Promise<Shop | undefined>;
  getUserShop(userId: number): Promise<Shop | undefined>;
  updateShopUserCount(shopId: number): Promise<void>;
  
  // Purchase Voucher methods
  getAllPurchaseVouchers(shopId: number): Promise<PurchaseVoucher[]>;
  getPurchaseVoucher(id: number): Promise<PurchaseVoucher | undefined>;
  createPurchaseVoucher(voucher: InsertPurchaseVoucher): Promise<PurchaseVoucher>;
  updatePurchaseVoucher(id: number, updates: Partial<InsertPurchaseVoucher>): Promise<PurchaseVoucher | undefined>;
  closePurchaseVoucher(id: number): Promise<PurchaseVoucher | undefined>;
  getPurchaseVouchersByParty(partyId: number): Promise<PurchaseVoucher[]>;
  getActivePurchaseVouchersByParty(partyId: number): Promise<PurchaseVoucher[]>;
  
  // User methods
  getUser(id: number): Promise<User | undefined>;
  getUserByUsername(username: string, shopId?: number): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  updateUser(id: number, user: Partial<InsertUser>): Promise<User | undefined>;
  deleteUser(id: number): Promise<boolean>;
  getUsersByShop(shopId: number): Promise<User[]>;
  getAllUsers(): Promise<User[]>;
  updateUserLastLogin(id: number): Promise<void>;
  grantShopAccess(userId: number, shopIds: number[]): Promise<User | undefined>;
  revokeShopAccess(userId: number, shopIds: number[]): Promise<User | undefined>;
  
  // City methods
  getAllCities(shopId?: number): Promise<any[]>;
  getCity(id: number): Promise<any | undefined>;
  createCity(shopId: number, name: string, tamilName: string): Promise<any>;
  updatePlace(id: number, cityId: number): Promise<Place | undefined>;

  // Place methods
  getAllPlaces(shopId?: number): Promise<Place[]>;
  getPlace(id: number): Promise<Place | undefined>;
  getPlacesByCity(cityId: number): Promise<Place[]>;
  createPlace(place: InsertPlace): Promise<Place>;
  deletePlace(id: number): Promise<boolean>;
  
  // Party methods
  getAllParties(shopId?: number): Promise<Party[]>;
  getParty(id: number): Promise<Party | undefined>;
  createParty(party: InsertParty): Promise<Party>;
  updateParty(id: number, party: Partial<InsertParty>): Promise<Party | undefined>;
  deleteParty(id: number): Promise<boolean>;
  
  // Customer methods
  getAllCustomers(shopId?: number): Promise<Customer[]>;
  getCustomer(id: number): Promise<Customer | undefined>;
  getCustomersByPlace(placeId: number): Promise<Customer[]>;
  createCustomer(customer: InsertCustomer): Promise<Customer>;
  updateCustomer(id: number, customer: Partial<InsertCustomer>): Promise<Customer | undefined>;
  deleteCustomer(id: number): Promise<boolean>;
  updateCustomerBalance(id: number, amount: number): Promise<Customer | undefined>;
  
  // Product methods
  getAllProducts(shopId?: number): Promise<Product[]>;
  getProduct(id: number): Promise<Product | undefined>;
  createProduct(product: InsertProduct): Promise<Product>;
  updateProduct(id: number, product: Partial<InsertProduct>): Promise<Product | undefined>;
  deleteProduct(id: number): Promise<boolean>;
  
  // Purchase methods
  getAllPurchases(shopId?: number): Promise<Purchase[]>;
  getPurchasesByShop(shopId: number): Promise<Purchase[]>;
  getPurchase(id: number): Promise<Purchase | undefined>;
  createPurchase(purchase: InsertPurchase): Promise<Purchase>;
  getPurchasesByParty(partyId: number): Promise<Purchase[]>;
  getPurchasesByProduct(productId: number): Promise<Purchase[]>;
  getPurchasesByPartyAndDate(partyId: number, date: string): Promise<Purchase[]>;
  updatePurchase(id: number, purchase: Partial<InsertPurchase>): Promise<Purchase | undefined>;
  deletePurchasesByPartyAndDate(partyId: number, date: string): Promise<boolean>;
  
  // Sale methods
  getAllSales(shopId?: number): Promise<Sale[]>;
  getSale(id: number): Promise<Sale | undefined>;
  createSale(sale: InsertSale): Promise<Sale>;
  updateSale(id: number, sale: Partial<InsertSale>): Promise<Sale | undefined>;
  deleteSale(id: number): Promise<boolean>;
  getSalesByCustomer(customerId: number): Promise<Sale[]>;
  getSalesByDateRange(startDate: Date, endDate: Date, shopId?: number): Promise<Sale[]>;
  getSalesByPartyProduct(partyId: number, productId: number): Promise<Sale[]>;
  getUnbilledSalesByParty(partyId: number): Promise<Sale[]>;
  markSalesAsBilled(saleIds: number[], billDate: string): Promise<void>;
  generateBillNo(): Promise<string>;
  
  // Collection methods
  getAllCollections(shopId?: number): Promise<Collection[]>;
  getCollection(id: number): Promise<Collection | undefined>;
  createCollection(collection: InsertCollection): Promise<Collection>;
  updateCollection(id: number, updates: Partial<InsertCollection>): Promise<Collection | undefined>;
  deleteCollection(id: number): Promise<boolean>;
  getCollectionsByCustomer(customerId: number): Promise<Collection[]>;
  getCollectionsByDateRange(startDate: Date, endDate: Date, shopId?: number): Promise<Collection[]>;
  
  // Supplier Payment methods
  getAllSupplierPayments(shopId?: number): Promise<SupplierPayment[]>;
  getSupplierPayment(id: number): Promise<SupplierPayment | undefined>;
  createSupplierPayment(payment: InsertSupplierPayment): Promise<SupplierPayment>;
  getSupplierPaymentsByParty(partyId: number): Promise<SupplierPayment[]>;
  getSupplierPaymentsByDateRange(startDate: Date, endDate: Date, shopId?: number): Promise<SupplierPayment[]>;

  // Bill Counter methods
  getNextBillNumber(shopId: number, billType: string, prefix?: string): Promise<string>;
  initializeBillCounter(shopId: number, billType: string, prefix?: string): Promise<BillCounter>;
  
  // Shop management
  getShops(): Promise<Shop[]>;
  getShop(id: number): Promise<Shop | undefined>;
  createShop(shop: InsertShop): Promise<Shop>;
  updateShop(id: number, updates: Partial<InsertShop>): Promise<Shop>;
  
  sessionStore: session.SessionStore;
}

export class MemStorage implements IStorage {
  private users: Map<number, User>;
  private places: Map<number, Place>;
  private parties: Map<number, Party>;
  private customers: Map<number, Customer>;
  private products: Map<number, Product>;
  private purchases: Map<number, Purchase>;
  private sales: Map<number, Sale>;
  private collections: Map<number, Collection>;
  private supplierPayments: Map<number, SupplierPayment>;
  private billCounters: Map<string, number>; // key: shopId_billType, value: currentNumber
  private currentId: number;
  private billCounter: number;
  public sessionStore: session.SessionStore;

  constructor() {
    this.users = new Map();
    this.places = new Map();
    this.parties = new Map();
    this.customers = new Map();
    this.products = new Map();
    this.purchases = new Map();
    this.sales = new Map();
    this.collections = new Map();
    this.supplierPayments = new Map();
    this.billCounters = new Map();
    this.currentId = 1;
    this.billCounter = 1000;
    this.sessionStore = new MemoryStore({
      checkPeriod: 86400000,
    });
  }

  // User methods
  async getUser(id: number): Promise<User | undefined> {
    return this.users.get(id);
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    return Array.from(this.users.values()).find(
      (user) => user.username === username,
    );
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const id = this.currentId++;
    const user: User = { ...insertUser, id, createdAt: new Date() };
    this.users.set(id, user);
    return user;
  }

  // Place methods - Using PostgreSQL version below
  async getPlace(id: number): Promise<Place | undefined> {
    return this.places.get(id);
  }

  async createPlace(insertPlace: InsertPlace): Promise<Place> {
    const id = this.currentId++;
    const place: Place = { ...insertPlace, id, createdAt: new Date() };
    this.places.set(id, place);
    return place;
  }

  async updatePlace(id: number, updates: Partial<InsertPlace>): Promise<Place | undefined> {
    const place = this.places.get(id);
    if (!place) return undefined;
    const updated = { ...place, ...updates };
    this.places.set(id, updated);
    return updated;
  }

  async deletePlace(id: number): Promise<boolean> {
    return this.places.delete(id);
  }

  // Party methods - Using PostgreSQL version below
  async getParty(id: number): Promise<Party | undefined> {
    return this.parties.get(id);
  }

  async createParty(insertParty: InsertParty): Promise<Party> {
    const id = this.currentId++;
    const party: Party = { ...insertParty, id, createdAt: new Date() };
    this.parties.set(id, party);
    return party;
  }

  async updateParty(id: number, updates: Partial<InsertParty>): Promise<Party | undefined> {
    const party = this.parties.get(id);
    if (!party) return undefined;
    const updated = { ...party, ...updates };
    this.parties.set(id, updated);
    return updated;
  }

  async deleteParty(id: number): Promise<boolean> {
    return this.parties.delete(id);
  }

  // Customer methods - Using PostgreSQL version below
  async getCustomer(id: number): Promise<Customer | undefined> {
    return this.customers.get(id);
  }

  async getCustomersByPlace(placeId: number): Promise<Customer[]> {
    return Array.from(this.customers.values()).filter(
      customer => customer.placeId === placeId
    );
  }

  async createCustomer(insertCustomer: InsertCustomer): Promise<Customer> {
    const id = this.currentId++;
    const customer: Customer = { 
      ...insertCustomer, 
      id, 
      currentBalance: insertCustomer.openingBalance || "0",
      createdAt: new Date() 
    };
    this.customers.set(id, customer);
    return customer;
  }

  async updateCustomer(id: number, updates: Partial<InsertCustomer>): Promise<Customer | undefined> {
    const customer = this.customers.get(id);
    if (!customer) return undefined;
    const updated = { ...customer, ...updates };
    this.customers.set(id, updated);
    return updated;
  }

  async deleteCustomer(id: number): Promise<boolean> {
    return this.customers.delete(id);
  }

  async updateCustomerBalance(id: number, amount: number): Promise<Customer | undefined> {
    const customer = this.customers.get(id);
    if (!customer) return undefined;
    const currentBalance = parseFloat(customer.currentBalance || "0");
    const newBalance = currentBalance + amount;
    customer.currentBalance = newBalance.toString();
    this.customers.set(id, customer);
    return customer;
  }

  // Product methods - Using PostgreSQL version below
  async getProduct(id: number): Promise<Product | undefined> {
    return this.products.get(id);
  }

  async createProduct(insertProduct: InsertProduct): Promise<Product> {
    const id = this.currentId++;
    const product: Product = { ...insertProduct, id, createdAt: new Date() };
    this.products.set(id, product);
    return product;
  }

  async updateProduct(id: number, updates: Partial<InsertProduct>): Promise<Product | undefined> {
    const product = this.products.get(id);
    if (!product) return undefined;
    const updated = { ...product, ...updates };
    this.products.set(id, updated);
    return updated;
  }

  async deleteProduct(id: number): Promise<boolean> {
    return this.products.delete(id);
  }

  // Purchase methods
  async getAllPurchases(shopId?: number): Promise<Purchase[]> {
    const all = Array.from(this.purchases.values());
    return shopId ? all.filter(p => p.shopId === shopId) : all;
  }

  async getPurchasesByShop(shopId: number): Promise<Purchase[]> {
    return Array.from(this.purchases.values()).filter(p => p.shopId === shopId);
  }

  async getPurchase(id: number): Promise<Purchase | undefined> {
    return this.purchases.get(id);
  }

  async createPurchase(insertPurchase: InsertPurchase): Promise<Purchase> {
    const id = this.currentId++;
    const purchase: Purchase = { ...insertPurchase, id, createdAt: new Date() };
    this.purchases.set(id, purchase);
    return purchase;
  }

  async getPurchasesByParty(partyId: number): Promise<Purchase[]> {
    return Array.from(this.purchases.values()).filter(
      purchase => purchase.partyId === partyId
    );
  }

  async getPurchasesByProduct(productId: number): Promise<Purchase[]> {
    return Array.from(this.purchases.values()).filter(
      purchase => purchase.productId === productId
    );
  }

  async getPurchasesByPartyAndDate(partyId: number, date: string): Promise<Purchase[]> {
    const targetDate = new Date(date);
    const startOfDay = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
    const endOfDay = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate() + 1);
    
    return Array.from(this.purchases.values()).filter(purchase => {
      const purchaseDate = new Date(purchase.purchaseDate);
      return purchase.partyId === partyId && 
             purchaseDate >= startOfDay && 
             purchaseDate < endOfDay;
    });
  }

  async updatePurchase(id: number, updates: Partial<InsertPurchase>): Promise<Purchase | undefined> {
    const purchase = this.purchases.get(id);
    if (!purchase) return undefined;
    const updated = { ...purchase, ...updates };
    this.purchases.set(id, updated);
    return updated;
  }

  async deletePurchasesByPartyAndDate(partyId: number, date: string): Promise<boolean> {
    const targetDate = new Date(date);
    const startOfDay = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
    const endOfDay = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate() + 1);
    
    const toDelete = Array.from(this.purchases.entries()).filter(([id, purchase]) => {
      const purchaseDate = new Date(purchase.purchaseDate);
      return purchase.partyId === partyId && 
             purchaseDate >= startOfDay && 
             purchaseDate < endOfDay;
    });
    
    toDelete.forEach(([id]) => this.purchases.delete(id));
    return toDelete.length > 0;
  }

  // Sale methods
  async getAllSales(): Promise<Sale[]> {
    return Array.from(this.sales.values());
  }

  async getSale(id: number): Promise<Sale | undefined> {
    return this.sales.get(id);
  }

  async createSale(insertSale: InsertSale): Promise<Sale> {
    const id = this.currentId++;
    const billNo = await this.generateBillNo();
    const sale: Sale = { 
      ...insertSale, 
      id, 
      billNo,
      isPrinted: false,
      createdAt: new Date() 
    };
    this.sales.set(id, sale);
    
    // Update customer balance
    const total = parseFloat(sale.total);
    await this.updateCustomerBalance(sale.customerId, total);
    
    return sale;
  }

  async updateSale(id: number, updates: Partial<InsertSale>): Promise<Sale | undefined> {
    const existingSale = this.sales.get(id);
    if (!existingSale) return undefined;

    const originalTotal = parseFloat(existingSale.total);
    const updatedSale = { ...existingSale, ...updates };
    this.sales.set(id, updatedSale);

    // If total amount changed, update customer balance
    if (updates.total && originalTotal !== parseFloat(updates.total)) {
      const newTotal = parseFloat(updates.total);
      const difference = newTotal - originalTotal;
      await this.updateCustomerBalance(existingSale.customerId, difference);
    }

    return updatedSale;
  }

  async deleteSale(id: number): Promise<boolean> {
    const sale = this.sales.get(id);
    if (!sale) return false;

    this.sales.delete(id);
    
    // Reverse customer balance update
    const amount = -parseFloat(sale.total);
    await this.updateCustomerBalance(sale.customerId, amount);

    return true;
  }

  async getSalesByCustomer(customerId: number): Promise<Sale[]> {
    return Array.from(this.sales.values()).filter(
      sale => sale.customerId === customerId
    );
  }

  async getSalesByDateRange(startDate: Date, endDate: Date): Promise<Sale[]> {
    return Array.from(this.sales.values()).filter(
      sale => sale.saleDate >= startDate && sale.saleDate <= endDate
    );
  }

  async generateBillNo(): Promise<string> {
    return (this.billCounter++).toString();
  }

  // Collection methods
  async getAllCollections(): Promise<Collection[]> {
    return Array.from(this.collections.values());
  }

  async getCollection(id: number): Promise<Collection | undefined> {
    return this.collections.get(id);
  }

  async createCollection(insertCollection: InsertCollection): Promise<Collection> {
    const id = this.currentId++;
    const collection: Collection = { ...insertCollection, id, createdAt: new Date() };
    this.collections.set(id, collection);
    
    // Update customer balance
    const amount = -parseFloat(collection.amount);
    await this.updateCustomerBalance(collection.customerId, amount);
    
    return collection;
  }

  async updateCollection(id: number, updates: Partial<InsertCollection>): Promise<Collection | undefined> {
    const existingCollection = this.collections.get(id);
    if (!existingCollection) return undefined;
    
    // If amount or customer is changing, we need to adjust balances
    const oldAmount = parseFloat(existingCollection.amount);
    const newAmount = updates.amount ? parseFloat(updates.amount) : oldAmount;
    const oldCustomerId = existingCollection.customerId;
    const newCustomerId = updates.customerId || oldCustomerId;
    
    // Create updated collection
    const updatedCollection: Collection = {
      ...existingCollection,
      ...updates,
      amount: updates.amount || existingCollection.amount,
      collectionDate: updates.collectionDate || existingCollection.collectionDate,
      notes: updates.notes !== undefined ? updates.notes : existingCollection.notes
    };
    
    // Update in memory
    this.collections.set(id, updatedCollection);
    
    // Adjust customer balances if needed
    if (oldCustomerId !== newCustomerId) {
      // Reverse the old collection (add back the old amount)
      await this.updateCustomerBalance(oldCustomerId, oldAmount);
      // Apply the new collection (subtract the new amount)
      await this.updateCustomerBalance(newCustomerId, -newAmount);
    } else if (oldAmount !== newAmount) {
      // Same customer, different amount
      const difference = newAmount - oldAmount;
      await this.updateCustomerBalance(oldCustomerId, -difference);
    }
    
    return updatedCollection;
  }

  async deleteCollection(id: number): Promise<boolean> {
    const collection = this.collections.get(id);
    if (!collection) return false;
    
    // Reverse the balance update
    const amount = parseFloat(collection.amount);
    await this.updateCustomerBalance(collection.customerId, amount);
    
    return this.collections.delete(id);
  }

  async getCollectionsByCustomer(customerId: number): Promise<Collection[]> {
    return Array.from(this.collections.values()).filter(
      collection => collection.customerId === customerId
    );
  }

  async getCollectionsByDateRange(startDate: Date, endDate: Date): Promise<Collection[]> {
    return Array.from(this.collections.values()).filter(
      collection => collection.collectionDate >= startDate && collection.collectionDate <= endDate
    );
  }

  // Supplier Payment methods
  async getAllSupplierPayments(): Promise<SupplierPayment[]> {
    return Array.from(this.supplierPayments.values());
  }

  async getSupplierPayment(id: number): Promise<SupplierPayment | undefined> {
    return this.supplierPayments.get(id);
  }

  async createSupplierPayment(insertPayment: InsertSupplierPayment): Promise<SupplierPayment> {
    const id = this.currentId++;
    const payment: SupplierPayment = { ...insertPayment, id, createdAt: new Date() };
    this.supplierPayments.set(id, payment);
    return payment;
  }

  async getSupplierPaymentsByParty(partyId: number): Promise<SupplierPayment[]> {
    return Array.from(this.supplierPayments.values()).filter(
      payment => payment.partyId === partyId
    );
  }

  async getSupplierPaymentsByDateRange(startDate: Date, endDate: Date): Promise<SupplierPayment[]> {
    return Array.from(this.supplierPayments.values()).filter(
      payment => payment.paymentDate >= startDate && payment.paymentDate <= endDate
    );
  }

  // Bill Counter methods
  async getNextBillNumber(shopId: number, billType: string, prefix: string = ""): Promise<string> {
    const key = `${shopId}_${billType}`;
    let currentNumber = this.billCounters.get(key) || 0;
    currentNumber++;
    this.billCounters.set(key, currentNumber);
    
    // Format bill number with prefix and zero-padding
    const paddedNumber = currentNumber.toString().padStart(4, '0');
    return prefix ? `${prefix}${paddedNumber}` : `${billType.toUpperCase()}-${paddedNumber}`;
  }

  async initializeBillCounter(shopId: number, billType: string, prefix: string = ""): Promise<BillCounter> {
    // For memory storage, we don't need to persist this
    const key = `${shopId}_${billType}`;
    if (!this.billCounters.has(key)) {
      this.billCounters.set(key, 0);
    }
    
    return {
      id: this.currentId++,
      shopId,
      billType,
      prefix: prefix || "",
      currentNumber: this.billCounters.get(key) || 0,
      nextNumber: (this.billCounters.get(key) || 0) + 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  }
}

// Database Storage Implementation
export class DatabaseStorage implements IStorage {
  public sessionStore: session.SessionStore;

  constructor() {
    this.sessionStore = new MemoryStore({
      checkPeriod: 86400000, // prune expired entries every 24h
      max: 1000, // Maximum number of sessions to store
    });
  }

  // Shop methods
  async getAllShops(): Promise<Shop[]> {
    return await db.select().from(shops).orderBy(shops.name);
  }

  async getShopsForUser(userId: number): Promise<Shop[]> {
    const user = await this.getUser(userId);
    if (!user) return [];

    // Super admin gets all shops
    if (user.role === 'super_admin') {
      return await this.getAllShops();
    }

    // Get user's accessible shops
    const shopIds = [user.shopId, ...user.accessibleShopIds].filter(Boolean);
    if (shopIds.length === 0) return [];

    return await db.select().from(shops)
      .where(sql`${shops.id} = ANY(${shopIds}::integer[])`)
      .orderBy(shops.name);
  }

  async getShop(id: number): Promise<Shop | undefined> {
    const [shop] = await db.select().from(shops).where(eq(shops.id, id));
    return shop || undefined;
  }

  async createShop(insertShop: InsertShop): Promise<Shop> {
    const [shop] = await db
      .insert(shops)
      .values(insertShop)
      .returning();
    return shop;
  }

  async updateShop(id: number, updates: Partial<InsertShop>): Promise<Shop | undefined> {
    const [shop] = await db
      .update(shops)
      .set(updates)
      .where(eq(shops.id, id))
      .returning();
    return shop || undefined;
  }

  async getUserShop(userId: number): Promise<Shop | undefined> {
    const [result] = await db
      .select({
        id: shops.id,
        name: shops.name,
        tamilName: shops.tamilName,
        proprietorName: shops.proprietorName,
        address: shops.address,
        phone: shops.phone,
        email: shops.email,
        gstNumber: shops.gstNumber,
        businessType: shops.businessType,
        subscriptionType: shops.subscriptionType,
        subscriptionExpiresAt: shops.subscriptionExpiresAt,
        maxUsers: shops.maxUsers,
        currentUserCount: shops.currentUserCount,
        isActive: shops.isActive,
        createdAt: shops.createdAt,
      })
      .from(users)
      .innerJoin(shops, eq(users.shopId, shops.id))
      .where(eq(users.id, userId));
    return result || undefined;
  }

  async updateShopUserCount(shopId: number): Promise<void> {
    const userCount = await db.select({ count: sql<number>`count(*)` }).from(users)
      .where(and(eq(users.shopId, shopId), eq(users.isActive, true)));
    
    await db.update(shops)
      .set({ currentUserCount: userCount[0].count })
      .where(eq(shops.id, shopId));
  }

  // User methods
  async getUser(id: number): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user || undefined;
  }

  async getUsersByShop(shopId: number): Promise<User[]> {
    return await db.select().from(users).where(eq(users.shopId, shopId));
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.username, username));
    return user || undefined;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const [user] = await db
      .insert(users)
      .values({
        ...insertUser,
        role: insertUser.role || "cashier",
        permissions: insertUser.permissions || [],
        canAccessMultipleShops: insertUser.canAccessMultipleShops || false,
        accessibleShopIds: insertUser.accessibleShopIds || []
      })
      .returning();
    
    // Update shop user count
    if (user.shopId) {
      await this.updateShopUserCount(user.shopId);
    }
    
    return user;
  }

  async deleteUser(id: number): Promise<boolean> {
    try {
      const user = await this.getUser(id);
      if (!user) return false;

      await db.delete(users).where(eq(users.id, id));
      
      // Update shop user count
      if (user.shopId) {
        await this.updateShopUserCount(user.shopId);
      }
      
      return true;
    } catch (error) {
      console.error("Error deleting user:", error);
      return false;
    }
  }

  async updateUser(id: number, updates: Partial<InsertUser>): Promise<User | undefined> {
    const [user] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, id))
      .returning();
    return user || undefined;
  }

  async getAllUsers(): Promise<User[]> {
    return await db.select().from(users).orderBy(users.username);
  }

  async updateUserLastLogin(id: number): Promise<void> {
    await db.update(users)
      .set({ lastLoginAt: new Date() })
      .where(eq(users.id, id));
  }

  async grantShopAccess(userId: number, shopIds: number[]): Promise<User | undefined> {
    const user = await this.getUser(userId);
    if (!user) return undefined;

    const updatedShopIds = [...new Set([...user.accessibleShopIds, ...shopIds])];
    
    const [updatedUser] = await db
      .update(users)
      .set({ 
        accessibleShopIds: updatedShopIds,
        canAccessMultipleShops: true
      })
      .where(eq(users.id, userId))
      .returning();
    
    return updatedUser || undefined;
  }

  async revokeShopAccess(userId: number, shopIds: number[]): Promise<User | undefined> {
    const user = await this.getUser(userId);
    if (!user) return undefined;

    const updatedShopIds = user.accessibleShopIds.filter(id => !shopIds.includes(id));
    
    const [updatedUser] = await db
      .update(users)
      .set({ 
        accessibleShopIds: updatedShopIds,
        canAccessMultipleShops: updatedShopIds.length > 0
      })
      .where(eq(users.id, userId))
      .returning();
    
    return updatedUser || undefined;
  }

  // Place methods
  async getAllPlaces(shopId?: number): Promise<Place[]> {
    // Places are filtered by cityId, not shopId. Get all places by default.
    return await db.select().from(places);
  }

  async getPlace(id: number): Promise<Place | undefined> {
    const [place] = await db.select().from(places).where(eq(places.id, id));
    return place || undefined;
  }

  async createPlace(insertPlace: InsertPlace): Promise<Place> {
    const [place] = await db
      .insert(places)
      .values(insertPlace)
      .returning();
    return place;
  }

  async updatePlace(id: number, updates: Partial<InsertPlace>): Promise<Place | undefined> {
    const [updated] = await db
      .update(places)
      .set(updates)
      .where(eq(places.id, id))
      .returning();
    return updated || undefined;
  }

  async deletePlace(id: number): Promise<boolean> {
    const result = await db.delete(places).where(eq(places.id, id));
    return result.rowCount ? result.rowCount > 0 : false;
  }

  async getPlacesByCity(cityId: number): Promise<Place[]> {
    return await db.select().from(places).where(eq(places.cityId, cityId));
  }

  // Party methods
  async getAllParties(shopId?: number): Promise<Party[]> {
    // Return all parties (not filtered by shop)
    return await db.select().from(parties);
  }

  async getParty(id: number): Promise<Party | undefined> {
    const [party] = await db.select().from(parties).where(eq(parties.id, id));
    return party || undefined;
  }

  async createParty(insertParty: InsertParty): Promise<Party> {
    const [party] = await db
      .insert(parties)
      .values({
        ...insertParty,
        address: insertParty.address || null,
        mobile: insertParty.mobile || null
      })
      .returning();
    return party;
  }

  async updateParty(id: number, updates: Partial<InsertParty>): Promise<Party | undefined> {
    const [updated] = await db
      .update(parties)
      .set(updates)
      .where(eq(parties.id, id))
      .returning();
    return updated || undefined;
  }

  async deleteParty(id: number): Promise<boolean> {
    const result = await db.delete(parties).where(eq(parties.id, id));
    return result.rowCount ? result.rowCount > 0 : false;
  }

  // Customer methods
  async getAllCustomers(shopId?: number): Promise<Customer[]> {
    // Customers are filtered by shopId
    if (shopId) {
      return await db.select().from(customers).where(eq(customers.shopId, shopId));
    }
    return await db.select().from(customers);
  }

  async getCustomer(id: number): Promise<Customer | undefined> {
    const [customer] = await db.select().from(customers).where(eq(customers.id, id));
    return customer || undefined;
  }

  async getCustomersByPlace(placeId: number): Promise<Customer[]> {
    return await db.select().from(customers).where(eq(customers.placeId, placeId));
  }

  async createCustomer(insertCustomer: InsertCustomer): Promise<Customer> {
    console.log("PostgresStorage - createCustomer - insertCustomer:", insertCustomer);
    console.log("PostgresStorage - Photo fields:", {
      profilePhoto: insertCustomer.profilePhoto ? "Present" : "Missing",
      aadhaarFrontPhoto: insertCustomer.aadhaarFrontPhoto ? "Present" : "Missing", 
      aadhaarBackPhoto: insertCustomer.aadhaarBackPhoto ? "Present" : "Missing"
    });
    
    const [customer] = await db
      .insert(customers)
      .values({
        ...insertCustomer,
        address: insertCustomer.address || null,
        mobile: insertCustomer.mobile || null,
        placeId: insertCustomer.placeId || null,
        aadhaar: insertCustomer.aadhaar || null,
        referredBy: insertCustomer.referredBy || null,
        openingBalance: insertCustomer.openingBalance || null,
        currentBalance: insertCustomer.currentBalance || null,
        creditLimit: insertCustomer.creditLimit || null,
        profilePhoto: insertCustomer.profilePhoto || null,
        aadhaarFrontPhoto: insertCustomer.aadhaarFrontPhoto || null,
        aadhaarBackPhoto: insertCustomer.aadhaarBackPhoto || null,
        dateOfBirth: insertCustomer.dateOfBirth || null,
        fatherName: insertCustomer.fatherName || null,
        gender: insertCustomer.gender || null
      })
      .returning();
    
    console.log("PostgresStorage - created customer:", customer);
    return customer;
  }

  async updateCustomer(id: number, updates: Partial<InsertCustomer>): Promise<Customer | undefined> {
    console.log("PostgresStorage - updateCustomer - id:", id, "updates:", updates);
    console.log("PostgresStorage - Update photo fields:", {
      profilePhoto: updates.profilePhoto ? "Present" : "Missing",
      aadhaarFrontPhoto: updates.aadhaarFrontPhoto ? "Present" : "Missing", 
      aadhaarBackPhoto: updates.aadhaarBackPhoto ? "Present" : "Missing"
    });
    
    const [updated] = await db
      .update(customers)
      .set(updates)
      .where(eq(customers.id, id))
      .returning();
    
    console.log("PostgresStorage - updated customer:", updated);
    return updated || undefined;
  }

  async deleteCustomer(id: number): Promise<boolean> {
    const result = await db.delete(customers).where(eq(customers.id, id));
    return result.rowCount ? result.rowCount > 0 : false;
  }

  async updateCustomerBalance(id: number, amount: number): Promise<Customer | undefined> {
    const customer = await this.getCustomer(id);
    if (!customer) return undefined;
    
    const currentBalance = parseFloat(customer.currentBalance || "0");
    const newBalance = (currentBalance + amount).toString();
    
    return await this.updateCustomer(id, { currentBalance: newBalance });
  }

  // Product methods
  async getAllProducts(shopId?: number): Promise<Product[]> {
    if (shopId) {
      return await db.select().from(products).where(eq(products.shopId, shopId));
    }
    return await db.select().from(products);
  }

  async getProduct(id: number): Promise<Product | undefined> {
    const [product] = await db.select().from(products).where(eq(products.id, id));
    return product || undefined;
  }

  async createProduct(insertProduct: InsertProduct): Promise<Product> {
    const [product] = await db
      .insert(products)
      .values({
        ...insertProduct,
        unit: insertProduct.unit || "kg"
      })
      .returning();
    return product;
  }

  async updateProduct(id: number, updates: Partial<InsertProduct>): Promise<Product | undefined> {
    const [updated] = await db
      .update(products)
      .set(updates)
      .where(eq(products.id, id))
      .returning();
    return updated || undefined;
  }

  async deleteProduct(id: number): Promise<boolean> {
    const result = await db.delete(products).where(eq(products.id, id));
    return result.rowCount ? result.rowCount > 0 : false;
  }

  // Purchase methods
  async getAllPurchases(shopId?: number): Promise<Purchase[]> {
    if (shopId) {
      return await db.select().from(purchases)
        .where(eq(purchases.shopId, shopId))
        .orderBy(purchases.purchaseDate);
    }
    return await db.select().from(purchases).orderBy(purchases.purchaseDate);
  }

  async getPurchasesByShop(shopId: number): Promise<Purchase[]> {
    return await db.select().from(purchases)
      .where(eq(purchases.shopId, shopId))
      .orderBy(purchases.purchaseDate);
  }

  async getPurchase(id: number): Promise<Purchase | undefined> {
    const [purchase] = await db.select().from(purchases).where(eq(purchases.id, id));
    return purchase || undefined;
  }

  async createPurchase(insertPurchase: InsertPurchase): Promise<Purchase> {
    const [purchase] = await db
      .insert(purchases)
      .values(insertPurchase)
      .returning();
    return purchase;
  }

  async getPurchasesByParty(partyId: number): Promise<Purchase[]> {
    return await db.select().from(purchases).where(eq(purchases.partyId, partyId));
  }

  async getPurchasesByProduct(productId: number): Promise<Purchase[]> {
    return await db.select().from(purchases).where(eq(purchases.productId, productId));
  }

  async getPurchasesByPartyAndDate(partyId: number, date: string): Promise<Purchase[]> {
    const targetDate = new Date(date);
    const startOfDay = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
    const endOfDay = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate() + 1);
    
    return await db.select().from(purchases).where(
      and(
        eq(purchases.partyId, partyId),
        gte(purchases.purchaseDate, startOfDay),
        lt(purchases.purchaseDate, endOfDay)
      )
    );
  }

  async updatePurchase(id: number, updates: Partial<InsertPurchase>): Promise<Purchase | undefined> {
    const [updated] = await db
      .update(purchases)
      .set(updates)
      .where(eq(purchases.id, id))
      .returning();
    return updated || undefined;
  }

  async deletePurchasesByPartyAndDate(partyId: number, date: string): Promise<boolean> {
    const targetDate = new Date(date);
    const startOfDay = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
    const endOfDay = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate() + 1);
    
    const result = await db.delete(purchases).where(
      and(
        eq(purchases.partyId, partyId),
        gte(purchases.purchaseDate, startOfDay),
        lt(purchases.purchaseDate, endOfDay)
      )
    );
    return result.rowCount ? result.rowCount > 0 : false;
  }

  // Sale methods
  async getAllSales(shopId?: number): Promise<Sale[]> {
    if (shopId) {
      return await db.select().from(sales)
        .where(eq(sales.shopId, shopId))
        .orderBy(sales.saleDate);
    }
    return await db.select().from(sales).orderBy(sales.saleDate);
  }

  async getSale(id: number): Promise<Sale | undefined> {
    const [sale] = await db.select().from(sales).where(eq(sales.id, id));
    return sale || undefined;
  }

  async createSale(insertSale: InsertSale): Promise<Sale> {
    const [sale] = await db
      .insert(sales)
      .values(insertSale)
      .returning();
    
    // Update customer balance
    const amount = parseFloat(sale.total);
    await this.updateCustomerBalance(sale.customerId, amount);
    
    return sale;
  }

  async updateSale(id: number, updates: Partial<InsertSale>): Promise<Sale | undefined> {
    const originalSale = await this.getSale(id);
    if (!originalSale) return undefined;

    const [updatedSale] = await db
      .update(sales)
      .set(updates)
      .where(eq(sales.id, id))
      .returning();

    // If total amount changed, update customer balance
    if (updates.total && originalSale.total !== updates.total) {
      const originalAmount = parseFloat(originalSale.total);
      const newAmount = parseFloat(updates.total);
      const difference = newAmount - originalAmount;
      await this.updateCustomerBalance(originalSale.customerId, difference);
    }

    return updatedSale || undefined;
  }

  async deleteSale(id: number): Promise<boolean> {
    const sale = await this.getSale(id);
    if (!sale) return false;

    const result = await db.delete(sales).where(eq(sales.id, id));
    
    // Reverse customer balance update
    const amount = -parseFloat(sale.total);
    await this.updateCustomerBalance(sale.customerId, amount);

    return result.rowCount ? result.rowCount > 0 : false;
  }

  async getSalesByCustomer(customerId: number): Promise<Sale[]> {
    return await db.select().from(sales).where(eq(sales.customerId, customerId));
  }

  async getSalesByBillNo(billNo: string): Promise<Sale[]> {
    return await db.select().from(sales).where(eq(sales.billNo, billNo));
  }

  async getSalesByDateRange(startDate: Date, endDate: Date, shopId?: number): Promise<Sale[]> {
    const conditions = [
      gte(sales.saleDate, startDate),
      lt(sales.saleDate, endDate)
    ];
    if (shopId) conditions.push(eq(sales.shopId, shopId));
    return await db.select().from(sales)
      .where(and(...conditions))
      .orderBy(sales.saleDate);
  }

  async generateBillNo(): Promise<string> {
    // Get the highest bill number and increment
    const result = await db.select({ 
      maxBillNo: sql<string>`MAX(bill_no)` 
    }).from(sales);
    
    const maxBillNo = result[0]?.maxBillNo;
    
    if (!maxBillNo) {
      return `BILL-000001`;
    }
    
    // Extract number from BILL-XXXXXX format
    const match = maxBillNo.match(/BILL-(\d+)/);
    if (match) {
      const nextNumber = parseInt(match[1]) + 1;
      return `BILL-${nextNumber.toString().padStart(6, '0')}`;
    }
    
    // Fallback if format doesn't match
    return `BILL-000001`;
  }

  // Collection methods
  async getAllCollections(shopId?: number): Promise<Collection[]> {
    if (shopId) {
      return await db.select().from(collections)
        .where(eq(collections.shopId, shopId))
        .orderBy(collections.collectionDate);
    }
    return await db.select().from(collections).orderBy(collections.collectionDate);
  }

  async getCollection(id: number): Promise<Collection | undefined> {
    const [collection] = await db.select().from(collections).where(eq(collections.id, id));
    return collection || undefined;
  }

  async createCollection(insertCollection: InsertCollection): Promise<Collection> {
    const [collection] = await db
      .insert(collections)
      .values({
        ...insertCollection,
        notes: insertCollection.notes || null
      })
      .returning();
    
    // Update customer balance
    const amount = -parseFloat(collection.amount);
    await this.updateCustomerBalance(collection.customerId, amount);
    
    return collection;
  }

  async updateCollection(id: number, updates: Partial<InsertCollection>): Promise<Collection | undefined> {
    const existingCollection = await this.getCollection(id);
    if (!existingCollection) return undefined;
    
    // If amount or customer is changing, we need to adjust balances
    const oldAmount = parseFloat(existingCollection.amount);
    const newAmount = updates.amount ? parseFloat(updates.amount) : oldAmount;
    const oldCustomerId = existingCollection.customerId;
    const newCustomerId = updates.customerId || oldCustomerId;
    
    // Prepare the update data
    const updateData: any = {};
    if (updates.customerId !== undefined) updateData.customerId = updates.customerId;
    if (updates.amount !== undefined) updateData.amount = updates.amount.toString();
    if (updates.collectionDate !== undefined) updateData.collectionDate = updates.collectionDate;
    if (updates.notes !== undefined) updateData.notes = updates.notes;
    
    const result = await db.update(collections)
      .set(updateData)
      .where(eq(collections.id, id))
      .returning();
    
    if (result.length > 0) {
      // Adjust customer balances if needed
      if (oldCustomerId !== newCustomerId) {
        // Reverse the old collection (add back the old amount)
        await this.updateCustomerBalance(oldCustomerId, oldAmount);
        // Apply the new collection (subtract the new amount)
        await this.updateCustomerBalance(newCustomerId, -newAmount);
      } else if (oldAmount !== newAmount) {
        // Same customer, different amount
        const difference = newAmount - oldAmount;
        await this.updateCustomerBalance(oldCustomerId, -difference);
      }
      
      return result[0];
    }
    
    return undefined;
  }

  async deleteCollection(id: number): Promise<boolean> {
    // Get the collection first to reverse balance update
    const collection = await this.getCollection(id);
    if (!collection) return false;
    
    // Delete the collection
    const result = await db.delete(collections).where(eq(collections.id, id));
    
    if (result.rowCount && result.rowCount > 0) {
      // Reverse the balance update
      const amount = parseFloat(collection.amount);
      await this.updateCustomerBalance(collection.customerId, amount);
      return true;
    }
    
    return false;
  }

  async getCollectionsByCustomer(customerId: number): Promise<Collection[]> {
    return await db.select().from(collections).where(eq(collections.customerId, customerId));
  }

  async getCollectionsByDateRange(startDate: Date, endDate: Date, shopId?: number): Promise<Collection[]> {
    const conditions = [
      gte(collections.collectionDate, startDate),
      lt(collections.collectionDate, endDate)
    ];
    if (shopId) conditions.push(eq(collections.shopId, shopId));
    return await db.select().from(collections)
      .where(and(...conditions))
      .orderBy(collections.collectionDate);
  }

  // Purchase Voucher methods
  async getAllPurchaseVouchers(shopId?: number): Promise<PurchaseVoucher[]> {
    if (shopId) {
      const vouchersList = await db.select().from(purchaseVouchers)
        .where(eq(purchaseVouchers.shopId, shopId));
      return vouchersList;
    }
    
    const vouchersList = await db.select().from(purchaseVouchers);
    return vouchersList;
  }

  async getPurchaseVoucher(id: number): Promise<PurchaseVoucher | undefined> {
    const [voucher] = await db.select().from(purchaseVouchers)
      .where(eq(purchaseVouchers.id, id));
    return voucher || undefined;
  }

  async createPurchaseVoucher(insertVoucher: InsertPurchaseVoucher): Promise<PurchaseVoucher> {
    const [voucher] = await db.insert(purchaseVouchers)
      .values(insertVoucher)
      .returning();
    return voucher;
  }

  async getPurchaseVouchersByParty(partyId: number): Promise<PurchaseVoucher[]> {
    const vouchersList = await db.select().from(purchaseVouchers)
      .where(eq(purchaseVouchers.partyId, partyId));
    return vouchersList;
  }

  async updatePurchaseVoucher(id: number, updates: Partial<InsertPurchaseVoucher>): Promise<PurchaseVoucher | undefined> {
    const [voucher] = await db.update(purchaseVouchers)
      .set(updates)
      .where(eq(purchaseVouchers.id, id))
      .returning();
    return voucher || undefined;
  }

  async closePurchaseVoucher(id: number): Promise<PurchaseVoucher | undefined> {
    const [voucher] = await db.update(purchaseVouchers)
      .set({ isActive: false })
      .where(eq(purchaseVouchers.id, id))
      .returning();
    return voucher || undefined;
  }



  async getActivePurchaseVouchersByParty(partyId: number): Promise<PurchaseVoucher[]> {
    return await db.select().from(purchaseVouchers)
      .where(and(
        eq(purchaseVouchers.partyId, partyId),
        eq(purchaseVouchers.isActive, true)
      ));
  }

  async getSalesByPartyProduct(partyId: number, productId: number): Promise<Sale[]> {
    return await db.select().from(sales)
      .where(and(
        eq(sales.partyId, partyId),
        eq(sales.productId, productId)
      ));
  }

  async getUnbilledSalesByParty(partyId: number): Promise<Sale[]> {
    const salesList = await db.select().from(sales)
      .where(and(
        eq(sales.partyId, partyId),
        eq(sales.isIncludedInSupplierBill, false)
      ));
    return salesList;
  }

  async markSalesAsBilled(saleIds: number[], billDate: string): Promise<void> {
    if (saleIds.length === 0) return;
    const billDateObj = new Date(billDate);
    // Single bulk update instead of N+1 individual updates
    await db.update(sales)
      .set({
        isIncludedInSupplierBill: true,
        supplierBillDate: billDateObj
      })
      .where(sql`${sales.id} = ANY(ARRAY[${sql.raw(saleIds.join(','))}]::integer[])`);
  }

  // Supplier Payment methods
  async getAllSupplierPayments(shopId?: number): Promise<SupplierPayment[]> {
    if (shopId) {
      return await db.select().from(supplierPayments).where(eq(supplierPayments.shopId, shopId));
    }
    return await db.select().from(supplierPayments);
  }

  async getSupplierPayment(id: number): Promise<SupplierPayment | undefined> {
    const [payment] = await db.select().from(supplierPayments).where(eq(supplierPayments.id, id));
    return payment || undefined;
  }

  async createSupplierPayment(insertPayment: InsertSupplierPayment): Promise<SupplierPayment> {
    const [payment] = await db
      .insert(supplierPayments)
      .values({
        ...insertPayment,
        notes: insertPayment.notes || null
      })
      .returning();
    return payment;
  }

  async getSupplierPaymentsByParty(partyId: number): Promise<SupplierPayment[]> {
    return await db.select().from(supplierPayments).where(eq(supplierPayments.partyId, partyId));
  }

  async getSupplierPaymentsByDateRange(startDate: Date, endDate: Date, shopId?: number): Promise<SupplierPayment[]> {
    const conditions = [
      gte(supplierPayments.paymentDate, startDate),
      lt(supplierPayments.paymentDate, endDate)
    ];
    if (shopId) conditions.push(eq(supplierPayments.shopId, shopId));
    return await db.select().from(supplierPayments)
      .where(and(...conditions))
      .orderBy(supplierPayments.paymentDate);
  }

  // Bill Counter methods
  async getNextBillNumber(shopId: number, billType: string, prefix: string = ""): Promise<string> {
    // Try to get existing counter or create new one
    const [counter] = await db.select().from(billCounters)
      .where(and(eq(billCounters.shopId, shopId), eq(billCounters.billType, billType)));
    
    if (counter) {
      // Update existing counter
      const nextNumber = counter.currentNumber + 1;
      await db.update(billCounters)
        .set({ 
          currentNumber: nextNumber, 
          nextNumber: nextNumber + 1,
          updatedAt: new Date()
        })
        .where(eq(billCounters.id, counter.id));
      
      const paddedNumber = nextNumber.toString().padStart(4, '0');
      return counter.prefix ? `${counter.prefix}${paddedNumber}` : `${billType.toUpperCase()}-${paddedNumber}`;
    } else {
      // Create new counter
      const newCounter = await this.initializeBillCounter(shopId, billType, prefix);
      const paddedNumber = "0001";
      return newCounter.prefix ? `${newCounter.prefix}${paddedNumber}` : `${billType.toUpperCase()}-${paddedNumber}`;
    }
  }

  async initializeBillCounter(shopId: number, billType: string, prefix: string = ""): Promise<BillCounter> {
    const defaultPrefix = prefix || (billType === 'supplier_bill' ? 'SB-' : `${billType.toUpperCase()}-`);
    
    const [counter] = await db
      .insert(billCounters)
      .values({
        shopId,
        billType,
        prefix: defaultPrefix,
        currentNumber: 1,
        nextNumber: 2,
      })
      .returning();
    return counter;
  }

  // City management methods
  async getAllCities(shopId?: number): Promise<any[]> {
    if (shopId) {
      return await db.select().from(cities).where(eq(cities.shopId, shopId));
    }
    return await db.select().from(cities);
  }

  async getCity(id: number): Promise<any | undefined> {
    const [city] = await db.select().from(cities).where(eq(cities.id, id));
    return city || undefined;
  }

  async createCity(shopId: number, name: string, tamilName: string): Promise<any> {
    const [city] = await db
      .insert(cities)
      .values({ shopId, name, tamilName })
      .returning();
    return city;
  }

  // Shop management methods
  async getShops(): Promise<Shop[]> {
    return await db.select().from(shops);
  }

}

export const storage = new DatabaseStorage();
