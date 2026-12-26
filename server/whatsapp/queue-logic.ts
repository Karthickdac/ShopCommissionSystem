// Pure queue / rate-limit logic for WhatsApp sending. Kept free of DB and
// provider imports so it is unit-testable with a mock transport.
import type { ToggleableWhatsAppActivity, WhatsAppActivity, WhatsAppActivityToggles } from "../../shared/whatsapp";
import { TOGGLEABLE_ACTIVITIES } from "../../shared/whatsapp";

export const MAX_ATTEMPTS = 3;
/** Retry backoff after attempt 1, 2 (attempt 3 is final). */
export const RETRY_BACKOFF_MS = [30_000, 120_000, 600_000];

export function retryDelayMs(attemptsSoFar: number): number {
  const idx = Math.min(Math.max(attemptsSoFar - 1, 0), RETRY_BACKOFF_MS.length - 1);
  return RETRY_BACKOFF_MS[idx];
}

export function isActivityEnabled(
  activity: WhatsAppActivity,
  toggles: WhatsAppActivityToggles,
): boolean {
  if ((TOGGLEABLE_ACTIVITIES as readonly string[]).includes(activity)) {
    return toggles[activity as ToggleableWhatsAppActivity] !== false;
  }
  // test / custom are explicit admin actions, not gated by activity toggles.
  return true;
}

/**
 * Milliseconds to wait before the next send for a shop, given when the last
 * message was sent and the configured per-shop delay. 0 = send now.
 */
export function sendWaitMs(lastSentAt: number | null, delayMs: number, now: number): number {
  if (!lastSentAt || delayMs <= 0) return 0;
  return Math.max(0, lastSentAt + delayMs - now);
}

export function dailyCapReached(sentToday: number, dailyCap: number): boolean {
  return dailyCap > 0 && sentToday >= dailyCap;
}

/** Start of today in Asia/Kolkata as a Date (for the daily-cap window). */
export function startOfDayIST(now = new Date()): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now); // YYYY-MM-DD in IST
  // IST is UTC+5:30 with no DST.
  return new Date(`${parts}T00:00:00+05:30`);
}

export interface QueueJob {
  id: number;
  shopId: number;
  activity: WhatsAppActivity;
  recipientDigits: string;
  message: string;
  mediaUrl?: string | null;
  mediaFilename?: string | null;
  attempts: number;
}

export type TransportResult =
  | { ok: true; providerMessageId?: string }
  | { ok: false; error: string; retryable: boolean };

export interface WhatsAppTransport {
  /** e.g. "whatsapp_web" */
  readonly name: string;
  /** True when the transport can send right now (paired/connected or API creds). */
  isReady(): Promise<boolean> | boolean;
  send(job: QueueJob): Promise<TransportResult>;
}

export interface QueueStore {
  /** Next due queued job for the shop, or null. */
  nextDue(shopId: number, now: Date): Promise<QueueJob | null>;
  /** Atomically claim a queued job; false = another processor owns it. */
  markSending(id: number): Promise<boolean | void>;
  markSent(id: number, providerMessageId?: string): Promise<void>;
  /** Requeue for retry at nextAttemptAt (attempts already incremented by caller). */
  markRetry(id: number, attempts: number, nextAttemptAt: Date, error: string): Promise<void>;
  markFailed(id: number, attempts: number, error: string): Promise<void>;
  /** Leave queued (provider down / cap reached); just push the due time. */
  defer(id: number, nextAttemptAt: Date, reason: string): Promise<void>;
  sentTodayCount(shopId: number, dayStart: Date): Promise<number>;
  lastSentAt(shopId: number): Promise<number | null>;
}

export interface QueueSettings {
  sendDelayMs: number;
  dailyCap: number;
}

export type ProcessOutcome =
  | "sent"
  | "failed"
  | "retry_scheduled"
  | "deferred_not_ready"
  | "deferred_daily_cap"
  | "deferred_rate_limit"
  | "already_claimed"
  | "idle";

/**
 * Process at most one job for a shop. The caller loops while the outcome is
 * "sent"/"failed"/"retry_scheduled" and sleeps otherwise. A WhatsApp outage
 * defers jobs — it never fails a sale/collection and never fake-succeeds.
 */
export async function processNextJob(opts: {
  shopId: number;
  store: QueueStore;
  transport: WhatsAppTransport | null;
  settings: QueueSettings;
  now?: Date;
  sleep?: (ms: number) => Promise<void>;
}): Promise<ProcessOutcome> {
  const now = opts.now ?? new Date();
  const job = await opts.store.nextDue(opts.shopId, now);
  if (!job) return "idle";

  if (!opts.transport || !(await opts.transport.isReady())) {
    await opts.store.defer(job.id, new Date(now.getTime() + 60_000), "WhatsApp not connected/configured");
    return "deferred_not_ready";
  }

  const sentToday = await opts.store.sentTodayCount(opts.shopId, startOfDayIST(now));
  if (dailyCapReached(sentToday, opts.settings.dailyCap)) {
    // Try again tomorrow (IST) — messages stay queued, visibly, in the log.
    const tomorrow = new Date(startOfDayIST(now).getTime() + 24 * 60 * 60 * 1000 + 60_000);
    await opts.store.defer(job.id, tomorrow, `Daily WhatsApp cap (${opts.settings.dailyCap}) reached`);
    return "deferred_daily_cap";
  }

  const wait = sendWaitMs(await opts.store.lastSentAt(opts.shopId), opts.settings.sendDelayMs, now.getTime());
  if (wait > 0) {
    if (opts.sleep) await opts.sleep(wait);
    else {
      await opts.store.defer(job.id, new Date(now.getTime() + wait), "Rate-limit spacing");
      return "deferred_rate_limit";
    }
  }

  // Atomic claim: on serverless, several instances can select the same
  // queued row. Only the claim winner may send; losers must not touch the
  // row (previously a loser overwrote "sent" back to "sending").
  const claimed = await opts.store.markSending(job.id);
  if (claimed === false) return "already_claimed";
  let result: TransportResult;
  try {
    result = await opts.transport.send(job);
  } catch (e) {
    result = { ok: false, error: e instanceof Error ? e.message : String(e), retryable: true };
  }

  if (result.ok) {
    await opts.store.markSent(job.id, result.providerMessageId);
    return "sent";
  }
  const attempts = job.attempts + 1;
  if (result.retryable && attempts < MAX_ATTEMPTS) {
    await opts.store.markRetry(
      job.id,
      attempts,
      new Date(Date.now() + retryDelayMs(attempts)),
      result.error,
    );
    return "retry_scheduled";
  }
  await opts.store.markFailed(job.id, attempts, result.error);
  return "failed";
}
