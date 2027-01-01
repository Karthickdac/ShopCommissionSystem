import type { Express, Request, Response } from "express";
import { createHash, timingSafeEqual } from "crypto";
import { createServer, type Server } from "http";
import path from "path";
import fs from "fs";
import { setupAuth } from "./auth";
import { storage, parseListOpts } from "./storage";
import { whatsAppManager, type EnqueueResult } from './whatsapp-manager';
import { whatsAppWebManager } from './whatsapp/web-session';
import { templateStorage } from "./template-storage";
import { billImageService } from "./bill-image-service";
import { shopService } from "./shop-service";
import { generateTamilPDF, createNetBalanceReportHTML, createCustomerWiseSalesReportHTML, createReportHTML, createBillHTML } from "./pdf-generator";
import { objectStorageService } from "./objectStorage";
import { requireRole, requireAuth, requireActiveUser } from "./middleware";
import { requirePermission, requireShopAccess, getCurrentUserShops, requireSuperAdmin, requireShopAdmin } from "./middleware/shop-access";
import { 
  insertShopSchema, insertPlaceSchema, insertPartySchema, insertCustomerSchema,
  insertProductSchema, insertPurchaseSchema, insertSaleSchema,
  insertCollectionSchema, insertSupplierPaymentSchema,
  bankStatementTransactions, collections, shops, users as usersTable
} from "@shared/schema";
import { db } from "./db";
import { eq, and, inArray, sql } from "drizzle-orm";
import multer from 'multer';
import * as XLSX from "xlsx";
import { seedCitiesForShop, seedPlacesForShop } from "./cities-seed";
import {
  ADMIN_ROLES, FINANCE_ROLES, MANAGER_ROLES, HttpError, effectiveShopId,
  errMessage, getContext, idempotencyKeyFrom, isLegacySuperRole,
  isPlatformAdmin, requestContext, requireSecret, saasErrorBody, sanitizeShop,
  sanitizeUser, TENANT_ROLES, verifyFileSignature,
} from "./security";
import {
  assertFeature, assertLiveLimit, assertWritable, getEntitlements,
  incrementUsage, invalidateEntitlements, writeAudit,
} from "./entitlements";
import { registerSaasRoutes } from "./saas-routes";
import { validatePassword, isOwnPasswordChangeRequest } from "@shared/saas";
import { registerFinanceRoutes } from "./finance-routes";
import { parseBusinessDate, istDateKey } from "@shared/ist-date";
import { normalizeOcrBill, OCR_PURCHASE_PROMPT } from "@shared/ocr-bill";
import { ocrConfigured, ocrProvider, runVisionOcr } from "./ocr-vision";
import { registerStaffRoutes } from "./staff-routes";
import { registerVehicleRoutes } from "./vehicle-routes";
import { registerPaymentLinkRoutes } from "./payment-links";
import { registerStockRoutes, assertStockForSale } from "./stock-routes";
import { registerCollectionCallRoutes } from "./collection-calls";
import { normalizeMasterPayload, friendlyValidationError, isForeignKeyViolation } from "./master-payload";
import { seedPlatformAdmin } from "./saas-service";
import { resolveShopLogo, resolveShopBranding } from "./shop-logo";
import {
  buildSupplierBillCaption, buildSupplierBillDocument, generateSupplierBillPdf,
  normalizeSupplierBillLang, selectSupplierBill, supplierBillAmounts,
  supplierBillDateLabel, supplierBillDedupeKey, supplierBillPdfFilename,
} from "./supplier-bill-whatsapp";
import { pdfDataUrl } from "./whatsapp/media";
import { normalizePhone } from "./whatsapp/phone";
import { validateSaleBillEdit, saleBillEditStockDeltas, saleBillEditTotal } from "@shared/sale-bill-edit";

