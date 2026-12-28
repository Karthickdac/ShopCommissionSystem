import { eq } from "drizzle-orm";
import { db } from "./db";
import { shops, shopPrintHeaders, tenants } from "@shared/schema";

export { validateLogoUrl, MAX_LOGO_DATA_URL } from "@shared/logo";

/** Branch logo override (print header) wins, else shop/business logo. */
export async function resolveShopLogo(shopId: number): Promise<string | null> {
  try {
    const [header] = await db.select({ logoUrl: shopPrintHeaders.logoUrl })
      .from(shopPrintHeaders).where(eq(shopPrintHeaders.shopId, shopId)).limit(1);
    if (header?.logoUrl) return header.logoUrl;
    const [shop] = await db.select({ tenantId: shops.tenantId })
      .from(shops).where(eq(shops.id, shopId)).limit(1);
    if (!shop?.tenantId) return null;
    const [tenant] = await db.select({ logoUrl: tenants.logoUrl })
      .from(tenants).where(eq(tenants.id, shop.tenantId)).limit(1);
    return tenant?.logoUrl ?? null;
  } catch { return null; }
}

import { tradeLabel } from "@shared/trade-types";

export interface ShopBranding {
  logoUrl: string | null;
  tradeLabel: string;
  tradeLabelTa: string;
  brandColor: string | null;
  businessName: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  gstNumber: string | null;
  headerText: string | null;
  footerText: string | null;
}

/** Letterhead branding: branch fields win, business (tenant) is fallback. */
export async function resolveShopBranding(shopId: number): Promise<ShopBranding | null> {
  try {
    const [shop] = await db.select().from(shops).where(eq(shops.id, shopId)).limit(1);
    if (!shop) return null;
    const [tenant] = shop.tenantId
      ? await db.select().from(tenants).where(eq(tenants.id, shop.tenantId)).limit(1)
      : [undefined];
    const trade = (tenant as any)?.tradeType ?? (shop as any).businessType;
    const custom = (tenant as any)?.customTradeName ?? null;
    const [printHeader] = await db.select({
      headerText: shopPrintHeaders.headerText,
      footerText: shopPrintHeaders.footerText,
    }).from(shopPrintHeaders).where(eq(shopPrintHeaders.shopId, shopId)).limit(1)
      .catch(() => [undefined]);
    return {
      logoUrl: await resolveShopLogo(shopId),
      tradeLabel: tradeLabel(trade, custom, "en"),
      tradeLabelTa: tradeLabel(trade, custom, "ta"),
      brandColor: (tenant as any)?.brandColor ?? null,
      businessName: (tenant as any)?.name ?? null,
      address: shop.address || (tenant as any)?.address || null,
      phone: shop.phone || (tenant as any)?.mobile || null,
      email: shop.email || (tenant as any)?.email || null,
      gstNumber: shop.gstNumber || (tenant as any)?.gstNumber || null,
      headerText: printHeader?.headerText ?? null,
      footerText: printHeader?.footerText ?? null,
    };
  } catch { return null; }
}
