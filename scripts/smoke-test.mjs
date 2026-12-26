#!/usr/bin/env node
/**
 * Fish Market PRO — black-box API smoke test (no dependencies, Node 18+).
 *
 * Usage:
 *   BASE_URL=http://localhost:5000 \
 *   ADMIN_USERNAME=admin ADMIN_PASSWORD='…' \
 *   node scripts/smoke-test.mjs
 *
 * Verifies, against a RUNNING server:
 *   1. GET /api/health is 200
 *   2. Unauthenticated requests to data/money/OCR/WhatsApp endpoints are
 *      rejected (401/403) — customers, sales, reports, OCR, WhatsApp
 *   3. Public registration cannot create a super_admin (or any admin)
 *   4. Legacy /download/* routes are gone (404)
 *   5. Platform login works; public shop list leaks nothing; plans public
 *   6. Business signup creates an isolated shop/business + main branch + trial (auto-login)
 *   7. Money flow: customer with ₹500 opening balance → party → product →
 *      purchase ₹1,000 @10% commission − ₹85 charges = ₹815 net →
 *      sale ₹600 → collection ₹250 → supplier payment ₹315
 *   7. Balances reconcile: customer 500 + 600 − 250 = ₹850;
 *      supplier outstanding 815 − 315 = ₹500
 *   8. Idempotent retry: repeating the collection with the same
 *      Idempotency-Key does not double-post
 *
 * Payload shapes mirror the client code (money/quantity as strings,
 * commissionPercent + charge fields on purchases, ISO dates). Response
 * field-name variations (camelCase/snake_case, {data: …} wrappers) are
 * tolerated. Creates clearly named "Smoke Test …" records and does not
 * delete them — run against staging/a fresh DB where possible.
 *
 * Exit code: 0 = all checks passed, 1 = failures, 2 = bad usage/unreachable.
 */

const BASE_URL = (process.env.BASE_URL || 'http://localhost:5000').replace(/\/$/, '');
const ADMIN_USERNAME = process.env.PLATFORM_ADMIN_USERNAME || process.env.ADMIN_USERNAME;
const ADMIN_PASSWORD = process.env.PLATFORM_ADMIN_PASSWORD || process.env.ADMIN_PASSWORD;

if (!ADMIN_USERNAME || !ADMIN_PASSWORD) {
  console.error('Usage: BASE_URL=… ADMIN_USERNAME=… ADMIN_PASSWORD=… node scripts/smoke-test.mjs');
  process.exit(2);
}

const suffix = Date.now().toString(36);
const results = [];

function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  return !!ok;
}

async function request(method, path, { body, cookie, headers = {} } = {}) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json', Origin: BASE_URL } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: 'manual',
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-JSON body */ }
  return { status: res.status, json, text, headers: res.headers };
}

/** Unwrap {data: …} / {result: …} envelopes. */
const unwrap = (v) =>
  v && typeof v === 'object' && !Array.isArray(v) && ('data' in v || 'result' in v)
    ? v.data ?? v.result
    : v;

const asArray = (v) => {
  const u = unwrap(v);
  return Array.isArray(u) ? u : null;
};

/** First present numeric field among name variants, as a number. */
function num(obj, ...names) {
  if (!obj || typeof obj !== 'object') return NaN;
  for (const n of names) {
    if (obj[n] !== undefined && obj[n] !== null && obj[n] !== '') {
      const v = Number(obj[n]);
      if (!Number.isNaN(v)) return v;
    }
  }
  return NaN;
}

const idOf = (obj) => {
  const u = unwrap(obj);
  return u && typeof u === 'object' ? u.id ?? u._id : undefined;
};

const near = (a, b) => Number.isFinite(a) && Math.abs(a - b) < 0.005;

function hasPasswordKey(v, depth = 0) {
  if (!v || typeof v !== 'object' || depth > 6) return false;
  return Object.entries(v).some(
    ([k, val]) => k.toLowerCase() === 'password' || hasPasswordKey(val, depth + 1),
  );
}

const is2xx = (s) => s >= 200 && s < 300;
const today = new Date().toISOString();

