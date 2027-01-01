// Customer WhatsApp bot: incoming messages on the shop's own WhatsApp
// Web number. Opt-in per shop (whatsapp_settings.bot_enabled, default
// OFF). Safety rules:
//  * sender mobile must match exactly ONE customer in that shop —
//    otherwise no account data is ever revealed;
//  * only that customer's own balance / purchases / bill / pay link;
//  * rate-limited per sender; groups/status/broadcast ignored upstream;
//  * replies go through the normal paced queue (no bulk, ever).
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { createHash, timingSafeEqual } from "crypto";
import { db } from "./db";
import { collections, customerOpeningBalances, customers, parties, places, products, purchaseVouchers, sales, shops, users, whatsappBotIncoming, whatsappBotPending, whatsappSettings } from "../shared/schema";
import { voiceAgentHttpsBase } from "./sarvam-tts";
import {
  parseBotQuery, botHelpText, botBalanceText, botPurchasesText, money,
  matchCustomersByName, normalizeAdminMobiles, botAdminHelpText,
  parseAdminAllBalances, botAdminAllBalancesTexts,
  matchPlacesByName, asksPlaceTraders, botAdminPlaceTexts, matchCustomersByAddress, botHourlyLimit, botDisplayName,
  type BotLang,
} from "../shared/whatsapp-bot";
import { istDateKey, istTodayKey } from "../shared/ist-date";
import { parseBotEntry, parseConfirmReply, ENTRY_EXAMPLES } from "../shared/whatsapp-bot-entries";
import { cleanQty } from "../shared/number-format";

const last10 = (v: unknown) => String(v ?? "").replace(/\D/g, "").slice(-10);

// Per-sender rate limit (in-memory; socket owner instance only).
const hits = new Map<string, number[]>();
function rateLimited(key: string, limit: number): boolean {
  const now = Date.now();
  const arr = (hits.get(key) ?? []).filter((t) => now - t < 3600_000);
  arr.push(now);
  hits.set(key, arr);
  return arr.length > limit;
}

/** Voice note -> text via the voice-agent service (Sarvam STT, key stays
 *  there), falling back to a direct Sarvam key if this env has one. */
