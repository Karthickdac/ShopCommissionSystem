import { test } from "node:test";
import assert from "node:assert/strict";
process.env.SESSION_SECRET = "test-session-secret-0123456789";
process.env.ENCRYPTION_KEY = "test-encryption-key-0123456789";

const { normalizePhone, maskPhone, isValidPhone } = await import("../server/whatsapp/phone");
const {
  processNextJob,
  isActivityEnabled,
  sendWaitMs,
  dailyCapReached,
  retryDelayMs,
  startOfDayIST,
} = await import("../server/whatsapp/queue-logic");
const { selectProvider, DEFAULT_ACTIVITY_TOGGLES } = await import("../shared/whatsapp");
const { buildBillMessage, buildCollectionMessage, buildPaymentReminderMessage } = await import(
  "../server/whatsapp/messages"
);

test("phone normalization: Indian forms canonicalize to 91 + mobile", () => {
  for (const raw of ["9876543210", "09876543210", "+91 98765 43210", "919876543210", "+91-98765-43210"]) {
    const n = normalizePhone(raw);
    assert.equal(n?.digits, "919876543210", raw);
    assert.equal(n?.jid, "919876543210@s.whatsapp.net");
    assert.equal(n?.isIndian, true);
  }
  assert.equal(normalizePhone("+1 415 555 0132")?.isIndian, false);
});

test("phone normalization: invalid numbers rejected, never guessed", () => {
  for (const raw of ["", "12345", "1234567890", "abcdefghij", null, undefined, "01141551234"]) {
    assert.equal(normalizePhone(raw as any), null, String(raw));
    assert.equal(isValidPhone(raw as any), false);
  }
  assert.match(maskPhone("9876543210"), /^\+\d+ \*\*\*\*\*\*\d{3}$/);
  assert.equal(maskPhone("919876543210"), "+91 ******210");
  // Legacy malformed prefix (11 digits starting with the mobile) must not
  // render as "+9 ******210" / "+7 ******470".
  assert.equal(maskPhone("98765432109"), "+91 ******109");
  assert.equal(maskPhone("73583374701"), "******701"); // malformed legacy: no invented country code
  assert.ok(!maskPhone("9876543210").includes("98765"));
});

test("provider selection: WhatsApp Web QR is default, honest when unpaired", () => {
  assert.deepEqual(
    selectProvider({ provider: "whatsapp_web", isEnabled: true, webPaired: true }),
    { ready: true, provider: "whatsapp_web" },
  );
  const unpaired = selectProvider({ provider: "whatsapp_web", isEnabled: true, webPaired: false });
  assert.equal(unpaired.ready, false);
  assert.match((unpaired as any).reason, /QR/);
  assert.equal(selectProvider({ provider: "none", isEnabled: true }).ready, false);
  assert.equal(selectProvider({ provider: "whatsapp_web", isEnabled: false, webPaired: true }).ready, false);
  // Legacy stored provider values map to WhatsApp Web (only provider).
  assert.deepEqual(
    selectProvider({ provider: "legacy_api", isEnabled: true, webPaired: true }),
    { ready: true, provider: "whatsapp_web" },
  );
  assert.equal(selectProvider({ provider: "legacy_api", isEnabled: true, webPaired: false }).ready, false);
});

test("activity toggles gate transactional activities, test/custom always allowed", () => {
  const toggles = { ...DEFAULT_ACTIVITY_TOGGLES, sale_bill: false };
  assert.equal(isActivityEnabled("sale_bill", toggles), false);
  assert.equal(isActivityEnabled("collection_receipt", toggles), true);
  assert.equal(isActivityEnabled("test", toggles), true);
  assert.equal(isActivityEnabled("custom", toggles), true);
});

test("rate limit + daily cap + retry backoff math", () => {
  assert.equal(sendWaitMs(null, 5000, 10000), 0);
  assert.equal(sendWaitMs(10000, 5000, 12000), 3000);
  assert.equal(sendWaitMs(10000, 5000, 20000), 0);
  assert.equal(dailyCapReached(200, 200), true);
  assert.equal(dailyCapReached(199, 200), false);
  assert.ok(retryDelayMs(2) > retryDelayMs(1));
  const start = startOfDayIST(new Date("2026-12-26T20:00:00Z")); // 01:30 IST next day
  assert.equal(start.toISOString(), "2026-12-26T18:30:00.000Z");
});

// In-memory queue store + mock transport for processNextJob.
function mockStore(jobs: any[], sentToday = 0, lastSent: number | null = null) {
  const state = { jobs: [...jobs], sent: [] as any[], failed: [] as any[], retries: [] as any[], deferred: [] as any[] };
  return {
    state,
    store: {
      nextDue: async () => state.jobs[0] ?? null,
      markSending: async () => true,
      markSent: async (id: number, providerMessageId?: string) => {
        state.sent.push({ id, providerMessageId });
        state.jobs.shift();
      },
      markRetry: async (id: number, attempts: number, nextAttemptAt: Date, error: string) => {
        state.retries.push({ id, attempts, nextAttemptAt, error });
        state.jobs.shift();
      },
      markFailed: async (id: number, attempts: number, error: string) => {
        state.failed.push({ id, attempts, error });
        state.jobs.shift();
      },
      defer: async (id: number, nextAttemptAt: Date, reason: string) => {
        state.deferred.push({ id, nextAttemptAt, reason });
      },
      sentTodayCount: async () => sentToday,
      lastSentAt: async () => lastSent,
    },
  };
}