async function main() {
  console.log(`Smoke test against ${BASE_URL}\n`);

  // --- 1. Health -----------------------------------------------------------
  let health;
  try {
    health = await request('GET', '/api/health');
  } catch (err) {
    console.error(`Cannot reach ${BASE_URL}: ${err.message}`);
    process.exit(2);
  }
  check('GET /api/health returns 200', health.status === 200, `status ${health.status}`);

  // --- 2. Unauthenticated lockdown ----------------------------------------
  const unauthCases = [
    ['GET', '/api/shops'],
    ['GET', '/api/customers'],
    ['GET', '/api/sales'],
    ['GET', '/api/reports/sales'],
    ['POST', '/api/ocr/purchase', {}],
    ['POST', '/api/whatsapp/send', {}],
  ];
  for (const [method, path, body] of unauthCases) {
    const r = await request(method, path, { body });
    check(
      `Unauthenticated ${method} ${path} rejected`,
      r.status === 401 || r.status === 403,
      `status ${r.status}`,
    );
  }

  // --- 3. Registration cannot create a super admin -------------------------
  const reg = await request('POST', '/api/register', {
    body: {
      username: `smoke_reg_${suffix}`,
      password: `Smoke-${suffix}-password!`,
      role: 'super_admin',
    },
  });
  const regUser = unwrap(reg.json) || {};
  const regRole = String(regUser.role ?? reg.json?.role ?? '').toLowerCase();
  check(
    'POST /api/register cannot create super_admin',
    !is2xx(reg.status) ||
      (regRole !== 'super_admin' && regRole !== 'superadmin' && regRole !== 'admin'),
    `status ${reg.status}${regRole ? `, role=${regRole}` : ''}`,
  );
  if (is2xx(reg.status)) {
    check('Register response contains no password field', !hasPasswordKey(reg.json));
  }

  // --- 4. Legacy download routes are gone ----------------------------------
  for (const path of ['/download/fish-market-pro-source.tar.gz', '/download/master-data.sql']) {
    const r = await request('GET', path);
    check(`GET ${path} is 404`, r.status === 404, `status ${r.status}`);
  }

  // --- 5. Login -------------------------------------------------------------
  const login = await request('POST', '/api/login', {
    body: { username: ADMIN_USERNAME, password: ADMIN_PASSWORD },
  });
  check('POST /api/login succeeds', is2xx(login.status), `status ${login.status}`);
  check('Login response contains no password field', !hasPasswordKey(login.json));
  if (!is2xx(login.status)) return finish();

  const setCookies =
    typeof login.headers.getSetCookie === 'function'
      ? login.headers.getSetCookie()
      : [login.headers.get('set-cookie')].filter(Boolean);
  const cookie = setCookies.map((c) => c.split(';')[0]).join('; ');
  check('Login sets a session cookie', cookie.length > 0);
  if (!cookie) return finish();

  const me = await request('GET', '/api/user', { cookie });
  check('GET /api/user with session succeeds', is2xx(me.status), `status ${me.status}`);
  check('/api/user response contains no password field', !hasPasswordKey(me.json));

  // Platform admin has no tenant/shop until one is selected.
  check('Platform login is platform admin', login.json?.isPlatformAdmin === true,
    `isPlatformAdmin=${login.json?.isPlatformAdmin}`);
  const plansRes = await request('GET', '/api/plans');
  check('Public plans list with placeholder prices flagged',
    is2xx(plansRes.status) && Array.isArray(plansRes.json?.plans) &&
    plansRes.json.pricesArePlaceholders === true,
    `status ${plansRes.status}, plans ${plansRes.json?.plans?.length ?? '?'}`);

  // --- 5a. Business signup (tenant + trial, auto-login) --------------------
  const smokeMobile = '98' + String(Date.now()).slice(-8);
  const signup = await request('POST', '/api/signup', {
    body: {
      businessName: `Smoke Fish ${suffix}`,
      ownerName: 'Smoke Owner',
      mobile: smokeMobile,
      email: `smoke${suffix}@example.com`,
      password: 'smoke-tenant-pass-123',
      city: 'Madurai',
      role: 'super_admin', // must be ignored
      isPlatformAdmin: true, // must be ignored
    },
  });
  check('POST /api/signup creates shop admin on trial',
    signup.status === 201 && signup.json?.role === 'admin' &&
    signup.json?.isPlatformAdmin === false &&
    signup.json?.subscription?.effectiveStatus === 'trial',
    `status ${signup.status}, role=${signup.json?.role}, plan=${signup.json?.plan?.code}`);
  check('Signup response contains no password field', !hasPasswordKey(signup.json));
  if (!is2xx(signup.status)) return finish();
  const signupCookies =
    typeof signup.headers.getSetCookie === 'function'
      ? signup.headers.getSetCookie()
      : [signup.headers.get('set-cookie')].filter(Boolean);
  const tenantCookie = signupCookies.map((c) => c.split(';')[0]).join('; ');
  const shopId = num(signup.json, 'selectedShopId', 'shopId') || undefined;
  check('Signup auto-login sets session + shop', tenantCookie.length > 0 && !!shopId,
    `shopId ${shopId ?? '?'}`);
  // Money/WhatsApp flow below runs as the tenant admin.
  const cookie2 = tenantCookie;
  const shop = shopId ? { shopId } : {};
  console.log(`     (tenant shop context: ${shopId ?? 'derived from session'})\n`);

  // --- 5b. WhatsApp Web settings (QR pairing; no real pairing in smoke) -----
  if (shopId) {
    const waSettings = await request('GET', `/api/whatsapp/settings/${shopId}`, { cookie: cookie2 });
    check('WhatsApp settings default to WhatsApp Web QR provider',
      is2xx(waSettings.status) && waSettings.json?.provider === 'whatsapp_web',
      `status ${waSettings.status}, provider ${waSettings.json?.provider ?? '?'}`);
    check('WhatsApp activity toggles present',
      Boolean(waSettings.json?.activities?.sale_bill !== undefined &&
              waSettings.json?.activities?.supplier_bill !== undefined));
    const waStatus = await request('GET', `/api/whatsapp/web/status/${shopId}`, { cookie: cookie2 });
    check('WhatsApp Web status is disconnected before pairing',
      is2xx(waStatus.status) && waStatus.json?.state === 'disconnected' && !waStatus.json?.qrDataUrl,
      `status ${waStatus.status}, state ${waStatus.json?.state ?? '?'}`);
    const waSend = await request('POST', '/api/whatsapp/send', {
      cookie: cookie2, body: { ...shop, to: '9876543210', message: 'smoke test' },
    });
    check('WhatsApp send honestly 501 when not connected/configured',
      waSend.status === 501, `status ${waSend.status}`);
    const waMessages = await request('GET', `/api/whatsapp/messages/${shopId}`, { cookie: cookie2 });
    check('WhatsApp message log lists skipped send with masked recipient',
      is2xx(waMessages.status) && Array.isArray(waMessages.json) &&
        waMessages.json.some((m) => m.status === 'skipped' && String(m.recipient).includes('***')),
      `status ${waMessages.status}`);
  }

  // --- 6. Money flow ---------------------------------------------------------
  const partyRes = await request('POST', '/api/parties', {
    cookie: cookie2,
    body: { ...shop, name: `Smoke Test Supplier ${suffix}`, mobile: '9000000001' },
  });
  const partyId = idOf(partyRes.json);
  check('Create party (supplier)', is2xx(partyRes.status) && partyId != null,
    `status ${partyRes.status}, id ${partyId ?? '?'}`);

  const productRes = await request('POST', '/api/products', {
    cookie: cookie2,
    body: {
      ...shop,
      tamilName: `Smoke Fish ${suffix}`,
      englishName: `Smoke Fish ${suffix}`,
      price: '100.00',
      unit: 'kg',
    },
  });
  const productId = idOf(productRes.json);
  check('Create product', is2xx(productRes.status) && productId != null,
    `status ${productRes.status}, id ${productId ?? '?'}`);

  const customerRes = await request('POST', '/api/customers', {
    cookie: cookie2,
    body: {
      ...shop,
      name: `Smoke Test Customer ${suffix}`,
      englishName: `Smoke Test Customer ${suffix}`,
      mobile: '9000000002',
      creditLimit: '100000',
      openingBalance: '500',
    },
  });
  const customerId = idOf(customerRes.json);
  check('Create customer with ₹500 opening balance',
    is2xx(customerRes.status) && customerId != null,
    `status ${customerRes.status}, id ${customerId ?? '?'}`);
  const openingEcho = num(unwrap(customerRes.json),
    'openingBalance', 'opening_balance', 'currentBalance', 'current_balance', 'balance');
  if (Number.isFinite(openingEcho)) {
    check('Opening balance recorded as ₹500', near(openingEcho, 500), `got ${openingEcho}`);
  } else {
    console.log('     (opening balance not echoed in response; verified via reconciliation below)');
  }

  if (partyId == null || productId == null || customerId == null) return finish();

  // Purchase: 10 kg × ₹100 = ₹1,000; 10% commission = ₹100;
  // charges 30 + 25 + 20 + 10 = ₹85; net payable ₹815.
  // Client sends percent + charges only — server computes amount/net.
  const purchaseRes = await request('POST', '/api/purchases', {
    cookie: cookie2,
    body: {
      ...shop,
      partyId,
      productId,
      quantity: '10',
      price: '100.00',
      total: '1000.00',
      commissionPercent: '10',
      marketFee: '30',
      transport: '25',
      iceCharges: '20',
      boxCharges: '10',
      purchaseDate: today,
    },
  });
  const purchase = unwrap(purchaseRes.json) || {};
  check('Create purchase ₹1,000 @10% − ₹85 charges',
    is2xx(purchaseRes.status) && idOf(purchaseRes.json) != null,
    `status ${purchaseRes.status}`);
  check('Purchase total is ₹1,000', near(num(purchase, 'total'), 1000),
    `got ${purchase.total ?? '?'}`);
  check('Commission amount is ₹100 (not the percent)',
    near(num(purchase, 'commission', 'commissionAmount', 'commission_amount'), 100),
    `got ${purchase.commission ?? '?'}`);
  check('Purchase net amount is ₹815',
    near(num(purchase, 'netAmount', 'net_amount'), 815),
    `got ${purchase.netAmount ?? purchase.net_amount ?? '?'}`);

  // Sale: 5 kg × ₹120 = ₹600 on credit.
  const saleRes = await request('POST', '/api/sales', {
    cookie: cookie2,
    body: {
      ...shop,
      customerId,
      partyId,
      productId,
      quantity: '5',
      price: '120.00',
      total: '600.00',
      saleDate: today,
    },
  });
  const sale = unwrap(saleRes.json) || {};
  check('Create sale ₹600', is2xx(saleRes.status) && idOf(saleRes.json) != null,
    `status ${saleRes.status}`);
  check('Sale total is ₹600', near(num(sale, 'total'), 600), `got ${sale.total ?? '?'}`);
  const billNo = sale.billNo ?? sale.bill_no ?? sale.billNumber ?? sale.bill_number;
  check('Sale has a bill number', billNo !== undefined && billNo !== null && billNo !== '',
    `billNo ${billNo ?? '?'}`);

  // Collection ₹250, with an idempotency key we will retry below.
  const idempotencyKey = `smoke-collection-${suffix}`;
  const collectionBody = {
    ...shop,
    customerId,
    amount: '250.00',
    paymentType: 'cash',
    collectionDate: today,
    notes: `Smoke test collection ${suffix}`,
  };
  const collectionRes = await request('POST', '/api/collections', {
    cookie: cookie2,
    body: collectionBody,
    headers: { 'Idempotency-Key': idempotencyKey },
  });
  const collectionId = idOf(collectionRes.json);
  check('Create collection ₹250', is2xx(collectionRes.status) && collectionId != null,
    `status ${collectionRes.status}, id ${collectionId ?? '?'}`);

  // Supplier payment ₹315 against the ₹815 net payable.
  const paymentRes = await request('POST', '/api/supplier-payments', {
    cookie: cookie2,
    body: {
      ...shop,
      partyId,
      amount: '315.00',
      paymentDate: today,
      paymentMethod: 'cash',
      notes: `Smoke test supplier payment ${suffix}`,
    },
  });
  check('Create supplier payment ₹315',
    is2xx(paymentRes.status) && idOf(paymentRes.json) != null,
    `status ${paymentRes.status}`);

  // --- 7. Balance reconciliation -------------------------------------------
  // Customer: 500 opening + 600 sale − 250 collection = ₹850.
  const customersRes = await request('GET', '/api/customers', { cookie: cookie2 });
  const customers = asArray(customersRes.json);
  const customer = customers?.find((c) => String(c.id) === String(customerId));
  const reportedBalance = customer
    ? num(customer, 'currentBalance', 'current_balance', 'balance', 'outstandingBalance', 'outstanding_balance')
    : NaN;
  if (Number.isFinite(reportedBalance)) {
    check('Customer balance reconciles to ₹850', near(reportedBalance, 850),
      `reported ${reportedBalance}`);
  } else {
    // Fall back to ledger derivation from sales/collections lists.
    const [salesRes, collectionsRes] = await Promise.all([
      request('GET', '/api/sales', { cookie: cookie2 }),
      request('GET', '/api/collections', { cookie: cookie2 }),
    ]);
    const sales = asArray(salesRes.json) || [];
    const collections = asArray(collectionsRes.json) || [];
    const salesTotal = sales
      .filter((s) => String(s.customerId ?? s.customer_id) === String(customerId))
      .reduce((sum, s) => sum + (num(s, 'total') || 0), 0);
    const collectionsTotal = collections
      .filter((c) => String(c.customerId ?? c.customer_id) === String(customerId))
      .reduce((sum, c) => sum + (num(c, 'amount') || 0), 0);
    const opening = customer
      ? num(customer, 'openingBalance', 'opening_balance')
      : NaN;
    const derived = (Number.isFinite(opening) ? opening : 0) + salesTotal - collectionsTotal;
    check('Customer balance reconciles to ₹850 (ledger-derived)',
      near(derived, 850),
      `opening ${Number.isFinite(opening) ? opening : '?'} + sales ${salesTotal} − collections ${collectionsTotal} = ${derived}`);
  }

  // Supplier: 815 net payable − 315 paid = ₹500 outstanding.
  const [purchasesRes, paymentsRes] = await Promise.all([
    request('GET', '/api/purchases', { cookie: cookie2 }),
    request('GET', '/api/supplier-payments', { cookie: cookie2 }),
  ]);
  const purchases = asArray(purchasesRes.json);
  const payments = asArray(paymentsRes.json);
  if (purchases && payments) {
    const due = purchases
      .filter((p) => String(p.partyId ?? p.party_id) === String(partyId))
      .reduce((sum, p) => sum + (num(p, 'netAmount', 'net_amount', 'total') || 0), 0);
    const paid = payments
      .filter((p) => String(p.partyId ?? p.party_id) === String(partyId))
      .reduce((sum, p) => sum + (num(p, 'amount') || 0), 0);
    check('Supplier outstanding reconciles to ₹500', near(due - paid, 500),
      `due ${due} − paid ${paid} = ${due - paid}`);
  } else {
    check('Supplier outstanding reconciles to ₹500', false,
      'could not list purchases/supplier-payments to verify');
  }

  // --- 8. Idempotent retry ----------------------------------------------------
  const retryRes = await request('POST', '/api/collections', {
    cookie: cookie2,
    body: collectionBody,
    headers: { 'Idempotency-Key': idempotencyKey },
  });
  const retryId = idOf(retryRes.json);
  check(
    'Idempotent retry of collection does not double-post',
    retryRes.status === 409 ||
      (is2xx(retryRes.status) && String(retryId) === String(collectionId)),
    `status ${retryRes.status}, id ${retryId ?? '?'} (original ${collectionId ?? '?'})`,
  );

  const collectionsAfter = asArray(
    (await request('GET', '/api/collections', { cookie: cookie2 })).json,
  );
  if (collectionsAfter) {
    const mine = collectionsAfter.filter(
      (c) =>
        String(c.customerId ?? c.customer_id) === String(customerId) &&
        near(num(c, 'amount'), 250),
    );
    check('Exactly one ₹250 collection exists after retry', mine.length === 1,
      `found ${mine.length}`);
  }

  // --- 9. Second tenant isolation -------------------------------------------
  const smokeMobileB = '97' + String(Date.now()).slice(-8);
  const signupB = await request('POST', '/api/signup', {
    body: {
      businessName: `Smoke Beta ${suffix}`, ownerName: 'Beta Owner',
      mobile: smokeMobileB, email: `smokeb${suffix}@example.com`,
      password: 'smoke-beta-pass-123',
    },
  });
  check('Second shop/business signup', signupB.status === 201, `status ${signupB.status}`);
  if (is2xx(signupB.status)) {
    const bCookies = typeof signupB.headers.getSetCookie === 'function'
      ? signupB.headers.getSetCookie() : [signupB.headers.get('set-cookie')].filter(Boolean);
    const cookieB = bCookies.map((c) => c.split(';')[0]).join('; ');
    const bCustomers = asArray((await request('GET', '/api/customers', { cookie: cookieB })).json) || [];
    check('Second shop cannot see first shop customers',
      !bCustomers.some((c) => String(c.id) === String(customerId)));
    const crossShop = await request('GET', `/api/shops/${shopId}`, { cookie: cookieB });
    check('Second shop cannot fetch first shop branch', crossShop.status === 404,
      `status ${crossShop.status}`);
    const billing = await request('GET', '/api/billing/subscription', { cookie: cookieB });
    check('Billing subscription endpoint honest about configuration',
      is2xx(billing.status) && typeof billing.json?.configured === 'boolean',
      `configured=${billing.json?.configured}, testMode=${billing.json?.testMode}`);
  }

  finish();
}

function finish() {
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
  if (failed.length > 0) {
    console.log('Failed:');
    for (const f of failed) console.log(`  - ${f.name}${f.detail ? ` (${f.detail})` : ''}`);
    process.exit(1);
  }
  console.log('Smoke test PASSED.');
  process.exit(0);
}

main().catch((err) => {
  console.error(`Smoke test error: ${err.stack || err.message}`);
  process.exit(1);
});