export async function transcribeVoiceNote(audio: Buffer, mimetype: string): Promise<string | null> {
  // VOICE_AGENT_URL is not set in production; derive the https base from
  // VOICE_AGENT_WS_URL (same as OCR/TTS) or voice notes never transcribe.
  const base = process.env.VOICE_AGENT_URL?.replace(/\/$/, "") || voiceAgentHttpsBase();
  const secret = process.env.VOICE_AGENT_SHARED_SECRET;
  if (base && secret) {
    try {
      // Pre-warm: Render free tier sleeps; wake before the real call.
      await fetch(`${base}/health`, { signal: AbortSignal.timeout(12_000) }).catch(() => undefined);
      const res = await fetch(`${base}/transcribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-voice-agent-secret": secret },
        body: JSON.stringify({ audio: audio.toString("base64"), mimetype }),
        signal: AbortSignal.timeout(35_000),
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
      form.append("model", process.env.SARVAM_STT_MODEL || "saaras:v4");
    form.append("mode", "transcribe");
      form.append("language_code", "ta-IN");
      const res = await fetch("https://api.sarvam.ai/speech-to-text", {
        method: "POST", headers: { "api-subscription-key": key }, body: form,
        signal: AbortSignal.timeout(35_000),
      });
      const body: any = await res.json().catch(() => null);
      if (res.ok && body?.transcript) return String(body.transcript);
    } catch { /* ignore */ }
  }
  return null;
}

export interface IncomingBotMessage {
  shopId: number;
  /** WhatsApp message id — DB dedupe key across socket re-opens. */
  messageId?: string | null;
  senderDigits: string;
  text?: string | null;
  audio?: Buffer | null;
  audioMimetype?: string | null;
}

export async function handleBotMessage(msg: IncomingBotMessage): Promise<void> {
  const { shopId } = msg;
  const sender = last10(msg.senderDigits);
  if (sender.length !== 10) return;
  // Cross-instance dedupe + rate limit. The always-on hold loop re-opens
  // the socket every ~minute and WhatsApp re-delivers recent messages as
  // "append"; without this claim the customer would get duplicate replies.
  const senderHash = createHash("sha256").update(`${shopId}:${sender}`).digest("hex");
  if (msg.messageId) {
    const claimed = await db.insert(whatsappBotIncoming)
      .values({ shopId, messageId: msg.messageId, senderHash })
      .onConflictDoNothing()
      .returning({ id: whatsappBotIncoming.id })
      .catch(() => [{ id: 0 }]);
    if (!claimed.length) {
      console.log(`[whatsapp-bot] shop ${shopId} duplicate incoming ignored`);
      return;
    }
  }

  const [settings] = await db.select().from(whatsappSettings)
    .where(eq(whatsappSettings.shopId, shopId)).limit(1);
  if (!settings?.isEnabled || !(settings as any).botEnabled) {
    console.log(`[whatsapp-bot] shop ${shopId} ignored …${sender.slice(-4)}: bot ${settings?.isEnabled ? "toggle OFF" : "WhatsApp disabled"}`);
    return;
  }

  const [shop] = await db.select().from(shops).where(eq(shops.id, shopId)).limit(1);
  if (!shop) return;

  // Admin mode: configured admin mobiles + this shop tenant's admin
  // logins (mobile or 10-digit username) + platform admin. Determined
  // BEFORE the rate limit: admins get a far higher hourly cap, so the
  // owner's own testing can never silently swallow his messages.
  const configuredAdmins = normalizeAdminMobiles((settings as any).botAdminMobiles ?? []);
  let isAdmin = configuredAdmins.includes(sender);
  if (!isAdmin) {
    const adminUsers = await db.select().from(users).where(and(
      eq(users.isActive, true),
    )).catch(() => [] as any[]);
    isAdmin = adminUsers.some((u: any) =>
      (u.isPlatformAdmin || (u.tenantId === shop.tenantId &&
        ["admin", "super_admin", "superadmin"].includes(u.role) &&
        (u.shopId === shopId || u.role !== "admin" || !(u.accessibleShopIds?.length) ||
          u.accessibleShopIds.includes(shopId)))) &&
      (last10(u.mobile) === sender || last10(u.username) === sender));
  }
  console.log(`[whatsapp-bot] shop ${shopId} sender …${sender.slice(-4)} admin=${isAdmin}`);

  const hourlyLimit = botHourlyLimit(isAdmin);
  if (msg.messageId) {
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` })
      .from(whatsappBotIncoming)
      .where(and(
        eq(whatsappBotIncoming.shopId, shopId),
        eq(whatsappBotIncoming.senderHash, senderHash),
        gte(whatsappBotIncoming.createdAt, new Date(Date.now() - 3600_000)),
      )).catch(() => [{ n: 0 }]);
    if (Number(n) > hourlyLimit) {
      console.log(`[whatsapp-bot] shop ${shopId} rate-limited …${sender.slice(-4)} admin=${isAdmin} count=${n} limit=${hourlyLimit}`);
      return;
    }
  } else if (rateLimited(`${shopId}:${sender}`, hourlyLimit)) {
    console.log(`[whatsapp-bot] shop ${shopId} rate-limited …${sender.slice(-4)} admin=${isAdmin} limit=${hourlyLimit}`);
    return;
  }

  const { resolveShopBranding } = await import("./shop-logo");
  const branding = await resolveShopBranding(shopId).catch(() => null);
  const shopName = branding?.businessName || shop.name;

  const { whatsAppManager } = await import("./whatsapp-manager");
  const reply = (text: string, suffix = "") =>
    whatsAppManager.enqueueMessage(shopId, "customer_bot" as any, sender, text, {
      dedupeKey: msg.messageId ? `bot:incoming:${shopId}:${msg.messageId}${suffix}` : `bot:${shopId}:${sender}:${Date.now()}${suffix}`,
    }).catch(() => undefined);

  const shopCustomers = await db.select().from(customers)
    .where(eq(customers.shopId, shopId));

  let text = (msg.text ?? "").trim();
  if (!text && msg.audio?.length) {
    text = (await transcribeVoiceNote(msg.audio, msg.audioMimetype || "audio/ogg")) ?? "";
    if (!text) {
      await reply(`*${shopName}*\nமன்னிக்கவும், voice note புரியவில்லை. மீண்டும் அனுப்புங்கள் அல்லது text-ஆக கேளுங்கள்.\nSorry, I could not understand the voice note. Please try again or type your question.`);
      return;
    }
  }
  if (!text) return;

  // Admins name ANY customer and get that customer's full details.
  // Everyone else below can only ever see their own account.
  if (isAdmin) {
    await handleAdminQuery({ shopId, shopName, sender, senderHash, text, shopCustomers, reply, whatsAppManager });
    return;
  }

  // Identify: exactly one customer with this mobile in THIS shop.
  const matches = shopCustomers.filter((c) => last10(c.mobile) === sender);
  console.log(`[whatsapp-bot] shop ${shopId} sender …${sender.slice(-4)} customer matches=${matches.length}`);
  if (matches.length !== 1) {
    await reply(`*${shopName}*\nவணக்கம்! இந்த எண் எங்கள் வாடிக்கையாளர் பட்டியலில் இல்லை. கடையைத் தொடர்பு கொள்ளுங்கள்.\nHello! This number is not in our customer list. Please contact the shop.`);
    return;
  }
  const customer = matches[0];
  const customerName = botDisplayName(customer.name, customer.englishName);

  const q = parseBotQuery(text);
  console.log(`[whatsapp-bot] shop ${shopId} intent=${q.intent} lang=${q.lang} text="${text.slice(0, 120)}"`);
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
          name: botDisplayName(r.tamilName, r.englishName),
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
  // Unknown question from an identified customer: answer with their
  // balance first (the most common ask), then the help menu — never
  // reply with the menu alone.
  await reply(`${botBalanceText({ shopName, customerName, balance, lang })}\n\n${botHelpText(shopName, lang)}`);
}


