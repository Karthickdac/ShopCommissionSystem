import { eq } from "drizzle-orm";
import { db } from "./db";
import { shops, users } from "../shared/schema";

export interface ShopInfo {
  id: number;
  name: string;
  tamilName: string;
  proprietorName?: string;
  address: string;
  phone: string[];
  email?: string;
  gstNumber?: string;
}

export class ShopService {
  async getShopById(shopId: number): Promise<ShopInfo | null> {
    try {
      const shop = await db.select().from(shops).where(eq(shops.id, shopId)).limit(1);
      return shop[0] || null;
    } catch (error) {
      console.error("Error fetching shop:", error);
      return null;
    }
  }

  async getShopForUser(userId: number): Promise<ShopInfo | null> {
    try {
      // Get user's shop ID from session or user record
      const userRecord = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      
      if (!userRecord[0]?.shopId) {
        return null;
      }
      
      const shop = await this.getShopById(userRecord[0].shopId);
      
      return shop;
    } catch (error) {
      console.error("Error fetching user shop:", error);
      return null;
    }
  }

  // Fallback shop info for cases where shop data is not available
  getDefaultShopInfo(): ShopInfo {
    return {
      id: 1,
      name: "KMM Fish Traders",
      tamilName: "கே.எம்.எம் மீன் வியாபாரம்",
      proprietorName: "Sri Raja Karuppannasamy Tunai",
      address: "No. 11, Solai Hall Theatre (Opp), Fish Market, Dindigul - 624001",
      phone: ["9994646156", "7358337470"],
      email: "",
      gstNumber: ""
    };
  }
}

export const shopService = new ShopService();