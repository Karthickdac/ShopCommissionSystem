import type { Express, Request, Response } from "express";
import { createServer, type Server } from "http";
import path from "path";
import fs from "fs";
import { setupAuth } from "./auth";
import { storage } from "./storage";
import { mtechWhatsAppService } from "./mtech-whatsapp-service";
import { whatsAppManager } from './whatsapp-manager';
import { insertWhatsappSettingsSchema } from '../shared/schema';
import { templateStorage } from "./template-storage";
import { billImageService } from "./bill-image-service";
import { shopService } from "./shop-service";
import { generateTamilPDF, createNetBalanceReportHTML, createCustomerWiseSalesReportHTML } from "./pdf-generator";
import { objectStorageService } from "./objectStorage";
import { requireRole, requireAuth, requireActiveUser } from "./middleware";
import { requirePermission, requireShopAccess, getCurrentUserShops, requireSuperAdmin, requireShopAdmin } from "./middleware/shop-access";
import { 
  insertShopSchema, insertPlaceSchema, insertPartySchema, insertCustomerSchema,
  insertProductSchema, insertPurchaseSchema, insertSaleSchema,
  insertCollectionSchema, insertSupplierPaymentSchema,
  bankStatementTransactions, collections, shops
} from "@shared/schema";
import { db } from "./db";
import { eq, and, sql } from "drizzle-orm";
import multer from 'multer';

// Function to extract transactions from text (works for both PDF and CSV)
function extractTransactionsFromText(text: string) {
  const transactions = [];
  const allLines = text.split('\n');
  
  console.log("=== TEXT EXTRACTION START ===");
  console.log("Total lines before filtering:", allLines.length);
  console.log("Text preview (first 500 chars):", text.substring(0, 500));
  
  // Keep ALL lines with at least some content, don't filter too aggressively
  const lines = allLines.filter(line => line.trim().length > 0);
  
  console.log("Lines after removing empty:", lines.length);
  
  // Count lines with "pymt"
  const pymtLines = lines.filter(l => l.toLowerCase().includes('pymt'));
  console.log(`Lines containing 'pymt': ${pymtLines.length}`);
  if (pymtLines.length > 0) {
    pymtLines.slice(0, 3).forEach((l, i) => console.log(`  Sample ${i}: ${l.substring(0, 100)}`));
  }
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    
    // Look for "pymt" or "PYMT" followed directly by customer name (no space required)
    // Handle formats like: PYMTKAMBILI, pymt KAMBILI, pymt-KAMBILI, etc.
    let pymtMatch = line.match(/pymt\s*([a-zA-Z]+)/i);
    
    if (pymtMatch) {
      console.log(`Found pymt on line ${i}: ${line.substring(0, 100)}`);
      const customerName = pymtMatch[1].trim();
      console.log(`  Customer name: "${customerName}"`);
      
      // Extract amounts: look for decimal numbers (handles both "5.00" and "8,219.82" formats)
      let amount = null;
      
      // Match all numbers including decimals and comma separators
      // Matches: 5.00, 5, 8,219.82, 8219.82, etc.
      const amountMatches = line.match(/\d+(?:[.,]\d+)*/g) || [];
      console.log(`  Found numbers: ${amountMatches.join(' | ')}`);
      
      if (amountMatches.length > 0) {
        // Parse and filter valid amounts
        const amounts = amountMatches
          .map(m => {
            const cleaned = m.replace(/,/g, '');
            const num = parseFloat(cleaned);
            return { str: cleaned, num };
          })
          .filter(a => a.num > 0 && a.num < 1000000);
        
        console.log(`  Valid amounts: ${amounts.map(a => a.num).join(' | ')}`);
        
        if (amounts.length > 0) {
          // Sort and take smallest (payment, not balance)
          amounts.sort((a, b) => a.num - b.num);
          amount = amounts[0].str;
          console.log(`  Selected amount: ${amount}`);
        }
      }
      
      if (!amount) {
        console.log(`  No valid amounts found in: ${line}`);
      }
      
      if (amount) {
        let date = new Date().toISOString().split('T')[0];
        const dateMatch = line.match(/(\d{1,2}\/\d{1,2}\/\d{2,4})/);
        if (dateMatch) {
          date = dateMatch[1];
        }
        
        console.log(`✓ SAVED: ${customerName} | ₹${amount} | ${date}`);
        transactions.push({
          transactionDate: date,
          transactionTime: '',
          amount,
          transactionNote: `pymt${customerName}`,
          bankReference: `${Date.now()}-pymt${customerName}-${amount}`,
          paymentMode: 'upi'
        });
      }
    }
  }
  
  console.log(`\n=== EXTRACTION COMPLETE: ${transactions.length} transactions ===`);
  return transactions;
}

// Function to parse CSV data
function parseCSVToTransactions(csvText: string) {
  const lines = csvText.split('\n').filter(l => l.trim());
  const transactions = [];
  
  console.log("CSV parsing - Total lines:", lines.length);
  
  // Skip header rows if they exist
  const dataLines = lines.filter(l => l.toLowerCase().includes('pymt'));
  console.log("CSV lines containing 'pymt':", dataLines.length);
  
  for (const line of dataLines) {
    const parts = line.split(',').map(p => p.trim());
    
    // Look for pymt entry
    const pymtPart = parts.find(p => p.toLowerCase().includes('pymt'));
    if (!pymtPart) continue;
    
    console.log(`Found pymt part in CSV: ${pymtPart}`);
    
    // Extract customer name from pymt entry
    const pymtMatch = pymtPart.match(/pymt\s*(.+)/i);
    if (!pymtMatch) continue;
    
    const customerName = pymtMatch[1].trim();
    
    // Find amount in the line - look for any numeric value
    let amount = null;
    const numericParts = parts.filter(p => /^[\d,\.]+$/.test(p));
    
    if (numericParts.length > 0) {
      // If multiple amounts, take the smallest (payment, not balance)
      const parsed = numericParts.map(p => ({ str: p, num: parseFloat(p.replace(/,/g, '')) }));
      parsed.sort((a, b) => a.num - b.num);
      amount = parsed[0].str;
    }
    
    if (!amount) {
      console.log(`CSV: No amount found for customer: ${customerName}`);
      continue;
    }
    
    const cleanAmount = amount.replace(/,/g, '');
    
    // Look for date
    let date = new Date().toISOString().split('T')[0];
    const dateMatch = line.match(/(\d{1,2}\/\d{1,2}\/\d{2,4})/);
    if (dateMatch) {
      date = dateMatch[1];
    }
    
    console.log(`CSV: Parsed transaction - ${customerName}, Amount: ${cleanAmount}, Date: ${date}`);
    
    transactions.push({
      transactionDate: date,
      transactionTime: '',
      amount: cleanAmount,
      transactionNote: `pymt${customerName}`,
      bankReference: `${Date.now()}-pymt${customerName}-${cleanAmount}`,
      paymentMode: 'upi'
    });
  }
  
  console.log("CSV total transactions parsed:", transactions.length);
  return transactions;
}

// Function to parse Excel file
async function parseExcelToTransactions(buffer: Buffer) {
  const XLSX = require('xlsx');
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const data = XLSX.utils.sheet_to_csv(sheet);
  
  return parseCSVToTransactions(data);
}

// Initialize super admin and super shop on startup
async function initializeSuperAdmin() {
  try {
    // Check if Super shop exists
    const existingSuperShop = await db.select().from(shops).where(sql`name = 'Super'`).limit(1);
    
    if (existingSuperShop.length === 0) {
      // Create Super shop
      const [superShop] = await db.insert(shops).values({
        name: 'Super',
        tamilName: 'சூப்பர்',
        address: 'System Admin Shop',
        phone: '',
        email: '',
        proprietorName: 'System',
        businessType: 'fish_trading',
        subscriptionType: 'enterprise',
        isActive: true,
      }).returning();
      
      console.log('Created Super shop with ID:', superShop.id);
      
      // Create or update superadmin user linked to Super shop
      const existingUser = await storage.getUserByUsername('superadmin');
      if (!existingUser) {
        // Hash password using the same method as auth
        const bcrypt = require('bcryptjs');
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash('Kathir@143', salt);
        
        await storage.createUser({
          username: 'superadmin',
          password: hashedPassword,
          shopId: superShop.id,
          role: 'super_admin',
          isActive: true,
          permissions: []
        });
        console.log('Created superadmin user linked to Super shop');
      } else if (!existingUser.shopId || existingUser.shopId === 0) {
        // Update existing superadmin to link to Super shop
        await storage.updateUser(existingUser.id, { shopId: superShop.id });
        console.log('Updated superadmin user to link to Super shop');
      }
    } else {
      // Super shop exists, ensure superadmin is linked to it
      const superShop = existingSuperShop[0];
      const superAdminUser = await storage.getUserByUsername('superadmin');
      
      if (superAdminUser && (!superAdminUser.shopId || superAdminUser.shopId === 0)) {
        await storage.updateUser(superAdminUser.id, { shopId: superShop.id });
        console.log('Updated superadmin user to link to existing Super shop');
      }
    }
  } catch (error) {
    console.error('Error initializing super admin:', error);
  }
}

