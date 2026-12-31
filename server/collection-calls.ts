// AI Collection Call: shop approval first, then call. No provider env =
// SIMULATION (labelled, never a real call). Provider secrets env-only.
import { createHmac, timingSafeEqual } from "crypto";
import type { Express, Request, Response } from "express";
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "./db";
import {
  collectionCallBatches, collectionCallOptouts, collectionCallSettings,
  collectionCalls, collections, customerOpeningBalances, customers, sales,
  shops, tenants,
} from "@shared/schema";
import {
  buildCallScript, callEligibility, normalizeMobile, outcomeForDtmf,
  providerFromEnv, voiceIdFor, VOICE_PROFILES, withinCallingHours,
  type CallTone, type CallVoice, type TelephonyProvider,
} from "@shared/ai-collection-call";
import { getContext, HttpError, errMessage } from "./security";
import { writeAudit } from "./entitlements";
import { createPaymentLink, getSettings as getPaymentSettings, publicBaseUrl } from "./payment-links";
import { plivoAnswerXml, plivoAudioUrl, plivoCallBody, plivoCallbackDecision, plivoSignatureValid, plivoStatusMapping, plivoThanksXml } from "./plivo";
import { agentTurn, greeting, newAgentState } from "@shared/voice-agent";
import { sarvamSpeaker, synthesizeTamilPreview, ttsPreviewRoute } from "./sarvam-tts";

const MANAGER = ["admin", "manager"];
const VIEW = ["admin", "manager", "accountant", "collection"];
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const startOfIstDayUtc = (now = new Date()) => {
  const ist = new Date(now.getTime() + 5.5 * 3600_000);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - 5.5 * 3600_000);
};
function ctxShop(req: Request) {
  const ctx = getContext();
  if (!ctx?.shopId) throw new HttpError(400, "Select a shop first");
  return ctx as typeof ctx & { shopId: number };
}
function requireRole(roles: string[]) {
  const ctx = getContext();
  if (!ctx || (!ctx.isPlatformAdmin && !roles.includes(ctx.role)))
    throw new HttpError(403, "You do not have permission for AI collection calls");
}
async function settingsFor(shopId: number) {
  const [row] = await db.select().from(collectionCallSettings)
    .where(eq(collectionCallSettings.shopId, shopId)).limit(1);
  return row ?? {
    id: 0, shopId, enabled: true, defaultTone: "firm" as CallTone, defaultVoice: "male" as CallVoice,
    callerId: null, startHourIst: 9, endHourIst: 19, maxAttemptsPerDay: 2,
    sendWhatsappAfterCall: true, ownerTestMobile: null, retentionDays: 365,
    createdAt: null, updatedAt: null,
  };
}
export function voiceAgentStatus() {
  const wsUrl = process.env.VOICE_AGENT_WS_URL || "";
  const missing = ["VOICE_AGENT_WS_URL", "VOICE_AGENT_SHARED_SECRET"].filter((k) => !process.env[k]);
  return { configured: missing.length === 0 && wsUrl.startsWith("wss://"), wsUrl: wsUrl || null, missing,
    mode: missing.length === 0 && wsUrl.startsWith("wss://") ? "conversational_pipecat" : "xml_fallback" };
}
export function providerStatus() {
  const p = providerFromEnv(process.env as any);
  const agent = voiceAgentStatus();
  return {
    ...p, simulation: p.provider === "simulation",
    mode: p.provider === "simulation" ? "simulation" : p.provider === "plivo" ? agent.mode : "xml",
    voiceAgent: agent,
    callerId: process.env.COLLECTION_CALL_CALLER_ID || null,
    audioConfigured: { male: Boolean(plivoAudioUrl(process.env as any, "male")),
      female: Boolean(plivoAudioUrl(process.env as any, "female")) },
    voices: VOICE_PROFILES,
    ttsPreview: { route: ttsPreviewRoute(),
      speakers: { male: sarvamSpeaker("male"), female: sarvamSpeaker("female") },
      language: "ta-IN" },
    note: p.provider === "simulation"
      ? "SIMULATION — no telephony provider configured, no real calls will be made."
      : `${p.provider} configured from environment secrets.`,
  };
}

async function overdueRows(shopId: number, branchIds: number[], maxAttemptsPerDay = 2) {
  const custs = await db.select().from(customers).where(inArray(customers.shopId, branchIds));
  if (!custs.length) return [];
  const ids = custs.map((c) => c.id);
  const [openings, saleRows, collRows, optouts, todayCalls, lastCalls] = await Promise.all([
    db.select().from(customerOpeningBalances).where(inArray(customerOpeningBalances.customerId, ids)),
    db.select({ customerId: sales.customerId, total: sql<string>`coalesce(sum(${sales.total}),0)`,
      oldest: sql<string>`min(${sales.saleDate})` }).from(sales)
      .where(inArray(sales.customerId, ids)).groupBy(sales.customerId),
    db.select({ customerId: collections.customerId, total: sql<string>`coalesce(sum(${collections.amount}),0)` })
      .from(collections).where(inArray(collections.customerId, ids)).groupBy(collections.customerId),
    db.select().from(collectionCallOptouts).where(inArray(collectionCallOptouts.shopId, branchIds)),
    db.select().from(collectionCalls).where(and(inArray(collectionCalls.shopId, branchIds),
      gte(collectionCalls.createdAt, startOfIstDayUtc()))),
    db.select().from(collectionCalls).where(inArray(collectionCalls.shopId, branchIds))
      .orderBy(desc(collectionCalls.id)).limit(1000),
  ]);
  const openingBy = new Map(openings.map((o) => [o.customerId, o]));
  const saleBy = new Map(saleRows.map((s) => [s.customerId, s]));
  const collBy = new Map(collRows.map((c) => [c.customerId, Number(c.total)]));
  const optoutMobiles = new Set(optouts.map((o) => o.mobile));
  const branchRows = await db.select().from(shops).where(inArray(shops.id, branchIds));
  const branchName = new Map(branchRows.map((b) => [b.id, b.name]));
  const now = Date.now();
  return custs.map((c) => {
    const opening = Number(openingBy.get(c.id)?.openingBalance ?? 0);
    const balancePaise = Math.round((opening + Number(saleBy.get(c.id)?.total ?? 0) - (collBy.get(c.id) ?? 0)) * 100);
    const oldestDate = saleBy.get(c.id)?.oldest
      ? new Date(saleBy.get(c.id)!.oldest)
      : openingBy.get(c.id)?.createdAt ? new Date(openingBy.get(c.id)!.createdAt!) : c.createdAt ? new Date(c.createdAt) : null;
    const oldestDays = oldestDate ? Math.max(0, Math.floor((now - oldestDate.getTime()) / 86400_000)) : 0;
    const mobile = normalizeMobile(c.mobile);
    const mine = todayCalls.filter((x) => x.customerId === c.id && !x.isTestCall);
    const last = lastCalls.find((x) => x.customerId === c.id && !x.isTestCall);
    const optedOut = Boolean(mobile && optoutMobiles.has(mobile));
    const elig = callEligibility({ mobile: c.mobile, balancePaise, optedOut,
      attemptsToday: mine.reduce((s, x) => s + Math.max(1, x.attempts), 0),
      answeredToday: mine.filter((x) => x.outcome && x.outcome !== "no_answer").length,
      maxAttemptsPerDay });
    return {
      customerId: c.id, shopId: c.shopId, branchName: branchName.get(c.shopId) ?? "",
      name: c.name, englishName: c.englishName, mobile: c.mobile, mobileValid: Boolean(mobile),
      balancePaise, oldestDays, oldestDate: oldestDate?.toISOString() ?? null,
      lastOutcome: last?.outcome ?? null, lastCallAt: last?.createdAt ?? null,
      optedOut, eligible: elig.eligible, blockReason: elig.reason ?? null,
    };
  }).filter((r) => r.balancePaise > 0)
    .sort((a, b) => b.oldestDays - a.oldestDays || b.balancePaise - a.balancePaise);
}