/** Admin query: name a customer -> balance, purchases, recent bills,
 *  collections (and bill PDF / payment link when asked). Admin sender
 *  is verified by the caller; this never runs for customers. */
async function handleAdminQuery(args: {
  shopId: number; shopName: string; sender: string; senderHash: string; text: string;
  shopCustomers: any[]; reply: (t: string, suffix?: string) => Promise<unknown>; whatsAppManager: any;
}): Promise<void> {
  const { shopId, shopName, sender, senderHash, text, shopCustomers, reply, whatsAppManager } = args;
  const q = parseBotQuery(text);
  const lang: BotLang = q.lang;
  console.log(`[whatsapp-bot] shop ${shopId} ADMIN intent=${q.intent} lang=${lang} text="${text.slice(0, 120)}"`);
  // Entries (collection / sale / voucher) + confirm-before-save. Runs
  // before query handling so "GM 5000 kuduthaanga" posts a collection
  // instead of answering a balance; questions never reach here as
  // entries (parser rejects question forms).
  if (await handleAdminEntry({ shopId, shopName, sender, senderHash, text, shopCustomers, reply, whatsAppManager })) return;
  // All customers balance list / top outstanding / total (admin only).
  // Balance map for list replies (opening + sales - collections).
  const balanceMap = async (): Promise<Map<number, number>> => {
    const [openings, saleSums, collSums] = await Promise.all([
      db.select({ customerId: customerOpeningBalances.customerId,
        v: sql<string>`coalesce(sum(${customerOpeningBalances.openingBalance}),0)` })
        .from(customerOpeningBalances)
        .where(eq(customerOpeningBalances.shopId, shopId))
        .groupBy(customerOpeningBalances.customerId),
      db.select({ customerId: sales.customerId, v: sql<string>`coalesce(sum(${sales.total}),0)` })
        .from(sales).where(eq(sales.shopId, shopId)).groupBy(sales.customerId),
      db.select({ customerId: collections.customerId, v: sql<string>`coalesce(sum(${collections.amount}),0)` })
        .from(collections).where(eq(collections.shopId, shopId)).groupBy(collections.customerId),
    ]);
    const bal = new Map<number, number>();
    for (const r of openings) bal.set(r.customerId, (bal.get(r.customerId) ?? 0) + Number(r.v));
    for (const r of saleSums) if (r.customerId) bal.set(r.customerId, (bal.get(r.customerId) ?? 0) + Number(r.v));
    for (const r of collSums) if (r.customerId) bal.set(r.customerId, (bal.get(r.customerId) ?? 0) - Number(r.v));
    return bal;
  };
  const allBalances = parseAdminAllBalances(text);
  if (allBalances) {
    const bal = await balanceMap();
    const rows = shopCustomers.map((c) => ({
      name: botDisplayName(c.name, c.englishName),
      balance: Math.round((bal.get(c.id) ?? 0) * 100) / 100,
    }));
    const texts = botAdminAllBalancesTexts({ shopName, rows, lang, limit: allBalances.limit });
    for (let i = 0; i < texts.length; i++) await reply(texts[i], `:all:${i}`);
    return;
  }
  // Place traders: "Vakkampatti vyabarigal details" (voice, often STT-
  // garbled) -> every customer in that place with balances. A single
  // named customer still wins unless plural trader/list wording is used.
  const shopPlaces = await db.select().from(places)
    .where(eq(places.shopId, shopId)).catch(() => [] as any[]);
  const placeFound = matchPlacesByName(
    shopPlaces.map((pl: any) => ({ ...pl, name: pl.tamilName })), text);
  const nameFound = matchCustomersByName(shopCustomers, text);
  if (placeFound.length && (asksPlaceTraders(text) || !nameFound.length)) {
    const place: any = placeFound[0];
    const placeLabel = botDisplayName(place.tamilName, place.englishName);
    const inPlace = shopCustomers.filter((c) =>
      c.placeId === place.id ||
      (place.englishName && String(c.address ?? "").toLowerCase().includes(String(place.englishName).toLowerCase())) ||
      (place.tamilName && String(c.address ?? "").includes(place.tamilName)));
    console.log(`[whatsapp-bot] shop ${shopId} ADMIN place=${placeLabel} traders=${inPlace.length}`);
    const bal = await balanceMap();
    const texts = botAdminPlaceTexts({
      shopName, placeName: placeLabel, lang,
      rows: inPlace.map((c) => ({
        name: botDisplayName(c.name, c.englishName), mobile: c.mobile,
        balance: Math.round((bal.get(c.id) ?? 0) * 100) / 100,
      })),
    });
    for (let i = 0; i < texts.length; i++) await reply(texts[i], `:place:${i}`);
    return;
  }
  // Place only in customer addresses (no place master row).
  if (!placeFound.length && asksPlaceTraders(text)) {
    const inPlace = matchCustomersByAddress(shopCustomers, text);
    if (inPlace.length) {
      const bal = await balanceMap();
      const texts = botAdminPlaceTexts({
        shopName, placeName: botDisplayName(String(inPlace[0].address ?? "").split(",")[0].trim()) || "Place", lang,
        rows: inPlace.map((c) => ({
          name: botDisplayName(c.name, c.englishName), mobile: c.mobile,
          balance: Math.round((bal.get(c.id) ?? 0) * 100) / 100,
        })),
      });
      for (let i = 0; i < texts.length; i++) await reply(texts[i], `:place:${i}`);
      return;
    }
  }
  const found = nameFound;
  if (!found.length) {
    await reply(q.intent === "help" || q.intent === "unknown"
      ? botAdminHelpText(shopName, lang)
      : `${lang === "ta" ? "அந்தப் பெயரில் customer இல்லை." : "No customer found with that name."}\n\n${botAdminHelpText(shopName, lang)}`);
    return;
  }
  const lower = text.toLowerCase();
  const exact = found.find((c) =>
    (c.englishName && lower.includes(String(c.englishName).toLowerCase())) ||
    (c.name && text.includes(c.name)));
  if (!exact && found.length > 1) {
    const list = found.slice(0, 5).map((c, i) =>
      `${i + 1}. ${botDisplayName(c.name, c.englishName)}${c.mobile ? ` (…${last10(c.mobile).slice(-4)})` : ""}`).join("\n");
    await reply(lang === "ta"
      ? `*${shopName}* (Admin)\nஇந்தப் பெயரில் பலர் இருக்கிறார்கள். முழுப் பெயர் அல்லது mobile number சொல்லுங்கள்:\n${list}`
      : `*${shopName}* (Admin)\nMultiple customers match. Send the full name or mobile number:\n${list}`);
    return;
  }
  const customer = exact ?? found[0];
  const customerName = botDisplayName(customer.name, customer.englishName);
  const { customerBalancePaise, createPaymentLink } = await import("./payment-links");
  const balance = (await customerBalancePaise(shopId, customer.id)) / 100;

  if (q.intent === "pay") {
    if (balance <= 0) { await reply(botBalanceText({ shopName, customerName, balance, lang })); return; }
    try {
      const link: any = await createPaymentLink({ shopId, customerId: customer.id });
      await reply(`*${shopName}* (Admin)\n${customerName} நிலுவை / outstanding: *${money(balance)}*\nPayment link: ${link.payUrl}`);
    } catch {
      await reply(`*${shopName}* (Admin)\n${customerName} நிலுவை / outstanding: *${money(balance)}*`);
    }
    return;
  }

  const [opening] = await db.select().from(customerOpeningBalances)
    .where(and(eq(customerOpeningBalances.shopId, shopId),
      eq(customerOpeningBalances.customerId, customer.id))).limit(1).catch(() => [] as any[]);
  const saleRows = await db.select({
    billNo: sales.billNo, saleDate: sales.saleDate, quantity: sales.quantity,
    unit: sales.unit, price: sales.price, total: sales.total,
    tamilName: products.tamilName, englishName: products.englishName,
  }).from(sales)
    .innerJoin(products, eq(sales.productId, products.id))
    .where(and(eq(sales.shopId, shopId), eq(sales.customerId, customer.id)))
    .orderBy(desc(sales.saleDate)).limit(500);
  const collRows = await db.select().from(collections)
    .where(and(eq(collections.shopId, shopId), eq(collections.customerId, customer.id)))
    .orderBy(desc(collections.collectionDate)).limit(500);
  const totalPurchases = saleRows.reduce((s, r) => s + Number(r.total), 0);
  const totalCollections = collRows.reduce((s, r) => s + Number(r.amount), 0);
  const fmtDate = (d: any) => {
    const k = istDateKey(new Date(d));
    return `${k.slice(8)}/${k.slice(5, 7)}/${k.slice(0, 4)}`;
  };

  if (q.intent === "bill") {
    const rows = q.billNo ? saleRows.filter((r) => r.billNo === q.billNo)
      : q.date ? saleRows.filter((r) => istDateKey(new Date(r.saleDate)) === q.date)
      : saleRows;
    if (!rows.length) {
      await reply(lang === "ta" ? `*${shopName}* (Admin)\n${customerName}: பில் எதுவும் இல்லை.`
        : `*${shopName}* (Admin)\n${customerName}: no bill found.`);
      return;
    }
    const billNo = q.billNo ?? rows[0].billNo;
    const billRows = rows.filter((r) => r.billNo === billNo);
    const billTotal = billRows.reduce((s, r) => s + Number(r.total), 0);
    await whatsAppManager.sendBillNotification(shopId, sender, {
      billNo, date: billRows[0].saleDate,
      customer: { id: customer.id, name: customer.name, englishName: customer.englishName, mobile: customer.mobile, address: customer.address },
      billItems: billRows.map((r) => ({
        quantity: Number(r.quantity), price: Number(r.price), total: Number(r.total),
        unit: r.unit || "kg",
        product: { tamilName: r.tamilName, englishName: r.englishName, unit: r.unit || "kg" },
      })),
      total: billTotal, previousBalance: balance - billTotal, totalCollected: 0,
    }, { language: lang === "ta" ? "tamil" : "english" }).catch(() => undefined);
    return;
  }

  // Recent bills grouped by bill number.
  const billMap = new Map<string, { date: any; total: number; items: number }>();
  for (const r of saleRows) {
    const b = billMap.get(r.billNo) ?? { date: r.saleDate, total: 0, items: 0 };
    b.total += Number(r.total); b.items += 1;
    billMap.set(r.billNo, b);
  }
  const recentBills = Array.from(billMap.entries()).slice(0, 5)
    .map(([billNo, b]) => `• ${fmtDate(b.date)} ${billNo} (${b.items} items) - ${money(b.total)}`);
  const recentColls = collRows.slice(0, 5)
    .map((c) => `• ${fmtDate(c.collectionDate)} - ${money(Number(c.amount))} (${c.paymentType || "cash"})`);

  const lines: string[] = [
    `*${shopName}* (Admin)`,
    `👤 *${customerName}*`,
  ];
  if (customer.mobile) lines.push(`📱 ${customer.mobile}`);
  if (customer.address) lines.push(`📍 ${customer.address}`);
  lines.push(
    `💰 நிலுவை / Outstanding: *${money(balance)}*`,
    `Opening: ${money(Number(opening?.openingBalance ?? 0))} | வாங்கியது / Purchases: ${money(totalPurchases)} | வசூல் / Collections: ${money(totalCollections)}`,
  );
  if (q.intent === "purchases" || q.date) {
    const dateKey = q.date ?? istTodayKey();
    const dayRows = saleRows.filter((r) => istDateKey(new Date(r.saleDate)) === dateKey);
    lines.push("", botPurchasesText({
      shopName, customerName, lang,
      dateLabel: `${dateKey.slice(8)}/${dateKey.slice(5, 7)}/${dateKey.slice(0, 4)}`,
      lines: dayRows.map((r) => ({
        billNo: r.billNo, name: botDisplayName(r.tamilName, r.englishName),
        quantity: Number(r.quantity), unit: r.unit || "kg",
        price: Number(r.price), total: Number(r.total),
      })),
    }).split("\n").slice(1).join("\n"));
  }
  lines.push("", lang === "ta" ? "🧾 சமீபத்திய பில்கள்:" : "🧾 Recent bills:",
    ...(recentBills.length ? recentBills : ["• -"]));
  lines.push("", lang === "ta" ? "💵 சமீபத்திய வசூல்:" : "💵 Recent collections:",
    ...(recentColls.length ? recentColls : ["• -"]));
  await reply(lines.join("\n"));
}

