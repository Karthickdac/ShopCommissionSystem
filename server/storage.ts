import session from "express-session";
import createMemoryStore from "memorystore";
import {
  User, InsertUser, Place, InsertPlace, Party, InsertParty,
  Customer, InsertCustomer, Product, InsertProduct,
  Purchase, InsertPurchase, Sale, InsertSale,
  Collection, InsertCollection
} from "@shared/schema";

const MemoryStore = createMemoryStore(session);

export interface IStorage {
  // User methods
  getUser(id: number): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  
  // Place methods
  getAllPlaces(): Promise<Place[]>;
  getPlace(id: number): Promise<Place | undefined>;
  createPlace(place: InsertPlace): Promise<Place>;
  updatePlace(id: number, place: Partial<InsertPlace>): Promise<Place | undefined>;
  deletePlace(id: number): Promise<boolean>;
  
  // Party methods
  getAllParties(): Promise<Party[]>;
  getParty(id: number): Promise<Party | undefined>;
  createParty(party: InsertParty): Promise<Party>;
  updateParty(id: number, party: Partial<InsertParty>): Promise<Party | undefined>;
  deleteParty(id: number): Promise<boolean>;
  
  // Customer methods
  getAllCustomers(): Promise<Customer[]>;
  getCustomer(id: number): Promise<Customer | undefined>;
  getCustomersByPlace(placeId: number): Promise<Customer[]>;
  createCustomer(customer: InsertCustomer): Promise<Customer>;
  updateCustomer(id: number, customer: Partial<InsertCustomer>): Promise<Customer | undefined>;
  deleteCustomer(id: number): Promise<boolean>;
  updateCustomerBalance(id: number, amount: number): Promise<Customer | undefined>;
  
  // Product methods
  getAllProducts(): Promise<Product[]>;
  getProduct(id: number): Promise<Product | undefined>;
  createProduct(product: InsertProduct): Promise<Product>;
  updateProduct(id: number, product: Partial<InsertProduct>): Promise<Product | undefined>;
  deleteProduct(id: number): Promise<boolean>;
  
  // Purchase methods
  getAllPurchases(): Promise<Purchase[]>;
  getPurchase(id: number): Promise<Purchase | undefined>;
  createPurchase(purchase: InsertPurchase): Promise<Purchase>;
  getPurchasesByParty(partyId: number): Promise<Purchase[]>;
  getPurchasesByProduct(productId: number): Promise<Purchase[]>;
  
  // Sale methods
  getAllSales(): Promise<Sale[]>;
  getSale(id: number): Promise<Sale | undefined>;
  createSale(sale: InsertSale): Promise<Sale>;
  getSalesByCustomer(customerId: number): Promise<Sale[]>;
  getSalesByDateRange(startDate: Date, endDate: Date): Promise<Sale[]>;
  generateBillNo(): Promise<string>;
  
  // Collection methods
  getAllCollections(): Promise<Collection[]>;
  getCollection(id: number): Promise<Collection | undefined>;
  createCollection(collection: InsertCollection): Promise<Collection>;
  getCollectionsByCustomer(customerId: number): Promise<Collection[]>;
  getCollectionsByDateRange(startDate: Date, endDate: Date): Promise<Collection[]>;
  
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

  // Place methods
  async getAllPlaces(): Promise<Place[]> {
    return Array.from(this.places.values());
  }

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

  // Party methods
  async getAllParties(): Promise<Party[]> {
    return Array.from(this.parties.values());
  }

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

  // Customer methods
  async getAllCustomers(): Promise<Customer[]> {
    return Array.from(this.customers.values());
  }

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

  // Product methods
  async getAllProducts(): Promise<Product[]> {
    return Array.from(this.products.values());
  }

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
  async getAllPurchases(): Promise<Purchase[]> {
    return Array.from(this.purchases.values());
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
}

export const storage = new MemStorage();
