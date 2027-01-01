// Customer WhatsApp bot: incoming messages on the shop's own WhatsApp
// Web number. Opt-in per shop (whatsapp_settings.bot_enabled, default
// OFF). Safety rules:
//  * sender mobile must match exactly ONE customer in that shop —
//    otherwise no account data is ever revealed;
//  * only that customer's own balance / purchases / bill / pay link;
//  * rate-limited per sender; groups/status/broadcast ignored upstream;
//  * replies go through the normal paced queue (no bulk, ever).
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { db } from "./db";
import { customers, products, sales, shops, whatsappSettings } from "../shared/schema";
import {
  parseBotQuery, botHelpText, botBalanceText, botPurchasesText, money,
  type BotLang,
} from "../shared/whatsapp-bot";
import { istDateKey, istTodayKey } from "../shared/ist-date";

const last10 = (v: unknown) => String(v ?? "").replace(/\D/g, "").slice(-10);

// Per-sender rate limit (in-memory; socket owner instance only).
const hits = new Map<string, number[]>();
function rateLimited(key: string): boolean {
  const now = Date.now();
  const arr = (hits.get(key) ?? []).filter((t) => now - t < 3600_000);
  arr.push(now);
  hits.set(key, arr);
  return arr.length > 20;
}

/** Voice note -> text via the voice-agent service (Sarvam STT, key stays
 *  there), falling back to a direct Sarvam key if this env has one. */