const job = (over: any = {}) => ({
  id: 1,
  shopId: 1,
  activity: "sale_bill" as const,
  recipientDigits: "919876543210",
  message: "Bill",
  attempts: 0,
  ...over,
});

test("queue: mock transport send succeeds and marks sent", async () => {
  const { store, state } = mockStore([job()]);
  const outcome = await processNextJob({
    shopId: 1,
    store: store as any,
    transport: { name: "mock", isReady: () => true, send: async () => ({ ok: true, providerMessageId: "wamid.1" }) },
    settings: { sendDelayMs: 5000, dailyCap: 200 },
  });
  assert.equal(outcome, "sent");
  assert.equal(state.sent[0].providerMessageId, "wamid.1");
});

test("queue: disconnected provider defers, never fake-succeeds or fails the bill", async () => {
  const { store, state } = mockStore([job()]);
  const outcome = await processNextJob({
    shopId: 1,
    store: store as any,
    transport: { name: "mock", isReady: () => false, send: async () => ({ ok: true }) },
    settings: { sendDelayMs: 5000, dailyCap: 200 },
  });
  assert.equal(outcome, "deferred_not_ready");
  assert.equal(state.sent.length, 0);
  assert.equal(state.failed.length, 0);
  assert.equal(state.deferred.length, 1);
});

test("queue: daily cap defers to tomorrow", async () => {
  const { store, state } = mockStore([job()], 200);
  const outcome = await processNextJob({
    shopId: 1,
    store: store as any,
    transport: { name: "mock", isReady: () => true, send: async () => ({ ok: true }) },
    settings: { sendDelayMs: 5000, dailyCap: 200 },
  });
  assert.equal(outcome, "deferred_daily_cap");
  assert.equal(state.sent.length, 0);
});

test("queue: retryable failure backs off, final attempt fails honestly", async () => {
  const failing = { name: "mock", isReady: () => true, send: async () => ({ ok: false as const, error: "boom", retryable: true }) };
  const first = mockStore([job({ attempts: 0 })]);
  assert.equal(
    await processNextJob({ shopId: 1, store: first.store as any, transport: failing, settings: { sendDelayMs: 0, dailyCap: 200 } }),
    "retry_scheduled",
  );
  assert.equal(first.state.retries[0].attempts, 1);
  const last = mockStore([job({ attempts: 2 })]);
  assert.equal(
    await processNextJob({ shopId: 1, store: last.store as any, transport: failing, settings: { sendDelayMs: 0, dailyCap: 200 } }),
    "failed",
  );
  const permanent = mockStore([job()]);
  assert.equal(
    await processNextJob({
      shopId: 1,
      store: permanent.store as any,
      transport: { name: "mock", isReady: () => true, send: async () => ({ ok: false, error: "not on WhatsApp", retryable: false }) },
      settings: { sendDelayMs: 0, dailyCap: 200 },
    }),
    "failed",
  );
});

test("templates: bill/collection/reminder render EN + Tamil with shop vars filled", () => {
  const shop = { name: "Seaarusi Sea Foods", phone: "9876543210", address: "Harbour Road" };
  const bill = buildBillMessage(
    {
      customer: { name: "முருகன்" },
      billItems: [{ product: { tamilName: "வஞ்சிரம்", englishName: "Seer Fish", unit: "kg" }, quantity: 2, price: 500, total: 1000 }],
      total: 1000,
      billNo: "BILL-000001",
      previousBalance: 500,
      totalCollected: 250,
    },
    "tamil",
    shop,
  );
  assert.match(bill, /வஞ்சிரம்/);
  assert.match(bill, /Seaarusi Sea Foods/);
  assert.match(bill, /1250\.00/); // 500 + 1000 - 250 current balance
  assert.ok(!bill.includes("{{"), "no unfilled template variables");

  const receipt = buildCollectionMessage(
    { customer: { name: "Murugan" }, amount: 250, paymentType: "UPI", remainingBalance: 1250, receiptNo: "R-1" },
    "english",
    shop,
  );
  assert.match(receipt, /250\.00/);
  assert.ok(!receipt.includes("{{"));

  const reminder = buildPaymentReminderMessage(
    { customerName: "முருகன்", customerEnglishName: "Murugan", placeEnglishName: "Harbour", outstandingAmount: 1250 },
    "tamil",
    shop,
  );
  assert.match(reminder, /1250\.00/);
  assert.ok(!reminder.includes("{{shop_name}}"));
});

test("queue: losing the atomic claim does not send or touch the row", async () => {
  const { store, state } = mockStore([job()]);
  (store as any).markSending = async () => false;
  let sends = 0;
  const outcome = await processNextJob({
    shopId: 1,
    store: store as any,
    transport: { name: "mock", isReady: () => true, send: async () => { sends++; return { ok: true }; } },
    settings: { sendDelayMs: 0, dailyCap: 200 },
  });
  assert.equal(outcome, "already_claimed");
  assert.equal(sends, 0);
  assert.equal(state.sent.length, 0);
  assert.equal(state.failed.length, 0);
});