/** Admin ENTRY flow: dictate collection / sale / purchase-voucher by
 *  voice or text -> resolved summary -> admin confirms ("yes/சரி/ok")
 *  -> saved via the same storage paths as the app (bill numbers, plan
 *  limits, idempotency). Cancel / 15-min expiry posts nothing. */
async function handleAdminEntry(args: {
  shopId: number; shopName: string; sender: string; senderHash: string; text: string;
  shopCustomers: any[]; reply: (t: string, suffix?: string) => Promise<unknown>; whatsAppManager: any;
}): Promise<boolean> {
  const { shopId, shopName, sender, senderHash, text, shopCustomers, reply, whatsAppManager } = args;
  const ta = /[\u0B80-\u0BFF]/.test(text) || !/^[a-z0-9\s.,@/-]+$/i.test(text);
  const confirm = parseConfirmReply(text);

  const [pending] = await db.select().from(whatsappBotPending)
    .where(and(eq(whatsappBotPending.shopId, shopId),
      eq(whatsappBotPending.senderHash, senderHash))).limit(1).catch(() => [] as any[]);
  const pendingLive = pending && new Date(pending.expiresAt).getTime() > Date.now();

  if (confirm && pendingLive) {
    // Claim atomically: delete first so a repeated "yes" can't double-post.
    const claimed = await db.delete(whatsappBotPending)
      .where(eq(whatsappBotPending.id, pending.id)).returning({ id: whatsappBotPending.id });
    if (!claimed.length) return true;
    if (confirm === "cancel") {
      await reply(`*${shopName}* (Admin)\n${ta ? "சரி, entry ரத்து செய்யப்பட்டது. எதுவும் save ஆகவில்லை." : "Cancelled. Nothing was saved."}`);
      return true;
    }
    const payload: any = pending.payload;
    try {
      const { storage } = await import("./storage");
      const date = new Date(`${payload.date}T12:00:00+05:30`);
      const key = `wa-bot-pending:${pending.id}`;
      if (payload.kind === "collection") {
        await storage.createCollection({
          shopId, customerId: payload.customerId, placeId: payload.placeId ?? null,
          amount: String(payload.amount), paymentType: payload.paymentType || "cash",
          collectionDate: date, notes: "WhatsApp bot entry", idempotencyKey: key,
        } as any);
        const { customerBalancePaise } = await import("./payment-links");
        const bal = (await customerBalancePaise(shopId, payload.customerId)) / 100;
        await reply(`*${shopName}* (Admin)\n✅ ${ta ? "வசூல் பதிவு ஆனது" : "Collection saved"}: ${payload.customerName} - *${money(payload.amount)}* (${payload.paymentType})\n${ta ? "இப்போதைய நிலுவை" : "Balance now"}: *${money(bal)}*`);
      } else if (payload.kind === "sale") {
        let billNo: string | undefined;
        for (let i = 0; i < payload.items.length; i++) {
          const it = payload.items[i];
          const sale: any = await storage.createSale({
            shopId, billNo: billNo ?? "", customerId: payload.customerId,
            partyId: it.partyId, productId: it.productId, voucherId: it.voucherId ?? null,
            quantity: String(it.quantity), price: String(it.price), total: "0",
            unit: it.unit || "kg", saleDate: date, idempotencyKey: `${key}:${i}`,
          } as any);
          billNo = sale.billNo;
        }
        const total = payload.items.reduce((sum: number, it: any) => sum + it.quantity * it.price, 0);
        const { customerBalancePaise } = await import("./payment-links");
        const bal = (await customerBalancePaise(shopId, payload.customerId)) / 100;
        await reply(`*${shopName}* (Admin)\n✅ ${ta ? "விற்பனை பில் பதிவு ஆனது" : "Sale bill saved"}: *${billNo}* - ${payload.customerName} - *${money(total)}*\n${ta ? "இப்போதைய நிலுவை" : "Balance now"}: *${money(bal)}*`);
        // Bill PDF to the admin (customer copy only on explicit send).
        await whatsAppManager.sendBillNotification(shopId, sender, {
          billNo, date,
          customer: { id: payload.customerId, name: payload.customerRawName, englishName: payload.customerEnglishName, mobile: payload.customerMobile, address: payload.customerAddress },
          billItems: payload.items.map((it: any) => ({
            quantity: it.quantity, price: it.price, total: it.quantity * it.price, unit: it.unit || "kg",
            product: { tamilName: it.productTamil, englishName: it.productEnglish, unit: it.unit || "kg" },
          })),
          total, previousBalance: bal - total, totalCollected: 0,
        }, { language: ta ? "tamil" : "english" }).catch(() => undefined);
      } else {
        for (const it of payload.items) {
          await storage.createPurchaseVoucher({
            shopId, partyId: payload.partyId, productId: it.productId,
            estimatedQuantity: String(it.quantity), estimatedPrice: String(it.price),
            estimatedTotal: "0", voucherDate: date, isActive: true,
          } as any);
        }
        const total = payload.items.reduce((sum: number, it: any) => sum + it.quantity * it.price, 0);
        await reply(`*${shopName}* (Admin)\n✅ ${ta ? "Purchase voucher பதிவு ஆனது" : "Purchase voucher saved"}: ${payload.partyName} - *${money(total)}* (${payload.items.length} ${ta ? "பொருள்" : "items"})`);
      }
    } catch (e: any) {
      console.error(`[whatsapp-bot] entry save failed shop ${shopId}: ${e?.message ?? e}`);
      await reply(`*${shopName}* (Admin)\n⚠️ ${ta ? "Save ஆகவில்லை" : "Could not save"}: ${String(e?.message ?? e).slice(0, 160)}\n${ta ? "மீண்டும் entry அனுப்புங்கள்." : "Please send the entry again."}`);
    }
    return true;
  }
  if (confirm && !pendingLive) return false; // stray ok/yes -> normal query/help

  const entry = parseBotEntry(text);
  if (!entry) return false;
  console.log(`[whatsapp-bot] shop ${shopId} ADMIN entry=${entry.kind} items=${entry.items.length} amount=${entry.amount ?? "-"}`);

  const ambiguous = async (label: string, rows: any[], nameOf: (r: any) => string) => {
    const list = rows.slice(0, 5).map((r, i) => `${i + 1}. ${nameOf(r)}`).join("\n");
    await reply(`*${shopName}* (Admin)\n${ta ? `${label} பலர்/பல இருக்கிறது. முழுப் பெயருடன் மீண்டும் அனுப்புங்கள்:` : `Multiple ${label} match. Resend with the full name:`}\n${list}`);
    return true;
  };
  const notFound = async (what: string) => {
    await reply(`*${shopName}* (Admin)\n${ta ? `${what} கிடைக்கவில்லை. இப்படி அனுப்புங்கள்:` : `${what} not found. Send like:`}\n${ENTRY_EXAMPLES.map((e) => `• ${e}`).join("\n")}`);
    return true;
  };

  const shopProducts = await db.select().from(products)
    .where(and(eq(products.shopId, shopId), eq(products.isActive, true)));
  const shopParties = await db.select().from(parties).where(eq(parties.shopId, shopId));
  const matchProduct = (segment: string) => matchCustomersByName(
    shopProducts.map((p) => ({ ...p, name: p.tamilName, mobile: null })), segment) as any[];
  const matchParty = (txt: string) => matchCustomersByName(
    shopParties.map((p) => ({ ...p, englishName: null, mobile: p.mobile })), txt) as any[];

  let payload: any = null;
  let summary = "";
  const dateLabel = `${entry.date.slice(8)}/${entry.date.slice(5, 7)}/${entry.date.slice(0, 4)}`;

  if (entry.kind === "collection") {
    const found = matchCustomersByName(shopCustomers, text);
    if (!found.length) return notFound(ta ? "Customer" : "Customer");
    if (found.length > 1) return ambiguous("customer", found, (c) => botDisplayName(c.name, c.englishName));
    const c = found[0];
    const customerName = botDisplayName(c.name, c.englishName);
    payload = { kind: "collection", date: entry.date, customerId: c.id, customerName,
      placeId: c.placeId ?? null, amount: entry.amount, paymentType: entry.paymentType };
    summary = `${ta ? "💵 வசூல் entry" : "💵 Collection entry"}\n👤 ${customerName}\n💰 *${money(entry.amount!)}* (${entry.paymentType}) • ${dateLabel}`;
  } else {
    // Resolve every item's product first; any miss/ambiguity stops here.
    const resolved: any[] = [];
    for (const it of entry.items) {
      const found = matchProduct(it.segment);
      if (!found.length) return notFound(ta ? `பொருள் (${it.segment.slice(0, 40)})` : `Product (${it.segment.slice(0, 40)})`);
      if (found.length > 1) return ambiguous(ta ? "பொருள்" : "products", found,
        (p) => botDisplayName(p.tamilName, p.englishName));
      const p = found[0];
      resolved.push({ ...it, productId: p.id, productTamil: p.tamilName,
        productEnglish: p.englishName, unit: p.unit || "kg",
        productName: botDisplayName(p.tamilName, p.englishName) });
    }
    const itemLines = resolved.map((it, i) =>
      `${i + 1}. ${it.productName} - ${cleanQty(it.quantity)} ${it.unit} @ ${money(it.price)} = *${money(it.quantity * it.price)}*`);
    const total = resolved.reduce((sum, it) => sum + it.quantity * it.price, 0);

    if (entry.kind === "voucher") {
      const found = matchParty(text);
      if (!found.length) return notFound(ta ? "Supplier" : "Supplier");
      if (found.length > 1) return ambiguous("supplier", found, (p) => botDisplayName(p.name));
      const party = found[0];
      payload = { kind: "voucher", date: entry.date, partyId: party.id,
        partyName: botDisplayName(party.name), items: resolved };
      summary = `${ta ? "🧾 Purchase voucher entry" : "🧾 Purchase voucher entry"}\n🏭 ${payload.partyName} • ${dateLabel}\n${itemLines.join("\n")}\n${ta ? "மொத்தம்" : "Total"}: *${money(total)}*`;
    } else {
      const found = matchCustomersByName(shopCustomers, text);
      if (!found.length) return notFound("Customer");
      if (found.length > 1) return ambiguous("customer", found, (c) => botDisplayName(c.name, c.englishName));
      const c = found[0];
      const customerName = botDisplayName(c.name, c.englishName);
      // Supplier per item: named party > latest active voucher for that
      // product > own supplier > the shop's only party. Else ask.
      const namedParties = matchParty(text);
      const activeVouchers = await db.select().from(purchaseVouchers)
        .where(and(eq(purchaseVouchers.shopId, shopId), eq(purchaseVouchers.isActive, true)))
        .orderBy(desc(purchaseVouchers.voucherDate)).catch(() => [] as any[]);
      for (const it of resolved) {
        if (namedParties.length === 1) it.partyId = namedParties[0].id;
        else {
          const v = activeVouchers.find((x: any) => x.productId === it.productId);
          if (v) { it.partyId = v.partyId; it.voucherId = v.id; }
          else {
            const own = shopParties.find((p: any) => p.isOwnSupplier);
            it.partyId = own?.id ?? (shopParties.length === 1 ? shopParties[0].id : null);
          }
        }
        const party = shopParties.find((p: any) => p.id === it.partyId);
        it.partyName = party ? botDisplayName(party.name) : null;
      }
      if (resolved.some((it) => !it.partyId)) {
        await reply(`*${shopName}* (Admin)\n${ta
          ? "Supplier பெயரும் சொல்லுங்கள் (எ.கா. \"RVA Kanni Ayilai ... sale podu\"). Supplier இல்லாமல் sale save ஆகாது."
          : "Please include the supplier name too (e.g. \"RVA Kanni Ayilai ... sale\"). A sale cannot save without a supplier."}`);
        return true;
      }
      payload = { kind: "sale", date: entry.date, customerId: c.id, customerName,
        customerRawName: c.name, customerEnglishName: c.englishName,
        customerMobile: c.mobile, customerAddress: c.address, items: resolved };
      const supplierNote = Array.from(new Set(resolved.map((it) => it.partyName))).join(", ");
      summary = `${ta ? "🧾 விற்பனை entry" : "🧾 Sale entry"}\n👤 ${customerName} • ${dateLabel}\n🏭 Supplier: ${supplierNote}\n${itemLines.join("\n")}\n${ta ? "மொத்தம்" : "Total"}: *${money(total)}*`;
    }
  }

  await db.insert(whatsappBotPending).values({
    shopId, senderHash, payload,
    expiresAt: new Date(Date.now() + 15 * 60_000),
  }).onConflictDoUpdate({
    target: [whatsappBotPending.shopId, whatsappBotPending.senderHash],
    set: { payload, expiresAt: new Date(Date.now() + 15 * 60_000), createdAt: new Date() },
  });
  await reply(`*${shopName}* (Admin)\n${summary}\n\n${ta
    ? "சரியா? *\"சரி\" / \"yes\"* அனுப்பினால் save ஆகும். *\"வேண்டாம்\" / \"cancel\"* என்றால் ரத்து. (15 நிமிடம்)"
    : "Correct? Send *\"yes\"* to save, *\"cancel\"* to discard. (15 minutes)"}`);
  return true;
}