export async function transcribeVoiceNote(audio: Buffer, mimetype: string): Promise<string | null> {
  const base = process.env.VOICE_AGENT_URL?.replace(/\/$/, "");
  const secret = process.env.VOICE_AGENT_SHARED_SECRET;
  if (base && secret) {
    try {
      // Pre-warm: Render free tier sleeps; wake before the real call.
      await fetch(`${base}/health`, { signal: AbortSignal.timeout(20_000) }).catch(() => undefined);
      const res = await fetch(`${base}/transcribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-voice-agent-secret": secret },
        body: JSON.stringify({ audio: audio.toString("base64"), mimetype }),
        signal: AbortSignal.timeout(60_000),
      });
      const body: any = await res.json().catch(() => null);
      if (res.ok && body?.transcript) return String(body.transcript);
      console.error(`[whatsapp-bot] transcribe failed HTTP ${res.status}: ${body?.error ?? "no transcript"}`);
    } catch (e: any) { console.error(`[whatsapp-bot] transcribe error: ${e?.message ?? e}`); }
  }
  const key = process.env.SARVAM_API_KEY;
  if (key) {
    try {
      const form = new FormData();
      form.append("file", new Blob([new Uint8Array(audio)], { type: mimetype || "audio/ogg" }), "voice.ogg");
      form.append("model", process.env.SARVAM_STT_MODEL || "saarika:v2.5");
      form.append("language_code", "ta-IN");
      const res = await fetch("https://api.sarvam.ai/speech-to-text", {
        method: "POST", headers: { "api-subscription-key": key }, body: form,
        signal: AbortSignal.timeout(60_000),
      });
      const body: any = await res.json().catch(() => null);
      if (res.ok && body?.transcript) return String(body.transcript);
    } catch { /* ignore */ }
  }
  return null;
}

export interface IncomingBotMessage {
  shopId: number;
  senderDigits: string;
  text?: string | null;
  audio?: Buffer | null;
  audioMimetype?: string | null;
}

export async function handleBotMessage(msg: IncomingBotMessage): Promise<void> {
  const { shopId } = msg;
  const sender = last10(msg.senderDigits);
  if (sender.length !== 10 || rateLimited(`${shopId}:${sender}`)) return;

  const [settings] = await db.select().from(whatsappSettings)
    .where(eq(whatsappSettings.shopId, shopId)).limit(1);
  if (!settings?.isEnabled || !(settings as any).botEnabled) {
    console.log(`[whatsapp-bot] shop ${shopId} ignored …${sender.slice(-4)}: bot ${settings?.isEnabled ? "toggle OFF" : "WhatsApp disabled"}`);
    return;
  }

  const [shop] = await db.select().from(shops).where(eq(shops.id, shopId)).limit(1);
  if (!shop) return;
  const { resolveShopBranding } = await import("./shop-logo");
  const branding = await resolveShopBranding(shopId).catch(() => null);
  const shopName = branding?.businessName || shop.name;

  const { whatsAppManager } = await import("./whatsapp-manager");
  const reply = (text: string) =>
    whatsAppManager.enqueueMessage(shopId, "customer_bot" as any, sender, text, {
      dedupeKey: `bot:${shopId}:${sender}:${Date.now()}`,
    }).catch(() => undefined);

  // Identify: exactly one customer with this mobile in THIS shop.
  const shopCustomers = await db.select().from(customers)
    .where(eq(customers.shopId, shopId));
  const matches = shopCustomers.filter((c) => last10(c.mobile) === sender);
  console.log(`[whatsapp-bot] shop ${shopId} sender …${sender.slice(-4)} customer matches=${matches.length}`);
  if (matches.length !== 1) {
    await reply(`*${shopName}*\nவணக்கம்! இந்த எண் எங்கள் வாடிக்கையாளர் பட்டியலில் இல்லை. கடையைத் தொடர்பு கொள்ளுங்கள்.\nHello! This number is not in our customer list. Please contact the shop.`);
    return;
  }
  const customer = matches[0];
  const customerName = customer.englishName || customer.name;

  let text = (msg.text ?? "").trim();
  if (!text && msg.audio?.length) {
    text = (await transcribeVoiceNote(msg.audio, msg.audioMimetype || "audio/ogg")) ?? "";
    if (!text) {
      await reply(`*${shopName}*\nமன்னிக்கவும், voice note புரியவில்லை. மீண்டும் அனுப்புங்கள் அல்லது text-ஆக கேளுங்கள்.\nSorry, I could not understand the voice note. Please try again or type your question.`);
      return;
    }
  }
  if (!text) return;

  const q = parseBotQuery(text);
  console.log(`[whatsapp-bot] shop ${shopId} intent=${q.intent} lang=${q.lang}`);
  const lang: BotLang = q.lang;
  const { customerBalancePaise, createPaymentLink } = await import("./payment-links");
  const balance = (await customerBalancePaise(shopId, customer.id)) / 100;

  if (q.intent === "balance") {
    await reply(botBalanceText({ shopName, customerName, balance, lang }));
    return;
  }
  if (q.intent === "pay") {
    if (balance <= 0) { await reply(botBalanceText({ shopName, customerName, balance, lang })); return; }
    try {
      const link: any = await createPaymentLink({ shopId, customerId: customer.id });
      await reply(lang === "ta"
        ? `*${shopName}*\nநிலுவை: *${money(balance)}*\nஆன்லைனில் கட்ட (எந்த தொகையும்): ${link.payUrl}`
        : `*${shopName}*\nOutstanding: *${money(balance)}*\nPay online (any part amount): ${link.payUrl}`);
    } catch {
      await reply(lang === "ta"
        ? `*${shopName}*\nநிலுவை: *${money(balance)}*. Payment link இப்போது கிடைக்கவில்லை, கடையைத் தொடர்பு கொள்ளுங்கள்.`
        : `*${shopName}*\nOutstanding: *${money(balance)}*. Payment link is not available right now, please contact the shop.`);
    }
    return;
  }
  if (q.intent === "purchases" || q.intent === "bill") {
    const dateKey = q.date ?? istTodayKey();
    const dayStart = new Date(`${dateKey}T00:00:00+05:30`);
    const dayEnd = new Date(dayStart.getTime() + 86400_000);
    const rows = await db.select({
      billNo: sales.billNo, saleDate: sales.saleDate, quantity: sales.quantity,
      unit: sales.unit, price: sales.price, total: sales.total,
      tamilName: products.tamilName, englishName: products.englishName,
    }).from(sales)
      .innerJoin(products, eq(sales.productId, products.id))
      .where(and(
        eq(sales.shopId, shopId), eq(sales.customerId, customer.id),
        q.billNo ? eq(sales.billNo, q.billNo)
          : and(gte(sales.saleDate, dayStart), lt(sales.saleDate, dayEnd)),
      ))
      .orderBy(desc(sales.saleDate));
    const [dd, mm, yy] = [dateKey.slice(8), dateKey.slice(5, 7), dateKey.slice(0, 4)];
    const dateLabel = `${dd}/${mm}/${yy}`;

    if (q.intent === "purchases") {
      await reply(botPurchasesText({
        shopName, customerName, dateLabel, lang,
        lines: rows.map((r) => ({
          billNo: r.billNo,
          name: lang === "ta" ? r.tamilName : r.englishName,
          quantity: Number(r.quantity), unit: r.unit || "kg",
          price: Number(r.price), total: Number(r.total),
        })),
      }));
      return;
    }
    // Bill PDF: requested bill, else latest bill on that date.
    if (!rows.length) {
      await reply(lang === "ta"
        ? `*${shopName}*\n${dateLabel} அன்று பில் எதுவும் இல்லை.`
        : `*${shopName}*\nNo bill found for ${dateLabel}.`);
      return;
    }
    const billNo = q.billNo ?? rows[0].billNo;
    const billRows = rows.filter((r) => r.billNo === billNo);
    const billTotal = billRows.reduce((s, r) => s + Number(r.total), 0);
    await whatsAppManager.sendBillNotification(shopId, sender, {
      billNo,
      date: billRows[0].saleDate,
      customer: { id: customer.id, name: customer.name, englishName: customer.englishName, mobile: customer.mobile, address: customer.address },
      billItems: billRows.map((r) => ({
        quantity: Number(r.quantity), price: Number(r.price), total: Number(r.total),
        unit: r.unit || "kg",
        product: { tamilName: r.tamilName, englishName: r.englishName, unit: r.unit || "kg" },
      })),
      total: billTotal,
      previousBalance: balance - billTotal,
      totalCollected: 0,
    }, { language: lang === "ta" ? "tamil" : "english" }).catch(() => undefined);
    return;
  }
  await reply(botHelpText(shopName, lang));
}