const tokenFor = (callId: number) => {
  const secret = process.env.COLLECTION_CALL_WEBHOOK_SECRET || process.env.SESSION_SECRET;
  if (!secret && process.env.NODE_ENV === "production") throw new Error("Collection call webhook secret is not configured");
  return createHmac("sha256", secret || "dev-collection-call")
  .update(`collection-call:${callId}`).digest("hex").slice(0, 32);
};
const validToken = (callId: number, token: string) => {
  const a = Buffer.from(tokenFor(callId)), b = Buffer.from(token || "");
  return a.length === b.length && timingSafeEqual(a, b);
};

// Pre-warm the voice agent BEFORE dialling. Render Free sleeps after
// ~15 min idle; live call 9 (2026-12-30) attended 18:25:18 IST but the
// Plivo stream only connected 18:25:41 -- 23.6s of silence while the
// free instance cold-started, opening cache still empty. Polling
// /health here moves that wait to before the phone rings: the shop
// waits on the button, the customer hears the greeting at once.
export async function warmVoiceAgent(timeoutMs = 45_000): Promise<{ ready: boolean; waitedMs: number }> {
  const agent = voiceAgentStatus();
  if (!agent.configured || !agent.wsUrl) return { ready: true, waitedMs: 0 };
  const healthUrl = agent.wsUrl.replace(/^wss:/, "https:").replace(/\/$/, "") + "/health";
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const res = await fetch(healthUrl, { signal: AbortSignal.timeout(30_000) });
      const h: any = await res.json().catch(() => null);
      if (h?.ok && h.warmed && Array.isArray(h.openingCache) && h.openingCache.length >= 6)
        return { ready: true, waitedMs: Date.now() - t0 };
    } catch { /* still waking */ }
    await new Promise((r) => setTimeout(r, 2_000));
  }
  return { ready: false, waitedMs: Date.now() - t0 };
}
async function requireWarmVoiceAgent() {
  const w = await warmVoiceAgent();
  if (!w.ready) throw new HttpError(503,
    "Voice server is still waking up — wait 1 minute and tap again. No call was placed.");
  return w;
}

async function placeProviderCall(call: any, req?: Request): Promise<string> {
  const p = providerStatus();
  const callerId = process.env.COLLECTION_CALL_CALLER_ID;
  const answerUrl = `${publicBaseUrl(req)}/api/collection-calls/voice/${call.id}?token=${tokenFor(call.id)}`;
  const to = `+91${normalizeMobile(call.mobile)}`;
  const from = callerId!.startsWith("+") ? callerId! : `+${callerId!.replace(/\D/g, "")}`;
  if (p.provider === "plivo") {
    const statusUrl = `${publicBaseUrl(req)}/api/collection-calls/status/${call.id}?token=${tokenFor(call.id)}`;
    const res = await fetch(`https://api.plivo.com/v1/Account/${process.env.PLIVO_AUTH_ID}/Call/`, {
      method: "POST", signal: AbortSignal.timeout(20_000),
      headers: { "Content-Type": "application/json",
        Authorization: `Basic ${Buffer.from(`${process.env.PLIVO_AUTH_ID}:${process.env.PLIVO_AUTH_TOKEN}`).toString("base64")}` },
      body: JSON.stringify(plivoCallBody({ from, to, answerUrl, hangupUrl: statusUrl, ringUrl: statusUrl })),
    });
    const body: any = await res.json().catch(() => null);
    if (!res.ok) throw new Error(`Plivo call failed (${res.status})${body?.error ? `: ${String(body.error).slice(0, 160)}` : ""}`);
    return body?.request_uuid || body?.api_id || "plivo";
  }
  if (p.provider === "twilio") {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Calls.json`, {
      method: "POST", signal: AbortSignal.timeout(20_000),
      headers: { "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64")}` },
      body: new URLSearchParams({ From: from, To: to, Url: answerUrl, Method: "POST" }),
    });
    const body: any = await res.json().catch(() => null);
    if (!res.ok || !body?.sid) throw new Error(`Twilio call failed (${res.status})`);
    return body.sid;
  }
  // Exotel connect API
  const res = await fetch(`https://api.exotel.com/v1/Accounts/${process.env.EXOTEL_ACCOUNT_SID}/Calls/connect.json`, {
    method: "POST", signal: AbortSignal.timeout(20_000),
    headers: { "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from(`${process.env.EXOTEL_API_KEY}:${process.env.EXOTEL_API_TOKEN}`).toString("base64")}` },
    body: new URLSearchParams({ From: to, To: from, CallerId: from, Url: answerUrl }),
  });
  const body: any = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`Exotel call failed (${res.status})`);
  return body?.Call?.Sid || "exotel";
}

async function afterCallWhatsapp(call: any, outcome: string) {
  const settings = await settingsFor(call.shopId);
  if (!settings.sendWhatsappAfterCall && outcome !== "payment_link_requested") return "not_enabled";
  if (call.simulation) return "simulated_not_sent";
  if (!normalizeMobile(call.mobile) || !call.customerId) return "no_mobile";
  try {
    const pay = await getPaymentSettings(call.shopId);
    if (!pay?.upiEnabled && !pay?.razorpayEnabled) return "payment_not_setup";
    const link = await createPaymentLink({ shopId: call.shopId, customerId: call.customerId,
      provider: pay.upiEnabled ? "upi" : "razorpay" });
    const { whatsAppManager } = await import("./whatsapp-manager");
    const msg = `வணக்கம், உங்கள் நிலுவை ₹${(call.balancePaise / 100).toLocaleString("en-IN")}. ` +
      `முழுத் தொகையோ பகுதித் தொகையோ இந்த இணைப்பில் செலுத்தலாம்: ${link.payUrl}\n` +
      `Pay full or any part amount here: ${link.payUrl}`;
    await whatsAppManager.sendCustomMessage(call.shopId, call.mobile, msg, "payment_reminder" as any);
    return "sent";
  } catch (e) { return `failed:${errMessage(e).slice(0, 120)}`; }
}