/** Timing-safe check for the always-on hold endpoint (VPS loop caller). */
export function botHoldAuthorized(header: string | undefined): boolean {
  const secret = process.env.WHATSAPP_HOLD_SECRET || process.env.CRON_SECRET;
  if (!secret || !header) return false;
  const digest = (v: string) => createHash("sha256").update(v).digest();
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}

/**
 * Always-on incoming socket on serverless: Vercel freezes the instance
 * after each request, so no socket survives to receive customer
 * messages. A tiny loop on the VPS calls this endpoint continuously;
 * each call connects every bot-enabled paired shop, holds the function
 * (and therefore the Baileys sockets) open ~45s receiving live
 * messages, then releases the leases cleanly so the next round
 * reconnects immediately and WhatsApp delivers anything sent in the
 * few-second gap as "append" (deduped in DB above).
 */
export async function holdBotSockets(holdMs = 45_000): Promise<{ shops: number; connected: number }> {
  const rows = await db.select().from(whatsappSettings).where(and(
    eq(whatsappSettings.provider, "whatsapp_web"),
    eq(whatsappSettings.isEnabled, true),
    eq(whatsappSettings.botEnabled, true),
  ));
  if (!rows.length) return { shops: 0, connected: 0 };
  const { whatsAppWebManager, hasStoredSession } = await import("./whatsapp/web-session");
  const shopIds: number[] = [];
  for (const row of rows) {
    if (await hasStoredSession(row.shopId)) shopIds.push(row.shopId);
  }
  if (!shopIds.length) return { shops: 0, connected: 0 };
  // Keep the Render voice agent warm so voice-note transcription is fast.
  const base = voiceAgentHttpsBase();
  if (base) void fetch(`${base}/health`, { signal: AbortSignal.timeout(8_000) }).catch(() => undefined);
  const deadline = Date.now() + holdMs;
  let lastAttempt = 0;
  while (Date.now() < deadline) {
    if (Date.now() - lastAttempt > 4_000) {
      lastAttempt = Date.now();
      for (const shopId of shopIds) {
        if (!whatsAppWebManager.isConnected(shopId)) {
          void whatsAppWebManager.connect(shopId).catch(() => undefined);
        }
      }
    }
    await new Promise((r) => setTimeout(r, 700));
  }
  const connected = shopIds.filter((id) => whatsAppWebManager.isConnected(id)).length;
  // Let in-flight bot replies finish, then release sockets/leases so the
  // next hold round (or a bill send) takes over without a 70s lease wait.
  await whatsAppWebManager.drainBotHandlers(10_000).catch(() => undefined);
  for (const shopId of shopIds) {
    await whatsAppWebManager.releaseForHold(shopId).catch(() => undefined);
  }
  console.log(`[whatsapp-bot] hold round done shops=${shopIds.length} connected=${connected}`);
  return { shops: shopIds.length, connected };
}