// Function to extract transactions from text (works for both PDF and CSV)
function extractTransactionsFromText(text: string) {
  const transactions = [];
  const allLines = text.split('\n');
  
  
  
  
  
  // Keep ALL lines with at least some content, don't filter too aggressively
  const lines = allLines.filter(line => line.trim().length > 0);
  
  
  
  // Count lines with "pymt"
  const pymtLines = lines.filter(l => l.toLowerCase().includes('pymt'));
  
    
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    
    // Look for "pymt" or "PYMT" followed directly by customer name (no space required)
    // Handle formats like: PYMTKAMBILI, pymt KAMBILI, pymt-KAMBILI, etc.
    let pymtMatch = line.match(/pymt\s*([a-zA-Z]+)/i);
    
    if (pymtMatch) {
      
      const customerName = pymtMatch[1].trim();
      
      
      // Extract amounts: look for decimal numbers (handles both "5.00" and "8,219.82" formats)
      let amount = null;
      
      // Match all numbers including decimals and comma separators
      // Matches: 5.00, 5, 8,219.82, 8219.82, etc.
      const amountMatches = line.match(/\d+(?:[.,]\d+)*/g) || [];
      
      
      if (amountMatches.length > 0) {
        // Parse and filter valid amounts
        const amounts = amountMatches
          .map(m => {
            const cleaned = m.replace(/,/g, '');
            const num = parseFloat(cleaned);
            return { str: cleaned, num };
          })
          .filter(a => a.num > 0 && a.num < 1000000);
        
        
        
        if (amounts.length > 0) {
          // Sort and take smallest (payment, not balance)
          amounts.sort((a, b) => a.num - b.num);
          amount = amounts[0].str;
          
        }
      }
      
            
      if (amount) {
        let date = new Date().toISOString().split('T')[0];
        const dateMatch = line.match(/(\d{1,2}\/\d{1,2}\/\d{2,4})/);
        if (dateMatch) {
          date = dateMatch[1];
        }
        
        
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
  
  
  return transactions;
}

// Function to parse CSV data
function parseCSVToTransactions(csvText: string) {
  const lines = csvText.split('\n').filter(l => l.trim());
  const transactions = [];
  
  
  
  // Skip header rows if they exist
  const dataLines = lines.filter(l => l.toLowerCase().includes('pymt'));
  
  
  for (const line of dataLines) {
    const parts = line.split(',').map(p => p.trim());
    
    // Look for pymt entry
    const pymtPart = parts.find(p => p.toLowerCase().includes('pymt'));
    if (!pymtPart) continue;
    
    
    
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
      
      continue;
    }
    
    const cleanAmount = amount.replace(/,/g, '');
    
    // Look for date
    let date = new Date().toISOString().split('T')[0];
    const dateMatch = line.match(/(\d{1,2}\/\d{1,2}\/\d{2,4})/);
    if (dateMatch) {
      date = dateMatch[1];
    }
    
    
    
    transactions.push({
      transactionDate: date,
      transactionTime: '',
      amount: cleanAmount,
      transactionNote: `pymt${customerName}`,
      bankReference: `${Date.now()}-pymt${customerName}-${cleanAmount}`,
      paymentMode: 'upi'
    });
  }
  
  
  return transactions;
}

// Function to parse Excel file
async function parseExcelToTransactions(buffer: Buffer) {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const data = XLSX.utils.sheet_to_csv(sheet);
  
  return parseCSVToTransactions(data);
}

// Boot seeding: plans (idempotent, never overwrites edits) + platform admin
// from PLATFORM_ADMIN_* (legacy ADMIN_* fallback). Fresh DB => platform
// admin only, no tenant/shop; businesses arrive via /api/signup. A demo
// tenant is seeded only with explicit SEED_DEMO_TENANT=true.
async function seedSaas() {
  try {
    await seedPlatformAdmin();
  } catch (error) {
    console.error("Error during SaaS seeding:", errMessage(error));
  }
}

function requireShopId(req: Request): number {
  const shopId = getContext()?.shopId ?? effectiveShopId(req);
  if (!shopId) throw new HttpError(400, "Select a tenant shop before continuing", "SELECT_TENANT_SHOP");
  return shopId;
}

/** WhatsApp configure / QR pairing / test / disconnect: tenant admin only
 *  (platform admin via selected shop — managers cannot pair a number). */
function requireWhatsAppAdmin(req: Request, res: Response, next: any) {
  const user: any = req.user;
  if (!user || !(isPlatformAdmin(user) || user.role === "admin")) {
    return res.status(403).json({ error: "Shop admin access required for WhatsApp configuration" });
  }
  return requireShopAccess(req, res, next);
}

/** Honest queued semantics: 202 when queued for sending, otherwise the
 *  reason (501 not configured / 409 activity off / 400 bad number). */
function whatsappQueuedResponse(res: Response, result: EnqueueResult, queuedMessage: string) {
  if (result.accepted) {
    // Test/custom sends are processed in-request: report the real
    // outcome (sent / failed with reason), not a generic "queued".
    if (result.finalStatus === "sent") {
      return res.status(200).json({ success: true, queued: false, sent: true, logId: result.logId, providerMessageId: result.providerMessageId ?? null, message: "WhatsApp message sent" });
    }
    if (result.finalStatus === "failed" || result.finalStatus === "skipped") {
      return res.status(502).json({ success: false, queued: false, sent: false, logId: result.logId, error: result.finalError || "WhatsApp message failed to send" });
    }
    return res.status(202).json({ success: true, queued: true, logId: result.logId, status: result.finalStatus ?? "queued", message: queuedMessage, error: result.finalError ?? undefined });
  }
  return res.status(result.httpStatus).json({ success: false, queued: false, logId: result.logId, error: result.reason || "WhatsApp message was not queued" });
}

export async function registerRoutes(app: Express): Promise<Server> {
  // Fail fast in production when secrets are missing (no fallback values).
  requireSecret("SESSION_SECRET");
  requireSecret("ENCRYPTION_KEY");
  await seedSaas();
  // WhatsApp queue + paired WhatsApp Web sessions resume in background;
  // failures here never block the POS.
  // Serverless (Vercel) cannot hold the WhatsApp Web socket/worker
  // between invocations: skip background resume there. QR pairing and
  // sends are best-effort while a function instance stays warm; a
  // long-lived host (Render/VPS) is the reliable WhatsApp Web home.
  if (!process.env.VERCEL) {
    whatsAppManager.startWorker();
    whatsAppManager.resumeWebSessions().catch(() => undefined);
  }

  app.get("/api/health", async (_req, res) => {
    try {
      await db.execute(sql`select 1`);
      res.status(200).json({ status: "ok", database: "ok", timestamp: new Date().toISOString(), service: "sandhaibook" });
    } catch {
      res.status(503).json({ status: "error", database: "unavailable", timestamp: new Date().toISOString() });
    }
  });

  setupAuth(app);

  // Signed file download (bill images for WhatsApp). HMAC signature is the
  // credential; keys are unguessable and signatures expire.
  app.get("/api/files/:key", async (req, res) => {
    const key = decodeURIComponent(req.params.key);
    if (!verifyFileSignature(key, String(req.query.exp || ""), String(req.query.sig || ""))) {
      return res.status(403).json({ error: "Invalid or expired file link" });
    }
    const data = await objectStorageService.readLocal(key);
    if (!data) return res.status(404).json({ error: "File not found" });
    const ext = key.split(".").pop()?.toLowerCase();
    const type = ext === "pdf" ? "application/pdf" : ext === "svg" ? "image/svg+xml" : ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
    res.setHeader("Content-Type", type);
    res.setHeader("Content-Security-Policy", "sandbox");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (ext === "svg") res.setHeader("Content-Disposition", "attachment");
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.send(data);
  });

  // Global API guard: tenant isolation + entitlements.
  // TenantId comes from the DB user only. Accessible shops =
  // ({user.shopId} u accessibleShopIds) n tenant shops (tenant admins: all
  // tenant shops). Explicit cross-tenant shopId -> 403; entity-by-id
  // cross-tenant -> 404 via storage scoping. Platform admin: /api/platform/*
  // unrestricted; business routes require a selected tenant shop.
  // Public exceptions: health + signed files (above), auth routes, public
  // plans, Razorpay webhook (HMAC-authenticated), and the WhatsApp cron
  // drain (exact GET path only; Bearer CRON_SECRET checked timing-safely
  // in the handler — Vercel Cron has no session cookie).
  const PUBLIC_PATHS = new Set(["/plans", "/billing/webhook"]);
  const isPublicPath = (method: string, path: string) => PUBLIC_PATHS.has(path)
    || (method === "GET" && path === "/whatsapp/cron/process")
    || (method === "POST" && path === "/whatsapp/bot/hold")
    || path.startsWith("/pay/") || path.startsWith("/payment-links/webhook/") || path.startsWith("/collection-calls/voice/") || path.startsWith("/collection-calls/dtmf/") || path.startsWith("/collection-calls/status/") || path.startsWith("/collection-calls/agent-");
  const READ_ONLY_ALLOWED = (method: string, path: string) =>
    method === "GET" || method === "HEAD" ||
    path === "/logout" || path === "/select-shop" ||
    path.startsWith("/billing/") || path === "/tenant/export";
  app.use("/api", async (req, res, next) => {
    try {
      const user: any = req.user;
      const path = req.originalUrl.split("?")[0].replace(/^\/api/, "");
      if (isPublicPath(req.method, path)) return next();
      if (!user) return res.status(401).json({ error: "Authentication required" });
      if (!user.isActive) return res.status(403).json({ error: "Account is deactivated" });
      const platform = isPlatformAdmin(user);
      const role: string = user.role;
      const denyUnless = (roles: string[]) => !platform && !roles.includes(role);
      const ownPasswordChange = isOwnPasswordChangeRequest(req.method, path, user.id, req.body);
      // Temporary-password accounts may do NOTHING else until they change
      // it (server-side, not just the banner). /api/user + /api/logout are
      // registered in setupAuth before this guard, so session check and
      // logout keep working; the own-password PATCH is the one exception.
      if (user.mustChangePassword && !ownPasswordChange)
        return res.status(403).json({
          error: "Please change your temporary password before continuing",
          code: "MUST_CHANGE_PASSWORD",
        });
      if (path.startsWith("/platform/") && !platform)
        return res.status(403).json({ error: "Platform admin access required" });
      if (req.method === "DELETE" && denyUnless(MANAGER_ROLES))
        return res.status(403).json({ error: "Manager or admin access required to delete" });
      if (path.startsWith("/vehicles") && denyUnless([...MANAGER_ROLES, "purchase"]))
        return res.status(403).json({ error: "Manager, purchase or shop admin access required for vehicles" });
      if ((path.startsWith("/staff") || path.startsWith("/labour")) && path !== "/staff/check-in" && denyUnless(MANAGER_ROLES))
        return res.status(403).json({ error: "Manager or shop admin access required for staff management" });
      if (path.startsWith("/users") && !ownPasswordChange && denyUnless(ADMIN_ROLES))
        return res.status(403).json({ error: "Admin access required" });
      if (path.startsWith("/reports") && denyUnless(FINANCE_ROLES))
        return res.status(403).json({ error: "Finance access required for reports" });
      if (path.startsWith("/expenses") && denyUnless(FINANCE_ROLES))
        return res.status(403).json({ error: "Finance access required for expenses" });
      if (path.startsWith("/bank-statement-transactions") && denyUnless(FINANCE_ROLES))
        return res.status(403).json({ error: "Finance access required for bank statements" });
      // Role-based mutation guard: viewer is read-only; money writes need
      // the matching operational role (admin/manager always allowed).
      const mutating = !["GET", "HEAD"].includes(req.method);
      if (mutating && !platform && role === "viewer" && !ownPasswordChange && path !== "/logout" && path !== "/select-shop")
        return res.status(403).json({ error: "Viewer role is read-only" });
      if (mutating && denyUnless([...MANAGER_ROLES, "cashier", "salesman", "collection", "accountant"]) &&
          (path.startsWith("/sales") || path.startsWith("/collections")))
        return res.status(403).json({ error: "Sales/collection role required" });
      if (mutating && denyUnless([...MANAGER_ROLES, "purchase", "accountant"]) &&
          (path.startsWith("/purchases") || path.startsWith("/purchase") || path.startsWith("/supplier-payments")))
        return res.status(403).json({ error: "Purchase role required" });
      if (mutating && denyUnless(MANAGER_ROLES) &&
          (path.includes("bulk-sms") || path.includes("bulk-reminder") || path.startsWith("/ocr")))
        return res.status(403).json({ error: "Manager or admin access required" });
      if ((path.startsWith("/test") || path === "/whatsapp/send" ||
           path.startsWith("/whatsapp-templates/save") || path.startsWith("/whatsapp-templates/test")) &&
          denyUnless(MANAGER_ROLES))
        return res.status(403).json({ error: "Manager or admin access required" });

      // Resolve tenant + accessible shops.
      let tenantId: number | null = user.tenantId ?? null;
      let selectedShopId = effectiveShopId(req);
      let accessibleShopIds: number[] = [];
      if (platform) {
        if (selectedShopId != null) {
          const shop = await storage.getShopUnscoped(selectedShopId);
          if (!shop) {
            selectedShopId = null;
            (req.session as any).selectedShopId = null;
          } else {
            tenantId = shop.tenantId;
            accessibleShopIds = (await storage.getTenantShops(tenantId)).map((x) => x.id);
          }
        }
      } else {
        if (!tenantId) return res.status(403).json({ error: "Account is not assigned to a business" });
        const tenantShops = await storage.getTenantShops(tenantId);
        const tenantShopIds = tenantShops.map((x) => x.id);
        accessibleShopIds = role === "admin"
          ? tenantShopIds
          : Array.from(new Set([user.shopId, ...(user.accessibleShopIds || [])]))
              .filter((id): id is number => typeof id === "number" && tenantShopIds.includes(id));
        if (selectedShopId == null || !accessibleShopIds.includes(selectedShopId)) {
          selectedShopId = accessibleShopIds.includes(user.shopId) ? user.shopId : accessibleShopIds[0] ?? null;
        }
      }
      // Explicit shopId (query/body/params shopId) outside access -> 403.
      const requestedRaw = (req.query as any)?.shopId ?? (req.body as any)?.shopId ??
        (req.params as any)?.shopId;
      // Consolidated shop report: ?branch=all (or shopId=all) aggregates
      // across the caller's accessible branches (shop admin: all own
      // branches; branch staff: only assigned branches — storage scoping).
      const consolidated = (req.query as any)?.branch === "all" || requestedRaw === "all";
      (req as any).consolidatedBranches = consolidated;
      if (requestedRaw != null && requestedRaw !== "" && requestedRaw !== "all") {
        const requested = parseInt(String(requestedRaw), 10);
        if (Number.isFinite(requested) && !accessibleShopIds.includes(requested)) {
          return res.status(403).json({ error: "Access denied to this shop" });
        }
        if (Number.isFinite(requested)) selectedShopId = requested; // accessible branch (platform: within entered tenant)
      }
      const isBusinessRoute = !path.startsWith("/platform/") &&
        !path.startsWith("/billing/") && !path.startsWith("/tenant/") &&
        path !== "/announcements" &&
        path !== "/user" && path !== "/logout" && path !== "/select-shop" &&
        path !== "/shops" && path !== "/shops/user";
      if (platform && isBusinessRoute && !ownPasswordChange && selectedShopId == null) {
        return res.status(400).json({
          error: "Select a tenant shop before using business routes",
          code: "SELECT_TENANT_SHOP",
        });
      }
      const ent = tenantId ? await getEntitlements(tenantId).catch(() => null) : null;
      const ctx = {
        userId: user.id,
        role,
        tenantId,
        isPlatformAdmin: platform,
        shopId: selectedShopId,
        accessibleShopIds,
        effectiveStatus: ent?.effectiveStatus,
        isReadOnly: ent?.isReadOnly ?? false,
        features: ent?.features,
        planCode: ent?.plan?.code ?? null,
      };
      // Read-only (suspended/expired): GETs, logout, select-shop, billing
      // and export stay available; other mutations -> 402. Platform routes
      // and platform fixing billing are exempt.
      if (ent?.isReadOnly && !path.startsWith("/platform/") &&
          !READ_ONLY_ALLOWED(req.method, path)) {
        // Password change stays allowed so nobody is locked out.
        const isOwnPasswordChange = ownPasswordChange;
        if (!isOwnPasswordChange) {
          return requestContext.run(ctx, async () => {
            try {
              await assertWritable(tenantId); // throws in enforce, logs in log mode
              next();
            } catch (e) {
              if (e instanceof HttpError) return res.status(e.status).json(saasErrorBody(e));
              next(e as any);
            }
          });
        }
      }
      // Audit every mutating action the platform admin takes inside a
      // shop (entry/exit audited in /api/select-shop). Path + status only,
      // never request bodies (no secrets/customer payloads in audit).
      if (platform && tenantId && selectedShopId && mutating &&
          !path.startsWith("/platform/") && path !== "/select-shop" && path !== "/logout") {
        res.on("finish", () => {
          if (res.statusCode < 400) {
            writeAudit({
              tenantId, actorUserId: user.id, actorRole: "platform_admin",
              action: "platform.shop_action", entityType: "shop", entityId: selectedShopId,
              metadata: { method: req.method, path, status: res.statusCode }, ip: req.ip,
            }).catch(() => undefined);
          }
        });
      }
      requestContext.run(ctx, () => next());
    } catch (e) {
      next(e as any);
    }
  });

  registerSaasRoutes(app);
  registerFinanceRoutes(app);
  registerStaffRoutes(app);
  registerVehicleRoutes(app);
  registerPaymentLinkRoutes(app);
  registerStockRoutes(app);
  registerCollectionCallRoutes(app);

  // Configure multer for file uploads
  const upload = multer({ 
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
  });

  // Shops are tenant-scoped; unauthenticated listing is gone (401 via guard).
  app.get("/api/shops", async (req, res) => {
    try {
      const visible = await storage.getAllShops(); // tenant/context-scoped
      res.json(visible.map(sanitizeShop));
    } catch (error) {
      console.error("Error fetching shops:", errMessage(error));
      res.status(500).json({ message: "Failed to fetch shops" });
    }
  });

  app.get("/api/shops/user", requireAuth, async (req, res) => {
    try {
      const userShops = await storage.getShopsForUser(req.user!.id);
      res.json(userShops.map(sanitizeShop));
    } catch (error) {
      console.error("Error fetching user shops:", error);
      res.status(500).json({ message: "Failed to fetch user shops" });
    }
  });

  app.get("/api/shops/:id", requireRole(["admin", "manager"]), async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const shop = await storage.getShop(id);
      if (!shop) return res.status(404).json({ message: "Shop not found" });
      res.json(sanitizeShop(shop));
    } catch (error) {
      console.error("Error fetching shop:", errMessage(error));
      res.status(500).json({ message: "Failed to fetch shop" });
    }
  });

  app.post("/api/shops", requireRole(["admin"]), async (req, res) => {
    try {
      const ctx = getContext();
      if (!ctx?.tenantId) {
        return res.status(400).json({ error: "Select a tenant shop first", code: "SELECT_TENANT_SHOP" });
      }
      await assertLiveLimit("shops", ctx.tenantId); // multiShop feature + maxShops
      const { tenantId: _tid, ...body } = req.body || {};
      const shop = insertShopSchema.parse(body);
      const newShop = await storage.createShop(shop as any);
      await seedCitiesForShop(newShop.id); await seedPlacesForShop(newShop.id);
      // WhatsApp is per shop/business by default: a new branch inherits the
      // main branch's WhatsApp configuration (provider/toggles/pacing; the
      // QR session itself stays with the branch that paired it) and print
      // header, so bills carry the business branding + branch name.
      try {
        const branches = await storage.getTenantShops(ctx.tenantId);
        const main = branches.find((b) => b.id !== newShop.id);
        if (main) {
          const { whatsappSettings, shopPrintHeaders } = await import("@shared/schema");
          const [settings] = await db.select().from(whatsappSettings)
            .where(eq(whatsappSettings.shopId, main.id)).limit(1);
          if (settings) {
            const { id: _i, shopId: _s, webConnectedNumber: _n, webConnectedName: _nm,
              webLastConnectedAt: _lc, lastConnectionTest: _lt, connectionStatus: _cs,
              lastError: _le, createdAt: _c, updatedAt: _u, ...copy } = settings as any;
            await db.insert(whatsappSettings).values({ ...copy, shopId: newShop.id })
              .onConflictDoNothing({ target: whatsappSettings.shopId });
          }
          const [header] = await db.select().from(shopPrintHeaders)
            .where(eq(shopPrintHeaders.shopId, main.id)).limit(1);
          if (header) {
            await db.insert(shopPrintHeaders).values({
              shopId: newShop.id, headerText: header.headerText,
              footerText: header.footerText, logoUrl: header.logoUrl,
            });
          }
        }
      } catch (e) {
        console.error("Branch WhatsApp/print inheritance skipped:", errMessage(e));
      }
      await writeAudit({
        action: "branch.created", entityType: "shop", entityId: newShop.id,
        metadata: { name: newShop.name }, ip: req.ip,
      });
      res.status(201).json(sanitizeShop(newShop));
    } catch (error) {
      if (error instanceof HttpError) {
        return res.status(error.status).json(error.code ? saasErrorBody(error) : { error: error.message, message: error.message });
      }
      console.error("Error creating shop:", error);
      res.status(400).json({ message: "Failed to create shop", error: errMessage(error) });
    }
  });

  app.put("/api/shops/:id", requireRole(["admin"]), async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const { id: _id, tenantId: _tid, ...body } = req.body || {};
      // Reactivating a shop counts against the live shop limit.
      if (body.isActive === true) {
        const existing = await storage.getShop(id);
        if (existing && !existing.isActive) await assertLiveLimit("shops");
      }
      const shop = await storage.updateShop(id, body);
      if (!shop) return res.status(404).json({ message: "Shop not found" });
      await writeAudit({
        action: "branch.updated", entityType: "shop", entityId: id,
        metadata: { fields: Object.keys(body) }, ip: req.ip,
      });
      res.json(sanitizeShop(shop));
    } catch (error) {
      if (error instanceof HttpError) {
        return res.status(error.status).json(error.code ? saasErrorBody(error) : { error: error.message, message: error.message });
      }
      console.error("Error updating shop:", error);
      res.status(500).json({ message: "Failed to update shop" });
    }
  });

  app.get("/api/user/shop", requireAuth, async (req, res) => {
    try {
      const shopId = getContext()?.shopId ?? (req.user as any)?.shopId;
      const shop = shopId ? await storage.getShop(shopId) : undefined;
      if (!shop) return res.status(404).json({ message: "Shop not found" });
      res.json(sanitizeShop(shop));
    } catch (error) {
      console.error("Error fetching user shop:", error);
      res.status(500).json({ message: "Failed to fetch user shop" });
    }
  });

  app.get("/api/current-shop", requireAuth, async (req, res) => {
    try {
      const shopId = getContext()?.shopId ?? effectiveShopId(req);
      if (!shopId) return res.status(404).json({ message: "No shop selected" });
      const shop = await storage.getShop(shopId);
      if (!shop) return res.status(404).json({ message: "Shop not found" });
      const branding = await resolveShopBranding(shopId);
      res.json({ ...sanitizeShop(shop), logoUrl: branding?.logoUrl ?? null,
        tradeLabel: branding?.tradeLabel, tradeLabelTa: branding?.tradeLabelTa,
        brandColor: branding?.brandColor, businessName: branding?.businessName,
        branchName: branding?.businessName && branding.businessName !== shop.name ? shop.name : null,
        address: branding?.address ?? shop.address,
        phone: branding?.phone ?? shop.phone, email: branding?.email ?? (shop as any).email,
        gstNumber: branding?.gstNumber ?? (shop as any).gstNumber });
    } catch (error) {
      console.error("Error fetching current shop:", errMessage(error));
      res.status(500).json({ message: "Failed to fetch current shop" });
    }
  });

  // User management (tenant admin; platform via selected tenant shop)
  const safeUser = (user: any) => ({
    id: user.id, username: user.username, role: user.role, shopId: user.shopId,
    tenantId: user.tenantId, isPlatformAdmin: Boolean(user.isPlatformAdmin),
    email: user.email ?? null, mobile: user.mobile ?? null, fullName: user.fullName ?? null,
    accessibleShopIds: user.accessibleShopIds || [],
    canAccessMultipleShops: Boolean(user.canAccessMultipleShops),
    isActive: user.isActive, permissions: user.permissions || [],
    lastLoginAt: user.lastLoginAt, createdAt: user.createdAt,
  });
  const isTenantAdminReq = (req: Request) =>
    isPlatformAdmin(req.user as any) || (req.user as any)?.role === "admin";

  app.get("/api/users", requireAuth, async (req, res) => {
    try {
      if (!isTenantAdminReq(req)) return res.status(403).json({ message: "Admin access required" });
      const list = await storage.getAllUsers(); // tenant-scoped
      res.json(list.map(safeUser));
    } catch (error) {
      console.error("Error fetching users:", error);
      res.status(500).json({ message: "Failed to fetch users" });
    }
  });

  app.post("/api/users", requireAuth, async (req, res) => {
    try {
      if (!isTenantAdminReq(req)) return res.status(403).json({ message: "Admin access required" });
      const ctx = getContext();
      if (!ctx?.tenantId) return res.status(400).json({ error: "Select a tenant shop first", code: "SELECT_TENANT_SHOP" });
      const { username, password, role, shopId, email, mobile, fullName, accessibleShopIds } = req.body || {};
      if (!username || !password || !role) {
        return res.status(400).json({ message: "Username, password, and role are required" });
      }
      if (isLegacySuperRole(role)) {
        return res.status(403).json({ message: "Legacy super-admin roles cannot be created; use admin" });
      }
      if (!TENANT_ROLES.includes(role)) return res.status(400).json({ message: "Invalid role" });
      const passwordError = validatePassword(password);
      if (passwordError) return res.status(400).json({ message: passwordError });
      await assertLiveLimit("users", ctx.tenantId);
      const assignedShopId = shopId ? parseInt(String(shopId), 10) : ctx.shopId;
      if (!assignedShopId) return res.status(400).json({ message: "A shop is required for the new user" });
      const newUser = await storage.createUser({
        username: String(username).trim(), password: String(password), role,
        shopId: assignedShopId, email: email || null, mobile: mobile || null,
        fullName: fullName || null,
        accessibleShopIds: Array.isArray(accessibleShopIds)
          ? accessibleShopIds.map((x: any) => parseInt(String(x), 10)).filter(Number.isFinite)
          : [assignedShopId],
        permissions: [], isActive: true,
      } as any);
      await writeAudit({
        action: "user.created", entityType: "user", entityId: newUser.id,
        metadata: { username: newUser.username, role: newUser.role, shopId: newUser.shopId }, ip: req.ip,
      });
      res.status(201).json(safeUser(newUser));
    } catch (error: any) {
      if (error instanceof HttpError) {
        return res.status(error.status).json(error.code ? saasErrorBody(error) : { error: error.message, message: error.message });
      }
      if (error.code === "23505") {
        return res.status(409).json({ message: "Username, email or mobile already exists" });
      }
      console.error("Error creating user:", error);
      res.status(500).json({ message: "Failed to create user. Please try again" });
    }
  });

  app.delete("/api/users/:id", requireAuth, async (req, res) => {
    try {
      if (!isTenantAdminReq(req)) return res.status(403).json({ message: "Admin access required" });
      const userId = parseInt(req.params.id);
      if (userId === req.user?.id) return res.status(400).json({ message: "Cannot delete your own account" });
      const target = await storage.getUser(userId); // cross-tenant -> 404
      if (!target || target.isPlatformAdmin) return res.status(404).json({ message: "User not found" });
      const deleted = await storage.deleteUser(userId);
      if (!deleted) return res.status(404).json({ message: "User not found" });
      await writeAudit({
        action: "user.deleted", entityType: "user", entityId: userId,
        metadata: { username: target.username }, ip: req.ip,
      });
      res.json({ message: "User deleted successfully" });
    } catch (error) {
      console.error("Error deleting user:", error);
      res.status(500).json({ message: "Failed to delete user" });
    }
  });

  app.patch("/api/users/:id", requireAuth, async (req, res) => {
    try {
      const userId = parseInt(req.params.id);
      const isSelf = userId === req.user?.id;
      const bodyKeys = Object.keys(req.body || {});
      const selfPasswordOnly = isSelf && bodyKeys.length > 0 && bodyKeys.every((k) => k === "password");
      if (!isTenantAdminReq(req) && !selfPasswordOnly) {
        return res.status(403).json({ message: "Admin access required" });
      }
      const { role, isActive, permissions, password, shopId: newShopId,
              email, mobile, fullName, accessibleShopIds } = req.body || {};
      const target = isSelf && selfPasswordOnly
        ? await storage.getUserUnscoped(userId)
        : await storage.getUser(userId); // cross-tenant -> 404
      if (!target || (target.isPlatformAdmin && !isSelf)) {
        return res.status(404).json({ message: "User not found" });
      }
      if (role && isLegacySuperRole(role)) {
        return res.status(403).json({ message: "Legacy super-admin roles cannot be granted; use admin" });
      }
      if (role && !TENANT_ROLES.includes(role)) return res.status(400).json({ message: "Invalid role" });
      // Reactivating counts against the live user limit.
      if (isActive === true && !target.isActive) await assertLiveLimit("users");
      const updates: any = {};
      if (role !== undefined && !selfPasswordOnly) updates.role = role;
      if (isActive !== undefined && !selfPasswordOnly) updates.isActive = isActive;
      if (permissions !== undefined && !selfPasswordOnly) {
        if (!Array.isArray(permissions) || permissions.some((x: any) => typeof x !== "string")) {
          return res.status(400).json({ message: "permissions must be an array of strings" });
        }
        updates.permissions = permissions;
      }
      if (password !== undefined) {
        const passwordError = validatePassword(password);
        if (passwordError) return res.status(400).json({ message: passwordError });
        updates.password = String(password);
        if (selfPasswordOnly) updates.mustChangePassword = false;
      }
      if (!selfPasswordOnly) {
        if (newShopId !== undefined) updates.shopId = newShopId ? parseInt(String(newShopId), 10) : null;
        if (email !== undefined) updates.email = email || null;
        if (mobile !== undefined) updates.mobile = mobile || null;
        if (fullName !== undefined) updates.fullName = fullName || null;
        if (accessibleShopIds !== undefined) {
          if (!Array.isArray(accessibleShopIds)) return res.status(400).json({ message: "accessibleShopIds must be an array" });
          updates.accessibleShopIds = accessibleShopIds.map((x: any) => parseInt(String(x), 10)).filter(Number.isFinite);
        }
      }
      const updatedUser = await storage.updateUser(userId, updates);
      if (!updatedUser) return res.status(404).json({ message: "User not found" });
      await writeAudit({
        action: selfPasswordOnly ? "user.password_changed" : "user.updated",
        entityType: "user", entityId: userId,
        metadata: { fields: Object.keys(updates).filter((k) => k !== "password"),
                    role: updates.role, shopAccessChanged: accessibleShopIds !== undefined },
        ip: req.ip,
      });
      res.json(safeUser(updatedUser));
    } catch (error: any) {
      if (error instanceof HttpError) {
        return res.status(error.status).json(error.code ? saasErrorBody(error) : { error: error.message, message: error.message });
      }
      if (error.code === "23505") return res.status(409).json({ message: "Username, email or mobile already exists" });
      console.error("Error updating user:", error);
      res.status(500).json({ message: "Failed to update user" });
    }
  });

  // Cities routes
  app.get("/api/cities", async (req, res) => {
    try {
      const citiesList = await storage.getAllCities(effectiveShopId(req) ?? undefined);
      res.json(citiesList);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch cities" });
    }
  });

  app.post("/api/cities", async (req, res) => {
    try {
      const { name, tamilName } = req.body;
      if (!name || !tamilName) return res.status(400).json({ message: "name and tamilName are required" });
      const city = await storage.createCity(requireShopId(req), name, tamilName);
      res.status(201).json(city);
    } catch (error) {
      res.status(400).json({ message: "Failed to create city" });
    }
  });

  app.patch("/api/cities/:id", async (req, res) => {
    try {
      const updates = normalizeMasterPayload("cities", req.body) as any;
      if (updates.name === "") delete updates.name;
      if (updates.tamilName === "") delete updates.tamilName;
      const updated = await storage.updateCity(parseInt(req.params.id), updates);
      if (!updated) return res.status(404).json({ message: "City not found" });
      res.json(updated);
    } catch (error) {
      res.status(400).json({ message: "Invalid city data", error: friendlyValidationError(error) });
    }
  });
  app.put("/api/cities/:id", async (req, res) => {
    try {
      const updates = normalizeMasterPayload("cities", req.body) as any;
      const updated = await storage.updateCity(parseInt(req.params.id), updates);
      if (!updated) return res.status(404).json({ message: "City not found" });
      res.json(updated);
    } catch (error) {
      res.status(400).json({ message: "Invalid city data", error: friendlyValidationError(error) });
    }
  });
  app.delete("/api/cities/:id", async (req, res) => {
    try {
      const deleted = await storage.deleteCity(parseInt(req.params.id));
      if (!deleted) return res.status(404).json({ message: "City not found" });
      res.status(204).send();
    } catch (error) {
      if (isForeignKeyViolation(error)) return res.status(409).json({ error: "City is used by places and cannot be deleted" });
      res.status(500).json({ message: "Failed to delete city" });
    }
  });

  // Places routes
  app.get("/api/places", async (req, res) => {
    try {
      const places = await storage.getAllPlaces(effectiveShopId(req) ?? undefined);
      res.json(places);
    } catch (error) {
      console.error("Error fetching places:", errMessage(error));
      res.status(500).json({ message: "Failed to fetch places" });
    }
  });

  app.post("/api/places", async (req, res) => {
    try {
      let cityId = req.body.cityId;
      
      // If cityId not provided, try to get it from shop's city field
      if (!cityId) {
        const shop = await storage.getShop(requireShopId(req));
        const cities = await storage.getAllCities(requireShopId(req));
        const shopCity = cities.find((c: any) => c.name === shop?.city);
        
        if (shopCity) {
          cityId = shopCity.id;
        }
      }

      const { englishName, tamilName } = req.body;
      
      
      if (cityId && !(await storage.getCity(parseInt(cityId)))) {
        return res.status(400).json({ message: "Invalid city for this shop" });
      }
      const place = insertPlaceSchema.parse({
        englishName,
        tamilName,
        cityId: cityId ? parseInt(cityId) : null,
        shopId: requireShopId(req),
      });
      const newPlace = await storage.createPlace(place);
      res.status(201).json(newPlace);
    } catch (error) {
      console.error("Error creating place:", error);
      res.status(400).json({ message: "Invalid place data", error: friendlyValidationError(error) });
    }
  });

  app.put("/api/places/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const updates = insertPlaceSchema.partial().parse(normalizeMasterPayload("places", req.body));
      const updatedPlace = await storage.updatePlace(id, updates);
      if (!updatedPlace) {
        return res.status(404).json({ message: "Place not found" });
      }
      res.json(updatedPlace);
    } catch (error) {
      console.error("Error updating place:", error);
      res.status(400).json({ message: "Invalid place data", error: friendlyValidationError(error) });
    }
  });

  app.patch("/api/places/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const updates = insertPlaceSchema.partial().parse(normalizeMasterPayload("places", req.body));
      const updatedPlace = await storage.updatePlace(id, updates);
      if (!updatedPlace) {
        return res.status(404).json({ message: "Place not found" });
      }
      res.json(updatedPlace);
    } catch (error) {
      console.error("Error updating place:", error);
      res.status(400).json({ message: "Invalid place data", error: friendlyValidationError(error) });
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
      if (isForeignKeyViolation(error)) return res.status(409).json({ error: "Place is used by customers and cannot be deleted" });
      res.status(500).json({ message: "Failed to delete place" });
    }
  });

  // Parties routes
  app.get("/api/parties", async (req, res) => {
    try {
      const shopId = effectiveShopId(req) ?? undefined;
      const parties = await storage.getAllParties(shopId);
      res.json(parties);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch parties" });
    }
  });

  app.post("/api/parties", async (req, res) => {
    try {
      const party = insertPartySchema.parse({
        ...normalizeMasterPayload("parties", req.body),
        shopId: requireShopId(req)
      });
      const newParty = await storage.createParty(party);
      res.status(201).json(newParty);
    } catch (error) {
      res.status(400).json({ message: "Invalid party data", error: friendlyValidationError(error) });
    }
  });

  app.put("/api/parties/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const updates = insertPartySchema.partial().parse(normalizeMasterPayload("parties", req.body));
      const before = await storage.getParty(id);
      const updatedParty = await storage.updateParty(id, updates);
      if (!updatedParty) {
        return res.status(404).json({ message: "Party not found" });
      }
      if (before && String((before as any).openingBalance ?? "0") !== String((updatedParty as any).openingBalance ?? "0")) {
        await writeAudit({ action: "supplier.opening_balance_changed", entityType: "party", entityId: id,
          metadata: { name: updatedParty.name, from: (before as any).openingBalance, to: (updatedParty as any).openingBalance }, ip: req.ip }).catch(() => undefined);
      }
      res.json(updatedParty);
    } catch (error) {
      console.error("Error updating party:", error);
      res.status(400).json({ message: "Invalid party data", error: friendlyValidationError(error) });
    }
  });

  app.patch("/api/parties/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const updates = insertPartySchema.partial().parse(normalizeMasterPayload("parties", req.body));
      const before = await storage.getParty(id);
      const updatedParty = await storage.updateParty(id, updates);
      if (!updatedParty) {
        return res.status(404).json({ message: "Party not found" });
      }
      if (before && String((before as any).openingBalance ?? "0") !== String((updatedParty as any).openingBalance ?? "0")) {
        await writeAudit({ action: "supplier.opening_balance_changed", entityType: "party", entityId: id,
          metadata: { name: updatedParty.name, from: (before as any).openingBalance, to: (updatedParty as any).openingBalance }, ip: req.ip }).catch(() => undefined);
      }
      res.json(updatedParty);
    } catch (error) {
      console.error("Error updating party:", error);
      res.status(400).json({ message: "Invalid party data", error: friendlyValidationError(error) });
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
      if (isForeignKeyViolation(error)) return res.status(409).json({ error: "Supplier has purchases/payments and cannot be deleted" });
      res.status(500).json({ message: "Failed to delete party" });
    }
  });

  // Customers routes
  app.get("/api/customers", async (req, res) => {
    try {
      const { placeId } = req.query;
      // Super admin sees all customers, regular users see only their shop's customers
      const shopId = effectiveShopId(req) ?? undefined;
      const lite = req.query.lite === "1";
      const mask = (c: any) => ({ ...c,
        aadhaar: c.aadhaar ? `XXXX-XXXX-${String(c.aadhaar).slice(-4)}` : c.aadhaar,
        aadhaarFrontPhoto: undefined, aadhaarBackPhoto: undefined,
        // lite=1: pickers/reports skip base64 profile photos (MBs at scale)
        ...(lite ? { profilePhoto: undefined, hasPhoto: Boolean(c.profilePhoto) } : {}) });
      if (placeId) {
        const customers = await storage.getCustomersByPlace(parseInt(placeId as string));
        res.json(customers.map(mask));
      } else {
        const customers = await storage.getAllCustomers(shopId, parseListOpts(req.query));
        res.json(customers.map(mask));
      }
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch customers" });
    }
  });

  app.post("/api/customers", async (req, res) => {
    try {
      
      
      
      const customer = insertCustomerSchema.parse({
        ...normalizeMasterPayload("customers", req.body),
        shopId: requireShopId(req)
      });
      
      
      
      
      const newCustomer = await storage.createCustomer(customer);
      
      res.status(201).json(newCustomer);
    } catch (error) {
      console.error("Error creating customer:", error);
      res.status(400).json({ message: "Invalid customer data", error: friendlyValidationError(error) });
    }
  });

  app.put("/api/customers/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const updates = insertCustomerSchema.partial().parse(normalizeMasterPayload("customers", req.body));
      const updatedCustomer = await storage.updateCustomer(id, updates);
      if (!updatedCustomer) {
        return res.status(404).json({ message: "Customer not found" });
      }
      res.json(updatedCustomer);
    } catch (error) {
      console.error("Error updating customer:", error);
      res.status(400).json({ message: "Invalid customer data", error: friendlyValidationError(error) });
    }
  });

  app.patch("/api/customers/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      
      
      
      const updates = insertCustomerSchema.partial().parse(normalizeMasterPayload("customers", req.body));
      
      
      const updatedCustomer = await storage.updateCustomer(id, updates);
      if (!updatedCustomer) {
        return res.status(404).json({ message: "Customer not found" });
      }
      
      res.json(updatedCustomer);
    } catch (error) {
      console.error("Error updating customer:", error);
      res.status(400).json({ message: "Invalid customer data", error: friendlyValidationError(error) });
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
      if (isForeignKeyViolation(error)) return res.status(409).json({ error: "Customer has sales/collections and cannot be deleted" });
      res.status(500).json({ message: "Failed to delete customer" });
    }
  });

  // Products routes
  app.get("/api/products", async (req, res) => {
    try {
      // Super admin sees all products, regular users see only their shop's products
      const shopId = effectiveShopId(req) ?? undefined;
      const includeInactive = req.query.includeInactive === "1" || req.query.includeInactive === "true";
      const products = await storage.getAllProducts(shopId, includeInactive);
      res.json(products);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch products" });
    }
  });

  app.post("/api/products", async (req, res) => {
    try {
      const product = insertProductSchema.parse({
        ...normalizeMasterPayload("products", req.body),
        shopId: requireShopId(req)
      });
      const newProduct = await storage.createProduct(product);
      res.status(201).json(newProduct);
    } catch (error) {
      res.status(400).json({ message: "Invalid product data", error: friendlyValidationError(error) });
    }
  });

  app.put("/api/products/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const updates = insertProductSchema.partial().parse(normalizeMasterPayload("products", req.body));
      const updatedProduct = await storage.updateProduct(id, updates);
      if (!updatedProduct) {
        return res.status(404).json({ message: "Product not found" });
      }
      res.json(updatedProduct);
    } catch (error) {
      console.error("Error updating product:", error);
      res.status(400).json({ message: "Invalid product data", error: friendlyValidationError(error) });
    }
  });

  app.patch("/api/products/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const updates = insertProductSchema.partial().parse(normalizeMasterPayload("products", req.body));
      const updatedProduct = await storage.updateProduct(id, updates);
      if (!updatedProduct) {
        return res.status(404).json({ message: "Product not found" });
      }
      res.json(updatedProduct);
    } catch (error) {
      console.error("Error updating product:", error);
      res.status(400).json({ message: "Invalid product data", error: friendlyValidationError(error) });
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
      if (isForeignKeyViolation(error)) return res.status(409).json({ error: "Product is used in sales/purchases and cannot be deleted" });
      res.status(500).json({ message: "Failed to delete product" });
    }
  });

  // Purchases routes
  app.get("/api/purchases", async (req, res) => {
    try {
      const shopId = effectiveShopId(req) ?? undefined;
      const purchasesList = await storage.getAllPurchases(shopId, parseListOpts(req.query));
      res.json(purchasesList);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch purchases" });
    }
  });

  app.post("/api/purchases", requireAuth, async (req, res) => {
    try {
      const shopId = requireShopId(req);
      // Canonical commission: commissionPercent is the input, commission
      // (amount), total and netAmount are always recomputed server-side in
      // storage. Legacy clients that wrote the percent into `commission`
      // are tolerated only when commissionPercent is absent.
      const commissionPercent =
        req.body.commissionPercent != null
          ? req.body.commissionPercent
          : req.body.commission != null && parseFloat(req.body.commission) <= 100
            ? req.body.commission
            : 10;
      const purchaseDate = new Date(req.body.purchaseDate);
      if (isNaN(purchaseDate.getTime())) {
        return res.status(400).json({ error: "Invalid purchaseDate" });
      }
      const today = new Date();
      today.setHours(23, 59, 59, 999);
      if (purchaseDate > today) {
        return res.status(400).json({ error: "Purchase date cannot be in the future" });
      }
      const partyId = parseInt(req.body.partyId);
      const productId = parseInt(req.body.productId);
      if (!(await storage.getParty(partyId))) {
        return res.status(400).json({ error: "Invalid supplier/party ID for this shop" });
      }
      if (!(await storage.getProduct(productId))) {
        return res.status(400).json({ error: "Invalid product ID for this shop" });
      }
      const purchase = insertPurchaseSchema.parse({
        shopId,
        partyId,
        productId,
        quantity: String(req.body.quantity),
        wastageQuantity: String(Math.min(Math.max(parseFloat(req.body.wastageQuantity ?? 0) || 0, 0), parseFloat(req.body.quantity) || 0)),
        unit: req.body.unit ? String(req.body.unit) : null,
        price: String(req.body.price),
        total: "0", // recomputed server-side
        commissionPercent: String(commissionPercent),
        commission: "0", // derived server-side
        marketFee: String(req.body.marketFee ?? 0),
        transport: String(req.body.transport ?? 0),
        iceCharges: String(req.body.iceCharges ?? 0),
        boxCharges: String(req.body.boxCharges ?? 0),
        netAmount: "0", // recomputed server-side
        purchaseDate,
        billNumber: req.body.billNumber || null,
        // Unsold stock line: zero value, payment not due now. Transferred
        // lines are created only by the stock transfer endpoint.
        lineType: req.body.lineType === "stock" ? "stock" : "sold",
        idempotencyKey: idempotencyKeyFrom(req),
      });
      const newPurchase = await storage.createPurchase(purchase);
      res.status(201).json(newPurchase);
    } catch (error) {
      console.error("Purchase creation error:", errMessage(error));
      res.status(error instanceof HttpError ? error.status : 400).json({
        message: "Invalid purchase data",
        details: errMessage(error),
      });
    }
  });

  // Atomic supplier-bill save (create/edit in one transaction).
  app.post("/api/purchase-bills/save", requireAuth, async (req, res) => {
    try {
      const shopId = requireShopId(req);
      const partyId = parseInt(req.body.partyId);
      if (!partyId) return res.status(400).json({ error: "Select a supplier" });
      const result = await storage.saveSupplierBill({
        shopId, partyId,
        billDate: String(req.body.billDate || ""),
        editingBillNumber: req.body.editingBillNumber || null,
        editingBillDate: req.body.editingBillDate || null,
        // Same-day bills the edit screen loaded merged into one form; the
        // save must retire ALL of them or the others double-count.
        editingBillNumbers: Array.isArray(req.body.editingBillNumbers)
          ? req.body.editingBillNumbers.map((x: any) => String(x)).filter(Boolean) : [],
        commissionPercent: req.body.commissionPercent ?? 0,
        charges: req.body.charges || {},
        soldLines: Array.isArray(req.body.soldLines) ? req.body.soldLines : [],
        stockLines: Array.isArray(req.body.stockLines) ? req.body.stockLines : [],
        saleIds: Array.isArray(req.body.saleIds) ? req.body.saleIds.map((x: any) => parseInt(x)).filter(Number.isFinite) : [],
        idempotencyKey: idempotencyKeyFrom(req) || (req.body.idempotencyKey ? String(req.body.idempotencyKey) : null),
      });
      res.status(201).json(result);
    } catch (error) {
      console.error("Supplier bill save error:", errMessage(error));
      res.status(error instanceof HttpError ? error.status : 400).json({
        error: errMessage(error), message: errMessage(error),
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
      // Whitelist only — lineType/party/billNumber transitions via PUT
      // created/erased payable and resurrected unsold stock.
      const allowed = ["quantity", "price", "commissionPercent", "marketFee", "transport",
        "iceCharges", "boxCharges", "wastageQuantity", "unit", "purchaseDate"];
      const updates: any = {};
      for (const k of allowed) if (req.body?.[k] != null) updates[k] = req.body[k];
      if (updates.purchaseDate) updates.purchaseDate = new Date(updates.purchaseDate);
      const updated = await storage.updatePurchase(id, updates);
      if (!updated) {
        return res.status(404).json({ message: "Purchase not found" });
      }
      
      res.json(updated);
    } catch (error) {
      console.error("Error updating purchase:", error);
      res.status(error instanceof HttpError ? error.status : 400)
        .json({ message: errMessage(error) });
    }
  });

  // Delete ONE numbered supplier bill (all lines) without touching other
  // bills for the same supplier/date; payments reallocate FIFO and the
  // deletion is audited with the removed amounts.
  app.delete("/api/purchases/bill-number/:partyId/:billNumber", requireAuth, async (req, res) => {
    try {
      const partyId = parseInt(req.params.partyId);
      const billNumber = String(req.params.billNumber || "").trim();
      const billDate = req.query.billDate ? String(req.query.billDate) : undefined;
      if (Number.isNaN(partyId) || !billNumber) {
        return res.status(400).json({ message: "Invalid party ID or bill number" });
      }
      if (!(await storage.getParty(partyId))) {
        return res.status(404).json({ message: "Supplier not found for this shop" });
      }
      const shopId = requireShopId(req);
      const deleted = await storage.deletePurchaseBill(shopId, partyId, billNumber, billDate);
      if (!deleted) return res.status(404).json({ message: "Supplier bill not found" });
      const shop = await storage.getShopUnscoped(shopId).catch(() => undefined);
      await writeAudit({
        tenantId: (shop as any)?.tenantId ?? getContext()?.tenantId ?? null,
        action: "supplier_bill.deleted", entityType: "purchase_bill",
        entityId: billNumber,
        metadata: {
          shopId, partyId, billNumber, billDates: deleted.billDates,
          deletedLineIds: deleted.deletedLineIds,
          gross: deleted.gross, netAmount: deleted.netAmount,
          reason: String(req.query.reason || req.body?.reason || "duplicate bill removed"),
          paymentsReallocated: true,
        },
        ip: req.ip,
      });
      res.json({ success: true, deleted });
    } catch (error) {
      console.error("Error deleting supplier bill:", error);
      res.status(error instanceof HttpError ? error.status : 500).json({ message: "Failed to delete supplier bill" });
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

  // Dashboard / reports-overview KPIs: one SQL aggregation instead of
  // shipping full history to the browser. ?branch=all = all branches.
  app.get("/api/dashboard/summary", requireAuth, async (req, res) => {
    try {
      const shopId = req.query.branch === "all" ? undefined
        : (getContext()?.shopId ?? effectiveShopId(req) ?? undefined);
      res.json(await storage.getDashboardSummary(shopId));
    } catch (error) {
      console.error("Error fetching dashboard summary:", error);
      res.status(500).json({ message: "Failed to fetch dashboard summary" });
    }
  });

  // Sales routes
  app.get("/api/sales", async (req, res) => {
    try {
      const shopId = (req as any).consolidatedBranches
        ? undefined : (getContext()?.shopId ?? effectiveShopId(req) ?? undefined);
      const salesList = await storage.getAllSales(shopId, parseListOpts(req.query));
      res.json(salesList);
    } catch (error) {
      res.status(500).json({ message: "Failed to fetch sales" });
    }
  });

  // Generate bill number endpoint
  app.post("/api/sales/generate-bill-no", requireAuth, async (req, res) => {
    try {
      const billNo = await storage.generateBillNo(requireShopId(req));
      res.json({ billNo });
    } catch (error) {
      console.error("Error generating bill number:", error);
      res.status(500).json({ message: "Failed to generate bill number" });
    }
  });

  app.post("/api/sales", requireAuth, async (req, res) => {
    try {
      const shopId = requireShopId(req);
      const customerId = parseInt(req.body.customerId);
      const partyId = parseInt(req.body.partyId);
      const productId = parseInt(req.body.productId);
      const saleDate = new Date(req.body.saleDate || Date.now());
      if (isNaN(saleDate.getTime())) return res.status(400).json({ message: "Invalid saleDate" });
      const customer = await storage.getCustomer(customerId);
      if (!customer) return res.status(400).json({ message: "Invalid customer for this shop" });
      if (!(await storage.getParty(partyId))) {
        return res.status(400).json({ message: "Invalid party for this shop" });
      }
      if (!(await storage.getProduct(productId))) {
        return res.status(400).json({ message: "Invalid product for this shop" });
      }
      // total is recomputed server-side (quantity x price); bill number is
      // allocated atomically when the client does not supply one for a
      // multi-line bill.
      const sale = insertSaleSchema.parse({
        billNo: req.body.billNo || "",
        customerId,
        partyId,
        productId,
        voucherId: req.body.voucherId ? parseInt(req.body.voucherId) : null,
        quantity: String(req.body.quantity),
        wastageQuantity: String(Math.min(Math.max(parseFloat(req.body.wastageQuantity ?? 0) || 0, 0), parseFloat(req.body.quantity) || 0)),
        unit: req.body.unit ? String(req.body.unit) : null,
        price: String(req.body.price),
        total: "0",
        saleDate,
        shopId,
        idempotencyKey: idempotencyKeyFrom(req),
      });
      await assertStockForSale(shopId, productId, parseFloat(sale.quantity), parseFloat(String(sale.wastageQuantity ?? 0)), sale.idempotencyKey);
      const newSale = await storage.createSale(sale);

      // Best-effort WhatsApp bill notification: queued in background, never
      // blocks or fails the sale. Only when configured + activity enabled.
      // Multi-item bills pass deferWhatsApp:true on every line and send ONE
      // confirmation for the whole bill afterwards via
      // POST /api/sales/whatsapp-confirmation — otherwise each line would
      // notify with only the lines saved so far (partial bill).
      const deferWhatsApp = req.body.deferWhatsApp === true;
      const waConfig = !deferWhatsApp && customer.mobile ? await whatsAppManager.getWhatsAppConfig(shopId).catch(() => null) : null;
      if (!deferWhatsApp && customer.mobile && waConfig?.activities.sale_bill && (await whatsAppManager.isConfigured(shopId))) {
        const allBillSales = await storage.getSalesByBillNo(newSale.billNo);
        const billItems = await Promise.all(
          allBillSales.map(async (row) => ({
            product: await storage.getProduct(row.productId),
            quantity: parseFloat(row.quantity),
            price: parseFloat(row.price),
            total: parseFloat(row.total),
          })),
        );
        const totalBillAmount = allBillSales.reduce((sum, row) => sum + parseFloat(row.total), 0);
        const freshCustomer = await storage.getCustomer(customerId);
        await whatsAppManager
          .sendBillNotification(shopId, customer.mobile, {
            customer: freshCustomer || customer,
            billItems,
            total: totalBillAmount,
            billNo: newSale.billNo,
            date: newSale.saleDate,
            previousBalance: parseFloat(freshCustomer?.currentBalance || "0") - totalBillAmount,
            totalCollected: 0,
          })
          .catch((error) =>
            console.error("WhatsApp bill notification failed (non-blocking):", errMessage(error)),
          );
      }
      res.status(201).json(newSale);
    } catch (error) {
      if (error instanceof HttpError && error.code) {
        return res.status(error.status).json(saasErrorBody(error));
      }
      console.error("Sale creation error:", errMessage(error));
      res.status(error instanceof HttpError ? error.status : 400).json({
        message: "Invalid sale data",
        details: errMessage(error),
      });
    }
  });

  // Atomic sale-bill edit (Edit Bill dialog): kept lines updated, removed
  // lines deleted, NEW lines added to the same bill — one transaction, so
  // a failed save never half-applies. Net stock increase is checked
  // against available stock first; removals return stock automatically.
  // No WhatsApp is sent here: resending a corrected bill is the shop's call.
  app.post("/api/sales/bill-edit", requireAuth, async (req, res) => {
    try {
      const shopId = requireShopId(req);
      const originalIds = (Array.isArray(req.body?.originalIds) ? req.body.originalIds : [])
        .map((v: any) => parseInt(v)).filter((v: number) => Number.isInteger(v) && v > 0);
      const items = (Array.isArray(req.body?.items) ? req.body.items : []).map((i: any) => ({
        id: i?.id == null ? null : parseInt(i.id),
        productId: parseInt(i?.productId),
        partyId: parseInt(i?.partyId),
        quantity: parseFloat(i?.quantity),
        price: parseFloat(i?.price),
      }));
      const invalid = validateSaleBillEdit(originalIds, items);
      if (invalid) return res.status(400).json({ message: invalid });
      const originals = await storage.getSalesByIds(originalIds);
      if (originals.length !== originalIds.length || originals.some((o) => o.shopId !== shopId))
        return res.status(404).json({ message: "Bill not found" });
      // Wastage on kept lines stays as recorded (clamped to new qty in
      // storage); include it so the stock delta matches what will save.
      const itemsWithWastage = items.map((i: any) => ({
        ...i,
        wastageQuantity: i.id == null ? 0 : Math.min(
          parseFloat(String(originals.find((o) => o.id === i.id)?.wastageQuantity ?? 0)) || 0,
          i.quantity),
      }));
      const stockDeltas = saleBillEditStockDeltas(originals, itemsWithWastage);
      for (const productId of Array.from(stockDeltas.keys()))
        await assertStockForSale(shopId, productId, stockDeltas.get(productId)!);
      const saved = await storage.editSaleBill(originalIds, items);
      res.json({ sales: saved, total: saleBillEditTotal(items) });
    } catch (error) {
      console.error("Sale bill edit error:", errMessage(error));
      res.status(error instanceof HttpError ? error.status : 400).json({
        message: errMessage(error) || "Failed to update bill",
      });
    }
  });

  // Send WhatsApp bill confirmation manually (one message for the whole
  // multi-item bill; clients defer per-line auto-notify and call this once
  // after every line is saved). Authenticated + scoped to the caller's shop:
  // a billNo from another shop is "not found", never messaged.
  app.post("/api/sales/whatsapp-confirmation", requireAuth, async (req, res) => {
    try {
      const { billNo, language = 'english' } = req.body;

      if (!billNo) {
        return res.status(400).json({ success: false, error: "Bill number is required" });
      }
      const shopId = getContext()?.shopId ?? effectiveShopId(req);
      if (!shopId) {
        return res.status(400).json({ success: false, error: "Select a tenant shop before continuing" });
      }

      // Get all sales for this bill, restricted to the caller's shop
      const allBillSales = (await storage.getSalesByBillNo(billNo)).filter(
        (sale) => sale.shopId === shopId,
      );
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
      const billData = {
        customer,
        billItems,
        total: totalBillAmount,
        billNo,
        date: allBillSales[0].saleDate,
        previousBalance,
        totalCollected: 0
      };
      const result = await whatsAppManager.sendBillNotification(
        shopId,
        customer.mobile || "",
        billData,
        { activity: "sale_bill", language: language === "english" ? "english" : "tamil" },
      );
      return whatsappQueuedResponse(res, result, "Bill confirmation queued for WhatsApp sending");
    } catch (error) {
      console.error("WhatsApp confirmation error:", error);
      res.status(500).json({ 
        success: false, 
        error: error instanceof Error ? error.message : "Unknown error" 
      });
    }
  });

  // Send consolidated WhatsApp bill confirmation for daily customer sales
  app.post("/api/sales/whatsapp-confirmation-consolidated", requireAuth, async (req, res) => {
    try {
      const { customerId, date, language = 'tamil' } = req.body;
      
      if (!customerId || !date) {
        return res.status(400).json({ success: false, error: "Customer ID and date are required" });
      }

      // Get all sales for this customer on this date
      const callerShopId = getContext()?.shopId ?? effectiveShopId(req);
      const customerDaySales = (await storage.getSalesByCustomerDay(parseInt(customerId), String(date)))
        .filter(sale => !callerShopId || sale.shopId === callerShopId);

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
      const todayCollections = customerCollections.filter(collection =>
        istDateKey(collection.collectionDate) === istDateKey(parseBusinessDate(date)));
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
        date: customerDaySales[0].saleDate,
        previousBalance,
        totalCollected: todayCollectionsAmount
      };
      const result = await whatsAppManager.sendBillNotification(
        shopId,
        customer.mobile || "",
        billData,
        { activity: "consolidated_bill", language: language === "english" ? "english" : "tamil" },
      );
      return whatsappQueuedResponse(res, result, "Consolidated bill queued for WhatsApp sending");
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
      const shopId = requireShopId(req);
      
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
      
      const result = await whatsAppManager.sendBillNotification(
        shopId,
        customer.mobile || "",
        billData,
        { activity: "sale_bill", language: language === "english" ? "english" : "tamil" },
      );
      return whatsappQueuedResponse(res, result, "WhatsApp bill queued for sending");
    } catch (error) {
      console.error("WhatsApp confirmation error:", error);
      res.status(500).json({ error: "Failed to send WhatsApp confirmation" });
    }
  });

  // Collections routes
  app.get("/api/collections", requireAuth, async (req, res) => {
    try {
      const shopId = (req as any).consolidatedBranches
        ? undefined : (getContext()?.shopId ?? effectiveShopId(req) ?? undefined);
      const collectionsList = await storage.getAllCollections(shopId, parseListOpts(req.query));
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
      const customerId = parseInt(req.body.customerId);
      if (!(await storage.getCustomer(customerId))) {
        return res.status(400).json({ message: "Invalid customer for this shop" });
      }
      const collectionDate = parseBusinessDate(req.body.collectionDate || new Date());
      if (isNaN(collectionDate.getTime())) {
        return res.status(400).json({ message: "Invalid collectionDate" });
      }
      const collectionData = {
        shopId: requireShopId(req),
        customerId,
        placeId: req.body.placeId ? parseInt(req.body.placeId) : null,
        amount: String(req.body.amount),
        paymentType: req.body.paymentType || "cash",
        collectionDate,
        notes: req.body.notes || null,
        idempotencyKey: idempotencyKeyFrom(req),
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
      const { shopId: _s, idempotencyKey: _k, ...updates } = req.body || {};
      const validatedUpdates = insertCollectionSchema.partial().parse(updates);
      if ((validatedUpdates as any).collectionDate) (validatedUpdates as any).collectionDate = parseBusinessDate((validatedUpdates as any).collectionDate);
      if (validatedUpdates.customerId && !(await storage.getCustomer(validatedUpdates.customerId))) {
        return res.status(400).json({ message: "Invalid customer for this shop" });
      }
      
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
      const { shopId: _s, idempotencyKey: _k, ...updates } = req.body || {};
      const validatedUpdates = insertCollectionSchema.partial().parse(updates);
      if ((validatedUpdates as any).collectionDate) (validatedUpdates as any).collectionDate = parseBusinessDate((validatedUpdates as any).collectionDate);
      if (validatedUpdates.customerId && !(await storage.getCustomer(validatedUpdates.customerId))) {
        return res.status(400).json({ message: "Invalid customer for this shop" });
      }
      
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

  // Test image-based WhatsApp notification (manager/admin only via guard;
  // recipient must be supplied explicitly — no hardcoded test number).
  app.post("/api/test/whatsapp-image", requireAuth, async (req, res) => {
    try {
      const mobile = String(req.body?.mobile || req.body?.phoneNumber || "").trim();
      if (!mobile) return res.status(400).json({ success: false, error: "mobile is required" });
      const shopId = requireShopId(req);
      if (!(await whatsAppManager.isConfigured(shopId))) {
        return res.status(501).json({ success: false, error: "WhatsApp not configured for this shop" });
      }
      const result = await whatsAppManager.sendCustomMessage(
        shopId,
        mobile,
        "Test bill notification from SandhaiBook. WhatsApp sending is working.",
        "test",
      );
      return whatsappQueuedResponse(res, result, "Test WhatsApp notification queued");
    } catch (error) {
      console.error("Test WhatsApp image error:", errMessage(error));
      res.status(500).json({ success: false, error: errMessage(error) });
    }
  });

  // Send WhatsApp collection confirmation
  app.post("/api/collections/whatsapp-confirmation", requireAuth, async (req, res) => {
    try {
      const { customer, collectionAmount, remainingBalance, receiptNo, paymentType, language } = req.body;
      const shopId = requireShopId(req);
      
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
      const result = await whatsAppManager.sendCollectionConfirmation(shopId, customer.mobile, collectionData, {
        language: language === "english" ? "english" : "tamil",
      });
      return whatsappQueuedResponse(res, result, "WhatsApp collection receipt queued for sending");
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
      const shopId = requireShopId(req);
      
      // Get place's English name
      let placeEnglishName = '';
      if (customer.placeId) {
        const place = await storage.getPlace(customer.placeId);
        placeEnglishName = place?.englishName || '';
      }

      // Send payment reminder via WhatsApp using proper template
      const result = await whatsAppManager.sendPaymentReminder(
        shopId,
        customer.mobile || "",
        customer.name,
        customer.englishName || customer.name,
        placeEnglishName,
        outstandingAmount,
        language,
        customer.id
      );

      return whatsappQueuedResponse(res, result, "Payment reminder queued for WhatsApp sending");
    } catch (error) {
      console.error("Payment reminder error:", error);
      res.status(500).json({ error: "Failed to send payment reminder" });
    }
  });

  // Send WhatsApp payment reminder
  app.post("/api/customers/payment-reminder", requireAuth, async (req, res) => {
    try {
      const { customerId, language = 'tamil' } = req.body;
      const shopId = requireShopId(req);
      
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

      const result = await whatsAppManager.sendPaymentReminder(
        shopId,
        customer.mobile || "",
        customer.name,
        customer.englishName || customer.name,
        placeEnglishName,
        outstandingAmount,
        language,
        customer.id
      );
      return whatsappQueuedResponse(res, result, "Payment reminder queued for WhatsApp sending");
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

      

      const result = await whatsAppManager.sendCustomMessage(
        requireShopId(req),
        phoneNumber,
        `Test Payment Reminder: Outstanding balance ₹${Number(amount).toFixed(2)}`,
        "test",
      );
      return whatsappQueuedResponse(res, result, "Test WhatsApp reminder queued");
    } catch (error) {
      console.error("Test WhatsApp reminder error:", error);
      res.status(500).json({ 
        error: "Failed to test WhatsApp reminder", 
        details: errMessage(error),
        whatsappConfigured: await whatsAppManager.isConfigured(requireShopId(req)).catch(() => false)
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
      if (customerIds.length > 25) return res.status(400).json({ error: "Maximum 25 reminders per batch" });
      const bulkShopId = requireShopId(req);

      const customers = [];
      
      
      for (const id of customerIds) {
        const customer = await storage.getCustomer(parseInt(id));
        if (customer && customer.shopId === bulkShopId) {
          const outstandingAmount = parseFloat(customer.currentBalance || '0');
          
          
          if (outstandingAmount > 0 && outstandingAmount >= Math.max(0, Number(minOutstanding) || 0)) {
            customers.push({
              customer,
              amount: outstandingAmount,
              daysOverdue: 0 // Can be calculated based on payment history
            });
            
          } else {
            
          }
        } else {
          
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
      const shopId = requireShopId(req);
      let successCount = 0;
      let failedCount = 0;
      
      for (const customerData of customers) {
        try {
          const result = await whatsAppManager.sendPaymentReminder(
            shopId,
            customerData.customer.mobile || "",
            customerData.customer.name,
            customerData.customer.englishName || customerData.customer.name,
            "",
            customerData.amount,
            language,
            customerData.customer.id
          );
          if (result.accepted) {
            successCount++;
            
          } else {
            failedCount++;
            
          }
        } catch (error) {
          console.error("Failed to queue payment reminder:", errMessage(error));
          failedCount++;
        }
      }
      
      const result = { success: successCount, failed: failedCount };
      
      res.json({ 
        success: result.success > 0,
        message: result.success > 0 ?
          `Queued ${result.success} WhatsApp payment reminders (sent one-by-one with pacing)` :
          `No WhatsApp reminders queued — check WhatsApp settings/connection`,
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
      const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
      const startOfDay = new Date(Date.parse(istToday + "T00:00:00Z") - 330 * 60000);
      const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000);

      const todaySales = await storage.getSalesByDateRange(startOfDay, endOfDay, requireShopId(req));
      const todayCollections = await storage.getCollectionsByDateRange(startOfDay, endOfDay, requireShopId(req));
      
      const totalSales = todaySales.reduce((sum, sale) => sum + parseFloat(sale.total), 0);
      const totalCollections = todayCollections.reduce((sum, col) => sum + parseFloat(col.amount), 0);
      
      // Calculate total outstanding from all customers
      const allCustomers = await storage.getAllCustomers(effectiveShopId(req) ?? undefined);
      const totalOutstanding = allCustomers.reduce((sum, customer) => sum + Math.max(0, parseFloat(customer.currentBalance || '0')), 0);

      const shopId = requireShopId(req);
      const { expenses: expensesTable } = await import("@shared/schema");
      const { gte: gteOp, lt: ltOp } = await import("drizzle-orm");
      const todayExpenses = await db.select().from(expensesTable).where(and(
        eq(expensesTable.shopId, shopId), eq(expensesTable.status, "approved"),
        gteOp(expensesTable.expenseDate, startOfDay), ltOp(expensesTable.expenseDate, endOfDay),
      )).catch(() => []);
      const result = await whatsAppManager.sendDailySummary(shopId, adminMobile, {
        salesCount: new Set(todaySales.map((s) => s.billNo || s.id)).size,
        totalSales,
        collectionsCount: todayCollections.length,
        totalCollections,
        totalOutstanding,
        totalExpenses: todayExpenses.reduce((sum, e) => sum + parseFloat(e.amount), 0),
        expensesCount: todayExpenses.length,
      }, { language: language === "tamil" ? "tamil" : "english" });
      return whatsappQueuedResponse(res, result, "Daily summary queued for WhatsApp sending");
    } catch (error) {
      console.error("Daily SMS report error:", error);
      res.status(500).json({ error: "Failed to send daily SMS report" });
    }
  });

  // WhatsApp Template Management API
  app.get("/api/whatsapp-templates", requireAuth, async (req, res) => {
    try {
      const templates = await templateStorage.getAllTemplatesForShop(requireShopId(req));
      res.json(templates);
    } catch (error) {
      console.error("Error fetching WhatsApp templates:", error);
      res.status(500).json({ error: "Failed to fetch WhatsApp templates" });
    }
  });

  app.post("/api/whatsapp-templates/save", requireAuth, async (req, res) => {
    try {
      const { templateId, language, content } = req.body;
      
      if (!templateId || !language || !String(content ?? "").trim()) {
        return res.status(400).json({ error: "Missing required fields" });
      }
      if (String(content).length > 4000) return res.status(400).json({ error: "Template is too long (max 4000 characters)" });
      if (/upi:\/\/pay\?[^\s]*pa=(?!\{\{upi_id\}\})[^&\s]+/i.test(String(content)))
        return res.status(400).json({ error: "Use {{upi_id}} for UPI payment — do not paste a fixed UPI ID in the template" });

      await templateStorage.saveTemplateForShop(
        requireShopId(req), String(templateId),
        language === "tamil" ? "tamil" : "english", String(content));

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

      const shopIdForVars = requireShopId(req);
      const shopRow = await storage.getShop(shopIdForVars).catch(() => null);
      const branding = await resolveShopBranding(shopIdForVars).catch(() => null);
      const businessName = branding?.businessName || shopRow?.name || "";
      const processedTemplate = templateStorage.processTemplate(template, {
        ...(testData || {}),
        shop_name: businessName,
        shop_name_url: encodeURIComponent(businessName),
        branch_name: shopRow && businessName !== shopRow.name ? shopRow.name : "",
        shop_address: branding?.address ?? shopRow?.address ?? "",
        branch_address: branding?.address ?? shopRow?.address ?? "",
        shop_phone: branding?.phone ?? shopRow?.phone ?? "",
      });

      // Send test message using database settings
      const shopId = requireShopId(req);
      const result = await whatsAppManager.sendCustomMessage(shopId, mobile, processedTemplate, "test");
      return whatsappQueuedResponse(res, result, "Test WhatsApp message queued");
    } catch (error) {
      console.error("Error testing WhatsApp template:", error);
      res.status(500).json({ error: "Failed to test WhatsApp template" });
    }
  });

  // Test WhatsApp sending via WhatsApp Web - for debugging delivery issues
  app.post("/api/test-sms", requireAuth, async (req, res) => {
    try {
      const { mobile, message = "Hello! This is a test message from SandhaiBook. If you receive this, WhatsApp notifications are working correctly." } = req.body;
      
      if (!mobile) {
        return res.status(400).json({ error: "Mobile number is required" });
      }

      

      // Test WhatsApp message using database settings
      const shopId = requireShopId(req);
      const result = await whatsAppManager.sendCustomMessage(shopId, mobile, message, "test");
      return whatsappQueuedResponse(res, result, "Test WhatsApp message queued. Check your WhatsApp for delivery.");
    } catch (error) {
      console.error("Test message error:", error);
      res.status(500).json({ error: "Failed to send test message" });
    }
  });

  // Reports routes
  const reportRange = (req: any, res: any) => {
    const { startDate, endDate } = req.query;
    if (!startDate && !endDate) return null;
    const valid = (v: any) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z"));
    if (!valid(startDate) || !valid(endDate) || String(startDate) > String(endDate)) {
      res.status(400).json({ message: "Valid startDate and endDate (YYYY-MM-DD) are required" });
      return undefined;
    }
    // IST inclusive: stored timestamps are UTC; IST day = UTC-5:30 bounds.
    return {
      start: new Date(Date.parse(startDate + "T00:00:00Z") - 330 * 60000),
      end: new Date(Date.parse(endDate + "T00:00:00Z") + 86400000 - 330 * 60000),
    };
  };
  app.get("/api/reports/sales", async (req, res) => {
    try {
      const branchScope = (req as any).consolidatedBranches
        ? undefined : (getContext()?.shopId ?? effectiveShopId(req) ?? undefined);
      const range = reportRange(req, res);
      if (range === undefined) return;
      const sales = range
        ? await storage.getSalesByDateRange(range.start, range.end, branchScope)
        : await storage.getAllSales(branchScope);
      res.json(sales);
    } catch (error) {
      res.status(500).json({ message: "Failed to generate sales report" });
    }
  });

  app.get("/api/reports/collections", async (req, res) => {
    try {
      const branchScope = (req as any).consolidatedBranches
        ? undefined : (getContext()?.shopId ?? effectiveShopId(req) ?? undefined);
      const range = reportRange(req, res);
      if (range === undefined) return;
      const collections = range
        ? await storage.getCollectionsByDateRange(range.start, range.end, branchScope)
        : await storage.getAllCollections(branchScope);
      res.json(collections);
    } catch (error) {
      res.status(500).json({ message: "Failed to generate collections report" });
    }
  });

  // WhatsApp notification endpoint (real send; honest 501 when unconfigured)
  app.post("/api/whatsapp/send", requireAuth, async (req, res) => {
    try {
      const { to, message } = req.body || {};
      if (!to || !message) return res.status(400).json({ success: false, error: "to and message are required" });
      const shopId = requireShopId(req);
      const mediaUrl = typeof req.body?.mediaUrl === "string" && /^\/api\/files\//.test(req.body.mediaUrl) ? req.body.mediaUrl : undefined;
      const result = mediaUrl
        ? await whatsAppManager.sendMediaMessage(shopId, String(to), String(message), mediaUrl, req.body?.filename)
        : await whatsAppManager.sendCustomMessage(shopId, String(to), String(message));
      return whatsappQueuedResponse(res, result, "WhatsApp notification queued for sending");
    } catch (error) {
      console.error("WhatsApp send error:", errMessage(error));
      res.status(500).json({ success: false, message: "Failed to send WhatsApp notification" });
    }
  });

  // OCR routes
  app.post("/api/ocr/analyze-sales", requireAuth, async (req, res) => {
    try {
      await assertFeature("ocr", "OCR");
      if (!ocrConfigured(req.headers["x-vercel-oidc-token"] as string | undefined)) {
        return res.status(501).json({ error: "OCR is not activated yet on the server.", code: "OCR_NOT_CONFIGURED" });
      }
      const { image, language } = req.body;
      
      if (!image || typeof image !== "string") {
        return res.status(400).json({ error: "No image provided" });
      }
      if (image.length > 14_000_000) {
        return res.status(413).json({ error: "Image too large (max ~10MB)" });
      }

      const prompt = language === "tamil" 
        ? `இந்த படத்தில் உள்ள விற்பனை தகவல்களை பகுப்பாய்வு செய்து JSON வடிவத்தில் பதிலளிக்கவும். பின்வரும் தகவல்களை பிரித்தெடுக்கவும்:
1. தயாரிப்பு பெயர்கள் (தமிழ் மற்றும் ஆங்கிலத்தில்)
2. அளவுகள் (கிலோ, கிராம் போன்றவை)
3. விலைகள் (ரூபாய்)
4. மொத்த தொகைகள்
5. நம்பிக்கை மதிப்பீடு (0-1)

கமிஷன் சந்தை விற்பனை தொடர்பான தகவல்களில் கவனம் செலுத்தவும் (மீன், பழம், காய்கறி, பூ அல்லது பிற வர்த்தகம்).`
        : `Analyze this sales document image and extract sales information in JSON format. Extract:
1. Product names (in Tamil and English if available)
2. Quantities (kg, grams, pieces)
3. Unit prices (in rupees)
4. Total amounts
5. Confidence scores (0-1)

Focus on commission-market trading information (fish, fruit, vegetable, flower or any other trade). Product names may be in Tamil or English.`;

      const ocrText = await runVisionOcr(
        `${prompt}\n\nPlease respond with a JSON object in this exact format:\n{\n  "supplierInfo": "Customer/supplier name",\n  "billNumber": "Bill number",\n  "date": "Date in DD-MM-YYYY format",\n  "totalAmount": "Overall bill amount",\n  "items": [\n    {\n      "productName": "Product name from Particulars column",\n      "quantity": "Weight from Total Wgt column",\n      "rate": "Rate from Rate column (price per kg)",\n      "amount": "Amount from Amount column",\n      "confidence": 0.95\n    }\n  ],\n  "rawText": "All text extracted from image"\n}`,
        [{ data: image.replace(/^data:image\/[a-z]+;base64,/, ""), mediaType: "image/jpeg" }],
        2000,
        req.headers["x-vercel-oidc-token"] as string | undefined,
      );

      let result;
      try {
        result = JSON.parse(ocrText || "{}");
      } catch (parseError) {
        // If JSON parsing fails, create a basic response
        result = {
          items: [],
          rawText: ocrText || "",
          error: "Could not parse structured data from OCR response"
        };
      }

      const tid = getContext()?.tenantId;
      if (tid) await incrementUsage(tid, "ocr_count").catch(() => undefined);
      res.json(result);
    } catch (error) {
      if (error instanceof HttpError && error.code) return res.status(error.status).json(saasErrorBody(error));
      console.error("OCR analysis error:", error);
      res.status(500).json({ 
        error: "OCR analysis failed",
        details: error instanceof Error ? error.message : "Unknown error"
      });
    }
  });

  // OCR status: lets the UI say plainly whether scanning is activated.
  app.get("/api/ocr/status", requireAuth, async (req, res) => {
    const oidc = req.headers["x-vercel-oidc-token"] as string | undefined;
    res.json({ configured: ocrConfigured(oidc), provider: ocrProvider() });
  });

  // Wake the voice-agent (Render free tier sleeps) before an OCR upload so
  // the scan request itself does not eat the cold start.
  app.get("/api/ocr/prewarm", requireAuth, async (_req, res) => {
    const ws = process.env.VOICE_AGENT_WS_URL || "";
    if (!ws.startsWith("wss://")) return res.json({ warmed: false });
    const base = `https://${ws.slice("wss://".length).replace(/\/.*$/, "")}`;
    try {
      const r = await fetch(`${base}/health`, { signal: AbortSignal.timeout(55_000) });
      return res.json({ warmed: r.ok });
    } catch {
      return res.json({ warmed: false });
    }
  });

  // OCR Purchase: handwritten bill photos (printed bill OR notebook page,
  // any party, up to 4 pages of one bill) -> structured rows for REVIEW.
  // Nothing is saved here; the user edits and applies to the form.
  app.post("/api/ocr/purchase", requireAuth, async (req, res) => {
    try {
      await assertFeature("ocr", "OCR");
      if (!ocrConfigured(req.headers["x-vercel-oidc-token"] as string | undefined)) {
        return res.status(501).json({
          error: "OCR is not activated yet on the server.",
          code: "OCR_NOT_CONFIGURED",
        });
      }
      const rawImages: any[] = Array.isArray(req.body?.images)
        ? req.body.images
        : req.body?.image ? [{ data: req.body.image, mediaType: req.body.mediaType }] : [];
      const images = rawImages.slice(0, 4).map((i: any) => ({
        data: (typeof i === "string" ? i : i?.data)?.replace?.(/^data:image\/[a-z]+;base64,/, ""),
        mediaType: ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(i?.mediaType) ? i.mediaType : "image/jpeg",
      })).filter((i: any) => typeof i.data === "string" && i.data.length > 100);
      if (!images.length) return res.status(400).json({ error: "No bill photo provided" });
      if (images.some((i: any) => i.data.length > 14_000_000)) {
        return res.status(413).json({ error: "Photo too large (max ~10MB per page)" });
      }

      const text = await runVisionOcr(OCR_PURCHASE_PROMPT, images, 4000, req.headers["x-vercel-oidc-token"] as string | undefined);

      let parsed: any = null;
      try { parsed = JSON.parse(text.replace(/^```(?:json)?/m, "").replace(/```$/m, "").trim()); }
      catch {
        const m = text.match(/\{[\s\S]*\}/);
        if (m) { try { parsed = JSON.parse(m[0]); } catch { /* fall through */ } }
      }
      if (!parsed) parsed = { items: [], rawText: text };
      const bill = normalizeOcrBill(parsed);
      const tid = getContext()?.tenantId;
      if (tid) await incrementUsage(tid, "ocr_count").catch(() => undefined);
      res.json(bill);
    } catch (error) {
      if (error instanceof HttpError && error.code) return res.status(error.status).json(saasErrorBody(error));
      console.error("OCR purchase analysis error:", error);
      res.status(500).json({
        error: "Could not read the bill photo. Try a clearer, straight photo.",
        details: error instanceof Error ? error.message : "Unknown error",
      });
    }
  });

  // Purchase Voucher routes
  app.get("/api/purchase-vouchers", requireAuth, async (req: any, res: Response) => {
    try {
      const vouchers = await storage.getAllPurchaseVouchers(requireShopId(req));
      res.json(vouchers);
    } catch (error) {
      console.error("Error fetching purchase vouchers:", error);
      res.status(500).json({ message: "Failed to fetch purchase vouchers" });
    }
  });

  app.post("/api/purchase-vouchers", requireAuth, async (req: any, res: Response) => {
    try {
      const voucherData = {
        shopId: requireShopId(req),
        voucherDate: new Date(req.body.voucherDate),
        partyId: Number(req.body.partyId),
        productId: Number(req.body.productId),
        estimatedQuantity: req.body.estimatedQuantity.toString(),
        estimatedPrice: req.body.estimatedPrice.toString(),
        estimatedTotal: String(req.body.estimatedTotal ?? 0), // recomputed server-side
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
        estimatedQuantity: req.body.estimatedQuantity ? String(req.body.estimatedQuantity) : undefined,
        estimatedPrice: req.body.estimatedPrice ? String(req.body.estimatedPrice) : undefined,
        estimatedTotal: req.body.estimatedTotal ? String(req.body.estimatedTotal) : undefined,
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

      const partySales = await storage.getSalesByParty(partyId);
      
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
      await storage.markSalesAsBilled(saleIds.map((id: any) => parseInt(id)).filter(Number.isFinite), billDate);
      
      // Step 2: Get the sales that were just billed
      const billedSales = await storage.getSalesByIds(
        saleIds.map((id: any) => parseInt(id)).filter(Number.isFinite));
      
      // Step 3: Close related vouchers for each unique party
      const uniquePartyIds = Array.from(new Set(billedSales.map(sale => sale.partyId)));
      
      for (const partyId of uniquePartyIds) {
        // Close only vouchers for products actually billed — closing every
        // active lot wiped stock-in for unbilled lots of this supplier.
        const billedProducts = new Set(
          billedSales.filter((sale: any) => sale.partyId === partyId).map((sale: any) => sale.productId));
        const activeVouchers = await storage.getActivePurchaseVouchersByParty(partyId);
        for (const voucher of activeVouchers) {
          if (billedProducts.has(voucher.productId)) {
            await storage.closePurchaseVoucher(voucher.id);
          }
        }
      }
      
      
      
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

  // Update sale route. Whitelist ONLY: spreading req.body let a caller
  // rewrite billNo / supplier-bill flags / createdBy, or point the sale at
  // another shop's customer/party/product/voucher (money then lands in the
  // wrong ledger). total is never accepted — storage recomputes qty x price.
  app.put("/api/sales/:id", requireAuth, async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ error: "Invalid sale ID" });
      const existing = await storage.getSale(id);
      if (!existing) return res.status(404).json({ message: "Sale not found" });
      const body = req.body || {};
      const updates: any = {};
      const refId = (field: string) => {
        if (body[field] === undefined) return true;
        const v = parseInt(body[field]);
        if (!Number.isInteger(v) || v <= 0) return false;
        updates[field] = v;
        return true;
      };
      for (const f of ["customerId", "partyId", "productId"]) {
        if (!refId(f)) return res.status(400).json({ error: `Invalid ${f}` });
      }
      if (body.voucherId !== undefined) {
        if (body.voucherId === null || body.voucherId === "") updates.voucherId = null;
        else if (!refId("voucherId")) return res.status(400).json({ error: "Invalid voucherId" });
      }
      for (const f of ["quantity", "price"] as const) {
        if (body[f] !== undefined) {
          const v = parseFloat(body[f]);
          if (!Number.isFinite(v) || v <= 0)
            return res.status(400).json({ error: `Invalid ${f} value` });
          updates[f] = String(v);
        }
      }
      if (body.wastageQuantity !== undefined) {
        const v = parseFloat(body.wastageQuantity);
        const qty = parseFloat(updates.quantity ?? existing.quantity);
        if (!Number.isFinite(v) || v < 0 || v > qty)
          return res.status(400).json({ error: "Invalid wastageQuantity value" });
        updates.wastageQuantity = String(v);
      }
      if (body.unit !== undefined)
        updates.unit = body.unit ? String(body.unit).slice(0, 32) : null;
      if (body.saleDate !== undefined) {
        const d = new Date(body.saleDate);
        if (isNaN(d.getTime())) return res.status(400).json({ error: "Invalid saleDate" });
        updates.saleDate = d;
      }
      if (body.isPrinted !== undefined) {
        if (typeof body.isPrinted !== "boolean")
          return res.status(400).json({ error: "Invalid isPrinted value" });
        updates.isPrinted = body.isPrinted;
      }
      if (!Object.keys(updates).length)
        return res.status(400).json({ error: "No editable sale fields supplied" });
      // Same-shop refs: scope alone allows other accessible branches, but a
      // sale's customer/party/product/voucher must belong to ITS shop.
      const sameShop = (row: any) => row && row.shopId === existing.shopId;
      if (updates.customerId && !sameShop(await storage.getCustomer(updates.customerId)))
        return res.status(400).json({ error: "Invalid customer for this shop" });
      if (updates.partyId && !sameShop(await storage.getParty(updates.partyId)))
        return res.status(400).json({ error: "Invalid party for this shop" });
      if (updates.productId && !sameShop(await storage.getProduct(updates.productId)))
        return res.status(400).json({ error: "Invalid product for this shop" });
      if (updates.voucherId) {
        const voucher = await storage.getPurchaseVoucher(updates.voucherId);
        if (!sameShop(voucher)
          || voucher!.partyId !== (updates.partyId ?? existing.partyId)
          || voucher!.productId !== (updates.productId ?? existing.productId))
          return res.status(400).json({ error: "Invalid voucher for this sale" });
      }
      // Stock guard: an edit that takes MORE of a product out of stock
      // (qty/wastage up, or product changed) must have stock available,
      // same as a new sale. Reductions return stock automatically.
      {
        const newProductId = updates.productId ?? existing.productId;
        const newQty = parseFloat(updates.quantity ?? existing.quantity)
          + parseFloat(updates.wastageQuantity ?? String(existing.wastageQuantity ?? 0));
        const alreadyOut = newProductId === existing.productId
          ? parseFloat(existing.quantity) + (parseFloat(String(existing.wastageQuantity ?? 0)) || 0)
          : 0;
        if (newQty > alreadyOut)
          await assertStockForSale(existing.shopId, newProductId, newQty - alreadyOut);
      }
      const updatedSale = await storage.updateSale(id, updates);
      if (!updatedSale) return res.status(404).json({ message: "Sale not found" });
      res.json(updatedSale);
    } catch (error) {
      console.error("Error updating sale:", errMessage(error));
      res.status(error instanceof HttpError ? error.status : 500)
        .json({ message: "Failed to update sale", error: errMessage(error) });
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
      const shopId = effectiveShopId(req) ?? undefined;
      const payments = await storage.getAllSupplierPayments(shopId);
      res.json(payments);
    } catch (error) {
      console.error("Error fetching supplier payments:", error);
      res.status(500).json({ message: "Failed to fetch supplier payments" });
    }
  });

  app.post("/api/supplier-payments", requireAuth, async (req, res) => {
    try {
      const partyId = parseInt(req.body.partyId);
      if (!(await storage.getParty(partyId))) {
        return res.status(400).json({ message: "Invalid party for this shop" });
      }
      const paymentDate = new Date(req.body.paymentDate || Date.now());
      if (isNaN(paymentDate.getTime())) {
        return res.status(400).json({ message: "Invalid paymentDate" });
      }
      const paymentData = {
        shopId: requireShopId(req),
        partyId,
        amount: String(req.body.amount),
        paymentDate,
        paymentMethod: req.body.paymentMethod || "cash",
        notes: req.body.notes || null,
        idempotencyKey: idempotencyKeyFrom(req),
      };
      
      const payment = insertSupplierPaymentSchema.parse(paymentData);
      // Optional explicit allocation: allocations: [{billNumber, billDate?,
      // amount?}] or a single billNumber. Without either, the payment is
      // applied FIFO to the oldest unpaid purchase bills; any remainder is
      // kept as an advance for future bills.
      let allocations: { billNumber?: string; billDate?: string; amount?: string | number }[] | undefined;
      if (Array.isArray(req.body.allocations)) {
        allocations = req.body.allocations.map((a: any) => ({
          billNumber: a?.billNumber ? String(a.billNumber) : undefined,
          billDate: a?.billDate ? String(a.billDate) : undefined,
          amount: a?.amount,
        }));
        if ((allocations ?? []).some((a) => !a.billNumber)) {
          return res.status(400).json({ message: "Each allocation needs a billNumber" });
        }
      } else if (req.body.billNumber) {
        allocations = [{
          billNumber: String(req.body.billNumber),
          billDate: req.body.billDate ? String(req.body.billDate) : undefined,
        }];
      }
      const newPayment = await storage.createSupplierPayment(payment, allocations);
      res.status(201).json(newPayment);
    } catch (error) {
      console.error("Supplier payment creation error:", error);
      res.status(error instanceof HttpError ? error.status : 400).json({ 
        message: "Invalid payment data",
        details: error instanceof Error ? error.message : "Unknown error"
      });
    }
  });

  // Purchase bill history: grouped bills with paid / balance / status and
  // the supplier payments allocated to each bill. Reading reconciles any
  // legacy unallocated payments FIFO (advance application), so a payment
  // recorded before its bill still shows against that bill.
  app.get("/api/purchase-bills", requireAuth, async (req, res) => {
    try {
      const partyId = req.query.partyId != null ? parseInt(String(req.query.partyId)) : undefined;
      if (partyId !== undefined && Number.isNaN(partyId)) {
        return res.status(400).json({ message: "Invalid party ID" });
      }
      const result = await storage.getPurchaseBills(effectiveShopId(req) ?? undefined, partyId);
      res.json(result);
    } catch (error) {
      console.error("Error fetching purchase bills:", error);
      res.status(500).json({ message: "Failed to fetch purchase bills" });
    }
  });

  // Supplier ledger: bills + payments + advance + balance payable.
  app.get("/api/supplier-ledger/:partyId", requireAuth, async (req, res) => {
    try {
      const partyId = parseInt(req.params.partyId);
      if (Number.isNaN(partyId)) return res.status(400).json({ message: "Invalid party ID" });
      const ledger = await storage.getSupplierLedger(partyId);
      if (!ledger) return res.status(404).json({ message: "Supplier not found for this shop" });
      res.json(ledger);
    } catch (error) {
      console.error("Error fetching supplier ledger:", error);
      res.status(500).json({ message: "Failed to fetch supplier ledger" });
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
      const shopId = requireShopId(req);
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
      const { reportType, data } = req.body;
      if (reportType !== "bill") await assertFeature("reportsPdf", "PDF reports");
      const filename = String(req.body.filename || `${reportType || "report"}-report.pdf`)
        .replace(/[^a-zA-Z0-9._-]/g, "_");

      // Shop header always comes from the server-side shop record, never
      // from the request body. Arbitrary client HTML is NOT accepted:
      // rendering it in Chromium would be an SSRF/XSS surface. Clients
      // send structured report/bill data (shared/print-documents.ts).
      const shop = await storage.getShop(requireShopId(req)).catch(() => null);
      const branding = shop ? await resolveShopBranding(shop.id) : null;
      const printShop = shop ? {
        name: branding?.businessName || shop.name, tamilName: shop.tamilName,
        branchName: branding?.businessName && branding.businessName !== shop.name ? shop.name : null,
        proprietorName: (shop as any).proprietorName,
        address: branding?.address ?? shop.address,
        phone: branding?.phone ?? shop.phone,
        email: branding?.email ?? (shop as any).email,
        gstNumber: branding?.gstNumber ?? (shop as any).gstNumber,
        logoUrl: branding?.logoUrl ?? null,
        tradeLabel: branding?.tradeLabel, tradeLabelTa: branding?.tradeLabelTa,
        brandColor: branding?.brandColor, businessName: branding?.businessName,
      } : {};

      let htmlContent = '';
      let paper: "A4" | "A4-landscape" | "thermal80" | "thermal58" | undefined;

      if (reportType === 'report' && req.body.report) {
        const report = req.body.report;
        if (!Array.isArray(report.headers) || report.headers.length > 20
          || !Array.isArray(report.rows) || report.rows.length > 5000) {
          return res.status(400).json({ message: "Report too large" });
        }
        htmlContent = createReportHTML({ ...report, lang: report.lang === "ta" ? "ta" : "en", shop: printShop });
        paper = report.paper ?? (report.headers.length > 6 ? "A4-landscape" : "A4");
      } else if (reportType === 'bill' && req.body.bill) {
        htmlContent = createBillHTML({ ...req.body.bill, lang: req.body.bill.lang === "ta" ? "ta" : "en", shop: printShop });
        paper = req.body.bill.paper ?? "thermal80";
      } else if (reportType === 'net-balance') {
        htmlContent = createNetBalanceReportHTML({ ...data, lang: data?.lang === "ta" ? "ta" : "en", shop: printShop });
        paper = "A4";
      } else if (reportType === 'customer-wise-sales') {
        htmlContent = createCustomerWiseSalesReportHTML({ ...data, lang: data?.lang === "ta" ? "ta" : "en", shop: printShop });
        paper = "A4-landscape";
      } else {
        return res.status(400).json({ message: "Unsupported report type" });
      }
      
      // Generate PDF using Puppeteer with Tamil font support
      const pdfBuffer = await generateTamilPDF(htmlContent, filename || `${reportType}-report.pdf`, { paper });
      
      // Set headers for PDF download
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename || `${reportType}-report.pdf`}"`);
      res.setHeader('Content-Length', pdfBuffer.length);
      
      // Send PDF
      res.send(pdfBuffer);
      
    } catch (error) {
      if (error instanceof HttpError && error.code) return res.status(error.status).json(saasErrorBody(error));
      console.error("Error generating Tamil PDF:", error);
      res.status(500).json({ message: "Failed to generate PDF" });
    }
  });

  // Test WhatsApp service endpoint
  app.post("/api/test-whatsapp", requireAuth, async (req, res) => {
    try {
      const { mobile, message } = req.body;
      const shopId = requireShopId(req);
      
      if (!mobile) {
        return res.status(400).json({ error: "Mobile number is required" });
      }

      const testMessage = message || "Test message - WhatsApp service is working!";
      
      const result = await whatsAppManager.sendCustomMessage(shopId, mobile, testMessage, "test");
      return whatsappQueuedResponse(res, result, "Test WhatsApp message queued");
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

      const shopId = effectiveShopId(req);
      if (!shopId) {
        return res.status(400).json({ error: "Shop ID required" });
      }

      try {
        const fileName = req.file.originalname || '';
        const fileExt = fileName.toLowerCase().split('.').pop();
        let transactions = [];

        if (fileExt === 'csv') {
          // Parse CSV file
          
          const csvText = req.file.buffer.toString('utf-8');
          transactions = parseCSVToTransactions(csvText);
        } else if (fileExt === 'xlsx' || fileExt === 'xls') {
          // Parse Excel file
          
          transactions = await parseExcelToTransactions(req.file.buffer);
        } else {
          // Assume PDF or text file - extract all printable ASCII
          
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
      const shopId = effectiveShopId(req);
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
      const shopId = effectiveShopId(req);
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
          
          continue;
        }
        
        // Validate amount is a valid number
        const amountNum = parseFloat(cleanTransaction.amount);
        if (isNaN(amountNum) || amountNum <= 0) {
          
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
      const shopId = requireShopId(req);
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
        notes: `Bank statement transaction: ${transaction.transactionNote}`,
        // Retry-safe: reprocessing the same bank row returns the same collection.
        idempotencyKey: `bank-statement:${transaction.id}`,
      } as any);
      
      // Mark transaction as processed
      await db.update(bankStatementTransactions)
        .set({ 
          isProcessed: true,
          collectionId: collection.id,
          extractedCustomerId: finalCustomerId // Update if overridden
        })
        .where(and(eq(bankStatementTransactions.id, transactionId), eq(bankStatementTransactions.shopId, shopId!)));
      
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
  // Configure / QR pairing / test / disconnect are shop-admin only.
  // Recommended provider: WhatsApp Web QR pairing with the shop's own
  // business number (low-volume transactional messages, no bulk).
  app.get("/api/whatsapp/settings/:shopId", requireAuth, requireWhatsAppAdmin, async (req, res) => {
    try {
      const shopId = parseInt(req.params.shopId);
      const config = await whatsAppManager.getWhatsAppConfig(shopId);
      const webStatus = await whatsAppWebManager.getStatus(shopId);
      res.json({
        provider: config.provider,
        isEnabled: config.isEnabled,
        isTestMode: config.isTestMode,
        defaultLanguage: config.defaultLanguage,
        activities: config.activities,
        sendDelayMs: config.sendDelayMs,
        dailyCap: config.dailyCap,
        botEnabled: config.botEnabled,
        botAdminMobiles: config.botAdminMobiles,
        web: webStatus,
      });
    } catch (error) {
      console.error("Error fetching WhatsApp settings:", errMessage(error));
      res.status(500).json({ error: "Failed to fetch WhatsApp settings" });
    }
  });

  app.post("/api/whatsapp/settings/:shopId", requireAuth, requireWhatsAppAdmin, async (req, res) => {
    try {
      const shopId = parseInt(req.params.shopId);
      const body = req.body || {};
      const provider = ["whatsapp_web", "none"].includes(body.provider) ? body.provider : undefined;
      const activities: Record<string, boolean> = {};
      if (body.activities && typeof body.activities === "object") {
        for (const [key, value] of Object.entries(body.activities)) {
          if (typeof value === "boolean") activities[key] = value;
        }
      }
      if (provider === "whatsapp_web") await assertFeature("whatsappWeb", "WhatsApp Web");
      const saved = await whatsAppManager.saveWhatsAppSettings(shopId, {
        provider,
        isEnabled: typeof body.isEnabled === "boolean" ? body.isEnabled : undefined,
        isTestMode: typeof body.isTestMode === "boolean" ? body.isTestMode : undefined,
        defaultLanguage: body.defaultLanguage === "english" ? "english" : body.defaultLanguage === "tamil" ? "tamil" : undefined,
        sendDelayMs: Number.isFinite(Number(body.sendDelayMs)) && body.sendDelayMs != null ? Number(body.sendDelayMs) : undefined,
        dailyCap: Number.isFinite(Number(body.dailyCap)) && body.dailyCap != null ? Number(body.dailyCap) : undefined,
        activities,
        botEnabled: typeof body.botEnabled === "boolean" ? body.botEnabled : undefined,
        botAdminMobiles: body.botAdminMobiles !== undefined
          ? (await import("../shared/whatsapp-bot")).normalizeAdminMobiles(body.botAdminMobiles)
          : undefined,
      } as any);
      await writeAudit({
        action: "whatsapp.settings_saved", entityType: "shop", entityId: shopId,
        metadata: { provider: saved.provider, isEnabled: saved.isEnabled }, ip: req.ip,
      });
      res.json({
        success: true,
        message: "WhatsApp settings saved successfully",
        provider: saved.provider,
        isEnabled: saved.isEnabled,
        activities: saved.activities,
        sendDelayMs: saved.sendDelayMs,
        dailyCap: saved.dailyCap,
        botEnabled: saved.botEnabled,
        botAdminMobiles: saved.botAdminMobiles,
      });
    } catch (error) {
      if (error instanceof HttpError) {
        return res.status(error.status).json(error.code ? saasErrorBody(error) : { error: error.message });
      }
      console.error("Error saving WhatsApp settings:", errMessage(error));
      res.status(500).json({ error: "Failed to save WhatsApp settings" });
    }
  });

  // WhatsApp Web QR pairing (shop admin only; QR image is a credential).
  app.get("/api/whatsapp/web/status/:shopId", requireAuth, requireWhatsAppAdmin, async (req, res) => {
    try {
      const shopId = parseInt(req.params.shopId);
      res.json(await whatsAppWebManager.getStatus(shopId));
    } catch (error) {
      console.error("Error fetching WhatsApp Web status:", errMessage(error));
      res.status(500).json({ error: "Failed to fetch WhatsApp Web status" });
    }
  });

  app.post("/api/whatsapp/web/connect/:shopId", requireAuth, requireWhatsAppAdmin, async (req, res) => {
    try {
      const shopId = parseInt(req.params.shopId);
      await assertFeature("whatsappWeb", "WhatsApp Web");
      // Connecting implies the shop wants WhatsApp Web as provider, enabled.
      await whatsAppManager.saveWhatsAppSettings(shopId, { provider: "whatsapp_web", isEnabled: true });
      const status = await whatsAppWebManager.connect(shopId);
      await writeAudit({
        action: "whatsapp.web_connect_started", entityType: "shop", entityId: shopId, ip: req.ip,
      });
      res.json(status);
    } catch (error) {
      if (error instanceof HttpError) {
        return res.status(error.status).json(error.code ? saasErrorBody(error) : { error: error.message });
      }
      console.error("Error connecting WhatsApp Web:", errMessage(error));
      res.status(500).json({ error: "Failed to start WhatsApp Web connection" });
    }
  });

  // Pairing stream (SSE): holds the request open for the whole QR scan
  // window so the serverless instance owning the socket cannot freeze
  // mid-pairing. Streams status events: connecting -> waiting_for_scan
  // (QR, refreshed on rotation) -> connected | error | timeout.
  app.post("/api/whatsapp/web/connect-stream/:shopId", requireAuth, requireWhatsAppAdmin, async (req, res) => {
    try {
      const shopId = parseInt(req.params.shopId);
      await assertFeature("whatsappWeb", "WhatsApp Web");
      await whatsAppManager.saveWhatsAppSettings(shopId, { provider: "whatsapp_web", isEnabled: true });
      await writeAudit({
        action: "whatsapp.web_connect_started", entityType: "shop", entityId: shopId, ip: req.ip,
      });
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });
      const abort = new AbortController();
      req.on("close", () => abort.abort());
      // Serverless proxies may not surface client abort on req; res
      // close is the reliable signal that the pairing page went away.
      // Without it a zombie stream kept reconnecting after disconnect.
      res.on("close", () => abort.abort());
      const heartbeat = setInterval(() => { try { res.write(": ping\n\n"); } catch { /* closed */ } }, 10_000);
      try {
        await whatsAppWebManager.connectAndHold(
          shopId,
          (status, event) => {
            try { res.write(`event: ${event}\ndata: ${JSON.stringify(status)}\n\n`); } catch { /* closed */ }
          },
          { signal: abort.signal },
        );
      } finally {
        clearInterval(heartbeat);
        try { res.end(); } catch { /* closed */ }
      }
    } catch (error) {
      if (res.headersSent) { try { res.end(); } catch { /* closed */ } return; }
      if (error instanceof HttpError) {
        return res.status(error.status).json(error.code ? saasErrorBody(error) : { error: error.message });
      }
      console.error("Error streaming WhatsApp Web pairing:", errMessage(error));
      res.status(500).json({ error: "Failed to start WhatsApp Web connection" });
    }
  });

  app.post("/api/whatsapp/web/disconnect/:shopId", requireAuth, requireWhatsAppAdmin, async (req, res) => {
    try {
      const shopId = parseInt(req.params.shopId);
      const status = await whatsAppWebManager.disconnect(shopId);
      await writeAudit({
        action: "whatsapp.web_disconnected", entityType: "shop", entityId: shopId, ip: req.ip,
      });
      res.json({ success: true, message: "WhatsApp Web disconnected and session removed", ...status });
    } catch (error) {
      console.error("Error disconnecting WhatsApp Web:", errMessage(error));
      res.status(500).json({ error: "Failed to disconnect WhatsApp Web" });
    }
  });

  app.get("/api/whatsapp/messages/:shopId", requireAuth, requireWhatsAppAdmin, async (req, res) => {
    try {
      const shopId = parseInt(req.params.shopId);
      const limit = parseInt(String(req.query.limit || "30"), 10);
      res.json(await whatsAppManager.recentMessages(shopId, Number.isFinite(limit) ? limit : 30));
    } catch (error) {
      console.error("Error fetching WhatsApp messages:", errMessage(error));
      res.status(500).json({ error: "Failed to fetch WhatsApp messages" });
    }
  });

  // Manual recovery: retry one queued/failed message (dedupes stuck
  // copies first, processes in-request so serverless cannot freeze it).
  app.post("/api/whatsapp/messages/:shopId/:id/retry", requireAuth, requireWhatsAppAdmin, async (req, res) => {
    try {
      const shopId = parseInt(req.params.shopId);
      const result = await whatsAppManager.retryMessage(shopId, parseInt(req.params.id));
      res.json({ success: result?.status === "sent", ...result });
    } catch (error) {
      res.status(error instanceof HttpError ? error.status : 500).json({ error: errMessage(error) });
    }
  });

  app.post("/api/whatsapp/messages/:shopId/process", requireAuth, requireWhatsAppAdmin, async (req, res) => {
    try {
      const shopId = parseInt(req.params.shopId);
      res.json(await whatsAppManager.processQueueNow(shopId));
    } catch (error) {
      res.status(error instanceof HttpError ? error.status : 500).json({ error: errMessage(error) });
    }
  });

  // Backstop queue drain (Vercel Cron daily on Hobby; in-request
  // processing is the primary path). Public exception in the guard above;
  // CRON_SECRET Bearer required, compared timing-safely over SHA-256
  // digests so neither length nor prefix leaks.
  app.get("/api/whatsapp/cron/process", async (req, res) => {
    const secret = process.env.CRON_SECRET;
    const digest = (v: string) => createHash("sha256").update(v).digest();
    const supplied = String(req.headers.authorization ?? "");
    if (!secret || !timingSafeEqual(digest(supplied), digest(`Bearer ${secret}`))) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    try {
      const { db } = await import("./db");
      const { whatsappMessageLog } = await import("../shared/schema");
      const { eq, lte, and } = await import("drizzle-orm");
      const rows = await db.selectDistinct({ shopId: whatsappMessageLog.shopId })
        .from(whatsappMessageLog)
        .where(and(eq(whatsappMessageLog.status, "queued"), lte(whatsappMessageLog.nextAttemptAt, new Date())))
        .limit(20);
      for (const row of rows) await whatsAppManager.processQueueNow(row.shopId).catch(() => undefined);
      res.json({ success: true, shops: rows.length });
    } catch (error) {
      res.status(500).json({ error: errMessage(error) });
    }
  });

  // Always-on customer-bot socket hold. Serverless cannot keep the
  // WhatsApp socket alive between requests, so a loop on the VPS calls
  // this continuously: each call holds bot-enabled shops' sockets open
  // ~45s receiving incoming text/voice, then releases cleanly.
  // Bearer WHATSAPP_HOLD_SECRET (timing-safe), no data returned.
  app.post("/api/whatsapp/bot/hold", async (req, res) => {
    const { botHoldAuthorized, holdBotSockets } = await import("./whatsapp-bot");
    if (!botHoldAuthorized(req.headers.authorization)) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    try {
      const result = await holdBotSockets(45_000);
      res.json({ success: true, ...result });
    } catch (error) {
      console.error("[whatsapp-bot] hold failed:", errMessage(error));
      res.status(500).json({ error: "Hold failed" });
    }
  });

  app.post("/api/whatsapp/test/:shopId", requireAuth, requireWhatsAppAdmin, async (req, res) => {
    try {
      const shopId = parseInt(req.params.shopId);
      const result = await whatsAppManager.testConnection(shopId);
      res.json(result);
    } catch (error) {
      console.error("Error testing WhatsApp connection:", errMessage(error));
      res.status(500).json({ error: "Connection test failed" });
    }
  });

  app.post("/api/whatsapp/send-message/:shopId", requireAuth, requireWhatsAppAdmin, async (req, res) => {
    try {
      const shopId = parseInt(req.params.shopId);
      const { mobile, message } = req.body || {};
      if (!mobile || !message) {
        return res.status(400).json({ error: "Mobile and message are required" });
      }
      const result = await whatsAppManager.sendCustomMessage(shopId, String(mobile), String(message), "test");
      return whatsappQueuedResponse(res, result, "Test message queued for WhatsApp sending");
    } catch (error) {
      console.error("Error sending WhatsApp message:", errMessage(error));
      res.status(500).json({ error: "Failed to send message" });
    }
  });

  app.post("/api/whatsapp/clear-cache/:shopId", requireAuth, requireWhatsAppAdmin, async (req, res) => {
    try {
      const shopId = parseInt(req.params.shopId);
      whatsAppManager.clearCache(shopId);
      res.json({ success: true, message: "WhatsApp cache cleared successfully" });
    } catch (error) {
      console.error("Error clearing WhatsApp cache:", errMessage(error));
      res.status(500).json({ error: "Failed to clear cache" });
    }
  });

  // Supplier WhatsApp bill: the stored bill (never client-supplied amounts)
  // is rendered as a letterhead PDF in the chosen print language and sent
  // as a WhatsApp *document* attachment with a summary caption to the
  // supplier's registered mobile. No mobile / invalid mobile / PDF
  // failure / WhatsApp not connected all fail honestly — there is no
  // text-only downgrade. Queueing, dedupe, message log and retry are the
  // shared WhatsApp queue (whatsapp-manager + web-session document send).
  app.post("/api/whatsapp/send-supplier-bill", requireAuth,
    requirePermission("purchases.bills"), async (req, res) => {
    const shopId = (() => { try { return requireShopId(req); } catch { return null; } })();
    try {
      if (!shopId) {
        return res.status(400).json({ error: "Select a tenant shop before continuing" });
      }
      const partyId = parseInt(String(req.body?.partyId ?? ""), 10);
      const billNumber = String(req.body?.billNumber ?? "").trim();
      const billDate = typeof req.body?.billDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.body.billDate)
        ? req.body.billDate : undefined;
      const lang = normalizeSupplierBillLang(req.body?.language ?? req.body?.lang);
      if (!Number.isInteger(partyId) || partyId <= 0 || !billNumber) {
        return res.status(400).json({ error: "partyId and billNumber are required" });
      }
      const party = await storage.getParty(partyId);
      // Shop-scoped: a supplier from another shop is "not found" here.
      if (!party || party.shopId !== shopId) {
        return res.status(404).json({ error: "Supplier not found for this shop" });
      }
      const auditBase = {
        entityType: "purchase_bill",
        entityId: `${partyId}|${billNumber}|${billDate ?? ""}`,
        metadata: { shopId, partyId, billNumber, billDate: billDate ?? null, language: lang },
      };
      if (!party.mobile || !normalizePhone(party.mobile)) {
        await writeAudit({ ...auditBase, action: "supplier_bill.whatsapp_pdf_failed",
          metadata: { ...auditBase.metadata, reason: party.mobile ? "invalid_mobile" : "no_mobile" } });
        return res.status(400).json({
          error: party.mobile
            ? "Supplier registered mobile number is invalid. Update the supplier mobile and try again."
            : "Supplier does not have a registered mobile number. Add it in Suppliers and try again.",
        });
      }
      const { bills } = await storage.getPurchaseBills(shopId, partyId);
      const selected = selectSupplierBill(bills as any, partyId, billNumber, billDate);
      if (!selected.bill || selected.bill.shopId !== shopId) {
        return res.status(selected.status ?? 404).json({
          error: selected.error ?? "Supplier bill not found for this shop",
        });
      }
      const bill = selected.bill;
      const [shop, branding, products] = await Promise.all([
        storage.getShop(shopId),
        resolveShopBranding(shopId).catch(() => null),
        storage.getAllProducts(shopId, true),
      ]);
      if (!shop) return res.status(404).json({ error: "Shop not found" });
      const printShop = {
        name: branding?.businessName || shop.name,
        tamilName: shop.tamilName,
        businessName: branding?.businessName ?? null,
        branchName: branding?.businessName && branding.businessName !== shop.name ? shop.name : null,
        proprietorName: (shop as any).proprietorName,
        address: branding?.address ?? shop.address,
        phone: branding?.phone ?? shop.phone,
        email: branding?.email ?? (shop as any).email,
        gstNumber: branding?.gstNumber ?? (shop as any).gstNumber,
        headerText: branding?.headerText ?? null,
        footerText: branding?.footerText ?? null,
        logoUrl: branding?.logoUrl ?? null,
        tradeLabel: branding?.tradeLabel,
        tradeLabelTa: branding?.tradeLabelTa,
        brandColor: branding?.brandColor,
      };
      const doc = buildSupplierBillDocument({ bill, party, products, shop: printShop, lang });
      let generated;
      try {
        generated = await generateSupplierBillPdf(doc);
      } catch (error) {
        await writeAudit({ ...auditBase, action: "supplier_bill.whatsapp_pdf_failed",
          metadata: { ...auditBase.metadata, reason: "pdf_generation_unavailable" } });
        console.error("Supplier bill PDF generation failed:", errMessage(error));
        return res.status(503).json({
          error: "Supplier bill PDF could not be generated, so nothing was sent on WhatsApp. Please try again.",
        });
      }
      const filename = supplierBillPdfFilename(bill);
      // Durable object storage (S3/R2) gives an https URL Baileys can
      // fetch on retry. Local disk is fine on a long-lived host when a
      // public base URL exists; on Vercel (ephemeral disk) the encrypted
      // message log carries the PDF bytes as a data URL instead, so the
      // document attachment and retry survive serverless instances.
      let mediaUrl: string | null = null;
      const storageDriver = (process.env.STORAGE_DRIVER || "local").toLowerCase();
      if (storageDriver === "s3" || !process.env.VERCEL) {
        try {
          const uploaded = await objectStorageService.uploadSupplierBillPdf(
            generated.buffer, bill.billNumber, party.name);
          if (/^https?:\/\//.test(uploaded)) {
            mediaUrl = uploaded;
          } else if (uploaded.startsWith("/api/files/")) {
            const base = (process.env.PUBLIC_BASE_URL || "").replace(/\/$/, "")
              || `${req.protocol}://${req.get("host")}`;
            mediaUrl = `${base}${uploaded}`;
          }
        } catch (error) {
          console.warn("Supplier bill PDF upload failed; using queued PDF bytes:",
            errMessage(error));
        }
      }
      if (!mediaUrl) {
        if (generated.buffer.length > 8 * 1024 * 1024) {
          return res.status(503).json({
            error: "Supplier bill PDF is too large to queue without file storage. Configure S3/R2 storage and try again.",
          });
        }
        mediaUrl = pdfDataUrl(generated.buffer);
      }
      const amounts = supplierBillAmounts(bill);
      const caption = buildSupplierBillCaption({
        bill, party, lang,
        shopName: branding?.businessName || shop.name,
      });
      const result = await whatsAppManager.sendSupplierBill(shopId, party.mobile, {
        supplierName: party.name,
        billNumber: bill.billNumber,
        date: supplierBillDateLabel(bill),
        itemsList: "",
        salesTotal: amounts.gross,
        commissionPercent: bill.commissionPercent,
        commissionAmount: amounts.commission,
        marketFee: amounts.marketFee,
        transport: amounts.transport,
        iceCharges: amounts.iceCharges,
        boxCharges: amounts.boxCharges,
        netAmount: amounts.net,
      }, {
        mediaUrl,
        mediaFilename: filename,
        language: lang === "ta" ? "tamil" : "english",
        caption,
        dedupeKey: supplierBillDedupeKey({ shopId, partyId, bill, lang, mobile: party.mobile }),
      });
      await writeAudit({
        ...auditBase,
        action: result.accepted
          ? "supplier_bill.whatsapp_pdf_queued"
          : "supplier_bill.whatsapp_pdf_failed",
        metadata: {
          ...auditBase.metadata,
          billKey: bill.billKey,
          logId: result.logId ?? null,
          status: result.finalStatus ?? result.status,
          reason: result.accepted ? null : result.reason ?? result.finalError ?? null,
          pdfEngine: generated.engine,
          pdfBytes: generated.buffer.length,
          filename,
          netAmount: amounts.net,
          paidAmount: amounts.paid,
          balancePayable: amounts.balance,
          mobileLast4: String(party.mobile).replace(/\D/g, "").slice(-4),
        },
      });
      return whatsappQueuedResponse(res, result,
        "Supplier bill PDF queued for WhatsApp sending");
    } catch (error) {
      console.error("Error sending supplier bill via WhatsApp:", errMessage(error));
      if (error instanceof HttpError) {
        return res.status(error.status).json({ error: error.message });
      }
      return res.status(500).json({ error: "Failed to send supplier bill PDF on WhatsApp" });
    }
  });

  // Supplier Payment Reminder WhatsApp
  app.post("/api/whatsapp/send-supplier-payment-reminder", requireAuth, async (req, res) => {
    try {
      const { partyId } = req.body;
      const party = await storage.getParty(partyId);
      if (!party) return res.status(404).json({ error: "Supplier not found" });
      if (!party.mobile) return res.status(400).json({ error: "Supplier does not have a mobile number" });
      const purchases = await storage.getPurchasesByParty(partyId);
      const supplierPayments = await storage.getSupplierPaymentsByParty(partyId);
      const totalPurchases = purchases.reduce((sum, p) => sum + parseFloat(p.netAmount || p.total), 0);
      const totalPayments = supplierPayments.reduce((sum, p) => sum + parseFloat(p.amount), 0);
      const balanceDue = totalPurchases - totalPayments;
      const lastBill = purchases.sort((a, b) =>
        new Date(b.purchaseDate || 0).getTime() - new Date(a.purchaseDate || 0).getTime()
      )[0];
      const shopId = requireShopId(req);
      const result = await whatsAppManager.sendSupplierPaymentReminder(shopId, party.mobile, {
        supplierName: party.name,
        totalPurchases,
        paymentsMade: totalPayments,
        balanceDue,
        lastBillDate: lastBill ? new Date(lastBill.purchaseDate || Date.now()).toLocaleDateString('en-GB') : 'N/A',
        lastBillNumber: lastBill?.billNumber || 'N/A',
      });
      return whatsappQueuedResponse(res, result, "Supplier payment reminder queued for WhatsApp sending");
    } catch (error) {
      console.error("Error sending supplier payment reminder:", errMessage(error));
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

  const httpServer = createServer(app);
  return httpServer;
}
