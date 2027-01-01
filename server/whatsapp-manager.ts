// WhatsApp sending for a shop via WhatsApp Web QR pairing with the shop's
// own business number (the only provider), activity toggles, and a
// DB-backed async queue
// with conservative pacing. Transactional messages only (bills, receipts,
// reminders to known customers/suppliers); no bulk/marketing features.
//
// Every send is enqueued in whatsapp_message_log first and processed in the
// background, so POS/sale/collection flows never block or fail because
// WhatsApp is down, and a disconnected provider leaves messages visibly
// queued instead of fake-succeeding.
import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { createHash } from "crypto";
import { db } from "./db";
import { customers, parties, paymentSettings, shops, users, whatsappMessageLog, whatsappSettings } from "../shared/schema";
import { EncryptionService } from "./encryption";
import { whatsAppWebManager, hasStoredSession } from "./whatsapp/web-session";
import { maskPhone, normalizePhone } from "./whatsapp/phone";
import {
  processNextJob,
  MAX_ATTEMPTS,
  isActivityEnabled,
  startOfDayIST,
  type QueueJob,
  type QueueStore,
  type TransportResult,
  type WhatsAppTransport,
} from "./whatsapp/queue-logic";
import {
  buildCollectionMessage,
  buildDailySummaryMessage,
  buildPaymentReminderMessage,
  buildSupplierBillMessage,
  buildSupplierPaymentReminderMessage,
  type ShopMessageInfo,
  type WhatsAppLanguage,
} from "./whatsapp/messages";
import { claimUsageTx, getEntitlements, invalidateEntitlements } from "./entitlements";
import {
  buildSaleBillCaption, buildSaleBillDocument, generateSaleBillPdf,
  saleBillDedupeKey, saleBillPdfFilename,
} from "./sale-bill-whatsapp";
import { pdfDataUrl } from "./whatsapp/media";
import { getContext, HttpError } from "./security";
import { templateStorage } from "./template-storage";
import {
  DEFAULT_ACTIVITY_TOGGLES,
  DEFAULT_DAILY_CAP,
  DEFAULT_SEND_DELAY_MS,
  MAX_DAILY_CAP,
  MAX_SEND_DELAY_MS,
  MIN_DAILY_CAP,
  MIN_SEND_DELAY_MS,
  WHATSAPP_ACTIVITY_META,
  selectProvider,
  type WhatsAppActivity,
  type WhatsAppActivityToggles,
  type WhatsAppProviderName,
} from "../shared/whatsapp";

export interface WhatsAppConfig {
  provider: WhatsAppProviderName;
  isEnabled: boolean;
  isTestMode: boolean;
  defaultLanguage: WhatsAppLanguage;
  activities: WhatsAppActivityToggles;
  sendDelayMs: number;
  dailyCap: number;
  botEnabled: boolean;
  botAdminMobiles: string[];
  webPaired: boolean;
  webConnectedNumber: string | null;
  webConnectedName: string | null;
}