export async function registerRoutes(app: Express): Promise<Server> {
  // Initialize super admin and super shop on startup
  await initializeSuperAdmin();
  
  // Health check endpoint for Render and monitoring
  app.get("/api/health", (req, res) => {
    res.status(200).json({ 
      status: "ok", 
      timestamp: new Date().toISOString(),
      service: "fish-trading-pos"
    });
  });

  setupAuth(app);

  // Configure multer for file uploads
  const upload = multer({ 
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
  });

  // Get all shops (for login page shop selection - MUST come before any filtered routes)
  app.get("/api/shops", async (req, res) => {
    try {
      const allShops = await db.select().from(shops);
      res.json(allShops);
    } catch (error) {
      console.error("Error fetching shops:", error);
      res.status(500).json({ message: "Failed to fetch shops" });
    }
  });

  app.get("/api/shops/user", requireAuth, async (req, res) => {
    try {
      const userShops = await storage.getShopsForUser(req.user!.id);
      res.json(userShops);
    } catch (error) {
      console.error("Error fetching user shops:", error);
      res.status(500).json({ message: "Failed to fetch user shops" });
    }
  });

  app.get("/api/shops/:id", requireRole(["superadmin", "super_admin", "admin", "manager"]), async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const shop = await storage.getShop(id);
      if (!shop) {
        return res.status(404).json({ message: "Shop not found" });
      }
      res.json(shop);
    } catch (error) {
      console.error("Error fetching shop:", error);
      res.status(500).json({ message: "Failed to fetch shop" });
    }
  });

  app.post("/api/shops", requireRole(["superadmin", "super_admin", "admin"]), async (req, res) => {
    try {
      const shop = insertShopSchema.parse(req.body);
      const newShop = await storage.createShop(shop);
      res.status(201).json(newShop);
    } catch (error) {
      console.error("Error creating shop:", error);
      res.status(500).json({ message: "Failed to create shop" });
    }
  });

  app.put("/api/shops/:id", requireRole(["superadmin", "super_admin", "admin"]), async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const shop = await storage.updateShop(id, req.body);
      if (!shop) {
        return res.status(404).json({ message: "Shop not found" });
      }
      res.json(shop);
    } catch (error) {
      console.error("Error updating shop:", error);
      res.status(500).json({ message: "Failed to update shop" });
    }
  });

  app.get("/api/user/shop", requireAuth, async (req, res) => {
    try {
      const shop = await storage.getUserShop(req.user!.id);
      if (!shop) {
        return res.status(404).json({ message: "Shop not found" });
      }
      res.json(shop);
    } catch (error) {
      console.error("Error fetching user shop:", error);
      res.status(500).json({ message: "Failed to fetch user shop" });
    }
  });

  // Alias for current-shop endpoint - allows super admin to select any shop
  app.get("/api/current-shop", requireAuth, async (req, res) => {
    try {
      // Super admin can access any shop - check query parameter
      const selectedShopId = req.query.shopId ? parseInt(req.query.shopId as string) : null;
      
      if (req.user!.role === 'super_admin' && selectedShopId) {
        // Super admin selecting a specific shop
        const shop = await storage.getShop(selectedShopId);
        if (!shop) {
          return res.status(404).json({ message: "Shop not found" });
        }
        return res.json(shop);
      }
      
      // Regular users get their assigned shop
      const shop = await storage.getUserShop(req.user!.id);
      if (!shop) {
        return res.status(404).json({ message: "Shop not found" });
      }
      res.json(shop);
    } catch (error) {
      console.error("Error fetching current shop:", error);
      res.status(500).json({ message: "Failed to fetch current shop" });
    }
  });


  // User management routes (Admin only)
  app.get("/api/users", requireAuth, async (req, res) => {
    try {
      // Check if user has admin or super_admin role
      if (!['superadmin', 'super_admin', 'admin'].includes(req.user?.role || '')) {
        return res.status(403).json({ message: "Admin access required" });
      }
      
      const users = await storage.getAllUsers();
      // Remove password from response and include permissions
      const safeUsers = users.map(user => ({
        id: user.id,
        username: user.username,
        role: user.role,
        shopId: user.shopId,
        isActive: user.isActive,
        permissions: user.permissions || [],
        lastLoginAt: user.lastLoginAt,
        createdAt: user.createdAt
      }));
      res.json(safeUsers);
    } catch (error) {
      console.error("Error fetching users:", error);
      res.status(500).json({ message: "Failed to fetch users" });
    }
  });

  app.post("/api/users", requireAuth, async (req, res) => {
    try {
      // Check if user has admin or super_admin role
      if (!['superadmin', 'super_admin', 'admin'].includes(req.user?.role || '')) {
        return res.status(403).json({ message: "Admin access required" });
      }

      const { username, password, role, shopId } = req.body;
      
      if (!username || !password || !role) {
        return res.status(400).json({ message: "Username, password, and role are required" });
      }

      // Validate role
      const validRoles = ['superadmin', 'super_admin', 'admin', 'manager', 'accountant', 'cashier', 'salesman'];
      if (!validRoles.includes(role)) {
        return res.status(400).json({ message: "Invalid role" });
      }

      // Determine shop assignment
      let assignedShopId = shopId || req.user?.shopId || 1;
      
      // Super admin can assign users to any shop, regular admin only to their own
      if (req.user?.role === 'admin' && shopId && shopId !== req.user?.shopId) {
        return res.status(403).json({ message: "Regular admins can only create users for their own shop" });
      }

      const newUser = await storage.createUser({
        username,
        password,
        role,
        shopId: assignedShopId,
        permissions: [],
        isActive: true
      });

      // Remove password from response
      const safeUser = {
        id: newUser.id,
        username: newUser.username,
        role: newUser.role,
        shopId: newUser.shopId,
        isActive: newUser.isActive,
        permissions: newUser.permissions || [],
        createdAt: newUser.createdAt
      };

      res.status(201).json(safeUser);
    } catch (error: any) {
      console.error("Error creating user:", error);
      
      // Handle specific database errors
      if (error.code === '23505') {
        // Unique constraint violation
        if (error.detail?.includes('username')) {
          return res.status(400).json({ message: "Username already exists. Please use a different username" });
        }
      }
      
      res.status(500).json({ message: "Failed to create user. Please try again" });
    }
  });

  app.delete("/api/users/:id", requireAuth, async (req, res) => {
    try {
      // Check if user has admin or super_admin role
      if (!['superadmin', 'super_admin', 'admin'].includes(req.user?.role || '')) {
        return res.status(403).json({ message: "Admin access required" });
      }

      const userId = parseInt(req.params.id);
      
      // Prevent admin from deleting themselves
      if (userId === req.user?.id) {
        return res.status(400).json({ message: "Cannot delete your own account" });
      }

      const deleted = await storage.deleteUser(userId);
      
      if (!deleted) {
        return res.status(404).json({ message: "User not found" });
      }

      res.json({ message: "User deleted successfully" });
    } catch (error) {
      console.error("Error deleting user:", error);
      res.status(500).json({ message: "Failed to delete user" });
    }
  });

  // Update user (role, permissions, status)
  app.patch("/api/users/:id", requireAuth, async (req, res) => {
    try {
      // Check if user has admin or super_admin role
      if (!['superadmin', 'super_admin', 'admin'].includes(req.user?.role || '')) {
        return res.status(403).json({ message: "Admin access required" });
      }

      const userId = parseInt(req.params.id);
      const { role, isActive, permissions } = req.body;
      
      // Validate role if provided
      if (role) {
        const validRoles = ['superadmin', 'super_admin', 'admin', 'manager', 'accountant', 'cashier', 'salesman'];
        if (!validRoles.includes(role)) {
          return res.status(400).json({ message: "Invalid role" });
        }
      }

      const updates: any = {};
      if (role !== undefined) updates.role = role;
      if (isActive !== undefined) updates.isActive = isActive;
      if (permissions !== undefined) updates.permissions = permissions;
      
      const updatedUser = await storage.updateUser(userId, updates);
      
      if (!updatedUser) {
        return res.status(404).json({ message: "User not found" });
      }

      // Remove password from response
      const safeUser = {
        id: updatedUser.id,
        username: updatedUser.username,
        role: updatedUser.role,
        shopId: updatedUser.shopId,
        isActive: updatedUser.isActive,
        permissions: updatedUser.permissions || [],
        lastLoginAt: updatedUser.lastLoginAt,
        createdAt: updatedUser.createdAt
      };

      res.json(safeUser);
    } catch (error) {
      console.error("Error updating user:", error);
      res.status(500).json({ message: "Failed to update user" });
    }
  });



  // Shop API endpoints
  app.get("/api/current-shop", async (req, res) => {
    try {
      if (!req.user?.id) {
        return res.status(401).json({ error: "Not authenticated" });
      }
      const shop = await shopService.getShopForUser(req.user.id);
      res.json(shop);
    } catch (error) {
      console.error("Error fetching current shop:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  app.get("/api/shop/:id", async (req, res) => {
    try {
      const shopId = parseInt(req.params.id);
      const shop = await shopService.getShopById(shopId);
      res.json(shop);
    } catch (error) {
      console.error("Error fetching shop:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  // Cities routes
  app.get("/api/cities", async (req, res) => {
    try {
      // For shop management page, always return all cities so admins can assign cities to their shop
      // Super admin sees all cities, regular admins see all cities too for assignment purposes
      const citiesList = await storage.getAllCities();
      res.json(citiesList);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch cities" });
    }
  });

  app.post("/api/cities", async (req, res) => {
    try {
      const { name, tamilName } = req.body;
      const shopId = req.user?.shopId || 1;
      const city = await storage.createCity(shopId, name, tamilName);
      res.status(201).json(city);
    } catch (error) {
      res.status(400).json({ message: "Failed to create city" });
    }
  });

  // Places routes
  app.get("/api/places", async (req, res) => {
    try {
      const isSuperAdmin = req.user?.role === 'superadmin' || req.user?.role === 'super_admin';
      
      // For superadmin, return all places
      if (isSuperAdmin) {
        const allPlaces = await storage.getAllPlaces();
        return res.json(allPlaces);
      }
      
      // For regular users, filter by their shop's city
      let cityId: number | undefined;
      
      if (req.user?.shopId) {
        const shop = await storage.getShop(req.user.shopId);
        if (shop?.city) {
          const cities = await storage.getAllCities();
          const city = cities.find((c: any) => c.name === shop.city);
          if (city) {
            cityId = city.id;
          }
        }
      }
      
      // Fetch places by city, or all places if no city is configured for the shop
      const places = cityId ? await storage.getPlacesByCity(cityId) : await storage.getAllPlaces();
      res.json(places);
    } catch (error) {
      console.error("Error fetching places:", error);
      res.status(500).json({ message: "Failed to fetch places" });
    }
  });

  app.post("/api/places", async (req, res) => {
    try {
      let cityId = req.body.cityId;
      
      // If cityId not provided, try to get it from shop's city field
      if (!cityId) {
        const shop = await storage.getShop(req.user?.shopId || 1);
        const cities = await storage.getAllCities();
        const shopCity = cities.find((c: any) => c.name === shop?.city);
        
        if (shopCity) {
          cityId = shopCity.id;
        }
      }

      const { englishName, tamilName } = req.body;
      console.log("Creating place with:", { englishName, tamilName, cityId });
      
      const place = insertPlaceSchema.parse({
        englishName,
        tamilName,
        cityId: cityId
      });
      const newPlace = await storage.createPlace(place);
      res.status(201).json(newPlace);
    } catch (error) {
      console.error("Error creating place:", error);
      res.status(400).json({ message: "Invalid place data", error: error instanceof Error ? error.message : String(error) });
    }
  });

  app.put("/api/places/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const updates = insertPlaceSchema.partial().parse(req.body);
      const updatedPlace = await storage.updatePlace(id, updates);
      if (!updatedPlace) {
        return res.status(404).json({ message: "Place not found" });
      }
      res.json(updatedPlace);
    } catch (error) {
      console.error("Error updating place:", error);
      res.status(400).json({ message: "Invalid place data", error: error.message });
    }
  });

  app.patch("/api/places/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const updates = insertPlaceSchema.partial().parse(req.body);
      const updatedPlace = await storage.updatePlace(id, updates);
      if (!updatedPlace) {
        return res.status(404).json({ message: "Place not found" });
      }
      res.json(updatedPlace);
    } catch (error) {
      console.error("Error updating place:", error);
      res.status(400).json({ message: "Invalid place data", error: error.message });
    }
  });

  app.delete("/api/places/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const deleted = await storage.deletePlace(id);
      if (!deleted) {
        return res.status(404).json({ message: "Place not found" });
      }
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ message: "Failed to delete place" });
    }
  });

  // Parties routes
  app.get("/api/parties", async (req, res) => {
    try {
      const shopId = req.user?.shopId;
      const parties = await storage.getAllParties(shopId);
      res.json(parties);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch parties" });
    }
  });

  app.post("/api/parties", async (req, res) => {
    try {
      const party = insertPartySchema.parse({
        ...req.body,
        shopId: req.user?.shopId || 1
      });
      const newParty = await storage.createParty(party);
      res.status(201).json(newParty);
    } catch (error) {
      res.status(400).json({ message: "Invalid party data" });
    }
  });

  app.put("/api/parties/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const updates = insertPartySchema.partial().parse(req.body);
      const updatedParty = await storage.updateParty(id, updates);
      if (!updatedParty) {
        return res.status(404).json({ message: "Party not found" });
      }
      res.json(updatedParty);
    } catch (error) {
      console.error("Error updating party:", error);
      res.status(400).json({ message: "Invalid party data", error: error.message });
    }
  });

  app.patch("/api/parties/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const updates = insertPartySchema.partial().parse(req.body);
      const updatedParty = await storage.updateParty(id, updates);
      if (!updatedParty) {
        return res.status(404).json({ message: "Party not found" });
      }
      res.json(updatedParty);
    } catch (error) {
      console.error("Error updating party:", error);
      res.status(400).json({ message: "Invalid party data", error: error.message });
    }
  });

  app.delete("/api/parties/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const deleted = await storage.deleteParty(id);
      if (!deleted) {
        return res.status(404).json({ message: "Party not found" });
      }
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ message: "Failed to delete party" });
    }
  });

  // Customers routes
  app.get("/api/customers", async (req, res) => {
    try {
      const { placeId } = req.query;
      // Super admin sees all customers, regular users see only their shop's customers
      const shopId = (req.user?.role === "superadmin" || req.user?.role === "super_admin") ? undefined : req.user?.shopId;
      if (placeId) {
        const customers = await storage.getCustomersByPlace(parseInt(placeId as string));
        res.json(customers);
      } else {
        const customers = await storage.getAllCustomers(shopId);
        res.json(customers);
      }
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch customers" });
    }
  });

  app.post("/api/customers", async (req, res) => {
    try {
      console.log("Creating customer - request body:", req.body);
      console.log("Photo fields in request:", {
        profilePhoto: req.body.profilePhoto ? "Present" : "Missing",
        aadhaarFrontPhoto: req.body.aadhaarFrontPhoto ? "Present" : "Missing",
        aadhaarBackPhoto: req.body.aadhaarBackPhoto ? "Present" : "Missing"
      });
      
      const customer = insertCustomerSchema.parse({
        ...req.body,
        shopId: req.user?.shopId || 1
      });
      
      console.log("Parsed customer data:", customer);
      console.log("Parsed photo fields:", {
        profilePhoto: customer.profilePhoto ? "Present" : "Missing",
        aadhaarFrontPhoto: customer.aadhaarFrontPhoto ? "Present" : "Missing",
        aadhaarBackPhoto: customer.aadhaarBackPhoto ? "Present" : "Missing"
      });
      
      const newCustomer = await storage.createCustomer(customer);
      console.log("Created customer:", newCustomer);
      res.status(201).json(newCustomer);
    } catch (error) {
      console.error("Error creating customer:", error);
      res.status(400).json({ message: "Invalid customer data", error: error.message });
    }
  });

  app.put("/api/customers/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const updates = insertCustomerSchema.partial().parse(req.body);
      const updatedCustomer = await storage.updateCustomer(id, updates);
      if (!updatedCustomer) {
        return res.status(404).json({ message: "Customer not found" });
      }
      res.json(updatedCustomer);
    } catch (error) {
      console.error("Error updating customer:", error);
      res.status(400).json({ message: "Invalid customer data", error: error.message });
    }
  });

  app.patch("/api/customers/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      console.log("Updating customer ID:", id, "with body:", req.body);
      console.log("Update photo fields in request:", {
        profilePhoto: req.body.profilePhoto ? "Present" : "Missing",
        aadhaarFrontPhoto: req.body.aadhaarFrontPhoto ? "Present" : "Missing",
        aadhaarBackPhoto: req.body.aadhaarBackPhoto ? "Present" : "Missing"
      });
      
      const updates = insertCustomerSchema.partial().parse(req.body);
      console.log("Parsed updates:", updates);
      
      const updatedCustomer = await storage.updateCustomer(id, updates);
      if (!updatedCustomer) {
        return res.status(404).json({ message: "Customer not found" });
      }
      console.log("Updated customer:", updatedCustomer);
      res.json(updatedCustomer);
    } catch (error) {
      console.error("Error updating customer:", error);
      res.status(400).json({ message: "Invalid customer data", error: error.message });
    }
  });

  app.delete("/api/customers/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const deleted = await storage.deleteCustomer(id);
      if (!deleted) {
        return res.status(404).json({ message: "Customer not found" });
      }
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ message: "Failed to delete customer" });
    }
  });

  // Products routes
  app.get("/api/products", async (req, res) => {
    try {
      // Super admin sees all products, regular users see only their shop's products
      const shopId = (req.user?.role === "superadmin" || req.user?.role === "super_admin") ? undefined : req.user?.shopId;
      const products = await storage.getAllProducts(shopId);
      res.json(products);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch products" });
    }
  });

  app.post("/api/products", async (req, res) => {
    try {
      const product = insertProductSchema.parse({
        ...req.body,
        shopId: req.user?.shopId || 1
      });
      const newProduct = await storage.createProduct(product);
      res.status(201).json(newProduct);
    } catch (error) {
      res.status(400).json({ message: "Invalid product data" });
    }
  });

  app.put("/api/products/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const updates = insertProductSchema.partial().parse(req.body);
      const updatedProduct = await storage.updateProduct(id, updates);
      if (!updatedProduct) {
        return res.status(404).json({ message: "Product not found" });
      }
      res.json(updatedProduct);
    } catch (error) {
      console.error("Error updating product:", error);
      res.status(400).json({ message: "Invalid product data", error: error.message });
    }
  });

  app.patch("/api/products/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const updates = insertProductSchema.partial().parse(req.body);
      const updatedProduct = await storage.updateProduct(id, updates);
      if (!updatedProduct) {
        return res.status(404).json({ message: "Product not found" });
      }
      res.json(updatedProduct);
    } catch (error) {
      console.error("Error updating product:", error);
      res.status(400).json({ message: "Invalid product data", error: error.message });
    }
  });

  app.delete("/api/products/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const deleted = await storage.deleteProduct(id);
      if (!deleted) {
        return res.status(404).json({ message: "Product not found" });
      }
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ message: "Failed to delete product" });
    }
  });

  // Purchases routes
  app.get("/api/purchases", async (req, res) => {
    try {
      const isSuperAdmin = req.user?.role === 'superadmin' || req.user?.role === 'super_admin';
      const shopId = isSuperAdmin
        ? ((req.session as any).selectedShopId || req.user?.shopId || undefined)
        : (req.user?.shopId || undefined);
      const purchasesList = await storage.getAllPurchases(shopId);
      res.json(purchasesList);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch purchases" });
    }
  });

  app.post("/api/purchases", requireAuth, async (req, res) => {
    try {
      // Get user's shop from the authenticated user
      const userShop = await storage.getUserShop(req.user!.id);
      if (!userShop) {
        return res.status(400).json({ error: "User not associated with any shop" });
      }

      // Parse and validate the purchase data
      const totalSaleAmount = parseFloat(req.body.total);
      const commissionPercent = parseFloat(req.body.commissionPercent || "10"); // Default 10%
      const marketFee = parseFloat(req.body.marketFee || "0");
      const transport = parseFloat(req.body.transport || "0");
      const iceCharges = parseFloat(req.body.iceCharges || "0");
      const boxCharges = parseFloat(req.body.boxCharges || "0");
      
      // Calculate commission as percentage of total sale amount
      const commissionAmount = (totalSaleAmount * commissionPercent) / 100;
      
      // Net amount = Total sale - (commission + all charges)
      // Example: ₹10,000 - (₹1,000 commission + ₹1,000 charges) = ₹8,000 to supplier
      const netAmount = totalSaleAmount - commissionAmount - marketFee - transport - iceCharges - boxCharges;
      
      const purchaseData = {
        ...req.body,
        shopId: userShop.id, // Add shopId from authenticated user
        purchaseDate: new Date(req.body.purchaseDate),
        partyId: parseInt(req.body.partyId),
        productId: parseInt(req.body.productId),
        quantity: req.body.quantity.toString(),
        price: req.body.price.toString(),
        total: totalSaleAmount.toString(),
        commissionPercent: commissionPercent.toString(),
        commission: commissionAmount.toString(),
        marketFee: marketFee.toString(),
        transport: transport.toString(),
        iceCharges: iceCharges.toString(),
        boxCharges: boxCharges.toString(),
        netAmount: netAmount.toString(),
      };
      
      let purchase;
      try {
        purchase = insertPurchaseSchema.parse(purchaseData);
      } catch (schemaError) {
        console.error("Schema validation error:", schemaError);
        return res.status(400).json({ 
          error: "Invalid data format", 
          details: schemaError instanceof Error ? schemaError.message : "Schema validation failed"
        });
      }
      
      // Additional server-side validations
      const { partyId, productId, quantity, price } = purchase;
      
      // Validate party exists
      const party = await storage.getParty(partyId);
      if (!party) {
        return res.status(400).json({ error: "Invalid supplier/party ID" });
      }
      
      // Validate product exists
      const product = await storage.getProduct(productId);
      if (!product) {
        return res.status(400).json({ error: "Invalid product ID" });
      }
      
      // Validate numeric ranges
      const qty = parseFloat(purchase.quantity);
      const prc = parseFloat(purchase.price);
      
      if (qty <= 0 || qty > 10000) {
        return res.status(400).json({ error: "Invalid quantity range (0-10000)" });
      }
      
      if (prc <= 0 || prc > 100000) {
        return res.status(400).json({ error: "Invalid price range (₹0-100000)" });
      }
      
      // Validate purchase date is not in future
      const purchaseDate = new Date(purchase.purchaseDate);
      const today = new Date();
      today.setHours(23, 59, 59, 999);
      if (purchaseDate > today) {
        return res.status(400).json({ error: "Purchase date cannot be in the future" });
      }

      const newPurchase = await storage.createPurchase(purchase);
      
      res.status(201).json(newPurchase);
    } catch (error) {
      console.error("Purchase creation error:", error);
      res.status(400).json({ 
        message: "Invalid purchase data", 
        details: error instanceof Error ? error.message : "Unknown error" 
      });
    }
  });

  // Check if bill exists for supplier on specific date
  app.get("/api/purchases/check-bill/:partyId/:date", requireAuth, async (req, res) => {
    try {
      const partyId = parseInt(req.params.partyId);
      const date = req.params.date; // Format: YYYY-MM-DD
      
      const existingBill = await storage.getPurchasesByPartyAndDate(partyId, date);
      
      res.json({
        exists: existingBill.length > 0,
        bill: existingBill.length > 0 ? existingBill : null
      });
    } catch (error) {
      console.error("Error checking bill:", error);
      res.status(500).json({ message: "Failed to check existing bill" });
    }
  });

  // Update purchase (for editing existing bills)
  app.put("/api/purchases/:id", requireAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const updates = req.body;
      
      const updated = await storage.updatePurchase(id, updates);
      if (!updated) {
        return res.status(404).json({ message: "Purchase not found" });
      }
      
      res.json(updated);
    } catch (error) {
      console.error("Error updating purchase:", error);
      res.status(500).json({ message: "Failed to update purchase" });
    }
  });

  // Delete bill for supplier on specific date
  app.delete("/api/purchases/bill/:partyId/:date", requireAuth, async (req, res) => {
    try {
      const partyId = parseInt(req.params.partyId);
      const date = req.params.date; // Format: YYYY-MM-DD
      
      const deleted = await storage.deletePurchasesByPartyAndDate(partyId, date);
      
      res.json({ success: deleted });
    } catch (error) {
      console.error("Error deleting bill:", error);
      res.status(500).json({ message: "Failed to delete bill" });
    }
  });

  // Sales routes
  app.get("/api/sales", async (req, res) => {
    try {
      const isSuperAdmin = req.user?.role === 'superadmin' || req.user?.role === 'super_admin';
      const shopId = isSuperAdmin
        ? ((req.session as any).selectedShopId || req.user?.shopId || undefined)
        : (req.user?.shopId || undefined);
      const salesList = await storage.getAllSales(shopId);
      res.json(salesList);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch sales" });
    }
  });

  // Generate bill number endpoint
  app.post("/api/sales/generate-bill-no", requireAuth, async (req, res) => {
    try {
      const billNo = await storage.generateBillNo();
      res.json({ billNo });
    } catch (error) {
      console.error("Error generating bill number:", error);
      res.status(500).json({ message: "Failed to generate bill number" });
    }
  });

  app.post("/api/sales", async (req, res) => {
    try {
      // Use provided bill number or generate a new one
      const billNo = req.body.billNo || await storage.generateBillNo();
      
      if (!billNo) {
        throw new Error("Failed to generate bill number");
      }
      
      // Parse and validate the sale data
      const saleData = {
        billNo,
        customerId: parseInt(req.body.customerId),
        partyId: parseInt(req.body.partyId),
        productId: parseInt(req.body.productId),
        voucherId: req.body.voucherId ? parseInt(req.body.voucherId) : null, // Include voucher ID
        quantity: req.body.quantity.toString(),
        price: req.body.price.toString(),
        total: req.body.total.toString(),
        saleDate: new Date(req.body.saleDate),
        paid: req.body.paid || false,
        shopId: req.user?.shopId || 1,
      };
      
      const sale = insertSaleSchema.parse(saleData);
      const newSale = await storage.createSale(sale);
      
      // Automatically send WhatsApp bill notification if customer has phone number
      try {
        const customer = await storage.getCustomer(newSale.customerId);
        
        if (customer && customer.mobile) {
          // Get all sales for this bill
          const allBillSales = await storage.getSalesByBillNo(billNo);
          
          // Build bill items
          const billItems = await Promise.all(
            allBillSales.map(async (s) => {
              const product = await storage.getProduct(s.productId);
              return {
                product,
                quantity: parseFloat(s.quantity),
                price: parseFloat(s.price),
                total: parseFloat(s.total)
              };
            })
          );
          
          // Calculate totals
          const totalBillAmount = allBillSales.reduce((sum, s) => sum + parseFloat(s.total), 0);
          const previousBalance = parseFloat(customer.currentBalance) - totalBillAmount;
          
          // Send WhatsApp notification in background (don't wait for it)
          const billData = {
            customer,
            billItems,
            total: totalBillAmount,
            billNo,
            previousBalance,
            totalCollected: 0
          };
          
          whatsAppManager.sendBillNotification(
            newSale.shopId,
            customer.mobile,
            billData
          ).catch(error => {
            console.error('WhatsApp bill notification failed (non-blocking):', error.message);
          });
          
          console.log(`WhatsApp bill notification queued for ${customer.name} (${customer.mobile})`);
        }
      } catch (whatsappError) {
        // Don't fail the sale if WhatsApp fails
        console.error('WhatsApp notification error (non-blocking):', whatsappError);
      }
      
      res.status(201).json(newSale);
    } catch (error) {
      console.error("Sale creation error:", error);
      res.status(400).json({ 
        message: "Invalid sale data", 
        details: error instanceof Error ? error.message : "Unknown error" 
      });
    }
  });

  // Send WhatsApp bill confirmation manually
  app.post("/api/sales/whatsapp-confirmation", async (req, res) => {
    try {
      const { billNo, language = 'english' } = req.body;
      
      if (!billNo) {
        return res.status(400).json({ success: false, error: "Bill number is required" });
      }

      // Get all sales for this bill
      const allBillSales = await storage.getSalesByBillNo(billNo);
      if (allBillSales.length === 0) {
        return res.status(404).json({ success: false, error: "Bill not found" });
      }

      // Get customer information from the first sale
      const customer = await storage.getCustomer(allBillSales[0].customerId);
      if (!customer) {
        return res.status(404).json({ success: false, error: "Customer not found" });
      }

      // Build bill items
      const billItems = await Promise.all(
        allBillSales.map(async (sale) => {
          const product = await storage.getProduct(sale.productId);
          return {
            product,
            quantity: parseFloat(sale.quantity),
            price: parseFloat(sale.price),
            total: parseFloat(sale.total)
          };
        })
      );

      // Calculate total bill amount
      const totalBillAmount = allBillSales.reduce((sum, sale) => sum + parseFloat(sale.total), 0);
      
      // Get customer's previous balance (before this bill)
      const previousBalance = parseFloat(customer.currentBalance) - totalBillAmount;

      // Send bill notification via WhatsApp using database settings
      const shopId = allBillSales[0].shopId;
      const billData = {
        customer,
        billItems,
        total: totalBillAmount,
        billNo,
        previousBalance,
        totalCollected: 0
      };
      const result = await whatsAppManager.sendBillNotification(
        shopId,
        customer.mobile,
        billData
      );

      if (result) {
        res.json({ success: true, message: "Bill confirmation sent successfully" });
      } else {
        res.status(500).json({ success: false, error: "Failed to send WhatsApp message" });
      }
    } catch (error) {
      console.error("WhatsApp confirmation error:", error);
      res.status(500).json({ 
        success: false, 
        error: error instanceof Error ? error.message : "Unknown error" 
      });
    }
  });

  // Send consolidated WhatsApp bill confirmation for daily customer sales
  app.post("/api/sales/whatsapp-confirmation-consolidated", async (req, res) => {
    try {
      const { customerId, date, language = 'tamil' } = req.body;
      
      if (!customerId || !date) {
        return res.status(400).json({ success: false, error: "Customer ID and date are required" });
      }

      // Get all sales for this customer on this date
      const allSales = await storage.getAllSales();
      const customerDaySales = allSales.filter(sale => {
        const saleDate = new Date(sale.saleDate).toISOString().split('T')[0];
        return sale.customerId === parseInt(customerId) && saleDate === date;
      });

      if (customerDaySales.length === 0) {
        return res.status(404).json({ success: false, error: "No sales found for this customer on this date" });
      }

      // Get customer information
      const customer = await storage.getCustomer(parseInt(customerId));
      if (!customer) {
        return res.status(404).json({ success: false, error: "Customer not found" });
      }

      // Build consolidated bill items
      const billItems = await Promise.all(
        customerDaySales.map(async (sale) => {
          const product = await storage.getProduct(sale.productId);
          return {
            product,
            quantity: parseFloat(sale.quantity),
            price: parseFloat(sale.price),
            total: parseFloat(sale.total)
          };
        })
      );

      // Calculate total bill amount for the day
      const totalBillAmount = customerDaySales.reduce((sum, sale) => sum + parseFloat(sale.total), 0);
      
      // Get today's collections for this customer (filter by date from all customer collections)
      const customerCollections = await storage.getCollectionsByCustomer(parseInt(customerId));
      const todayCollections = customerCollections.filter(collection => {
        const collectionDate = new Date(collection.collectionDate).toDateString();
        const targetDate = new Date(date).toDateString();
        return collectionDate === targetDate;
      });
      const todayCollectionsAmount = todayCollections.reduce((sum, collection) => sum + parseFloat(collection.amount), 0);
      
      // Calculate previous balance (customer balance before today's sales and collections)
      const currentBalance = parseFloat(customer.currentBalance);
      const previousBalance = currentBalance + todayCollectionsAmount - totalBillAmount;

      // Generate consolidated bill number from first sale
      const baseBillNo = customerDaySales[0].billNo.includes('-') 
        ? customerDaySales[0].billNo.split('-').slice(0, 2).join('-') 
        : customerDaySales[0].billNo;

      // Send consolidated bill notification via WhatsApp using database settings
      const shopId = customerDaySales[0].shopId;
      const billData = {
        customer,
        billItems,
        total: totalBillAmount,
        billNo: baseBillNo,
        previousBalance,
        totalCollected: todayCollectionsAmount
      };
      const result = await whatsAppManager.sendBillNotification(
        shopId,
        customer.mobile,
        billData
      );

      if (result) {
        res.json({ success: true, message: "Consolidated bill confirmation sent successfully" });
      } else {
        res.status(500).json({ success: false, error: "Failed to send WhatsApp message" });
      }
    } catch (error) {
      console.error("Consolidated WhatsApp confirmation error:", error);
      res.status(500).json({ 
        success: false, 
        error: error instanceof Error ? error.message : "Unknown error" 
      });
    }
  });

  // Send WhatsApp bill confirmation (legacy endpoint for bill template)
  app.post("/api/sales/whatsapp-confirmation-legacy", requireAuth, async (req, res) => {
    try {
      const { customer, billItems, total, billNo, language } = req.body;
      const shopId = req.user?.shopId || 1;
      
      if (!customer || !billItems || !total || !billNo) {
        return res.status(400).json({ error: "Missing required fields" });
      }

      // Use whatsAppManager to send bill confirmation with database settings
      const billData = {
        customer,
        billItems,
        total,
        billNo,
        previousBalance: 0,
        totalCollected: 0
      };
      
      const success = await whatsAppManager.sendBillNotification(
        shopId,
        customer.mobile,
        billData
      );

      res.json({ success, message: success ? "WhatsApp message sent" : "Failed to send WhatsApp message" });
    } catch (error) {
      console.error("WhatsApp confirmation error:", error);
      res.status(500).json({ error: "Failed to send WhatsApp confirmation" });
    }
  });

  // Collections routes
  app.get("/api/collections", requireAuth, async (req, res) => {
    try {
      const isSuperAdmin = req.user?.role === 'superadmin' || req.user?.role === 'super_admin';
      const shopId = isSuperAdmin
        ? ((req.session as any).selectedShopId || req.user?.shopId || undefined)
        : (req.user?.shopId || undefined);
      const collectionsList = await storage.getAllCollections(shopId);
      res.json(collectionsList);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch collections" });
    }
  });

  // Get specific collection by ID
  app.get("/api/collections/:id", requireAuth, async (req, res) => {
    try {
      const collectionId = parseInt(req.params.id);
      if (isNaN(collectionId)) {
        return res.status(400).json({ message: "Invalid collection ID" });
      }
      
      const collection = await storage.getCollection(collectionId);
      if (!collection) {
        return res.status(404).json({ message: "Collection not found" });
      }
      
      res.json(collection);
    } catch (error) {
      console.error("Error fetching collection:", error);
      res.status(500).json({ message: "Failed to fetch collection" });
    }
  });

  app.post("/api/collections", requireAuth, async (req, res) => {
    try {
      const collectionData = {
        shopId: req.body.shopId || req.user?.shopId || 1,
        customerId: parseInt(req.body.customerId),
        placeId: req.body.placeId ? parseInt(req.body.placeId) : null,
        amount: req.body.amount.toString(),
        paymentType: req.body.paymentType || "cash",
        collectionDate: new Date(req.body.collectionDate),
        notes: req.body.notes || null,
      };
      
      const collection = insertCollectionSchema.parse(collectionData);
      const newCollection = await storage.createCollection(collection);
      
      // WhatsApp notification is now sent manually from the frontend via /api/collections/whatsapp-confirmation
      // This was removed to prevent duplicate messages
      
      res.status(201).json(newCollection);
    } catch (error) {
      console.error("Collection creation error:", error);
      res.status(400).json({ 
        message: "Invalid collection data",
        details: error instanceof Error ? error.message : "Unknown error"
      });
    }
  });

  // Update collection
  app.patch("/api/collections/:id", requireAuth, async (req, res) => {
    try {
      const collectionId = parseInt(req.params.id);
      const updates = req.body;
      
      // Validate the updates
      const validatedUpdates = insertCollectionSchema.partial().parse(updates);
      
      const updatedCollection = await storage.updateCollection(collectionId, validatedUpdates);
      
      if (!updatedCollection) {
        return res.status(404).json({ message: "Collection not found" });
      }
      
      res.json(updatedCollection);
    } catch (error) {
      console.error("Error updating collection:", error);
      res.status(500).json({ message: "Failed to update collection" });
    }
  });

  // Update collection (PUT method for compatibility)
  app.put("/api/collections/:id", requireAuth, async (req, res) => {
    try {
      const collectionId = parseInt(req.params.id);
      const updates = req.body;
      
      // Validate the updates
      const validatedUpdates = insertCollectionSchema.partial().parse(updates);
      
      const updatedCollection = await storage.updateCollection(collectionId, validatedUpdates);
      
      if (!updatedCollection) {
        return res.status(404).json({ message: "Collection not found" });
      }
      
      res.json(updatedCollection);
    } catch (error) {
      console.error("Error updating collection:", error);
      res.status(500).json({ message: "Failed to update collection" });
    }
  });

  // Delete collection
  app.delete("/api/collections/:id", requireAuth, async (req, res) => {
    try {
      const collectionId = parseInt(req.params.id);
      const deleted = await storage.deleteCollection(collectionId);
      
      if (!deleted) {
        return res.status(404).json({ message: "Collection not found" });
      }
      
      res.json({ message: "Collection deleted successfully" });
    } catch (error) {
      console.error("Error deleting collection:", error);
      res.status(500).json({ message: "Failed to delete collection" });
    }
  });

  // Test image-based WhatsApp notification endpoint
  app.post("/api/test/whatsapp-image", async (req, res) => {
    try {
      const testBillData = {
        customer: {
          id: 1,
          name: "Test Customer",
          mobile: "919994646156"
        } as any,
        billItems: [
          {
            product: { tamilName: "சங்கரா", englishName: "Sankara" },
            quantity: 2.5,
            price: 150.00,
            total: 375.00
          }
        ],
        total: 375.00,
        billNo: "TEST-001",
        date: new Date().toLocaleDateString(),
        previousBalance: 500.00,
        currentBalance: 875.00
      };

      const billData = {
        customer: testBillData.customer,
        billItems: testBillData.billItems,
        total: testBillData.total,
        billNo: testBillData.billNo,
        previousBalance: testBillData.previousBalance || 0,
        totalCollected: 0
      };
      const result = await whatsAppManager.sendBillNotification(1, testBillData.customer.mobile, billData);

      res.json({ 
        success: result, 
        imageUrl: undefined,
        message: result ? "Image-based WhatsApp notification sent successfully" : "Failed to send notification"
      });
    } catch (error) {
      console.error("Test WhatsApp image error:", error);
      res.status(500).json({ 
        success: false,
        error: error instanceof Error ? error.message : "Unknown error"
      });
    }
  });

  // Send WhatsApp collection confirmation
  app.post("/api/collections/whatsapp-confirmation", requireAuth, async (req, res) => {
    try {
      const { customer, collectionAmount, remainingBalance, receiptNo, paymentType, language } = req.body;
      const shopId = req.user?.shopId || customer?.shopId || 1;
      
      if (!customer || !collectionAmount) {
        return res.status(400).json({ error: "Missing required fields" });
      }

      const collectionData = {
        customer,
        amount: parseFloat(collectionAmount),
        remainingBalance: parseFloat(remainingBalance || 0),
        paymentType: paymentType || 'Cash',
        receiptNo: receiptNo || ''
      };
      const success = await whatsAppManager.sendCollectionConfirmation(shopId, customer.mobile, collectionData);

      res.json({ success, message: success ? "WhatsApp message sent" : "Failed to send WhatsApp message" });
    } catch (error) {
      console.error("WhatsApp collection confirmation error:", error);
      res.status(500).json({ error: "Failed to send WhatsApp confirmation" });
    }
  });

  // Send SMS payment reminder
  app.post("/api/customers/sms-payment-reminder", requireAuth, async (req, res) => {
    try {
      const { customerId, language = 'tamil' } = req.body;
      
      if (!customerId) {
        return res.status(400).json({ error: "Customer ID is required" });
      }

      const customer = await storage.getCustomer(parseInt(customerId));
      if (!customer) {
        return res.status(404).json({ error: "Customer not found" });
      }

      const outstandingAmount = parseFloat(customer.currentBalance || '0');
      const shopId = req.user?.shopId || customer.shopId || 1;
      
      // Get place's English name
      let placeEnglishName = '';
      if (customer.placeId) {
        const place = await storage.getPlace(customer.placeId);
        placeEnglishName = place?.englishName || '';
      }

      // Send payment reminder via WhatsApp using proper template
      const result = await whatsAppManager.sendPaymentReminder(
        shopId,
        customer.mobile,
        customer.name,
        customer.englishName || customer.name,
        placeEnglishName,
        outstandingAmount,
        language
      );

      res.json({ 
        success: result, 
        message: result ? 
          `Payment reminder sent via WhatsApp` : 
          "Failed to send payment reminder via WhatsApp",
        details: { whatsapp: result }
      });
    } catch (error) {
      console.error("Payment reminder error:", error);
      res.status(500).json({ error: "Failed to send payment reminder" });
    }
  });

  // Send WhatsApp payment reminder
  app.post("/api/customers/payment-reminder", requireAuth, async (req, res) => {
    try {
      const { customerId, language = 'tamil' } = req.body;
      const shopId = req.user?.shopId || 1;
      
      if (!customerId) {
        return res.status(400).json({ error: "Customer ID is required" });
      }

      const customer = await storage.getCustomer(parseInt(customerId));
      if (!customer) {
        return res.status(404).json({ error: "Customer not found" });
      }

      const outstandingAmount = parseFloat(customer.currentBalance || '0');
      
      // Get place's English name
      let placeEnglishName = '';
      if (customer.placeId) {
        const place = await storage.getPlace(customer.placeId);
        placeEnglishName = place?.englishName || '';
      }

      const success = await whatsAppManager.sendPaymentReminder(
        shopId,
        customer.mobile,
        customer.name,
        customer.englishName || customer.name,
        placeEnglishName,
        outstandingAmount,
        language
      );

      res.json({ success, message: success ? "Payment reminder sent" : "Failed to send payment reminder" });
    } catch (error) {
      console.error("WhatsApp payment reminder error:", error);
      res.status(500).json({ error: "Failed to send payment reminder" });
    }
  });

  // Test WhatsApp reminder functionality (debug endpoint)
  app.post("/api/test-whatsapp-reminder", async (req, res) => {
    try {
      const { phoneNumber, customerName = "Test Customer", amount = 1000 } = req.body;
      
      if (!phoneNumber) {
        return res.status(400).json({ error: "Phone number is required" });
      }

      console.log(`Testing WhatsApp reminder to ${phoneNumber} for customer ${customerName} with amount ₹${amount}`);

      // Create a test customer object
      const testCustomer = {
        id: 999,
        name: customerName,
        englishName: customerName,
        mobile: phoneNumber,
        currentBalance: amount
      };

      // Test WhatsApp reminder using database settings
      const result = await whatsAppManager.sendCustomMessage(
        1,
        phoneNumber,
        `Test Payment Reminder: Outstanding balance ₹${amount.toFixed(2)}`
      );

      res.json({ 
        success: result, 
        message: result ? 
          `WhatsApp reminder sent successfully to ${phoneNumber}` : 
          "Failed to send WhatsApp reminder",
        testCustomer
      });
    } catch (error) {
      console.error("Test WhatsApp reminder error:", error);
      res.status(500).json({ 
        error: "Failed to test WhatsApp reminder", 
        details: error.message,
        mtechConfigured: !!(process.env.MTECH_INSTANCE_ID && process.env.MTECH_ACCESS_TOKEN)
      });
    }
  });

  // Send bulk SMS payment reminders
  app.post("/api/customers/bulk-sms-reminders", requireAuth, async (req, res) => {
    try {
      const { customerIds, language = 'english', minOutstanding = 0 } = req.body;
      
      if (!customerIds || !Array.isArray(customerIds)) {
        return res.status(400).json({ error: "Customer IDs array is required" });
      }

      const customers = [];
      console.log(`Processing ${customerIds.length} customer IDs for bulk reminders...`);
      
      for (const id of customerIds) {
        const customer = await storage.getCustomer(parseInt(id));
        if (customer) {
          const outstandingAmount = parseFloat(customer.currentBalance || '0');
          console.log(`Customer ${customer.name}: Balance ₹${outstandingAmount}, Minimum ₹${minOutstanding}, Mobile: ${customer.mobile}`);
          
          if (outstandingAmount >= minOutstanding) {
            customers.push({
              customer,
              amount: outstandingAmount,
              daysOverdue: 0 // Can be calculated based on payment history
            });
            console.log(`✅ Added ${customer.name} to reminder list`);
          } else {
            console.log(`❌ Skipped ${customer.name} - balance below minimum`);
          }
        } else {
          console.log(`❌ Customer not found for ID: ${id}`);
        }
      }

      // Handle case where no customers meet the criteria
      if (customers.length === 0) {
        return res.json({ 
          success: false,
          message: `No customers found with outstanding balance >= Rs${minOutstanding}`,
          details: { success: 0, failed: 0 }
        });
      }

      // Send bulk payment reminders via WhatsApp using proper template
      const shopId = req.user?.shopId || 1;
      let successCount = 0;
      let failedCount = 0;
      
      for (const customerData of customers) {
        try {
          const result = await whatsAppManager.sendPaymentReminder(
            shopId,
            customerData.customer.mobile,
            customerData.customer.name,
            customerData.amount,
            language
          );
          if (result) {
            successCount++;
            console.log(`✅ Sent payment reminder to ${customerData.customer.name}`);
          } else {
            failedCount++;
            console.log(`❌ Failed to send reminder to ${customerData.customer.name}`);
          }
        } catch (error) {
          console.error(`Failed to send reminder to ${customerData.customer.name}:`, error);
          failedCount++;
        }
      }
      
      const result = { success: successCount, failed: failedCount };
      
      res.json({ 
        success: result.success > 0,
        message: result.success > 0 ? 
          `Sent ${result.success} WhatsApp reminders successfully` :
          `Failed to send WhatsApp reminders`,
        details: {
          total: { success: result.success, failed: result.failed }
        }
      });
    } catch (error) {
      console.error("Bulk SMS payment reminder error:", error);
      res.status(500).json({ error: "Failed to send bulk SMS reminders" });
    }
  });

  // Send daily sales report SMS
  app.post("/api/reports/daily-sms", requireAuth, async (req, res) => {
    try {
      const { adminMobile, language = 'english' } = req.body;
      
      if (!adminMobile) {
        return res.status(400).json({ error: "Admin mobile number is required" });
      }

      // Get today's sales and collections
      const today = new Date();
      const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000);

      const todaySales = await storage.getSalesByDateRange(startOfDay, endOfDay);
      const todayCollections = await storage.getCollectionsByDateRange(startOfDay, endOfDay);
      
      const totalSales = todaySales.reduce((sum, sale) => sum + parseFloat(sale.total), 0);
      const totalCollections = todayCollections.reduce((sum, col) => sum + parseFloat(col.amount), 0);
      
      // Calculate total outstanding from all customers
      const allCustomers = await storage.getAllCustomers();
      const totalOutstanding = allCustomers.reduce((sum, customer) => sum + parseFloat(customer.currentBalance || '0'), 0);

      // Send daily report via WhatsApp using database settings
      const shopId = req.user?.shopId || 1;
      const reportMessage = `📊 Daily Report for ${today.toLocaleDateString()}
      
Sales Today: ${todaySales.length} (₹${totalSales.toFixed(2)})
Collections: ${todayCollections.length} (₹${totalCollections.toFixed(2)})
Outstanding: ₹${totalOutstanding.toFixed(2)}`;

      const result = await whatsAppManager.sendCustomMessage(shopId, adminMobile, reportMessage);

      res.json({ 
        success: result, 
        message: result ? 
          `Daily report sent via WhatsApp` : 
          "Failed to send daily report via WhatsApp",
        details: { whatsapp: result }
      });
    } catch (error) {
      console.error("Daily SMS report error:", error);
      res.status(500).json({ error: "Failed to send daily SMS report" });
    }
  });

  // WhatsApp Template Management API
  app.get("/api/whatsapp-templates", requireAuth, async (req, res) => {
    try {
      const templates = templateStorage.getAllTemplates();
      res.json(templates);
    } catch (error) {
      console.error("Error fetching WhatsApp templates:", error);
      res.status(500).json({ error: "Failed to fetch WhatsApp templates" });
    }
  });

  app.post("/api/whatsapp-templates/save", requireAuth, async (req, res) => {
    try {
      const { templateId, language, content } = req.body;
      
      if (!templateId || !language || !content) {
        return res.status(400).json({ error: "Missing required fields" });
      }

      // Save to template storage
      templateStorage.saveTemplate(templateId, language, content);

      res.json({ 
        success: true, 
        message: `Template ${templateId} saved successfully for ${language}` 
      });
    } catch (error) {
      console.error("Error saving WhatsApp template:", error);
      res.status(500).json({ error: "Failed to save WhatsApp template" });
    }
  });

  app.post("/api/whatsapp-templates/test", requireAuth, async (req, res) => {
    try {
      const { template, language, mobile, testData } = req.body;
      
      if (!template || !mobile) {
        return res.status(400).json({ error: "Template and mobile number are required" });
      }

      // Process template using template storage
      const processedTemplate = templateStorage.processTemplate(template, testData || {});

      // Send test message using database settings
      const shopId = req.user?.shopId || 1;
      const result = await whatsAppManager.sendCustomMessage(shopId, mobile, processedTemplate);

      res.json({ 
        success: result, 
        message: result ? 
          `Test message sent successfully to ${mobile}` : 
          "Failed to send test message"
      });
    } catch (error) {
      console.error("Error testing WhatsApp template:", error);
      res.status(500).json({ error: "Failed to test WhatsApp template" });
    }
  });

  // Test SMS and WhatsApp sending via MTech - for debugging delivery issues
  app.post("/api/test-sms", requireAuth, async (req, res) => {
    try {
      const { mobile, message = "Hello! This is a test message from KMM Fish Trading System. If you receive this, WhatsApp notifications are working correctly." } = req.body;
      
      if (!mobile) {
        return res.status(400).json({ error: "Mobile number is required" });
      }

      console.log(`Testing WhatsApp template with mobile: ${mobile}`);

      // Test WhatsApp message using database settings
      const shopId = req.user?.shopId || 1;
      const result = await whatsAppManager.sendCustomMessage(shopId, mobile, message);
      
      res.json({ 
        success: result, 
        message: result ? 
          `Test WhatsApp message sent successfully. Check your WhatsApp for delivery!` : 
          "Failed to send test WhatsApp message",
        mobile: mobile,
        details: { 
          whatsapp: result
        }
      });
    } catch (error) {
      console.error("Test message error:", error);
      res.status(500).json({ error: "Failed to send test message" });
    }
  });

  // Reports routes
  app.get("/api/reports/sales", async (req, res) => {
    try {
      const { startDate, endDate } = req.query;
      if (startDate && endDate) {
        const sales = await storage.getSalesByDateRange(
          new Date(startDate as string),
          new Date(endDate as string)
        );
        res.json(sales);
      } else {
        const sales = await storage.getAllSales();
        res.json(sales);
      }
    } catch (error) {
      res.status(500).json({ message: "Failed to generate sales report" });
    }
  });

  app.get("/api/reports/collections", async (req, res) => {
    try {
      const { startDate, endDate } = req.query;
      if (startDate && endDate) {
        const collections = await storage.getCollectionsByDateRange(
          new Date(startDate as string),
          new Date(endDate as string)
        );
        res.json(collections);
      } else {
        const collections = await storage.getAllCollections();
        res.json(collections);
      }
    } catch (error) {
      res.status(500).json({ message: "Failed to generate collections report" });
    }
  });

  // WhatsApp notification endpoint
  app.post("/api/whatsapp/send", async (req, res) => {
    try {
      const { to, message } = req.body;
      
      // Mock WhatsApp integration - replace with actual Twilio implementation
      console.log(`Sending WhatsApp to ${to}: ${message}`);
      
      // In production, use Twilio API:
      // const twilioClient = require('twilio')(accountSid, authToken);
      // await twilioClient.messages.create({
      //   from: 'whatsapp:+14155238886',
      //   to: `whatsapp:${to}`,
      //   body: message
      // });
      
      res.json({ success: true, message: "WhatsApp notification sent" });
    } catch (error) {
      res.status(500).json({ message: "Failed to send WhatsApp notification" });
    }
  });

  // OCR routes
  app.post("/api/ocr/analyze-sales", async (req, res) => {
    try {
      const { image, language } = req.body;
      
      if (!image) {
        return res.status(400).json({ error: "No image provided" });
      }

      const Anthropic = (await import('@anthropic-ai/sdk')).default;
      const anthropic = new Anthropic({
        apiKey: process.env.ANTHROPIC_API_KEY,
      });

      const prompt = language === "tamil" 
        ? `இந்த படத்தில் உள்ள விற்பனை தகவல்களை பகுப்பாய்வு செய்து JSON வடிவத்தில் பதிலளிக்கவும். பின்வரும் தகவல்களை பிரித்தெடுக்கவும்:
1. தயாரிப்பு பெயர்கள் (தமிழ் மற்றும் ஆங்கிலத்தில்)
2. அளவுகள் (கிலோ, கிராம் போன்றவை)
3. விலைகள் (ரூபாய்)
4. மொத்த தொகைகள்
5. நம்பிக்கை மதிப்பீடு (0-1)

மீன் விற்பனை தொடர்பான தகவல்களில் கவனம் செலுத்தவும். பொதுவான மீன் வகைகள்: சங்கரா, நெத்திலி, ஆயில், சாளை, கானாங்கெளுத்தி போன்றவை.`
        : `Analyze this sales document image and extract sales information in JSON format. Extract:
1. Product names (in Tamil and English if available)
2. Quantities (kg, grams, pieces)
3. Unit prices (in rupees)
4. Total amounts
5. Confidence scores (0-1)

Focus on fish trading related information. Common fish types include: sankara, nethili, aayal, saalai, kanankeluthi, etc.`;

      const response = await anthropic.messages.create({
        model: "claude-sonnet-4-20250514",
        max_tokens: 2000,
        messages: [{
          role: "user",
          content: [
            {
              type: "text",
              text: `${prompt}

Please respond with a JSON object in this exact format:
{
  "supplierInfo": "Customer/supplier name (e.g., AVM FISH)",
  "billNumber": "Bill number",
  "date": "Date in DD-MM-YYYY format", 
  "totalAmount": "Overall bill amount",
  "items": [
    {
      "productName": "Fish name from Particulars column",
      "quantity": "Weight from Total Wgt column", 
      "rate": "Rate from Rate column (price per kg)",
      "amount": "Amount from Amount column",
      "confidence": 0.95
    }
  ],
  "rawText": "All text extracted from image"
}`
            },
            {
              type: "image",
              source: {
                type: "base64",
                media_type: "image/jpeg",
                data: image
              }
            }
          ]
        }]
      });

      let result;
      try {
        result = JSON.parse(response.content[0].text);
      } catch (parseError) {
        // If JSON parsing fails, create a basic response
        result = {
          items: [],
          rawText: response.content[0].text,
          error: "Could not parse structured data from OCR response"
        };
      }

      res.json(result);
    } catch (error) {
      console.error("OCR analysis error:", error);
      res.status(500).json({ 
        error: "OCR analysis failed",
        details: error instanceof Error ? error.message : "Unknown error"
      });
    }
  });

  // OCR Purchase processing route
  app.post("/api/ocr/purchase", async (req, res) => {
    try {
      if (!process.env.ANTHROPIC_API_KEY) {
        return res.status(500).json({ error: "Anthropic API key not configured" });
      }

      const { image, language = "english" } = req.body;
      if (!image) {
        return res.status(400).json({ error: "Image data is required" });
      }

      const Anthropic = (await import('@anthropic-ai/sdk')).default;
      const anthropic = new Anthropic({
        apiKey: process.env.ANTHROPIC_API_KEY,
      });

      const prompt = language === "tamil" 
        ? `இந்த படத்தில் உள்ள கொள்முதல் ரசீது தகவல்களை பகுப்பாய்வு செய்து JSON வடிவத்தில் பதிலளிக்கவும். பின்வரும் தகவல்களை பிரித்தெடுக்கவும்:
1. தயாரிப்பு பெயர்கள் (தமிழ் மற்றும் ஆங்கிலத்தில்)
2. அளவுகள் (கிலோ, கிராம் போன்றவை)
3. விலைகள் (ரூபாய்)
4. மொத்த தொகைகள்
5. விநியோகஸ்தர் தகவல்
6. பில் எண் மற்றும் தேதி
7. நம்பிக்கை மதிப்பீடு (0-1)

மீன் கொள்முதல் தொடர்பான தகவல்களில் கவனம் செலுத்தவும். பொதுவான மீன் வகைகள்: சங்கரா, நெத்திலி, ஆயில், சாளை, கானாங்கெளுத்தி போன்றவை.`
        : `Analyze this fish trading purchase receipt/bill and extract information in JSON format. This appears to be from K.M.M. TRADERS or similar fish commission agents.

**Bill Structure Pattern:**
- Header: Company name, customer name, bill number, date
- Columns: Lot, Rate, Particulars (fish name), Box, Kilo, Total Wgt, Amount
- Items: Each row has: Rate (price per kg), Fish name, Weight in kg, Total amount

**Fish Name Mappings (Tamil to English):**
- RAAL = Red Snapper
- OOLEY/OOLI = Pomfret varieties
- NANDU = Crab varieties  
- SANKARA = Sankara fish
- PAARAI = Trevally
- ARANNA = King fish varieties
- NETHILI = Anchovy
- VAAVAL = Bat fish
- KILAATHI = Small variety fish

**Extract:**
1. Supplier: Customer name (e.g., "AVM FISH")
2. Bill number and date 
3. For each fish item row:
   - Fish name from "Particulars" column
   - Rate from "Rate" column (price per kg)
   - Weight from "Total Wgt" column
   - Amount from "Amount" column
4. Overall totals if mentioned

**Important:** Focus only on fish item rows, skip headers/footers/summary sections.`;

      const response = await anthropic.messages.create({
        model: "claude-sonnet-4-20250514",
        max_tokens: 2000,
        messages: [{
          role: "user",
          content: [
            {
              type: "text",
              text: `${prompt}

Please respond with a JSON object in this format:
{
  "items": [
    {
      "productName": "Fish name",
      "quantity": "2.5",
      "rate": "150.00",
      "amount": "375.00",
      "confidence": 0.95
    }
  ],
  "supplierInfo": "Supplier name and details",
  "billNumber": "Bill/Invoice number",
  "date": "Date if found",
  "totalAmount": "Total amount",
  "rawText": "All text found in the image"
}`
            },
            {
              type: "image",
              source: {
                type: "base64",
                media_type: "image/jpeg",
                data: image
              }
            }
          ]
        }]
      });

      let result;
      try {
        result = JSON.parse(response.content[0].text);
      } catch (parseError) {
        // If JSON parsing fails, create a basic response
        result = {
          items: [],
          rawText: response.content[0].text,
          error: "Could not parse structured data from OCR response"
        };
      }

      res.json(result);
    } catch (error) {
      console.error("OCR purchase analysis error:", error);
      res.status(500).json({ 
        error: "OCR purchase analysis failed",
        details: error instanceof Error ? error.message : "Unknown error"
      });
    }
  });

  // Purchase Voucher routes
  app.get("/api/purchase-vouchers", requireAuth, async (req: any, res: Response) => {
    try {
      const user = req.user as any;
      const userShop = await storage.getUserShop(user.id);
      
      if (!userShop) {
        return res.status(400).json({ error: "User not associated with any shop" });
      }

      const vouchers = await storage.getAllPurchaseVouchers(userShop.id);
      res.json(vouchers);
    } catch (error) {
      console.error("Error fetching purchase vouchers:", error);
      res.status(500).json({ message: "Failed to fetch purchase vouchers" });
    }
  });

  app.post("/api/purchase-vouchers", requireAuth, async (req: any, res: Response) => {
    try {
      const user = req.user as any;
      const userShop = await storage.getUserShop(user.id);
      
      if (!userShop) {
        return res.status(400).json({ error: "User not associated with any shop" });
      }

      const voucherData = {
        shopId: userShop.id,
        voucherDate: new Date(req.body.voucherDate),
        partyId: Number(req.body.partyId),
        productId: Number(req.body.productId),
        estimatedQuantity: req.body.estimatedQuantity.toString(),
        estimatedPrice: req.body.estimatedPrice.toString(),
        estimatedTotal: req.body.estimatedTotal.toString(),
      };

      const voucher = await storage.createPurchaseVoucher(voucherData);
      res.status(201).json(voucher);
    } catch (error) {
      console.error("Error creating purchase voucher:", error);
      res.status(500).json({ error: "Failed to create purchase voucher" });
    }
  });

  // Update purchase voucher
  app.put("/api/purchase-vouchers/:id", requireAuth, async (req: any, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (isNaN(id)) {
        return res.status(400).json({ error: "Invalid voucher ID" });
      }

      const updates = {
        partyId: req.body.partyId ? parseInt(req.body.partyId) : undefined,
        productId: req.body.productId ? parseInt(req.body.productId) : undefined,
        estimatedQuantity: req.body.estimatedQuantity ? parseFloat(req.body.estimatedQuantity) : undefined,
        estimatedPrice: req.body.estimatedPrice ? parseFloat(req.body.estimatedPrice) : undefined,
        estimatedTotal: req.body.estimatedTotal ? parseFloat(req.body.estimatedTotal) : undefined,
        voucherDate: req.body.voucherDate ? new Date(req.body.voucherDate) : undefined,
      };

      // Remove undefined values
      Object.keys(updates).forEach(key => {
        if (updates[key as keyof typeof updates] === undefined) {
          delete updates[key as keyof typeof updates];
        }
      });

      const updatedVoucher = await storage.updatePurchaseVoucher(id, updates);
      if (!updatedVoucher) {
        return res.status(404).json({ message: "Purchase voucher not found" });
      }

      res.json(updatedVoucher);
    } catch (error) {
      console.error("Error updating purchase voucher:", error);
      res.status(500).json({ message: "Failed to update purchase voucher" });
    }
  });

  // Close purchase voucher (set isActive to false)
  app.put("/api/purchase-vouchers/:id/close", requireAuth, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) {
        return res.status(400).json({ error: "Invalid voucher ID" });
      }

      const closedVoucher = await storage.closePurchaseVoucher(id);
      if (!closedVoucher) {
        return res.status(404).json({ message: "Purchase voucher not found" });
      }

      res.json(closedVoucher);
    } catch (error) {
      console.error("Error closing purchase voucher:", error);
      res.status(500).json({ message: "Failed to close purchase voucher" });
    }
  });

  // Sales by party endpoint for supplier bills
  app.get("/api/sales/party/:partyId", requireAuth, async (req: Request, res: Response) => {
    try {
      const partyId = parseInt(req.params.partyId);
      if (isNaN(partyId)) {
        return res.status(400).json({ error: "Invalid party ID" });
      }

      const sales = await storage.getSalesByPartyProduct(partyId, 0); // Get all products for this party
      const allSales = await storage.getAllSales();
      const partySales = allSales.filter(sale => sale.partyId === partyId);
      
      res.json(partySales);
    } catch (error) {
      console.error("Error fetching party sales:", error);
      res.status(500).json({ message: "Failed to fetch party sales" });
    }
  });

  // Unbilled sales by party endpoint for supplier bills
  app.get("/api/sales/party/:partyId/unbilled", requireAuth, async (req: Request, res: Response) => {
    try {
      const partyId = parseInt(req.params.partyId);
      if (isNaN(partyId)) {
        return res.status(400).json({ error: "Invalid party ID" });
      }

      const unbilledSales = await storage.getUnbilledSalesByParty(partyId);
      res.json(unbilledSales);
    } catch (error) {
      console.error("Error fetching unbilled party sales:", error);
      res.status(500).json({ message: "Failed to fetch unbilled party sales" });
    }
  });

  // Mark sales as billed and close related vouchers (Complete Sale Workflow)
  app.post("/api/sales/mark-billed", requireAuth, async (req: Request, res: Response) => {
    try {
      const { saleIds, billDate } = req.body;
      
      if (!saleIds || !Array.isArray(saleIds) || !billDate) {
        return res.status(400).json({ error: "Sale IDs array and bill date required" });
      }

      // Step 1: Mark sales as billed
      await storage.markSalesAsBilled(saleIds, billDate);
      
      // Step 2: Get the sales that were just billed
      const allSales = await storage.getAllSales();
      const billedSales = allSales.filter(sale => saleIds.includes(sale.id));
      
      // Step 3: Close related vouchers for each unique party
      const uniquePartyIds = [...new Set(billedSales.map(sale => sale.partyId))];
      
      for (const partyId of uniquePartyIds) {
        // Get all active vouchers for this party
        const activeVouchers = await storage.getActivePurchaseVouchersByParty(partyId);
        
        // Close all vouchers for this party since we've generated a bill
        for (const voucher of activeVouchers) {
          await storage.closePurchaseVoucher(voucher.id);
          console.log(`Closed voucher ${voucher.id} for party ${partyId} - Sale completed`);
        }
      }
      
      console.log(`Completed sale workflow: Marked ${saleIds.length} sales as billed and closed vouchers for parties: ${uniquePartyIds.join(', ')}`);
      
      res.json({ 
        success: true, 
        message: "Sales marked as billed and vouchers closed", 
        closedVouchersForParties: uniquePartyIds.length 
      });
    } catch (error) {
      console.error("Error completing sale workflow:", error);
      res.status(500).json({ message: "Failed to complete sale workflow" });
    }
  });

  // Update sale route
  app.put("/api/sales/:id", requireAuth, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) {
        console.error("Invalid sale ID:", req.params.id);
        return res.status(400).json({ error: "Invalid sale ID" });
      }

      console.log(`Updating sale ${id} with data:`, req.body);

      // Validate and convert numeric fields to strings for database storage
      const updates: any = { ...req.body };
      
      if (updates.quantity !== undefined) {
        const qty = parseFloat(updates.quantity);
        if (isNaN(qty) || qty < 0) {
          return res.status(400).json({ error: "Invalid quantity value" });
        }
        updates.quantity = qty.toString();
      }

      if (updates.price !== undefined) {
        const price = parseFloat(updates.price);
        if (isNaN(price) || price < 0) {
          return res.status(400).json({ error: "Invalid price value" });
        }
        updates.price = price.toString();
      }

      if (updates.total !== undefined) {
        const total = parseFloat(updates.total);
        if (isNaN(total) || total < 0) {
          return res.status(400).json({ error: "Invalid total value" });
        }
        updates.total = total.toString();
      }

      const updatedSale = await storage.updateSale(id, updates);
      if (!updatedSale) {
        console.error(`Sale not found with ID: ${id}`);
        return res.status(404).json({ message: "Sale not found" });
      }

      console.log(`Successfully updated sale ${id}:`, updatedSale);
      res.json(updatedSale);
    } catch (error) {
      console.error("Error updating sale:", error);
      res.status(500).json({ message: "Failed to update sale", error: error instanceof Error ? error.message : String(error) });
    }
  });

  // Delete sale route
  app.delete("/api/sales/:id", requireAuth, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) {
        return res.status(400).json({ error: "Invalid sale ID" });
      }

      const deleted = await storage.deleteSale(id);
      if (!deleted) {
        return res.status(404).json({ message: "Sale not found" });
      }

      res.json({ success: true, message: "Sale deleted successfully" });
    } catch (error) {
      console.error("Error deleting sale:", error);
      res.status(500).json({ message: "Failed to delete sale" });
    }
  });

  // Supplier Payment routes
  app.get("/api/supplier-payments", requireAuth, async (req, res) => {
    try {
      const shopId = req.user?.shopId;
      const payments = await storage.getAllSupplierPayments(shopId);
      res.json(payments);
    } catch (error) {
      console.error("Error fetching supplier payments:", error);
      res.status(500).json({ message: "Failed to fetch supplier payments" });
    }
  });

  app.post("/api/supplier-payments", requireAuth, async (req, res) => {
    try {
      const paymentData = {
        shopId: req.user?.shopId || 1,
        partyId: parseInt(req.body.partyId),
        amount: req.body.amount.toString(),
        paymentDate: new Date(req.body.paymentDate),
        paymentMethod: req.body.paymentMethod || "cash",
        notes: req.body.notes || null,
      };
      
      const payment = insertSupplierPaymentSchema.parse(paymentData);
      const newPayment = await storage.createSupplierPayment(payment);
      res.status(201).json(newPayment);
    } catch (error) {
      console.error("Supplier payment creation error:", error);
      res.status(400).json({ 
        message: "Invalid payment data",
        details: error instanceof Error ? error.message : "Unknown error"
      });
    }
  });

  app.get("/api/supplier-payments/party/:partyId", requireAuth, async (req, res) => {
    try {
      const partyId = parseInt(req.params.partyId);
      const payments = await storage.getSupplierPaymentsByParty(partyId);
      res.json(payments);
    } catch (error) {
      console.error("Error fetching supplier payments by party:", error);
      res.status(500).json({ message: "Failed to fetch supplier payments" });
    }
  });

  // Get next bill number
  app.get("/api/bill-number/:billType", requireAuth, async (req, res) => {
    try {
      const { billType } = req.params;
      const shopId = parseInt(req.query.shopId as string) || 1;
      const prefix = req.query.prefix as string;

      const billNumber = await storage.getNextBillNumber(shopId, billType, prefix);
      res.json({ billNumber });
    } catch (error) {
      console.error("Error generating bill number:", error);
      res.status(500).json({ message: "Failed to generate bill number" });
    }
  });

  // Generate Tamil PDF reports with proper Unicode support
  app.post("/api/generate-tamil-pdf", requireAuth, async (req, res) => {
    try {
      const { reportType, data, title, html, filename } = req.body;
      
      let htmlContent = '';
      
      if (reportType === 'net-balance') {
        htmlContent = createNetBalanceReportHTML(data);
      } else if (reportType === 'customer-history') {
        // Use provided HTML content for customer history
        htmlContent = html || '';
      } else if (reportType === 'customer-wise-sales') {
        // Use provided HTML content for customer-wise sales
        htmlContent = html || createCustomerWiseSalesReportHTML(data);
      } else if (html) {
        // Generic HTML content provided directly
        htmlContent = html;
      } else {
        return res.status(400).json({ message: "Unsupported report type" });
      }
      
      // Generate PDF using Puppeteer with Tamil font support
      const pdfBuffer = await generateTamilPDF(htmlContent, filename || `${reportType}-report.pdf`);
      
      // Set headers for PDF download
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename || `${reportType}-report.pdf`}"`);
      res.setHeader('Content-Length', pdfBuffer.length);
      
      // Send PDF
      res.send(pdfBuffer);
      
    } catch (error) {
      console.error("Error generating Tamil PDF:", error);
      res.status(500).json({ message: "Failed to generate PDF" });
    }
  });

  // Test WhatsApp service endpoint
  app.post("/api/test-whatsapp", requireAuth, async (req, res) => {
    try {
      const { mobile, message } = req.body;
      const shopId = req.user?.shopId || 1;
      
      if (!mobile) {
        return res.status(400).json({ error: "Mobile number is required" });
      }

      const testMessage = message || "🐟 *KMM FISH TRADERS* 🐟\n\nTest message - WhatsApp service is working!\n\n📞 Contact: 7010923391\n🏪 KMM FISH TRADERS";
      
      // Use whatsAppManager to get the configured provider
      const success = await whatsAppManager.sendCustomMessage(shopId, mobile, testMessage);

      res.json({ 
        success, 
        message: success ? "Test WhatsApp message sent successfully" : "Failed to send test WhatsApp message",
        mobile: mobile
      });
    } catch (error) {
      console.error("Test WhatsApp error:", error);
      res.status(500).json({ error: "Failed to test WhatsApp service" });
    }
  });

  // File parsing endpoint for bank statements (PDF, CSV, XLS)
  app.post("/api/bank-statement-transactions/parse-pdf", requireAuth, upload.single('file'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: "No file uploaded" });
      }

      const shopId = req.user?.shopId;
      if (!shopId) {
        return res.status(400).json({ error: "Shop ID required" });
      }

      try {
        const fileName = req.file.originalname || '';
        const fileExt = fileName.toLowerCase().split('.').pop();
        let transactions = [];

        if (fileExt === 'csv') {
          // Parse CSV file
          console.log('Processing CSV file');
          const csvText = req.file.buffer.toString('utf-8');
          transactions = parseCSVToTransactions(csvText);
        } else if (fileExt === 'xlsx' || fileExt === 'xls') {
          // Parse Excel file
          console.log('Processing Excel file');
          transactions = await parseExcelToTransactions(req.file.buffer);
        } else {
          // Assume PDF or text file - extract all printable ASCII
          console.log('Processing as text/PDF file');
          let text = '';
          
          for (let i = 0; i < req.file.buffer.length; i++) {
            const byte = req.file.buffer[i];
            // Include printable ASCII and line breaks
            if ((byte >= 32 && byte <= 126) || byte === 10 || byte === 13 || byte === 9) {
              text += String.fromCharCode(byte);
            }
          }
          text = text.trim();
          
          if (!text || text.length === 0) {
            return res.status(400).json({ 
              error: "File is empty or contains no readable text.",
              hint: "Please upload a CSV, XLS, XLSX file or a text-based PDF containing 'pymt' entries."
            });
          }
          
          console.log(`Extracted ${text.length} characters, first 200: ${text.substring(0, 200)}`);
          transactions = extractTransactionsFromText(text);
        }

        if (!transactions || transactions.length === 0) {
          return res.status(400).json({ 
            error: "No transactions found in file.",
            hint: "Ensure the file contains entries in format 'pymtCUSTOMERNAME' with amounts and dates."
          });
        }

        res.json({ 
          success: true,
          message: `Parsed ${transactions.length} transactions`,
          transactions 
        });
      } catch (parseError) {
        console.error("File parsing error:", (parseError as any)?.message);
        res.status(400).json({ 
          error: "Failed to parse file.",
          hint: "Ensure the file is a valid CSV, XLS, XLSX, or PDF with 'pymt' entries."
        });
      }
    } catch (error) {
      console.error("Error processing file upload:", error);
      res.status(500).json({ error: "Failed to process file" });
    }
  });

  // Bank Statement Transaction routes
  app.get("/api/bank-statement-transactions", requireAuth, async (req, res) => {
    try {
      const shopId = req.user?.shopId;
      if (!shopId) {
        return res.status(400).json({ error: "Shop ID required" });
      }
      
      const transactions = await db.select()
        .from(bankStatementTransactions)
        .where(eq(bankStatementTransactions.shopId, shopId))
        .orderBy(sql`${bankStatementTransactions.createdAt} DESC`);
      
      res.json(transactions);
    } catch (error) {
      console.error("Error fetching bank statement transactions:", error);
      res.status(500).json({ error: "Failed to fetch transactions" });
    }
  });

  app.post("/api/bank-statement-transactions/upload", requireAuth, async (req, res) => {
    try {
      const shopId = req.user?.shopId;
      if (!shopId) {
        return res.status(400).json({ error: "Shop ID required" });
      }

      // Get transactions from request body (uploaded by frontend)
      const { transactions } = req.body;
      
      if (!transactions || !Array.isArray(transactions) || transactions.length === 0) {
        return res.status(400).json({ error: "No transactions provided" });
      }

      const createdTransactions = [];
      
      for (const transaction of transactions) {
        // Clean transaction data - remove null bytes and invalid characters
        const sanitizeString = (str: any) => {
          if (!str) return '';
          return String(str).replace(/\0/g, '').trim();
        };
        
        const cleanTransaction = {
          transactionDate: sanitizeString(transaction.transactionDate),
          transactionTime: sanitizeString(transaction.transactionTime),
          amount: sanitizeString(transaction.amount),
          transactionNote: sanitizeString(transaction.transactionNote),
          bankReference: sanitizeString(transaction.bankReference),
          paymentMode: sanitizeString(transaction.paymentMode)
        };
        
        // Validate required fields
        if (!cleanTransaction.amount || !cleanTransaction.transactionNote || !cleanTransaction.bankReference) {
          console.log('Skipping transaction with missing required fields:', cleanTransaction);
          continue;
        }
        
        // Validate amount is a valid number
        const amountNum = parseFloat(cleanTransaction.amount);
        if (isNaN(amountNum) || amountNum <= 0) {
          console.log('Skipping transaction with invalid amount:', cleanTransaction.amount);
          continue;
        }
        
        // Extract customer name from transaction note (pymt format)
        const pymtMatch = cleanTransaction.transactionNote.match(/pymt\s*(.+)/i);
        let extractedCustomerId = null;
        let extractedCustomerName = null;
        
        if (pymtMatch) {
          const nameToSearch = pymtMatch[1].trim().toLowerCase();
          extractedCustomerName = sanitizeString(pymtMatch[1]);
          
          // Get all customers for this shop and find by name match
          const allCustomers = await storage.getAllCustomers(shopId);
          const matchedCustomer = allCustomers.find(c => 
            (c.name && c.name.toLowerCase().includes(nameToSearch)) ||
            (c.englishName && c.englishName.toLowerCase().includes(nameToSearch))
          );
          
          if (matchedCustomer) {
            extractedCustomerId = matchedCustomer.id;
            extractedCustomerName = matchedCustomer.englishName || matchedCustomer.name;
          }
        }

        // Check for duplicate transactions based on bank reference and transaction date
        const existingTransaction = await db.select()
          .from(bankStatementTransactions)
          .where(and(
            eq(bankStatementTransactions.shopId, shopId),
            eq(bankStatementTransactions.bankReference, cleanTransaction.bankReference),
            eq(bankStatementTransactions.transactionDate, cleanTransaction.transactionDate)
          ))
          .limit(1);

        if (existingTransaction.length > 0) {
          console.log(`Skipping duplicate transaction: ${cleanTransaction.bankReference} on ${cleanTransaction.transactionDate}`);
          continue;
        }

        // If customer is identified, check for duplicate collection on same day with same payment type and amount
        if (extractedCustomerId) {
          const existingCollection = await db.select()
            .from(collections)
            .where(and(
              eq(collections.shopId, shopId),
              eq(collections.customerId, extractedCustomerId),
              eq(collections.paymentType, cleanTransaction.paymentMode),
              eq(collections.amount, cleanTransaction.amount),
              sql`DATE(${collections.collectionDate}) = DATE(${cleanTransaction.transactionDate})`
            ))
            .limit(1);

          if (existingCollection.length > 0) {
            console.log(`Skipping duplicate collection for customer ${extractedCustomerId} on ${cleanTransaction.transactionDate} with amount ${cleanTransaction.amount}`);
            continue;
          }
        }

        const [newTransaction] = await db.insert(bankStatementTransactions).values({
          shopId,
          transactionDate: cleanTransaction.transactionDate,
          transactionTime: cleanTransaction.transactionTime,
          amount: cleanTransaction.amount,
          transactionNote: cleanTransaction.transactionNote,
          extractedCustomerId,
          extractedCustomerName,
          bankReference: cleanTransaction.bankReference,
          paymentMode: cleanTransaction.paymentMode
        }).returning();
        
        createdTransactions.push(newTransaction);
      }
      
      res.json({ 
        success: true,
        message: "Bank statement processed successfully",
        transactions: createdTransactions 
      });
    } catch (error) {
      console.error("Error processing bank statement:", error);
      res.status(500).json({ error: "Failed to process bank statement" });
    }
  });

  app.post("/api/bank-statement-transactions/:id/process", requireAuth, async (req, res) => {
    try {
      const transactionId = parseInt(req.params.id);
      const shopId = req.user?.shopId;
      const { customerId, placeId } = req.body; // Allow overriding customer/place
      
      // Get the transaction
      const [transaction] = await db.select()
        .from(bankStatementTransactions)
        .where(and(
          eq(bankStatementTransactions.id, transactionId),
          eq(bankStatementTransactions.shopId, shopId!)
        ));
      
      if (!transaction) {
        return res.status(404).json({ error: "Transaction not found" });
      }
      
      if (transaction.isProcessed) {
        return res.status(400).json({ error: "Transaction already processed" });
      }
      
      // Use provided customerId or extracted one
      const finalCustomerId = customerId || transaction.extractedCustomerId;
      if (!finalCustomerId) {
        return res.status(400).json({ error: "No customer identified for this transaction" });
      }
      
      // Verify customer exists
      const customer = await storage.getCustomer(finalCustomerId);
      if (!customer) {
        return res.status(400).json({ error: "Customer not found" });
      }
      
      // Double-check for duplicate collection before processing - validate by amount AND date
      const transactionAmount = parseFloat(transaction.amount.toString());
      const transactionDate = transaction.transactionDate;
      
      const existingCollection = await db.select()
        .from(collections)
        .where(and(
          eq(collections.shopId, shopId!),
          eq(collections.customerId, finalCustomerId),
          eq(collections.amount, transaction.amount),
          sql`DATE(${collections.collectionDate}) = DATE(${transactionDate})`
        ))
        .limit(1);

      if (existingCollection.length > 0) {
        return res.status(400).json({ 
          error: "Duplicate payment: Collection already exists for this customer on the same date with same amount" 
        });
      }
      
      // Create collection entry with optional place override
      const collection = await storage.createCollection({
        shopId: shopId!,
        customerId: finalCustomerId,
        placeId: placeId || customer.placeId || undefined,
        amount: transaction.amount.toString(),
        paymentType: transaction.paymentMode,
        collectionDate: new Date(transaction.transactionDate),
        notes: `Bank statement transaction: ${transaction.transactionNote}`
      });
      
      // Update customer balance
      await storage.updateCustomerBalance(
        finalCustomerId, 
        -transactionAmount
      );
      
      // Mark transaction as processed
      await db.update(bankStatementTransactions)
        .set({ 
          isProcessed: true,
          collectionId: collection.id,
          extractedCustomerId: finalCustomerId // Update if overridden
        })
        .where(eq(bankStatementTransactions.id, transactionId));
      
      res.json({ 
        success: true,
        message: "Transaction processed successfully",
        collection 
      });
    } catch (error) {
      console.error("Error processing transaction:", error);
      res.status(500).json({ error: "Failed to process transaction" });
    }
  });

  // WhatsApp Management API Routes
  app.get("/api/whatsapp/settings/:shopId", requireAuth, requireShopAccess, async (req, res) => {
    try {
      const shopId = parseInt(req.params.shopId);
      const config = await whatsAppManager.getWhatsAppConfig(shopId);
      
      if (!config) {
        return res.status(404).json({ error: "WhatsApp settings not found" });
      }
      
      const sanitizedConfig = {
        provider: config.provider,
        isEnabled: config.isEnabled,
        isTestMode: config.isTestMode,
        defaultLanguage: config.defaultLanguage,
        mtechInstanceId: config.mtechInstanceId,
        mtechApiUrl: config.mtechApiUrl,
      };
      
      res.json(sanitizedConfig);
    } catch (error) {
      console.error("Error fetching WhatsApp settings:", error);
      res.status(500).json({ error: "Failed to fetch WhatsApp settings" });
    }
  });

  app.post("/api/whatsapp/settings/:shopId", requireAuth, requireShopAdmin, async (req, res) => {
    try {
      const shopId = parseInt(req.params.shopId);
      // Add shopId to the request body for validation
      const settingsData = { ...req.body, shopId };
      const settings = insertWhatsappSettingsSchema.parse(settingsData);
      
      await whatsAppManager.saveWhatsAppSettings(shopId, settings);
      
      res.json({ success: true, message: "WhatsApp settings saved successfully" });
    } catch (error) {
      console.error("Error saving WhatsApp settings:", error);
      res.status(500).json({ error: "Failed to save WhatsApp settings" });
    }
  });

  app.post("/api/whatsapp/test/:shopId", requireAuth, requireShopAccess, async (req, res) => {
    try {
      const shopId = parseInt(req.params.shopId);
      const result = await whatsAppManager.testConnection(shopId);
      
      res.json(result);
    } catch (error) {
      console.error("Error testing WhatsApp connection:", error);
      res.status(500).json({ error: "Connection test failed" });
    }
  });

  app.post("/api/whatsapp/send-message/:shopId", requireAuth, requireShopAdmin, async (req, res) => {
    try {
      const shopId = parseInt(req.params.shopId);
      const { mobile, message } = req.body;
      
      if (!mobile || !message) {
        return res.status(400).json({ error: "Mobile and message are required" });
      }
      
      const result = await whatsAppManager.sendCustomMessage(shopId, mobile, message);
      
      res.json({ success: result, message: result ? "Message sent successfully" : "Failed to send message" });
    } catch (error) {
      console.error("Error sending WhatsApp message:", error);
      res.status(500).json({ error: "Failed to send message" });
    }
  });

  app.post("/api/whatsapp/clear-cache/:shopId", requireAuth, requireShopAdmin, async (req, res) => {
    try {
      const shopId = parseInt(req.params.shopId);
      whatsAppManager.clearCache(shopId);
      
      res.json({ success: true, message: "WhatsApp cache cleared successfully" });
    } catch (error) {
      console.error("Error clearing WhatsApp cache:", error);
      res.status(500).json({ error: "Failed to clear cache" });
    }
  });

  // Supplier WhatsApp Bill Sending
  app.post("/api/whatsapp/send-supplier-bill", requireAuth, async (req, res) => {
    try {
      const { partyId, billNumber, items, salesTotal, commissionPercent, commissionAmount, 
              marketFee, transport, iceCharges, boxCharges, netAmount, date } = req.body;

      // Get party info
      const party = await storage.getParty(partyId);
      if (!party) {
        return res.status(404).json({ error: "Supplier not found" });
      }

      if (!party.mobile) {
        return res.status(400).json({ error: "Supplier does not have a mobile number" });
      }

      // Get user's shop info
      const userShop = await storage.getUserShop(req.user!.id);
      const shopId = userShop?.shopId || 1;

      // Get product info for items
      const itemsList = await Promise.all(items.map(async (item: any) => {
        const product = await storage.getProduct(item.productId);
        return `• ${product?.englishName || 'Unknown'}: ${item.quantity} x ₹${parseFloat(item.price).toFixed(2)} = ₹${parseFloat(item.total).toFixed(2)}`;
      }));

      // Get the supplier bill template
      const template = templateStorage.getTemplate('supplier_bill', 'english');
      
      // Process the template with variables
      const message = templateStorage.processTemplate(template, {
        supplier_name: party.name,
        bill_number: billNumber,
        date: date,
        items_list: itemsList.join('\n'),
        sales_total: parseFloat(salesTotal).toFixed(2),
        commission_percent: commissionPercent,
        commission_amount: parseFloat(commissionAmount).toFixed(2),
        market_fee: parseFloat(marketFee).toFixed(2),
        transport: parseFloat(transport).toFixed(2),
        ice_charges: parseFloat(iceCharges).toFixed(2),
        box_charges: parseFloat(boxCharges).toFixed(2),
        net_amount: parseFloat(netAmount).toFixed(2)
      });

      // Send WhatsApp message
      const result = await whatsAppManager.sendCustomMessage(shopId, party.mobile, message);

      if (result) {
        res.json({ success: true, message: "Supplier bill sent successfully via WhatsApp" });
      } else {
        res.status(500).json({ error: "Failed to send WhatsApp message" });
      }
    } catch (error) {
      console.error("Error sending supplier bill via WhatsApp:", error);
      res.status(500).json({ error: "Failed to send supplier bill" });
    }
  });

  // Supplier Payment Reminder WhatsApp
  app.post("/api/whatsapp/send-supplier-payment-reminder", requireAuth, async (req, res) => {
    try {
      const { partyId } = req.body;

      // Get party info
      const party = await storage.getParty(partyId);
      if (!party) {
        return res.status(404).json({ error: "Supplier not found" });
      }

      if (!party.mobile) {
        return res.status(400).json({ error: "Supplier does not have a mobile number" });
      }

      // Calculate supplier balance
      const purchases = await storage.getPurchasesByParty(partyId);
      const supplierPayments = await storage.getSupplierPaymentsByParty(partyId);

      const totalPurchases = purchases.reduce((sum, p) => sum + parseFloat(p.netAmount || p.total), 0);
      const totalPayments = supplierPayments.reduce((sum, p) => sum + parseFloat(p.amount), 0);
      const balanceDue = totalPurchases - totalPayments;

      // Get the last bill info
      const lastBill = purchases.sort((a, b) => 
        new Date(b.purchaseDate || 0).getTime() - new Date(a.purchaseDate || 0).getTime()
      )[0];

      // Get the supplier payment reminder template
      const template = templateStorage.getTemplate('supplier_payment_reminder', 'english');
      
      // Process the template with variables
      const message = templateStorage.processTemplate(template, {
        supplier_name: party.name,
        total_purchases: totalPurchases.toFixed(2),
        payments_made: totalPayments.toFixed(2),
        balance_due: balanceDue.toFixed(2),
        last_bill_date: lastBill ? new Date(lastBill.purchaseDate || Date.now()).toLocaleDateString('en-GB') : 'N/A',
        last_bill_number: lastBill?.billNumber || 'N/A'
      });

      // Get user's shop
      const userShop = await storage.getUserShop(req.user!.id);
      const shopId = userShop?.shopId || 1;

      // Send WhatsApp message
      const result = await whatsAppManager.sendCustomMessage(shopId, party.mobile, message);

      if (result) {
        res.json({ success: true, message: "Payment reminder sent successfully via WhatsApp" });
      } else {
        res.status(500).json({ error: "Failed to send WhatsApp message" });
      }
    } catch (error) {
      console.error("Error sending supplier payment reminder:", error);
      res.status(500).json({ error: "Failed to send payment reminder" });
    }
  });

  // Shop Information API
  app.get("/api/shop/:shopId", requireAuth, requireShopAccess, async (req, res) => {
    try {
      const shopId = parseInt(req.params.shopId);
      const shop = await shopService.getShopById(shopId);
      
      if (!shop) {
        return res.status(404).json({ error: "Shop not found" });
      }
      
      res.json(shop);
    } catch (error) {
      console.error("Error fetching shop:", error);
      res.status(500).json({ error: "Failed to fetch shop information" });
    }
  });

  app.get("/api/current-shop", requireAuth, async (req, res) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({ error: "User not authenticated" });
      }
      
      const shop = await shopService.getShopForUser(userId);
      
      if (!shop) {
        // Return default shop info as fallback
        const defaultShop = shopService.getDefaultShopInfo();
        return res.json(defaultShop);
      }
      
      res.json(shop);
    } catch (error) {
      console.error("Error fetching current shop:", error);
      const defaultShop = shopService.getDefaultShopInfo();
      res.json(defaultShop);
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}