async function recordOutcome(call: any, digit: string | null, promisedDate?: string | null) {
  const outcome = outcomeForDtmf(digit);
  const tomorrow = new Date(Date.now() + 86400_000).toISOString().slice(0, 10);
  const whatsappStatus = ["payment_link_requested", "promised_tomorrow"].includes(outcome)
    ? await afterCallWhatsapp(call, outcome) : call.whatsappStatus;
  const [updated] = await db.update(collectionCalls).set({
    dtmf: digit, outcome, status: "completed",
    promisedDate: outcome === "promised_tomorrow" ? (promisedDate || tomorrow) : call.promisedDate,
    whatsappStatus, completedAt: new Date(), updatedAt: new Date(),
  }).where(eq(collectionCalls.id, call.id)).returning();
  if (outcome === "opted_out" && normalizeMobile(call.mobile)) {
    await db.insert(collectionCallOptouts).values({
      shopId: call.shopId, customerId: call.customerId, mobile: normalizeMobile(call.mobile)!,
      reason: "dtmf_opt_out",
    }).onConflictDoNothing();
  }
  await writeAudit({ action: "collection_call.outcome", entityType: "collection_call",
    entityId: call.id, metadata: { outcome, dtmf: digit, simulation: call.simulation, voice: call.voice } });
  return updated;
}