export interface EnqueueResult {
  accepted: boolean;
  status: "queued" | "skipped" | "rejected";
  logId?: number;
  reason?: string;
  /** Suggested HTTP status for manual-send endpoints. */
  httpStatus: number;
  /** Final log status after in-request processing (test/custom sends). */
  finalStatus?: string;
  finalError?: string | null;
  providerMessageId?: string | null;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export class WhatsAppManager {
  private encryption = EncryptionService.getInstance();
  private processing = new Map<number, Promise<void>>();
  private workerTimer: NodeJS.Timeout | null = null;

  constructor() {
    whatsAppWebManager.onConnected = (shopId) => this.wake(shopId);
    // The lease-owner instance heartbeats every few seconds; use that as
    // the queue drain tick so messages enqueued by OTHER serverless
    // instances are sent by the instance holding the live socket.
    whatsAppWebManager.onLeaseHeartbeat = (shopId) => { void this.wake(shopId); };
  }

  // -------------------------------------------------------------------------
  // Config
  // -------------------------------------------------------------------------
  /** When a request context exists, the shop must belong to its tenant. */
  async assertShopTenant(shopId: number): Promise<number | null> {
    const [shop] = await db.select({ tenantId: shops.tenantId }).from(shops)
      .where(eq(shops.id, shopId)).limit(1);
    if (!shop) throw new HttpError(404, "Shop not found");
    const ctx = getContext();
    if (ctx?.tenantId != null && shop.tenantId !== ctx.tenantId) {
      throw new HttpError(403, "Access denied to this shop");
    }
    return shop.tenantId;
  }

  async getSettingsRow(shopId: number) {
    const [row] = await db
      .select()
      .from(whatsappSettings)
      .where(eq(whatsappSettings.shopId, shopId))
      .limit(1);
    return row ?? null;
  }

  async getWhatsAppConfig(shopId: number): Promise<WhatsAppConfig> {
    await this.assertShopTenant(shopId);
    const row = await this.getSettingsRow(shopId);
    const webPaired = await hasStoredSession(shopId).catch(() => false);
    if (!row) {
      return {
        provider: "whatsapp_web",
        isEnabled: false,
        isTestMode: false,
        defaultLanguage: "tamil",
        activities: { ...DEFAULT_ACTIVITY_TOGGLES },
        sendDelayMs: DEFAULT_SEND_DELAY_MS,
        dailyCap: DEFAULT_DAILY_CAP,
        botEnabled: false,
        botAdminMobiles: [],
        webPaired,
        webConnectedNumber: null,
        webConnectedName: null,
      };
    }
    const activities = { ...DEFAULT_ACTIVITY_TOGGLES };
    for (const meta of WHATSAPP_ACTIVITY_META) {
      activities[meta.key] = (row as any)[meta.settingField] !== false;
    }
    return {
      // Legacy stored provider values map to WhatsApp Web (only provider).
      provider: row.provider === "none" ? "none" : "whatsapp_web",
      isEnabled: row.isEnabled ?? false,
      isTestMode: row.isTestMode ?? false,
      defaultLanguage: row.defaultLanguage ?? "tamil",
      activities,
      sendDelayMs: clamp(row.sendDelayMs ?? DEFAULT_SEND_DELAY_MS, MIN_SEND_DELAY_MS, MAX_SEND_DELAY_MS),
      dailyCap: clamp(row.dailyCap ?? DEFAULT_DAILY_CAP, MIN_DAILY_CAP, MAX_DAILY_CAP),
      botEnabled: Boolean((row as any).botEnabled),
      botAdminMobiles: Array.isArray((row as any).botAdminMobiles) ? (row as any).botAdminMobiles : [],
      webPaired,
      webConnectedNumber: row.webConnectedNumber,
      webConnectedName: row.webConnectedName,
    };
  }

  /** True when messages for this shop will actually be queued for sending. */
  async isConfigured(shopId: number): Promise<boolean> {
    const config = await this.getWhatsAppConfig(shopId);
    return selectProvider({
      provider: config.provider,
      isEnabled: config.isEnabled,
      webPaired: config.webPaired,
    }).ready;
  }

  async saveWhatsAppSettings(
    shopId: number,
    settings: Partial<WhatsAppConfig> & { activities?: Partial<WhatsAppActivityToggles> },
  ): Promise<WhatsAppConfig> {
    await this.assertShopTenant(shopId);
    const existing = await this.getSettingsRow(shopId);
    const current = await this.getWhatsAppConfig(shopId);
    const activities = { ...current.activities, ...(settings.activities ?? {}) };
    const values: Record<string, unknown> = {
      shopId,
      provider: settings.provider ?? current.provider,
      isEnabled: settings.isEnabled ?? current.isEnabled,
      isTestMode: settings.isTestMode ?? current.isTestMode,
      defaultLanguage: settings.defaultLanguage ?? current.defaultLanguage,
      sendDelayMs: clamp(settings.sendDelayMs ?? current.sendDelayMs, MIN_SEND_DELAY_MS, MAX_SEND_DELAY_MS),
      dailyCap: clamp(settings.dailyCap ?? current.dailyCap, MIN_DAILY_CAP, MAX_DAILY_CAP),
      botEnabled: settings.botEnabled ?? current.botEnabled,
      botAdminMobiles: settings.botAdminMobiles ?? current.botAdminMobiles,
      updatedAt: new Date(),
    };
    for (const meta of WHATSAPP_ACTIVITY_META) {
      values[meta.settingField] = activities[meta.key];
    }
    if (existing) {
      await db.update(whatsappSettings).set(values as any).where(eq(whatsappSettings.shopId, shopId));
    } else {
      await db.insert(whatsappSettings).values(values as any);
    }
    const saved = await this.getWhatsAppConfig(shopId);
    // If WhatsApp Web is the chosen provider and a session is paired, make
    // sure the socket is up so queued messages flow.
    if (saved.provider === "whatsapp_web" && saved.isEnabled && saved.webPaired) {
      whatsAppWebManager.connect(shopId).catch(() => undefined);
      this.wake(shopId);
    }
    return saved;
  }

  async testConnection(shopId: number): Promise<{ success: boolean; message: string }> {
    const config = await this.getWhatsAppConfig(shopId);
    const selection = selectProvider({
      provider: config.provider,
      isEnabled: config.isEnabled,
      webPaired: config.webPaired,
    });
    let result: { success: boolean; message: string };
    if (!selection.ready) {
      result = { success: false, message: selection.reason };
    } else {
      const status = await whatsAppWebManager.getStatus(shopId);
      result =
        status.state === "connected"
          ? { success: true, message: `WhatsApp Web connected${status.connectedNumber ? ` as ${status.connectedNumber}` : ""}` }
          : { success: false, message: `WhatsApp Web paired but currently ${status.state.replace(/_/g, " ")}; it reconnects automatically` };
    }
    await db
      .update(whatsappSettings)
      .set({
        connectionStatus: result.success ? "connected" : "failed",
        lastConnectionTest: new Date(),
        lastError: result.success ? null : result.message,
        updatedAt: new Date(),
      })
      .where(eq(whatsappSettings.shopId, shopId))
      .catch(() => undefined);
    return result;
  }

  // -------------------------------------------------------------------------
  // Enqueue (the only way messages are sent)
  // -------------------------------------------------------------------------
  async enqueueMessage(
    shopId: number,
    activity: WhatsAppActivity,
    to: string,
    message: string,
    opts: { mediaUrl?: string; mediaFilename?: string; dedupeKey?: string } = {},
  ): Promise<EnqueueResult> {
    let config = await this.getWhatsAppConfig(shopId);
    // A test sent seconds after QR scan used to fail "not connected"
    // because pairing creds had not persisted yet (status already showed
    // Connected). For manual test/custom sends, wait briefly for the
    // pairing to land instead of rejecting immediately.
    if ((activity === "test" || activity === "custom") && config.isEnabled && !config.webPaired) {
      const deadline = Date.now() + 30_000;
      while (Date.now() < deadline && !config.webPaired) {
        const status = await whatsAppWebManager.getStatus(shopId).catch(() => null);
        if (status?.state === "error") break;
        await new Promise((r) => setTimeout(r, 2_000));
        config = await this.getWhatsAppConfig(shopId);
      }
    }
    const selection = selectProvider({
      provider: config.provider,
      isEnabled: config.isEnabled,
      webPaired: config.webPaired,
    });
    const phone = normalizePhone(to);

    const logSkipped = async (reason: string, httpStatus: number): Promise<EnqueueResult> => {
      const [row] = await db
        .insert(whatsappMessageLog)
        .values({
          shopId,
          activity,
          provider: selection.provider,
          recipient: phone?.digits ?? (String(to || "").replace(/\D/g, "").slice(0, 20) || "unknown"),
          messageEncrypted: this.encryption.encrypt(message),
          mediaUrlEncrypted: opts.mediaUrl ? this.encryption.encrypt(opts.mediaUrl) : null,
          mediaFilename: opts.mediaFilename ?? null,
          status: "skipped",
          error: reason,
        })
        .returning({ id: whatsappMessageLog.id });
      return { accepted: false, status: "skipped", logId: row?.id, reason, httpStatus };
    };

    if (!phone) return logSkipped("Invalid mobile number", 400);
    if (!isActivityEnabled(activity, config.activities)) {
      return logSkipped(`WhatsApp activity "${activity}" is turned off in settings`, 409);
    }
    // SaaS gates first (read-only / feature), so the honest reason is the
    // plan state even when the provider is also disconnected. A skipped
    // WhatsApp message never fails the triggering sale/collection.
    const tenantId = await this.assertShopTenant(shopId).catch(() => null);
    const ent = tenantId ? await getEntitlements(tenantId).catch(() => null) : null;
    if (ent?.isReadOnly) {
      return logSkipped("Subscription suspended/expired — WhatsApp sending is paused until renewal", 402);
    }
    if (ent && selection.provider === "whatsapp_web" && !ent.features.whatsappWeb) {
      return logSkipped("WhatsApp Web is not included in your current plan", 403);
    }
    if (!selection.ready) return logSkipped(selection.reason, 501);

    // Dedupe identical sends (triple-tap / POS retry): same shop +
    // activity + recipient + exact message within 10 minutes returns the
    // existing row instead of creating another copy to the customer.
    // Callers with a stable document identity (supplier bill PDF, whose
    // media URL changes per generation) pass their own dedupe key.
    const dedupeKey = opts.dedupeKey || createHash("sha256")
      .update(`${shopId}|${activity}|${phone.digits}|${message}|${opts.mediaUrl ?? ""}`)
      .digest("hex");
    if (activity !== "test") {
      const [existing] = await db.select().from(whatsappMessageLog)
        .where(and(
          eq(whatsappMessageLog.shopId, shopId),
          eq(whatsappMessageLog.dedupeKey, dedupeKey),
          inArray(whatsappMessageLog.status, ["queued", "sending", "sent"]),
          gte(whatsappMessageLog.createdAt, new Date(Date.now() - 10 * 60_000)),
        ))
        .orderBy(desc(whatsappMessageLog.id)).limit(1);
      if (existing) {
        if (existing.status !== "sent") await this.processInRequest(shopId, existing.id);
        const final = await this.messageStatus(shopId, existing.id).catch(() => null);
        return { accepted: true, status: "queued", logId: existing.id, httpStatus: 202,
          finalStatus: final?.status, finalError: final?.error ?? null,
          providerMessageId: final?.providerMessageId ?? null };
      }
    }

    let row: { id: number } | undefined;
    try {
      row = await db.transaction(async (tx) => {
        if (tenantId && activity !== "test") {
          const claimed = await claimUsageTx(tx, tenantId, "whatsapp_count", ent?.limits.maxWhatsappPerMonth ?? null);
          if (!claimed) throw new Error("WHATSAPP_PLAN_LIMIT");
        }
        const [inserted] = await tx
          .insert(whatsappMessageLog)
          .values({
            shopId,
            activity,
            provider: selection.provider,
            recipient: phone.digits,
            messageEncrypted: this.encryption.encrypt(message),
            mediaUrlEncrypted: opts.mediaUrl ? this.encryption.encrypt(opts.mediaUrl) : null,
            mediaFilename: opts.mediaFilename ?? null,
            status: "queued",
            dedupeKey,
            nextAttemptAt: new Date(),
          })
          .returning({ id: whatsappMessageLog.id });
        return inserted;
      });
    } catch (e) {
      if (e instanceof Error && e.message === "WHATSAPP_PLAN_LIMIT") {
        return logSkipped("Monthly WhatsApp plan limit reached — upgrade to send more", 402);
      }
      throw e;
    }
    if (tenantId) invalidateEntitlements(tenantId);

    if (selection.provider === "whatsapp_web" && !whatsAppWebManager.isConnected(shopId)) {
      // Lazy reconnect using the stored session; queue holds messages meanwhile.
      whatsAppWebManager.connect(shopId).catch(() => undefined);
    }
    // Process IN-REQUEST for every activity. On serverless, returning
    // first freezes the instance: the socket never connects, rows stick
    // in "sending", and other instances claim copies and fight for the
    // lease (the stuck RM Viji sale bill). Await the queue here; the
    // caller response then reports the actual outcome.
    const final = row?.id ? await this.processInRequest(shopId, row.id) : null;
    return {
      accepted: true, status: "queued", logId: row?.id, httpStatus: 202,
      finalStatus: final?.status, finalError: final?.error ?? null,
      providerMessageId: final?.providerMessageId ?? null,
    };
  }

  /** Wake the queue and poll this row until sent/failed or budget ends. */
  async processInRequest(shopId: number, logId: number) {
    await Promise.race([
      this.wake(shopId),
      new Promise((r) => setTimeout(r, 50_000)),
    ]).catch(() => undefined);
    let final = await this.messageStatus(shopId, logId).catch(() => null);
    const deadline = Date.now() + 8_000;
    while (final && (final.status === "queued" || final.status === "sending") && Date.now() < deadline) {
      // Owner may be another instance draining on heartbeat; also nudge.
      void this.wake(shopId);
      await new Promise((r) => setTimeout(r, 2_000));
      final = await this.messageStatus(shopId, logId).catch(() => final);
    }
    return final;
  }

  /**
   * Manual recovery (admin Retry / Process queue): dedupe stuck copies
   * of the same bill (keep latest, mark older superseded so the customer
   * never receives it 3 times), reset the kept row, process in-request.
   */
  async retryMessage(shopId: number, logId: number) {
    await this.assertShopTenant(shopId);
    const [row] = await db.select().from(whatsappMessageLog)
      .where(and(eq(whatsappMessageLog.shopId, shopId), eq(whatsappMessageLog.id, logId))).limit(1);
    if (!row) throw new HttpError(404, "Message not found");
    if (row.status === "sent") return this.messageStatus(shopId, logId);
    await this.dedupeStuck(shopId);
    await db.update(whatsappMessageLog)
      .set({ status: "queued", attempts: 0, nextAttemptAt: new Date(), error: null, updatedAt: new Date() })
      .where(and(eq(whatsappMessageLog.id, logId), inArray(whatsappMessageLog.status, ["queued", "sending", "failed", "skipped"])));
    return this.processInRequest(shopId, logId);
  }

  async processQueueNow(shopId: number) {
    await this.assertShopTenant(shopId);
    await this.dedupeStuck(shopId);
    await db.update(whatsappMessageLog)
      .set({ nextAttemptAt: new Date(), updatedAt: new Date() })
      .where(and(eq(whatsappMessageLog.shopId, shopId), eq(whatsappMessageLog.status, "queued")));
    await Promise.race([this.wake(shopId), new Promise((r) => setTimeout(r, 50_000))]).catch(() => undefined);
    return this.recentMessages(shopId, 10);
  }

  /** Mark older duplicate stuck rows superseded; keep the latest copy. */
  async dedupeStuck(shopId: number): Promise<number> {
    const rows = await db.select().from(whatsappMessageLog)
      .where(and(eq(whatsappMessageLog.shopId, shopId),
        inArray(whatsappMessageLog.status, ["queued", "sending"])))
      .orderBy(desc(whatsappMessageLog.id));
    const seen = new Map<string, number>();
    let superseded = 0;
    for (const row of rows) {
      // Exact-message key when present; legacy rows (pre-dedupe) group by
      // activity+recipient created within 2 minutes of the kept copy.
      const key = row.dedupeKey ?? `${row.activity}|${row.recipient}`;
      const keptAt = seen.get(key);
      const created = row.createdAt?.getTime() ?? 0;
      if (keptAt != null && (row.dedupeKey || Math.abs(keptAt - created) <= 2 * 60_000)) {
        await db.update(whatsappMessageLog)
          .set({ status: "skipped", error: "Duplicate of a newer copy of the same message — superseded, not sent", updatedAt: new Date() })
          .where(and(eq(whatsappMessageLog.id, row.id), inArray(whatsappMessageLog.status, ["queued", "sending"])));
        superseded += 1;
      } else if (keptAt == null) {
        seen.set(key, created);
      }
    }
    return superseded;
  }

  // Activity wrappers (build the EN/Tamil template text, then enqueue).
  private async shopInfo(shopId: number): Promise<ShopMessageInfo | null> {
    const [shop] = await db.select().from(shops).where(eq(shops.id, shopId)).limit(1);
    if (!shop) return null;
    // shop_name must be the business name (e.g. KMM Fish Traders), not the
    // branch/address name stored on the branch row (e.g. Anna Fish Market).
    const { resolveShopBranding } = await import("./shop-logo");
    const branding = await resolveShopBranding(shopId).catch(() => null);
    const businessName = branding?.businessName || shop.name;
    const [pay] = await db.select().from(paymentSettings).where(eq(paymentSettings.shopId, shopId)).limit(1).catch(() => [null] as any);
    return {
      upiId: pay?.upiEnabled ? pay.upiId : null,
      name: businessName,
      branchName: businessName !== shop.name ? shop.name : null,
      phone: branding?.phone ?? shop.phone,
      address: branding?.address ?? shop.address,
    };
  }

  async sendBillNotification(
    shopId: number,
    mobile: string,
    billData: any,
    opts: { activity?: "sale_bill" | "consolidated_bill"; language?: WhatsAppLanguage; mediaUrl?: string; mediaFilename?: string } = {},
  ): Promise<EnqueueResult> {
    const config = await this.getWhatsAppConfig(shopId);
    const lang = opts.language ?? config.defaultLanguage;
    const activity = opts.activity ?? "sale_bill";
    // Bills go as a PDF document attachment with a summary caption —
    // item details are in the PDF only, never as WhatsApp text lines.
    // A caller-supplied PDF is honoured; otherwise generate the
    // letterhead bill PDF here so every sale flow (POS, Bulk,
    // Individual, manual resend) attaches it.
    let mediaUrl = opts.mediaUrl;
    let mediaFilename = opts.mediaFilename;
    const billCustomerId = billData.customer?.id ?? billData.customerId;
    const paymentQr = billCustomerId
      ? await (await import("./payment-links")).paymentQrForCustomer(shopId, Number(billCustomerId))
      : null;
    const [shop] = await db.select().from(shops).where(eq(shops.id, shopId)).limit(1);
    const { resolveShopBranding } = await import("./shop-logo");
    const branding = await resolveShopBranding(shopId).catch(() => null);
    const shopName = branding?.businessName || shop?.name || "SandhaiBook";
    if (!mediaUrl) {
      const doc = buildSaleBillDocument({
        billData,
        lang: lang === "tamil" ? "ta" : "en",
        paymentQr,
        shop: {
          name: shopName,
          tamilName: (shop as any)?.tamilName,
          businessName: branding?.businessName ?? null,
          branchName: branding?.businessName && shop && branding.businessName !== shop.name ? shop.name : null,
          proprietorName: (shop as any)?.proprietorName,
          address: branding?.address ?? shop?.address,
          phone: branding?.phone ?? shop?.phone,
          email: branding?.email ?? (shop as any)?.email,
          gstNumber: branding?.gstNumber ?? (shop as any)?.gstNumber,
          headerText: branding?.headerText ?? null,
          footerText: branding?.footerText ?? null,
          logoUrl: branding?.logoUrl ?? null,
          tradeLabel: branding?.tradeLabel,
          tradeLabelTa: branding?.tradeLabelTa,
          brandColor: branding?.brandColor,
        },
      });
      // Throws on failure: no text-only downgrade for a bill.
      const generated = await generateSaleBillPdf(doc);
      if (generated.buffer.length > 8 * 1024 * 1024) {
        throw new Error("Bill PDF is too large to queue; nothing was sent on WhatsApp");
      }
      mediaUrl = pdfDataUrl(generated.buffer);
      mediaFilename = saleBillPdfFilename(billData);
    }
    let message = buildSaleBillCaption({
      billData, shopName,
      lang: lang === "tamil" ? "ta" : "en",
    });
    if (paymentQr) {
      const { paymentBlockFromQr } = await import("./payment-links");
      message += paymentBlockFromQr(paymentQr, lang);
    }
    return this.enqueueMessage(shopId, activity, mobile, message, {
      mediaUrl, mediaFilename,
      dedupeKey: saleBillDedupeKey({
        shopId, activity, billData,
        lang: lang === "tamil" ? "ta" : "en", mobile,
      }),
    });
  }

  async sendCollectionConfirmation(
    shopId: number,
    mobile: string,
    collectionData: any,
    opts: { language?: WhatsAppLanguage } = {},
  ): Promise<EnqueueResult> {
    const config = await this.getWhatsAppConfig(shopId);
    const lang = opts.language ?? config.defaultLanguage;
    const message = buildCollectionMessage(collectionData, lang, await this.shopInfo(shopId),
      await templateStorage.getTemplateForShop(shopId, "collection_confirmation", lang));
    return this.enqueueMessage(shopId, "collection_receipt", mobile, message);
  }

  async sendPaymentReminder(
    shopId: number,
    mobile: string,
    customerName: string,
    customerEnglishName: string,
    placeEnglishName: string,
    outstandingAmount: number,
    language: string = "tamil",
    customerId?: number,
  ): Promise<EnqueueResult> {
    const lang = language === "english" ? "english" : "tamil";
    let message = buildPaymentReminderMessage(
      { customerName, customerEnglishName, placeEnglishName, outstandingAmount },
      lang,
      await this.shopInfo(shopId),
      await templateStorage.getTemplateForShop(shopId, "payment_reminder", lang),
    );
    if (customerId) {
      const { paymentBlockForCustomer } = await import("./payment-links");
      const block = await paymentBlockForCustomer(shopId, customerId, lang).catch(() => null);
      if (block) message += block;
    }
    return this.enqueueMessage(shopId, "customer_reminder", mobile, message);
  }

  async sendSupplierBill(
    shopId: number,
    mobile: string,
    args: Parameters<typeof buildSupplierBillMessage>[0],
    opts: {
      mediaUrl?: string; mediaFilename?: string; language?: WhatsAppLanguage;
      /** Document caption summary; replaces the long template text. */
      caption?: string; dedupeKey?: string;
    } = {},
  ): Promise<EnqueueResult> {
    const lang = opts.language ?? "english";
    const message = opts.caption ?? buildSupplierBillMessage(args, lang, await this.shopInfo(shopId),
      await templateStorage.getTemplateForShop(shopId, "supplier_bill", lang));
    const { caption: _caption, ...enqueueOpts } = opts;
    return this.enqueueMessage(shopId, "supplier_bill", mobile, message, enqueueOpts);
  }

  async sendSupplierPaymentReminder(
    shopId: number,
    mobile: string,
    args: Parameters<typeof buildSupplierPaymentReminderMessage>[0],
    opts: { language?: WhatsAppLanguage } = {},
  ): Promise<EnqueueResult> {
    const lang = opts.language ?? "english";
    const message = buildSupplierPaymentReminderMessage(args, lang, await this.shopInfo(shopId),
      await templateStorage.getTemplateForShop(shopId, "supplier_payment_reminder", lang));
    return this.enqueueMessage(shopId, "supplier_payment_reminder", mobile, message);
  }

  async sendDailySummary(
    shopId: number,
    mobile: string,
    args: Parameters<typeof buildDailySummaryMessage>[0],
    opts: { language?: WhatsAppLanguage } = {},
  ): Promise<EnqueueResult> {
    const config = await this.getWhatsAppConfig(shopId);
    const lang = opts.language ?? config.defaultLanguage;
    const message = buildDailySummaryMessage(args, lang, await this.shopInfo(shopId),
      await templateStorage.getTemplateForShop(shopId, "daily_report", lang));
    return this.enqueueMessage(shopId, "daily_summary", mobile, message);
  }

  async sendCustomMessage(
    shopId: number,
    mobile: string,
    message: string,
    activity: WhatsAppActivity = "custom",
  ): Promise<EnqueueResult> {
    return this.enqueueMessage(shopId, activity, mobile, message);
  }

  async sendMediaMessage(
    shopId: number,
    mobile: string,
    message: string,
    mediaUrl: string,
    filename?: string,
    activity: WhatsAppActivity = "custom",
  ): Promise<EnqueueResult> {
    return this.enqueueMessage(shopId, activity, mobile, message, { mediaUrl, mediaFilename: filename });
  }

  /**
   * Reconcile rows stuck in "sending": a serverless instance can die (or a
   * duplicate processor can race) after markSending. A row with sentAt /
   * providerMessageId was delivered -> "sent". Otherwise, if it has been
   * sending implausibly long, requeue it (bounded by MAX_ATTEMPTS) instead
   * of showing "sending" forever.
   */
  async reconcileStaleSending(shopId: number): Promise<void> {
    const rows = await db
      .select()
      .from(whatsappMessageLog)
      .where(eq(whatsappMessageLog.shopId, shopId));
    const staleBefore = Date.now() - 90_000;
    for (const row of rows) {
      // Delivered but later overwritten to sending/queued by a racing
      // processor: restore "sent" so it is never sent a second time.
      if ((row.status === "sending" || row.status === "queued") && (row.sentAt || row.providerMessageId)) {
        await db.update(whatsappMessageLog)
          .set({ status: "sent", error: null, updatedAt: new Date() })
          .where(eq(whatsappMessageLog.id, row.id));
        continue;
      }
      if (row.status !== "sending") continue;
      const since = (row.updatedAt ?? row.queuedAt ?? row.createdAt)?.getTime() ?? 0;
      if (since > staleBefore) continue;
      const attempts = (row.attempts ?? 0) + 1;
      if (attempts >= MAX_ATTEMPTS) {
        await db.update(whatsappMessageLog)
          .set({ status: "failed", attempts, error: "Sending was interrupted repeatedly; please resend", updatedAt: new Date() })
          .where(and(eq(whatsappMessageLog.id, row.id), eq(whatsappMessageLog.status, "sending")));
      } else {
        await db.update(whatsappMessageLog)
          .set({ status: "queued", attempts, nextAttemptAt: new Date(), error: "Recovered from interrupted sending; retrying", updatedAt: new Date() })
          .where(and(eq(whatsappMessageLog.id, row.id), eq(whatsappMessageLog.status, "sending")));
      }
    }
  }

  async recentMessages(shopId: number, limit = 30) {
    await this.assertShopTenant(shopId);
    await this.reconcileStaleSending(shopId).catch(() => undefined);
    const rows = await db
      .select()
      .from(whatsappMessageLog)
      .where(eq(whatsappMessageLog.shopId, shopId))
      .orderBy(desc(whatsappMessageLog.createdAt), desc(whatsappMessageLog.id))
      .limit(Math.min(Math.max(limit, 1), 100));
    // Resolve recipient names (customer/supplier/shop admin) by phone so
    // history reads "Customer reminder · அனு.ராஜா +91 ******463", not just
    // a masked number.
    const nameByDigits = new Map<string, { name: string; englishName: string | null }>();
    const addName = (mobile: string | null, name: string, englishName: string | null) => {
      const n = normalizePhone(mobile);
      if (n && !nameByDigits.has(n.digits)) nameByDigits.set(n.digits, { name, englishName });
    };
    const [custRows, partyRows, shopRow, userRows] = await Promise.all([
      db.select({ name: customers.name, englishName: customers.englishName, mobile: customers.mobile })
        .from(customers).where(eq(customers.shopId, shopId)),
      db.select({ name: parties.name, mobile: parties.mobile })
        .from(parties).where(eq(parties.shopId, shopId)),
      db.select({ name: shops.name, phone: shops.phone }).from(shops).where(eq(shops.id, shopId)).limit(1),
      db.select({ fullName: users.fullName, mobile: users.mobile, username: users.username })
        .from(users).where(eq(users.shopId, shopId)),
    ]);
    for (const c of custRows) addName(c.mobile, c.name, c.englishName);
    for (const party of partyRows) addName(party.mobile, party.name, null);
    if (shopRow[0]?.phone) addName(shopRow[0].phone, "Shop admin (you)", "Shop admin (you)");
    for (const u of userRows) {
      addName(u.mobile || u.username, u.fullName ? `${u.fullName} (admin)` : "Shop admin (you)", u.fullName ? `${u.fullName} (admin)` : "Shop admin (you)");
    }
    return rows.map((row) => {
      const digits = normalizePhone(row.recipient)?.digits ?? row.recipient.replace(/\D/g, "");
      const who = nameByDigits.get(digits)
        ?? nameByDigits.get(`91${digits.slice(-10)}`);
      return {
        id: row.id,
        activity: row.activity,
        provider: row.provider,
        recipient: maskPhone(row.recipient),
        recipientName: who?.name ?? null,
        recipientEnglishName: who?.englishName ?? null,
        status: row.status,
        attempts: row.attempts,
        error: row.error,
        providerMessageId: row.providerMessageId,
        queuedAt: row.queuedAt,
        sentAt: row.sentAt,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      };
    });
  }

  async messageStatus(shopId: number, logId: number) {
    const [row] = await db
      .select()
      .from(whatsappMessageLog)
      .where(and(eq(whatsappMessageLog.shopId, shopId), eq(whatsappMessageLog.id, logId)))
      .limit(1);
    if (!row) return null;
    return { id: row.id, status: row.status, error: row.error, attempts: row.attempts, sentAt: row.sentAt, providerMessageId: row.providerMessageId };
  }

  // -------------------------------------------------------------------------
  // Queue worker (single instance; sequential per shop with pacing)
  // -------------------------------------------------------------------------
  private store: QueueStore = {
    nextDue: async (shopId, now) => {
      const [row] = await db
        .select()
        .from(whatsappMessageLog)
        .where(
          and(
            eq(whatsappMessageLog.shopId, shopId),
            eq(whatsappMessageLog.status, "queued"),
            lte(whatsappMessageLog.nextAttemptAt, now),
          ),
        )
        .orderBy(whatsappMessageLog.queuedAt, whatsappMessageLog.id)
        .limit(1);
      if (!row) return null;
      let message = "";
      let mediaUrl: string | null = null;
      try {
        message = this.encryption.decrypt(row.messageEncrypted);
        mediaUrl = row.mediaUrlEncrypted ? this.encryption.decrypt(row.mediaUrlEncrypted) : null;
      } catch {
        await db
          .update(whatsappMessageLog)
          .set({ status: "failed", error: "Stored message could not be decrypted (ENCRYPTION_KEY rotated?)", updatedAt: new Date() })
          .where(eq(whatsappMessageLog.id, row.id));
        return this.store.nextDue(shopId, now);
      }
      const job: QueueJob & { provider: string } = {
        id: row.id,
        shopId: row.shopId,
        activity: row.activity as WhatsAppActivity,
        recipientDigits: row.recipient,
        message,
        mediaUrl,
        mediaFilename: row.mediaFilename,
        attempts: row.attempts,
        provider: row.provider,
      };
      return job;
    },
    markSending: async (id) => {
      // Atomic claim: only one processor (across serverless instances)
      // can move queued -> sending. Losers get false and must not send
      // or touch the row again.
      const claimed = await db
        .update(whatsappMessageLog)
        .set({ status: "sending", updatedAt: new Date() })
        .where(and(eq(whatsappMessageLog.id, id), eq(whatsappMessageLog.status, "queued")))
        .returning({ id: whatsappMessageLog.id });
      return claimed.length > 0;
    },
    markSent: async (id, providerMessageId) => {
      await db
        .update(whatsappMessageLog)
        .set({ status: "sent", sentAt: new Date(), error: null, providerMessageId: providerMessageId ?? null, updatedAt: new Date() })
        .where(and(eq(whatsappMessageLog.id, id), eq(whatsappMessageLog.status, "sending")));
    },
    markRetry: async (id, attempts, nextAttemptAt, error) => {
      await db
        .update(whatsappMessageLog)
        .set({ status: "queued", attempts, nextAttemptAt, error: error.slice(0, 500), updatedAt: new Date() })
        .where(and(eq(whatsappMessageLog.id, id), eq(whatsappMessageLog.status, "sending")));
    },
    markFailed: async (id, attempts, error) => {
      await db
        .update(whatsappMessageLog)
        .set({ status: "failed", attempts, error: error.slice(0, 500), updatedAt: new Date() })
        .where(and(eq(whatsappMessageLog.id, id), eq(whatsappMessageLog.status, "sending")));
    },
    defer: async (id, nextAttemptAt, reason) => {
      await db
        .update(whatsappMessageLog)
        .set({ status: "queued", nextAttemptAt, error: reason.slice(0, 500), updatedAt: new Date() })
        .where(and(eq(whatsappMessageLog.id, id), eq(whatsappMessageLog.status, "queued")));
    },
    sentTodayCount: async (shopId, dayStart) => {
      const [row] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(whatsappMessageLog)
        .where(
          and(
            eq(whatsappMessageLog.shopId, shopId),
            eq(whatsappMessageLog.status, "sent"),
            gte(whatsappMessageLog.sentAt, dayStart),
          ),
        );
      return row?.count ?? 0;
    },
    lastSentAt: async (shopId) => {
      const [row] = await db
        .select({ sentAt: whatsappMessageLog.sentAt })
        .from(whatsappMessageLog)
        .where(and(eq(whatsappMessageLog.shopId, shopId), eq(whatsappMessageLog.status, "sent")))
        .orderBy(desc(whatsappMessageLog.sentAt))
        .limit(1);
      return row?.sentAt ? row.sentAt.getTime() : null;
    },
  };

  private async transportFor(shopId: number, _provider: string): Promise<WhatsAppTransport | null> {
    // WhatsApp Web is the only provider; legacy queued rows map to it.
    return whatsAppWebManager.transport(shopId);
  }

  /** Kick the per-shop queue loop (safe to call repeatedly). */
  wake(shopId: number): Promise<void> {
    const existing = this.processing.get(shopId);
    if (existing) return existing;
    const run = (async () => {
      try {
        await this.reconcileStaleSending(shopId).catch(() => undefined);
        for (;;) {
          const config = await this.getWhatsAppConfig(shopId);
          // Peek the next job's provider so a provider switch doesn't strand
          // already-queued messages.
          const [next] = await db
            .select({ provider: whatsappMessageLog.provider })
            .from(whatsappMessageLog)
            .where(
              and(
                eq(whatsappMessageLog.shopId, shopId),
                eq(whatsappMessageLog.status, "queued"),
                lte(whatsappMessageLog.nextAttemptAt, new Date()),
              ),
            )
            .orderBy(whatsappMessageLog.queuedAt)
            .limit(1);
          if (!next) break;
          // Re-check subscription before sending: a tenant suspended after
          // queueing has messages deferred, not sent and not dropped.
          const tenantId = await this.assertShopTenant(shopId).catch(() => null);
          const ent = tenantId ? await getEntitlements(tenantId).catch(() => null) : null;
          if (ent?.isReadOnly) {
            await db.update(whatsappMessageLog)
              .set({ nextAttemptAt: new Date(Date.now() + 60 * 60_000),
                     error: "Deferred: subscription suspended/expired", updatedAt: new Date() })
              .where(and(eq(whatsappMessageLog.shopId, shopId), eq(whatsappMessageLog.status, "queued")));
            break;
          }
          // Only the instance holding the live socket may claim rows.
          // Previously every instance claimed a row first, then fought
          // for the lease: losers burned attempts with Connection
          // Closed / Socket destroyed and rows stuck in "sending".
          if (!whatsAppWebManager.isConnected(shopId)) {
            const ok = await whatsAppWebManager.ensureConnected(shopId, 40_000);
            if (!ok) break; // owner elsewhere drains, or creds unpaired
          }
          const transport = await this.transportFor(shopId, next.provider);
          const outcome = await processNextJob({
            shopId,
            store: this.store,
            transport,
            settings: { sendDelayMs: config.sendDelayMs, dailyCap: config.dailyCap },
            sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
          });
          if (outcome === "idle" || outcome === "already_claimed" || outcome.startsWith("deferred")) break;
          // sent/failed/retry: continue with the next due job (pacing is
          // enforced inside processNextJob via lastSentAt + sendDelayMs).
        }
      } catch (e) {
        console.error(`[whatsapp] queue worker error for shop ${shopId}:`, e instanceof Error ? e.message : e);
      } finally {
        this.processing.delete(shopId);
      }
    })();
    this.processing.set(shopId, run);
    return run;
  }

  /** Periodic scan so deferred/queued messages resume after reconnects/restarts. */
  startWorker(): void {
    if (this.workerTimer) return;
    const scan = async () => {
      try {
        const rows = await db
          .selectDistinct({ shopId: whatsappMessageLog.shopId })
          .from(whatsappMessageLog)
          .where(
            and(
              eq(whatsappMessageLog.status, "queued"),
              lte(whatsappMessageLog.nextAttemptAt, new Date()),
            ),
          )
          .limit(50);
        for (const row of rows) this.wake(row.shopId);
      } catch {
        /* DB briefly unavailable; next scan retries */
      }
    };
    this.workerTimer = setInterval(scan, 20_000);
    this.workerTimer.unref?.();
    scan();
  }

  /** On boot: reconnect paired WhatsApp Web shops and resume their queues. */
  async resumeWebSessions(): Promise<void> {
    try {
      const rows = await db
        .select()
        .from(whatsappSettings)
        .where(and(eq(whatsappSettings.provider, "whatsapp_web"), eq(whatsappSettings.isEnabled, true)));
      for (const row of rows) {
        if (await hasStoredSession(row.shopId)) {
          whatsAppWebManager.connect(row.shopId).catch(() => undefined);
          this.wake(row.shopId);
        }
      }
    } catch (e) {
      console.error("[whatsapp] resume sessions failed:", e instanceof Error ? e.message : e);
    }
  }

  clearCache(_shopId?: number) {
    // Providers are constructed per-send from DB config; nothing cached.
  }
}

export const whatsAppManager = new WhatsAppManager();
export { startOfDayIST };
