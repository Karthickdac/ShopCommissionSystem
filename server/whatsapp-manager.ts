// WhatsApp sending for a shop: provider selection (WhatsApp Web QR pairing
// with the shop's own business number — the recommended default — or MTech
// as an advanced alternative), activity toggles, and a DB-backed async queue
// with conservative pacing. Transactional messages only (bills, receipts,
// reminders to known customers/suppliers); no bulk/marketing features.
//
// Every send is enqueued in whatsapp_message_log first and processed in the
// background, so POS/sale/collection flows never block or fail because
// WhatsApp is down, and a disconnected provider leaves messages visibly
// queued instead of fake-succeeding.
import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { db } from "./db";
import { shops, whatsappMessageLog, whatsappSettings } from "../shared/schema";
import { EncryptionService } from "./encryption";
import { MTechWhatsAppService } from "./mtech-whatsapp-service";
import { whatsAppWebManager, hasStoredSession } from "./whatsapp/web-session";
import { maskPhone, normalizePhone } from "./whatsapp/phone";
import {
  processNextJob,
  isActivityEnabled,
  startOfDayIST,
  type QueueJob,
  type QueueStore,
  type TransportResult,
  type WhatsAppTransport,
} from "./whatsapp/queue-logic";
import {
  buildBillMessage,
  buildCollectionMessage,
  buildDailySummaryMessage,
  buildPaymentReminderMessage,
  buildSupplierBillMessage,
  buildSupplierPaymentReminderMessage,
  type ShopMessageInfo,
  type WhatsAppLanguage,
} from "./whatsapp/messages";
import { claimUsageTx, getEntitlements, invalidateEntitlements } from "./entitlements";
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
  mtechInstanceId?: string;
  mtechAccessToken?: string;
  mtechApiUrl?: string;
  hasAccessToken: boolean;
  activities: WhatsAppActivityToggles;
  sendDelayMs: number;
  dailyCap: number;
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
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export class WhatsAppManager {
  private encryption = EncryptionService.getInstance();
  private processing = new Map<number, Promise<void>>();
  private workerTimer: NodeJS.Timeout | null = null;

  constructor() {
    whatsAppWebManager.onConnected = (shopId) => this.wake(shopId);
  }

  // -------------------------------------------------------------------------
  // Config
  // -------------------------------------------------------------------------
  private safeDecrypt(value: string | null): string | undefined {
    if (!value) return undefined;
    try {
      return this.encryption.decrypt(value);
    } catch {
      console.error("[whatsapp] stored token could not be decrypted (key rotated?); re-save WhatsApp settings");
      return undefined;
    }
  }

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
      // No per-shop settings yet. Legacy env MTech still works; otherwise the
      // recommended default is WhatsApp Web QR pairing (not yet connected).
      const envInstance = process.env.MTECH_INSTANCE_ID;
      const envToken = process.env.MTECH_ACCESS_TOKEN;
      if (envInstance && envToken) {
        return {
          provider: "mtech",
          isEnabled: true,
          isTestMode: process.env.NODE_ENV !== "production",
          defaultLanguage: "tamil",
          mtechInstanceId: envInstance,
          mtechAccessToken: envToken,
          mtechApiUrl: process.env.MTECH_API_URL || "https://wa.mtechlivedemo.com/api/send",
          hasAccessToken: true,
          activities: { ...DEFAULT_ACTIVITY_TOGGLES },
          sendDelayMs: DEFAULT_SEND_DELAY_MS,
          dailyCap: DEFAULT_DAILY_CAP,
          webPaired,
          webConnectedNumber: null,
          webConnectedName: null,
        };
      }
      return {
        provider: "whatsapp_web",
        isEnabled: false,
        isTestMode: false,
        defaultLanguage: "tamil",
        hasAccessToken: false,
        activities: { ...DEFAULT_ACTIVITY_TOGGLES },
        sendDelayMs: DEFAULT_SEND_DELAY_MS,
        dailyCap: DEFAULT_DAILY_CAP,
        webPaired,
        webConnectedNumber: null,
        webConnectedName: null,
      };
    }
    const activities = { ...DEFAULT_ACTIVITY_TOGGLES };
    for (const meta of WHATSAPP_ACTIVITY_META) {
      activities[meta.key] = (row as any)[meta.settingField] !== false;
    }
    const token = this.safeDecrypt(row.mtechAccessToken);
    return {
      provider: (row.provider as WhatsAppProviderName) || "whatsapp_web",
      isEnabled: row.isEnabled ?? false,
      isTestMode: row.isTestMode ?? false,
      defaultLanguage: row.defaultLanguage ?? "tamil",
      mtechInstanceId: row.mtechInstanceId || undefined,
      mtechAccessToken: token,
      mtechApiUrl: row.mtechApiUrl || undefined,
      hasAccessToken: Boolean(token),
      activities,
      sendDelayMs: clamp(row.sendDelayMs ?? DEFAULT_SEND_DELAY_MS, MIN_SEND_DELAY_MS, MAX_SEND_DELAY_MS),
      dailyCap: clamp(row.dailyCap ?? DEFAULT_DAILY_CAP, MIN_DAILY_CAP, MAX_DAILY_CAP),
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
      mtechInstanceId: config.mtechInstanceId,
      hasMtechToken: config.hasAccessToken,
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
      mtechInstanceId: settings.mtechInstanceId ?? existing?.mtechInstanceId ?? null,
      mtechAccessToken: settings.mtechAccessToken
        ? this.encryption.encrypt(settings.mtechAccessToken)
        : existing?.mtechAccessToken ?? null,
      mtechApiUrl: settings.mtechApiUrl ?? existing?.mtechApiUrl ?? "https://wa.mtechlivedemo.com/api/send",
      sendDelayMs: clamp(settings.sendDelayMs ?? current.sendDelayMs, MIN_SEND_DELAY_MS, MAX_SEND_DELAY_MS),
      dailyCap: clamp(settings.dailyCap ?? current.dailyCap, MIN_DAILY_CAP, MAX_DAILY_CAP),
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
      mtechInstanceId: config.mtechInstanceId,
      hasMtechToken: config.hasAccessToken,
      webPaired: config.webPaired,
    });
    let result: { success: boolean; message: string };
    if (!selection.ready) {
      result = { success: false, message: selection.reason };
    } else if (selection.provider === "whatsapp_web") {
      const status = await whatsAppWebManager.getStatus(shopId);
      result =
        status.state === "connected"
          ? { success: true, message: `WhatsApp Web connected${status.connectedNumber ? ` as ${status.connectedNumber}` : ""}` }
          : { success: false, message: `WhatsApp Web paired but currently ${status.state.replace(/_/g, " ")}; it reconnects automatically` };
    } else {
      result = { success: true, message: "MTech credentials configured (send a test message to verify delivery)" };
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
    opts: { mediaUrl?: string; mediaFilename?: string } = {},
  ): Promise<EnqueueResult> {
    const config = await this.getWhatsAppConfig(shopId);
    const selection = selectProvider({
      provider: config.provider,
      isEnabled: config.isEnabled,
      mtechInstanceId: config.mtechInstanceId,
      hasMtechToken: config.hasAccessToken,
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
    if (activity === "test" || activity === "custom") {
      // Admin test sends must complete inside this invocation on
      // serverless (no background worker to pick them up later).
      await Promise.race([
        this.wake(shopId),
        new Promise((r) => setTimeout(r, 40_000)),
      ]).catch(() => undefined);
    } else {
      void this.wake(shopId);
    }
    return { accepted: true, status: "queued", logId: row?.id, httpStatus: 202 };
  }

  // Activity wrappers (build the EN/Tamil template text, then enqueue).
  private async shopInfo(shopId: number): Promise<ShopMessageInfo | null> {
    const [shop] = await db.select().from(shops).where(eq(shops.id, shopId)).limit(1);
    return shop ? { name: shop.name, phone: shop.phone, address: shop.address } : null;
  }

  async sendBillNotification(
    shopId: number,
    mobile: string,
    billData: any,
    opts: { activity?: "sale_bill" | "consolidated_bill"; language?: WhatsAppLanguage; mediaUrl?: string; mediaFilename?: string } = {},
  ): Promise<EnqueueResult> {
    const config = await this.getWhatsAppConfig(shopId);
    const lang = opts.language ?? config.defaultLanguage;
    const message = buildBillMessage(billData, lang, await this.shopInfo(shopId),
      await templateStorage.getTemplateForShop(shopId, "bill_confirmation", lang));
    return this.enqueueMessage(shopId, opts.activity ?? "sale_bill", mobile, message, opts);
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
  ): Promise<EnqueueResult> {
    const lang = language === "english" ? "english" : "tamil";
    const message = buildPaymentReminderMessage(
      { customerName, customerEnglishName, placeEnglishName, outstandingAmount },
      lang,
      await this.shopInfo(shopId),
      await templateStorage.getTemplateForShop(shopId, "payment_reminder", lang),
    );
    return this.enqueueMessage(shopId, "customer_reminder", mobile, message);
  }

  async sendSupplierBill(
    shopId: number,
    mobile: string,
    args: Parameters<typeof buildSupplierBillMessage>[0],
    opts: { mediaUrl?: string; mediaFilename?: string; language?: WhatsAppLanguage } = {},
  ): Promise<EnqueueResult> {
    const lang = opts.language ?? "english";
    const message = buildSupplierBillMessage(args, lang, await this.shopInfo(shopId),
      await templateStorage.getTemplateForShop(shopId, "supplier_bill", lang));
    return this.enqueueMessage(shopId, "supplier_bill", mobile, message, opts);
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

  async recentMessages(shopId: number, limit = 30) {
    await this.assertShopTenant(shopId);
    const rows = await db
      .select()
      .from(whatsappMessageLog)
      .where(eq(whatsappMessageLog.shopId, shopId))
      .orderBy(desc(whatsappMessageLog.createdAt))
      .limit(Math.min(Math.max(limit, 1), 100));
    return rows.map((row) => ({
      id: row.id,
      activity: row.activity,
      provider: row.provider,
      recipient: maskPhone(row.recipient),
      status: row.status,
      attempts: row.attempts,
      error: row.error,
      queuedAt: row.queuedAt,
      sentAt: row.sentAt,
      createdAt: row.createdAt,
    }));
  }

  async messageStatus(shopId: number, logId: number) {
    const [row] = await db
      .select()
      .from(whatsappMessageLog)
      .where(and(eq(whatsappMessageLog.shopId, shopId), eq(whatsappMessageLog.id, logId)))
      .limit(1);
    if (!row) return null;
    return { id: row.id, status: row.status, error: row.error, attempts: row.attempts, sentAt: row.sentAt };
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
        .orderBy(whatsappMessageLog.queuedAt)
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
      await db
        .update(whatsappMessageLog)
        .set({ status: "sending", updatedAt: new Date() })
        .where(eq(whatsappMessageLog.id, id));
    },
    markSent: async (id, providerMessageId) => {
      await db
        .update(whatsappMessageLog)
        .set({ status: "sent", sentAt: new Date(), error: null, providerMessageId: providerMessageId ?? null, updatedAt: new Date() })
        .where(eq(whatsappMessageLog.id, id));
    },
    markRetry: async (id, attempts, nextAttemptAt, error) => {
      await db
        .update(whatsappMessageLog)
        .set({ status: "queued", attempts, nextAttemptAt, error: error.slice(0, 500), updatedAt: new Date() })
        .where(eq(whatsappMessageLog.id, id));
    },
    markFailed: async (id, attempts, error) => {
      await db
        .update(whatsappMessageLog)
        .set({ status: "failed", attempts, error: error.slice(0, 500), updatedAt: new Date() })
        .where(eq(whatsappMessageLog.id, id));
    },
    defer: async (id, nextAttemptAt, reason) => {
      await db
        .update(whatsappMessageLog)
        .set({ status: "queued", nextAttemptAt, error: reason.slice(0, 500), updatedAt: new Date() })
        .where(eq(whatsappMessageLog.id, id));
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

  private async transportFor(shopId: number, provider: string): Promise<WhatsAppTransport | null> {
    if (provider === "whatsapp_web") return whatsAppWebManager.transport(shopId);
    if (provider === "mtech") {
      const config = await this.getWhatsAppConfig(shopId);
      if (!config.mtechInstanceId || !config.mtechAccessToken) return null;
      const service = new MTechWhatsAppService(
        config.mtechInstanceId,
        config.mtechAccessToken,
        config.mtechApiUrl || "https://wa.mtechlivedemo.com/api/send",
      );
      return {
        name: "mtech",
        isReady: () => true,
        send: async (job): Promise<TransportResult> => {
          const ok = job.mediaUrl
            ? await service.sendMediaMessage(job.recipientDigits, job.message, job.mediaUrl, job.mediaFilename || undefined)
            : await service.sendMessage(job.recipientDigits, job.message);
          return ok ? { ok: true } : { ok: false, error: "MTech provider failed to send", retryable: true };
        },
      };
    }
    return null;
  }

  /** Kick the per-shop queue loop (safe to call repeatedly). */
  wake(shopId: number): Promise<void> {
    const existing = this.processing.get(shopId);
    if (existing) return existing;
    const run = (async () => {
      try {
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
          const transport = await this.transportFor(shopId, next.provider);
          const outcome = await processNextJob({
            shopId,
            store: this.store,
            transport,
            settings: { sendDelayMs: config.sendDelayMs, dailyCap: config.dailyCap },
            sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
          });
          if (outcome === "idle" || outcome.startsWith("deferred")) break;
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