export function registerCollectionCallRoutes(app: Express) {
  const wrap = (fn: (req: Request, res: Response) => Promise<any>) =>
    async (req: Request, res: Response) => {
      try { await fn(req, res); }
      catch (e: any) { res.status(e?.status ?? 500).json({ error: errMessage(e) }); }
    };

  app.get("/api/collection-calls/overview", wrap(async (req, res) => {
    requireRole(VIEW);
    const ctx = ctxShop(req);
    const branchParam = String(req.query.branchId ?? "current");
    const accessible = ctx.isPlatformAdmin ? [ctx.shopId] : (ctx.accessibleShopIds?.length ? ctx.accessibleShopIds : [ctx.shopId]);
    const branchIds = branchParam === "all" ? accessible
      : accessible.includes(Number(branchParam)) ? [Number(branchParam)] : [ctx.shopId];
    const minDays = Number(req.query.minDays ?? 0), minAmount = Number(req.query.minAmount ?? 0);
    const settings = await settingsFor(ctx.shopId);
    const rows = (await overdueRows(ctx.shopId, branchIds, settings.maxAttemptsPerDay))
      .filter((r) => r.oldestDays >= minDays && r.balancePaise >= minAmount * 100);
    const batches = await db.select().from(collectionCallBatches)
      .where(inArray(collectionCallBatches.shopId, branchIds))
      .orderBy(desc(collectionCallBatches.id)).limit(30);
    const log = await db.select().from(collectionCalls)
      .where(inArray(collectionCalls.shopId, branchIds))
      .orderBy(desc(collectionCalls.id)).limit(200);
    // Collections after call (7 days, same customer)
    const completed = log.filter((c) => c.completedAt && c.customerId && !c.isTestCall);
    let collectedAfterPaise = 0;
    if (completed.length) {
      const colls = await db.select().from(collections)
        .where(inArray(collections.customerId, Array.from(new Set(completed.map((c) => c.customerId!)))));
      for (const call of completed) {
        collectedAfterPaise += colls.filter((c) => c.customerId === call.customerId
          && new Date(c.collectionDate).getTime() >= new Date(call.completedAt!).getTime()
          && new Date(c.collectionDate).getTime() <= new Date(call.completedAt!).getTime() + 7 * 86400_000)
          .reduce((s, c) => s + Math.round(Number(c.amount) * 100), 0);
      }
    }
    const branches = await db.select({ id: shops.id, name: shops.name }).from(shops)
      .where(inArray(shops.id, accessible));
    res.json({
      settings, provider: providerStatus(), branches, overdue: rows, batches, log,
      summary: {
        overdueCount: rows.length, eligibleCount: rows.filter((r) => r.eligible).length,
        mobileMissingCount: rows.filter((r) => !r.mobileValid).length,
        totalBalancePaise: rows.reduce((s, r) => s + r.balancePaise, 0),
        promised: log.filter((c) => c.outcome === "promised_tomorrow"),
        outcomeCounts: log.reduce((m: any, c) => { if (c.outcome) m[c.outcome] = (m[c.outcome] ?? 0) + 1; return m; }, {}),
        collectedAfterCallPaise: collectedAfterPaise,
      },
      guardrails: { hoursIst: `${settings.startHourIst}:00–${settings.endHourIst}:00`,
        withinHoursNow: withinCallingHours(new Date(), settings.startHourIst, settings.endHourIst),
        maxAttemptsPerDay: settings.maxAttemptsPerDay, retentionDays: settings.retentionDays },
    });
  }));

  app.put("/api/collection-calls/settings", wrap(async (req, res) => {
    requireRole(MANAGER);
    const ctx = ctxShop(req);
    const b = req.body ?? {};
    const values = {
      shopId: ctx.shopId, enabled: b.enabled !== false,
      defaultTone: (["soft", "firm", "scolding"].includes(b.defaultTone) ? b.defaultTone : "firm") as CallTone,
      defaultVoice: (b.defaultVoice === "female" ? "female" : "male") as CallVoice,
      callerId: b.callerId ? String(b.callerId).slice(0, 20) : null,
      startHourIst: Math.min(12, Math.max(6, Number(b.startHourIst ?? 9))),
      endHourIst: Math.min(21, Math.max(12, Number(b.endHourIst ?? 19))),
      maxAttemptsPerDay: Math.min(2, Math.max(1, Number(b.maxAttemptsPerDay ?? 2))),
      sendWhatsappAfterCall: b.sendWhatsappAfterCall !== false,
      ownerTestMobile: b.ownerTestMobile ? String(b.ownerTestMobile).slice(0, 15) : null,
      retentionDays: Math.min(3650, Math.max(30, Number(b.retentionDays ?? 365))),
      updatedAt: new Date(),
    };
    const [row] = await db.insert(collectionCallSettings).values(values)
      .onConflictDoUpdate({ target: collectionCallSettings.shopId, set: values }).returning();
    await writeAudit({ action: "collection_call.settings_saved", entityType: "shop", entityId: ctx.shopId,
      metadata: { defaultTone: row.defaultTone, defaultVoice: row.defaultVoice } });
    res.json({ settings: row, provider: providerStatus() });
  }));

  const previewScript = async (req: Request) => {
    const ctx = ctxShop(req);
    const [shop] = await db.select().from(shops).where(eq(shops.id, ctx.shopId)).limit(1);
    const [tenant] = shop ? await db.select().from(tenants).where(eq(tenants.id, shop.tenantId)).limit(1) : [];
    const tone = (["soft", "firm", "scolding"].includes(req.body?.tone) ? req.body.tone : "firm") as CallTone;
    const voice = (req.body?.voice === "female" ? "female" : "male") as CallVoice;
    const script = buildCallScript({
      shopName: tenant?.name || shop?.name || "SandhaiBook",
      customerName: String(req.body?.customerName || "வாடிக்கையாளர்").slice(0, 80),
      balancePaise: Math.max(0, Number(req.body?.balancePaise ?? 500000)),
      oldestDays: Math.max(0, Number(req.body?.oldestDays ?? 30)),
      payByDate: req.body?.payByDate || null, tone, voice,
    });
    return { script, tone, voice };
  };
  app.post("/api/collection-calls/preview", wrap(async (req, res) => {
    requireRole(VIEW);
    const { script, tone, voice } = await previewScript(req);
    res.json({ script, tone, voice, voiceProfile: VOICE_PROFILES[voice],
      ttsPreview: providerStatus().ttsPreview,
      provider: providerStatus(), simulation: providerStatus().simulation });
  }));

  // Real human Tamil audio preview (provider switch on voice agent). Script
  // is rebuilt server-side — arbitrary text is never synthesized.
  app.post("/api/collection-calls/preview-audio", wrap(async (req, res) => {
    requireRole(VIEW);
    const { script, tone, voice } = await previewScript(req);
    const out = await synthesizeTamilPreview({ text: script, voice, tone });
    res.setHeader("Content-Type", out.contentType);
    res.setHeader("X-TTS-Voice", out.speaker);
    res.setHeader("X-TTS-Route", out.route);
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.send(out.audio);
  }));

  // Create DRAFT batch (review list) — no calls yet.
  app.post("/api/collection-calls/batches", wrap(async (req, res) => {
    requireRole(MANAGER);
    const ctx = ctxShop(req);
    const settings = await settingsFor(ctx.shopId);
    if (!settings.enabled) throw new HttpError(400, "AI collection calls are disabled in settings");
    const customerIds: number[] = Array.from(new Set((req.body?.customerIds ?? []).map(Number).filter(Boolean)));
    if (!customerIds.length) throw new HttpError(400, "Select at least one customer");
    if (customerIds.length > 25) throw new HttpError(400, "Maximum 25 customers per call batch");
    const tone = (["soft", "firm", "scolding"].includes(req.body?.tone) ? req.body.tone : settings.defaultTone) as CallTone;
    const voice = (req.body?.voice === "female" || req.body?.voice === "male" ? req.body.voice : settings.defaultVoice) as CallVoice;
    const accessible = ctx.isPlatformAdmin ? [ctx.shopId] : (ctx.accessibleShopIds?.length ? ctx.accessibleShopIds : [ctx.shopId]);
    const rows = (await overdueRows(ctx.shopId, accessible, settings.maxAttemptsPerDay)).filter((r) => customerIds.includes(r.customerId));
    const eligible = rows.filter((r) => r.eligible);
    if (!eligible.length) throw new HttpError(400, "No eligible customers — check mobile numbers, opt-outs and daily cap");
    const [shop] = await db.select().from(shops).where(eq(shops.id, ctx.shopId)).limit(1);
    const [tenant] = shop ? await db.select().from(tenants).where(eq(tenants.id, shop.tenantId)).limit(1) : [];
    const shopName = tenant?.name || shop?.name || "SandhaiBook";
    const p = providerStatus();
    const [batch] = await db.insert(collectionCallBatches).values({
      shopId: ctx.shopId, status: "draft", tone, voice,
      payByDate: req.body?.payByDate || null, provider: p.provider, simulation: p.simulation,
      customerCount: eligible.length,
      totalBalancePaise: eligible.reduce((s, r) => s + r.balancePaise, 0),
      createdBy: ctx.userId,
    }).returning();
    const calls = [];
    for (const r of eligible) {
      const [call] = await db.insert(collectionCalls).values({
        batchId: batch.id, shopId: r.shopId, customerId: r.customerId,
        customerName: r.name, mobile: normalizeMobile(r.mobile),
        balancePaise: r.balancePaise, oldestDays: r.oldestDays, tone, voice,
        script: buildCallScript({ shopName, customerName: r.name, balancePaise: r.balancePaise,
          oldestDays: r.oldestDays, payByDate: req.body?.payByDate || null, tone, voice }),
        provider: p.provider, simulation: p.simulation, status: "queued",
      }).returning();
      calls.push(call);
    }
    await writeAudit({ action: "collection_call.batch_created", entityType: "collection_call_batch",
      entityId: batch.id, metadata: { count: eligible.length, tone, voice, simulation: p.simulation,
        skipped: rows.length - eligible.length } });
    res.json({ batch, calls, skipped: rows.filter((r) => !r.eligible)
      .map((r) => ({ customerId: r.customerId, name: r.name, reason: r.blockReason })) });
  }));

  // Approve & Call — the only path that places calls. Shop approval first.
  app.post("/api/collection-calls/batches/:id/approve", wrap(async (req, res) => {
    requireRole(MANAGER);
    const ctx = ctxShop(req);
    const [batch] = await db.select().from(collectionCallBatches)
      .where(eq(collectionCallBatches.id, Number(req.params.id))).limit(1);
    if (!batch || batch.shopId !== ctx.shopId) throw new HttpError(404, "Batch not found");
    if (batch.status !== "draft") throw new HttpError(409, `Batch is ${batch.status}, cannot approve`);
    const settings = await settingsFor(ctx.shopId);
    if (!settings.enabled) throw new HttpError(400, "AI collection calls are disabled in settings");
    const p = providerStatus();
    if (!p.simulation && !withinCallingHours(new Date(), settings.startHourIst, settings.endHourIst))
      throw new HttpError(400, `Calls allowed only ${settings.startHourIst}:00–${settings.endHourIst}:00 IST`);
    if (!p.simulation) await requireWarmVoiceAgent();
    const [claimed] = await db.update(collectionCallBatches).set({ status: "calling", approvedBy: ctx.userId,
      approvedAt: new Date(), provider: p.provider, simulation: p.simulation, updatedAt: new Date() })
      .where(and(eq(collectionCallBatches.id, batch.id), eq(collectionCallBatches.status, "draft"))).returning();
    if (!claimed) throw new HttpError(409, "Batch already approved");
    await writeAudit({ action: "collection_call.batch_approved", entityType: "collection_call_batch",
      entityId: batch.id, metadata: { count: batch.customerCount, tone: batch.tone, voice: batch.voice,
        provider: p.provider, simulation: p.simulation } });
    const queued = await db.select().from(collectionCalls)
      .where(and(eq(collectionCalls.batchId, batch.id), eq(collectionCalls.status, "queued")));
    const accessible = ctx.isPlatformAdmin ? [ctx.shopId] : (ctx.accessibleShopIds?.length ? ctx.accessibleShopIds : [ctx.shopId]);
    const fresh = new Map((await overdueRows(ctx.shopId, accessible, settings.maxAttemptsPerDay)).map((r) => [r.customerId, r]));
    const calls = [];
    for (const call of queued) {
      const r = call.customerId ? fresh.get(call.customerId) : null;
      if (!r?.eligible) {
        await db.update(collectionCalls).set({ status: "cancelled", notes: `Skipped at approval: ${r?.blockReason || "balance cleared / not eligible"}`, updatedAt: new Date() }).where(eq(collectionCalls.id, call.id));
        continue;
      }
      const [shopRow] = await db.select().from(shops).where(eq(shops.id, call.shopId)).limit(1);
      const [tenantRow] = shopRow ? await db.select().from(tenants).where(eq(tenants.id, shopRow.tenantId)).limit(1) : [];
      const [u] = await db.update(collectionCalls).set({ balancePaise: r.balancePaise, oldestDays: r.oldestDays,
        mobile: normalizeMobile(r.mobile), script: buildCallScript({ shopName: tenantRow?.name || shopRow?.name || "SandhaiBook",
          customerName: r.name, balancePaise: r.balancePaise, oldestDays: r.oldestDays, payByDate: batch.payByDate, tone: batch.tone as CallTone, voice: batch.voice as CallVoice }),
        updatedAt: new Date() }).where(eq(collectionCalls.id, call.id)).returning();
      calls.push(u);
    }
    const results = [];
    for (const call of calls) {
      if (p.simulation) {
        const [u] = await db.update(collectionCalls).set({ status: "simulated", attempts: 1,
          startedAt: new Date(), notes: "SIMULATION — no real call made", updatedAt: new Date() })
          .where(eq(collectionCalls.id, call.id)).returning();
        results.push(u);
      } else {
        try {
          const providerCallId = await placeProviderCall(call, req);
          const [u] = await db.update(collectionCalls).set({ status: "calling", attempts: 1,
            providerCallId, startedAt: new Date(), updatedAt: new Date() })
            .where(eq(collectionCalls.id, call.id)).returning();
          results.push(u);
        } catch (e) {
          const [u] = await db.update(collectionCalls).set({ status: "failed",
            notes: errMessage(e).slice(0, 300), updatedAt: new Date() })
            .where(eq(collectionCalls.id, call.id)).returning();
          results.push(u);
        }
      }
    }
    const done = results.every((c: any) => ["simulated", "completed", "failed"].includes(c.status));
    const [updatedBatch] = await db.update(collectionCallBatches)
      .set({ status: done ? "completed" : "calling", updatedAt: new Date() })
      .where(eq(collectionCallBatches.id, batch.id)).returning();
    res.json({ batch: updatedBatch, calls: results, simulation: p.simulation,
      message: p.simulation ? "SIMULATION complete — no real calls were made." : "Calls placed." });
  }));

  app.post("/api/collection-calls/batches/:id/cancel", wrap(async (req, res) => {
    requireRole(MANAGER);
    const ctx = ctxShop(req);
    const [batch] = await db.select().from(collectionCallBatches)
      .where(eq(collectionCallBatches.id, Number(req.params.id))).limit(1);
    if (!batch || batch.shopId !== ctx.shopId) throw new HttpError(404, "Batch not found");
    if (["completed", "cancelled"].includes(batch.status)) throw new HttpError(409, `Batch already ${batch.status}`);
    await db.update(collectionCalls).set({ status: "cancelled", updatedAt: new Date() })
      .where(and(eq(collectionCalls.batchId, batch.id), inArray(collectionCalls.status, ["queued", "simulated"])));
    const [u] = await db.update(collectionCallBatches).set({ status: "cancelled",
      cancelledBy: ctx.userId, cancelledAt: new Date(), updatedAt: new Date() })
      .where(eq(collectionCallBatches.id, batch.id)).returning();
    await writeAudit({ action: "collection_call.batch_cancelled", entityType: "collection_call_batch", entityId: batch.id });
    res.json({ batch: u });
  }));

  // Simulate DTMF outcome / record manual outcome (no-answer, wrong number…)
  app.post("/api/collection-calls/calls/:id/outcome", wrap(async (req, res) => {
    requireRole(MANAGER);
    const ctx = ctxShop(req);
    const [call] = await db.select().from(collectionCalls)
      .where(eq(collectionCalls.id, Number(req.params.id))).limit(1);
    if (!call || call.shopId !== ctx.shopId) throw new HttpError(404, "Call not found");
    const manual = String(req.body?.outcome ?? "");
    if (["no_answer", "wrong_number", "busy"].includes(manual)) {
      const [u] = await db.update(collectionCalls).set({ outcome: manual,
        status: manual === "no_answer" || manual === "busy" ? "no_answer" : "failed",
        completedAt: new Date(), updatedAt: new Date() }).where(eq(collectionCalls.id, call.id)).returning();
      if (manual === "wrong_number" && normalizeMobile(call.mobile)) {
        await db.insert(collectionCallOptouts).values({ shopId: call.shopId, customerId: call.customerId,
          mobile: normalizeMobile(call.mobile)!, reason: "wrong_number", createdBy: ctx.userId })
          .onConflictDoNothing();
      }
      return res.json({ call: u });
    }
    const updated = await recordOutcome(call, String(req.body?.dtmf ?? ""), req.body?.promisedDate);
    res.json({ call: updated });
  }));

  app.post("/api/collection-calls/calls/:id/retry", wrap(async (req, res) => {
    requireRole(MANAGER);
    const ctx = ctxShop(req);
    const [call] = await db.select().from(collectionCalls)
      .where(eq(collectionCalls.id, Number(req.params.id))).limit(1);
    if (!call || call.shopId !== ctx.shopId) throw new HttpError(404, "Call not found");
    const settings = await settingsFor(ctx.shopId);
    if (!settings.enabled) throw new HttpError(400, "AI collection calls are disabled in settings");
    if (!["failed", "no_answer"].includes(call.status) || ["opted_out", "wrong_number", "promised", "already_paid", "dispute"].includes(call.outcome || ""))
      throw new HttpError(409, "Only failed or no-answer calls can be retried");
    const [opt] = await db.select().from(collectionCallOptouts)
      .where(and(eq(collectionCallOptouts.shopId, call.shopId), eq(collectionCallOptouts.mobile, call.mobile || ""))).limit(1);
    if (opt) throw new HttpError(400, "Customer has opted out");
    const today = await db.select().from(collectionCalls).where(and(eq(collectionCalls.shopId, call.shopId),
      eq(collectionCalls.customerId, call.customerId || -1), gte(collectionCalls.createdAt, startOfIstDayUtc())));
    if (today.reduce((sum, x) => sum + Math.max(1, x.attempts), 0) >= settings.maxAttemptsPerDay) throw new HttpError(400, `Retry limit reached (${settings.maxAttemptsPerDay}/day)`);
    if (call.attempts >= settings.maxAttemptsPerDay)
      throw new HttpError(400, `Retry limit reached (${settings.maxAttemptsPerDay}/day)`);
    const p = providerStatus();
    if (!p.simulation && !withinCallingHours(new Date(), settings.startHourIst, settings.endHourIst))
      throw new HttpError(400, `Calls allowed only ${settings.startHourIst}:00–${settings.endHourIst}:00 IST`);
    let providerCallId = call.providerCallId;
    if (!p.simulation) { await requireWarmVoiceAgent(); providerCallId = await placeProviderCall(call, req); }
    const [u] = await db.update(collectionCalls).set({
      status: p.simulation ? "simulated" : "calling", attempts: call.attempts + 1,
      outcome: null, dtmf: null, providerCallId, startedAt: new Date(), completedAt: null,
      notes: p.simulation ? "SIMULATION retry — no real call made" : call.notes, updatedAt: new Date(),
    }).where(eq(collectionCalls.id, call.id)).returning();
    await writeAudit({ action: "collection_call.retry", entityType: "collection_call", entityId: call.id,
      metadata: { attempts: u.attempts, simulation: p.simulation } });
    res.json({ call: u, simulation: p.simulation });
  }));

  app.post("/api/collection-calls/optout", wrap(async (req, res) => {
    requireRole(MANAGER);
    const ctx = ctxShop(req);
    const mobile = normalizeMobile(req.body?.mobile);
    if (!mobile) throw new HttpError(400, "Valid mobile required");
    const [row] = await db.insert(collectionCallOptouts).values({
      shopId: ctx.shopId, customerId: req.body?.customerId ? Number(req.body.customerId) : null,
      mobile, reason: String(req.body?.reason || "manual_dnc"), createdBy: ctx.userId,
    }).onConflictDoNothing().returning();
    await writeAudit({ action: "collection_call.optout", entityType: "shop", entityId: ctx.shopId,
      metadata: { reason: req.body?.reason || "manual_dnc" } });
    res.json({ optout: row ?? { mobile, already: true } });
  }));

  app.post("/api/collection-calls/test-call", wrap(async (req, res) => {
    requireRole(MANAGER);
    const ctx = ctxShop(req);
    const settings = await settingsFor(ctx.shopId);
    const mobile = normalizeMobile(settings.ownerTestMobile);
    if (req.body?.mobile && normalizeMobile(req.body.mobile) !== mobile) throw new HttpError(400, "Test calls can go only to the saved owner test mobile");
    if (!mobile) throw new HttpError(400, "Set owner test mobile in settings first");
    const voice = (req.body?.voice === "female" || req.body?.voice === "male" ? req.body.voice : settings.defaultVoice) as CallVoice;
    const tone = (["soft", "firm", "scolding"].includes(req.body?.tone) ? req.body.tone : settings.defaultTone) as CallTone;
    const [shop] = await db.select().from(shops).where(eq(shops.id, ctx.shopId)).limit(1);
    const [tenant] = shop ? await db.select().from(tenants).where(eq(tenants.id, shop.tenantId)).limit(1) : [];
    const p = providerStatus();
    if (!p.simulation && !withinCallingHours(new Date(), settings.startHourIst, settings.endHourIst))
      throw new HttpError(400, `Calls allowed only ${settings.startHourIst}:00–${settings.endHourIst}:00 IST`);
    if (!p.simulation) await requireWarmVoiceAgent();
    const [call] = await db.insert(collectionCalls).values({
      shopId: ctx.shopId, customerName: "Owner test call", mobile, balancePaise: 500000, oldestDays: 30,
      tone, voice, isTestCall: true, provider: p.provider, simulation: p.simulation,
      script: buildCallScript({ shopName: tenant?.name || shop?.name || "SandhaiBook",
        customerName: "Owner", balancePaise: 500000, oldestDays: 30, tone, voice }),
      status: "queued",
    }).returning();
    let providerCallId: string | null = null;
    if (!p.simulation) providerCallId = await placeProviderCall(call, req);
    const [u] = await db.update(collectionCalls).set({
      status: p.simulation ? "simulated" : "calling", attempts: 1, providerCallId,
      startedAt: new Date(), notes: p.simulation ? "SIMULATION test — no real call made" : "Owner test call",
      updatedAt: new Date(),
    }).where(eq(collectionCalls.id, call.id)).returning();
    await writeAudit({ action: "collection_call.test_call", entityType: "collection_call", entityId: call.id,
      metadata: { voice, tone, simulation: p.simulation } });
    res.json({ call: u, simulation: p.simulation,
      message: p.simulation ? "SIMULATION test — no real call made. Use audio preview to hear the voice." : "Test call placed to owner." });
  }));

  // Provider answer XML (DTMF gather) + callbacks. Token-signed URL for
  // every provider; Plivo requests additionally require a valid
  // X-Plivo-Signature-V3 (HMAC with env Auth Token) — no session.
  const plivoSigned = (req: Request) => plivoSignatureValid({
    method: req.method, url: `${publicBaseUrl(req)}${req.originalUrl}`,
    params: (req.body ?? {}) as Record<string, unknown>,
    nonce: req.get("x-plivo-signature-v3-nonce"),
    // Try BOTH headers: V3 = (sub)account token, Ma-V3 = main-account
    // token (the one in env). Checking only V3 403'd live callbacks.
    signature: [req.get("x-plivo-signature-v3"), req.get("x-plivo-signature-ma-v3")]
      .filter(Boolean).join(","),
    authToken: process.env.PLIVO_AUTH_TOKEN,
  });
  // Diagnostic only (no secret/signature values): which check failed.
  const callbackReject = (req: Request, callId: number, reason: string) =>
    console.warn(`[collection-calls] callback rejected call=${callId} path=${req.path} reason=${reason} ` +
      `sigV3=${Boolean(req.get("x-plivo-signature-v3"))} sigMaV3=${Boolean(req.get("x-plivo-signature-ma-v3"))} ` +
      `nonce=${Boolean(req.get("x-plivo-signature-v3-nonce"))} proto=${req.protocol} host=${req.get("host")} keys=${Object.keys(req.body ?? {}).sort().join("|")}`);
  // Token-valid callback for an existing call is accepted even if the
  // Plivo signature mismatches (live calls 2/3/4: signature never
  // matched, answer 403 disconnected the call). See plivo.ts.
  const callbackAuthorized = (req: Request, call: any) => {
    const d = plivoCallbackDecision({
      tokenValid: validToken(call.id, String(req.query.token ?? req.body?.token ?? "")),
      signatureValid: call.provider !== "plivo" || plivoSigned(req),
      callExists: Boolean(call),
    });
    if (d.warnSignatureMismatch)
      console.warn(`[collection-calls] callback accepted via per-call token, Plivo signature mismatch call=${call.id} path=${req.path}`);
    return d.accept;
  };
  const voiceXml = async (req: Request, res: Response) => {
    const callId = Number(req.params.id);
    if (!validToken(callId, String(req.query.token ?? req.body?.token ?? ""))) {
      callbackReject(req, callId, "token");
      return res.status(403).type("text/xml").send("<Response><Speak>Forbidden</Speak></Response>");
    }
    const [call] = await db.select().from(collectionCalls).where(eq(collectionCalls.id, callId)).limit(1);
    if (!call) return res.status(404).type("text/xml").send("<Response><Speak>Not found</Speak></Response>");
    const provider = call.provider as TelephonyProvider;
    if (!callbackAuthorized(req, call)) {
      callbackReject(req, callId, "signature");
      return res.status(403).type("text/xml").send("<Response><Speak>Forbidden</Speak></Response>");
    }
    // Replay/terminal guard: never speak/stream for a finished call.
    if (["completed", "no_answer", "failed", "cancelled"].includes(call.status))
      return res.type("text/xml").send(`<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>`);
    const voiceId = voiceIdFor(provider, call.voice as CallVoice, process.env as any);
    const action = `${publicBaseUrl(req)}/api/collection-calls/dtmf/${call.id}?token=${tokenFor(call.id)}`;
    if (provider === "plivo" && voiceAgentStatus().configured) {
      const ws = `${process.env.VOICE_AGENT_WS_URL!.replace(/\/$/, "")}/voice-agent/stream?callId=${call.id}&token=${tokenFor(call.id)}&voice=${call.voice}&tone=${call.tone}`;
      const statusCb = `${publicBaseUrl(req)}/api/collection-calls/status/${call.id}?token=${tokenFor(call.id)}`;
      return res.type("text/xml").send(`<?xml version="1.0" encoding="UTF-8"?><Response>` +
        `<Stream bidirectional="true" keepCallAlive="true" contentType="audio/x-mulaw;rate=8000" streamTimeout="600" ` +
        `statusCallbackUrl="${esc(statusCb)}" statusCallbackMethod="POST">${esc(ws)}</Stream></Response>`);
    }
    if (provider === "plivo") {
      return res.type("text/xml").send(plivoAnswerXml({
        script: call.script, voice: call.voice as CallVoice, voiceId,
        audioUrl: plivoAudioUrl(process.env as any, call.voice as CallVoice, call.id),
        actionUrl: action,
      }));
    }
    // Twilio / Exotel TwiML-style
    return res.type("text/xml").send(`<?xml version="1.0" encoding="UTF-8"?><Response>` +
      `<Gather action="${esc(action)}" method="POST" numDigits="1" timeout="8">` +
      `<Say voice="${esc(voiceId)}" language="ta-IN">${esc(call.script)}</Say></Gather>` +
      `<Say voice="${esc(voiceId)}" language="ta-IN">நன்றி.</Say></Response>`);
  };
  app.get("/api/collection-calls/voice/:id", voiceXml);
  app.post("/api/collection-calls/voice/:id", voiceXml);
  app.post("/api/collection-calls/dtmf/:id", wrap(async (req, res) => {
    const callId = Number(req.params.id);
    if (!validToken(callId, String(req.query.token ?? ""))) throw new HttpError(403, "Forbidden");
    const [call] = await db.select().from(collectionCalls).where(eq(collectionCalls.id, callId)).limit(1);
    if (!call) throw new HttpError(404, "Call not found");
    if (!callbackAuthorized(req, call)) {
      callbackReject(req, callId, "signature");
      throw new HttpError(403, "Forbidden");
    }
    const digit = String(req.body?.Digits ?? req.body?.digits ?? req.body?.DTMF ?? "");
    // Idempotent under provider callback retries: first outcome wins.
    if (!(call.status === "completed" && call.outcome)) await recordOutcome(call, digit);
    if (call.provider === "plivo")
      return res.type("text/xml").send(plivoThanksXml(call.voice as CallVoice));
    res.type("text/xml").send(`<?xml version="1.0" encoding="UTF-8"?><Response>` +
      `<Say language="ta-IN">நன்றி. உங்கள் பதில் பதிவு செய்யப்பட்டது.</Say></Response>`);
  }));
  // Plivo ring/hangup status callback (also the terminal-state backstop
  // when a call ends without DTMF). Token + V3 signature validated.
  app.post("/api/collection-calls/status/:id", wrap(async (req, res) => {
    const callId = Number(req.params.id);
    if (!validToken(callId, String(req.query.token ?? ""))) throw new HttpError(403, "Forbidden");
    const [call] = await db.select().from(collectionCalls).where(eq(collectionCalls.id, callId)).limit(1);
    if (!call) throw new HttpError(404, "Call not found");
    if (!callbackAuthorized(req, call)) {
      callbackReject(req, callId, "signature");
      throw new HttpError(403, "Forbidden");
    }
    const params = (req.body ?? {}) as Record<string, unknown>;
    const mapped = plivoStatusMapping(params);
    const alreadyTerminal = ["completed", "no_answer", "failed", "cancelled"].includes(call.status);
    // Idempotent + no regression: terminal calls never change state.
    if (!alreadyTerminal) {
      const cause = String(params.HangupCause ?? params.HangupCauseName ?? "");
      const duration = String(params.Duration ?? params.BillDuration ?? "");
      await db.update(collectionCalls).set({
        status: mapped.terminal ? mapped.status : call.status === "queued" ? "calling" : call.status,
        outcome: call.outcome ?? mapped.outcome ?? (mapped.status === "completed" ? "no_response" : null),
        providerCallId: String(params.CallUUID ?? call.providerCallId ?? "") || call.providerCallId,
        notes: [call.notes, cause && `HangupCause=${cause}`, duration && `Duration=${duration}s`]
          .filter(Boolean).join(" · ").slice(0, 300) || call.notes,
        completedAt: mapped.terminal ? new Date() : call.completedAt,
        updatedAt: new Date(),
      }).where(eq(collectionCalls.id, call.id));
      await writeAudit({ action: "collection_call.status_callback", entityType: "collection_call",
        entityId: call.id, metadata: { provider: call.provider, callStatus: String(params.CallStatus ?? ""),
          hangupCause: cause, mappedStatus: mapped.status } });
    }
    res.type("text/plain").send("OK");
  }));
  // Text-chat simulator (simulation mode): same deterministic engine the
  // Pipecat agent uses, so shops can test the conversation with no provider.
  app.post("/api/collection-calls/simulator", wrap(async (req, res) => {
    requireRole(VIEW);
    const ctx = ctxShop(req);
    const [shop] = await db.select().from(shops).where(eq(shops.id, ctx.shopId)).limit(1);
    const [tenant] = shop ? await db.select().from(tenants).where(eq(tenants.id, shop.tenantId)).limit(1) : [];
    const agentCtx = {
      shopName: tenant?.name || shop?.name || "SandhaiBook",
      customerName: String(req.body?.customerName || "வாடிக்கையாளர்"),
      balancePaise: Number(req.body?.balancePaise ?? 500000),
      oldestDays: Number(req.body?.oldestDays ?? 30),
      tone: (["soft", "firm", "scolding"].includes(req.body?.tone) ? req.body.tone : "firm") as CallTone,
      voice: (req.body?.voice === "female" ? "female" : "male") as CallVoice,
    };
    const state = req.body?.state && typeof req.body.state === "object" ? req.body.state : newAgentState();
    if (!req.body?.message) return res.json({ reply: greeting(agentCtx), state, done: false, simulation: true });
    const r = agentTurn(agentCtx, state, String(req.body.message));
    res.json({ reply: r.text, state: r.state, done: r.done,
      outcome: r.state.outcome ?? null, sendWhatsappLink: r.sendWhatsappLink, simulation: true });
  }));

  // Pipecat voice-agent (VPS) internal API. Shared-secret header only;
  // the agent server never holds DB credentials or shop secrets.
  const agentAuthed = (req: Request) => {
    const secret = process.env.VOICE_AGENT_SHARED_SECRET || "";
    const given = String(req.get("x-voice-agent-secret") || "");
    return secret.length >= 16 && given.length === secret.length &&
      timingSafeEqual(Buffer.from(given), Buffer.from(secret));
  };
  app.get("/api/collection-calls/agent-context/:id", wrap(async (req, res) => {
    if (!agentAuthed(req)) throw new HttpError(403, "Forbidden");
    const [call] = await db.select().from(collectionCalls)
      .where(eq(collectionCalls.id, Number(req.params.id))).limit(1);
    if (!call || call.simulation) throw new HttpError(404, "Call not found");
    if (!validToken(call.id, String(req.query.token ?? ""))) throw new HttpError(403, "Forbidden");
    const [shop] = await db.select().from(shops).where(eq(shops.id, call.shopId)).limit(1);
    const [tenant] = shop ? await db.select().from(tenants).where(eq(tenants.id, shop.tenantId)).limit(1) : [];
    const settings = await settingsFor(call.shopId);
    const optout = normalizeMobile(call.mobile) ? await db.select().from(collectionCallOptouts)
      .where(and(eq(collectionCallOptouts.shopId, call.shopId),
        eq(collectionCallOptouts.mobile, normalizeMobile(call.mobile)!))).limit(1) : [];
    res.json({
      callId: call.id, shopName: tenant?.name || shop?.name || "SandhaiBook",
      customerName: call.customerName, balancePaise: call.balancePaise,
      oldestDays: call.oldestDays, tone: call.tone, voice: call.voice,
      allowed: settings.enabled && !optout.length &&
        withinCallingHours(new Date(), settings.startHourIst, settings.endHourIst),
      blockReason: !settings.enabled ? "disabled" : optout.length ? "opted_out" : "outside_hours",
    });
  }));
  app.post("/api/collection-calls/agent-result/:id", wrap(async (req, res) => {
    if (!agentAuthed(req)) throw new HttpError(403, "Forbidden");
    const [call] = await db.select().from(collectionCalls)
      .where(eq(collectionCalls.id, Number(req.params.id))).limit(1);
    if (!call || call.simulation) throw new HttpError(404, "Call not found");
    if (!validToken(call.id, String(req.query.token ?? ""))) throw new HttpError(403, "Forbidden");
    if (["completed", "cancelled"].includes(call.status)) return res.json({ call, duplicate: true });
    const b = req.body ?? {};
    const allowedOutcomes = ["no_response","payment_link_requested","promised_today","promised_tomorrow","promised_date","partial_promised","already_paid","dispute","wrong_number","opted_out","angry_escalated","no_answer","busy"];
    const outcome = allowedOutcomes.includes(String(b.outcome)) ? String(b.outcome) : "no_response";
    const promisedAmount = b.promisedAmountPaise ? Math.min(Math.max(0, Math.round(Number(b.promisedAmountPaise)) || 0), call.balancePaise) : null;
    const promisedDate = b.promisedDate && /^\d{4}-\d{2}-\d{2}$/.test(String(b.promisedDate)) && String(b.promisedDate) >= new Date().toISOString().slice(0,10) ? String(b.promisedDate) : null;
    const wantLink = Boolean(b.sendWhatsappLink) ||
      ["payment_link_requested", "promised_today", "promised_tomorrow", "promised_date", "partial_promised"].includes(outcome);
    const whatsappStatus = wantLink ? await afterCallWhatsapp(call, outcome) : call.whatsappStatus;
    const [updated] = await db.update(collectionCalls).set({
      outcome, status: "completed",
      promisedDate: promisedDate || call.promisedDate,
      promisedAmountPaise: promisedAmount ?? call.promisedAmountPaise,
      utr: b.utr && /^\d{12}$/.test(String(b.utr)) ? String(b.utr) : call.utr,
      escalated: Boolean(b.escalated),
      transcript: Array.isArray(b.transcript) ? b.transcript.slice(0, 60) : call.transcript,
      recordingRef: b.recordingRef ? String(b.recordingRef).slice(0, 300) : call.recordingRef,
      providerCallId: b.providerCallId ? String(b.providerCallId) : call.providerCallId,
      whatsappStatus, completedAt: new Date(), updatedAt: new Date(),
    }).where(eq(collectionCalls.id, call.id)).returning();
    if (["opted_out", "wrong_number"].includes(outcome) && normalizeMobile(call.mobile)) {
      await db.insert(collectionCallOptouts).values({ shopId: call.shopId, customerId: call.customerId,
        mobile: normalizeMobile(call.mobile)!, reason: outcome }).onConflictDoNothing();
    }
    await writeAudit({ action: "collection_call.agent_result", entityType: "collection_call",
      entityId: call.id, metadata: { outcome, escalated: Boolean(b.escalated),
        promisedDate: b.promisedDate ?? null, hasTranscript: Array.isArray(b.transcript) } });
    res.json({ call: updated, whatsappStatus });
  }));

}
