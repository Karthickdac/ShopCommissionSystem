import { db } from "./db";
import { shops, users } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { getContext } from "./security";

export interface ShopData {
  id: number;
  name: string;
  tamilName: string;
  phone: string;
  address?: string;
  email?: string;
}

const toShopData = (row: any): ShopData => ({
  id: row.id,
  name: row.name,
  tamilName: row.tamilName,
  phone: row.phone || "",
  address: row.address || undefined,
  email: row.email || undefined,
});

class ShopService {
  async getShopById(id: number): Promise<ShopData | null> {
    const ctx = getContext();
    if (ctx && ctx.shopId !== id && !ctx.accessibleShopIds.includes(id)) return null;
    const [shop] = await db
      .select()
      .from(shops)
      .where(and(eq(shops.id, id), eq(shops.isActive, true)))
      .limit(1);
    return shop ? toShopData(shop) : null;
  }
  async getShopForUser(userId: number): Promise<ShopData | null> {
    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user?.shopId) return null;
    const ctx = getContext();
    if (ctx && !ctx.isPlatformAdmin && user.tenantId !== ctx.tenantId) return null;
    return this.getShopById(user.shopId);
  }
  async getDefaultShop(): Promise<ShopData | null> {
    const ctx = getContext();
    if (!ctx?.tenantId) return null;
    const [shop] = await db
      .select()
      .from(shops)
      .where(and(eq(shops.isActive, true), eq(shops.tenantId, ctx.tenantId)))
      .orderBy(shops.id)
      .limit(1);
    return shop ? toShopData(shop) : null;
  }
  /** Back-compat alias (routes previously called a non-existent method). */
  async getDefaultShopInfo(): Promise<ShopData | null> {
    return this.getDefaultShop();
  }
}

export const shopService = new ShopService();
