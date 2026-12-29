// Platform-admin "Open Shop" access: client role semantics + server audit
// action names are stable contract (platform console audit filter relies on
// them). Live enter/exit/isolation is verified against production shops.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { isTenantAdminUser, isPlatformUser } = await import("../client/src/types/api");

test("platform admin inside a shop acts as shop admin; console does not", () => {
  const inShop: any = { id: 1, username: "platformadmin", role: "platform_admin", isPlatformAdmin: true, selectedShopId: 3 };
  const console_: any = { ...inShop, selectedShopId: null };
  assert.equal(isPlatformUser(inShop), true);
  assert.equal(isTenantAdminUser(inShop), true); // Shop Settings + Billing visible
  assert.equal(isTenantAdminUser(console_), false);
});

test("shop users: only tenant admin is tenant admin", () => {
  assert.equal(isTenantAdminUser({ role: "admin", selectedShopId: 1 } as any), true);
  assert.equal(isTenantAdminUser({ role: "manager", selectedShopId: 1 } as any), false);
  assert.equal(isTenantAdminUser({ role: "cashier", selectedShopId: 1 } as any), false);
  assert.equal(isTenantAdminUser(null), false);
});

test("server audits shop enter / branch switch / exit / actions", () => {
  const auth = readFileSync(new URL("../server/auth.ts", import.meta.url), "utf8");
  const routes = readFileSync(new URL("../server/routes.ts", import.meta.url), "utf8");
  for (const action of ["platform.shop_enter", "platform.shop_branch_switch", "platform.shop_exit"]) {
    assert.ok(auth.includes(action), `auth audits ${action}`);
  }
  assert.ok(routes.includes("platform.shop_action"), "guard audits in-shop mutations");
  // Shop users cannot clear/override: select-shop cross-tenant stays 403.
  assert.ok(auth.includes("Access denied to this shop"));
  assert.ok(auth.includes("Only the platform admin can clear shop selection"));
});

test("banner is explicit with exit, rendered in layout and POS", () => {
  const banner = readFileSync(new URL("../client/src/components/platform-shop-banner.tsx", import.meta.url), "utf8");
  assert.ok(banner.includes("Platform Admin viewing"));
  assert.ok(banner.includes("Exit to Platform"));
  const layout = readFileSync(new URL("../client/src/components/sidebar-layout.tsx", import.meta.url), "utf8");
  const prot = readFileSync(new URL("../client/src/lib/protected-route.tsx", import.meta.url), "utf8");
  assert.ok(layout.includes("<PlatformShopBanner />"));
  assert.ok(prot.includes("<PlatformShopBanner compact />"));
});
