import { db } from "./db";
import { sql } from "drizzle-orm";

export interface ShopData {
  id: number;
  name: string;
  tamilName: string;
  phone: string;
  address?: string;
  email?: string;
}

class ShopService {
  async getShopById(id: number): Promise<ShopData | null> {
    try {
      // Use raw SQL to avoid schema mapping issues
      const result = await db.execute(sql`
        SELECT id, name, tamil_name as "tamilName", phone, address, email 
        FROM shops 
        WHERE id = ${id} AND is_active = true 
        LIMIT 1
      `);
      
      if (!result.rows.length) return null;

      const row = result.rows[0] as any;
      return {
        id: row.id,
        name: row.name,
        tamilName: row.tamilName,
        phone: Array.isArray(row.phone) ? row.phone.join(', ') : row.phone,
        address: row.address,
        email: row.email
      };
    } catch (error) {
      console.error('Error getting shop by ID:', error);
      return null;
    }
  }

  async getShopForUser(userId: number): Promise<ShopData | null> {
    try {
      // Get user's shop ID from database using raw SQL for compatibility
      const userResult = await db.execute(sql`
        SELECT shop_id FROM users WHERE id = ${userId} LIMIT 1
      `);
      
      if (!userResult.rows.length) return null;
      
      const shopId = userResult.rows[0].shop_id as number;
      if (!shopId) return null;

      return await this.getShopById(shopId);
    } catch (error) {
      console.error('Error getting shop for user:', error);
      return null;
    }
  }

  async getDefaultShop(): Promise<ShopData | null> {
    try {
      // Get the first active shop
      const result = await db.execute(sql`
        SELECT id, name, tamil_name as "tamilName", phone, address, email 
        FROM shops 
        WHERE is_active = true 
        ORDER BY id 
        LIMIT 1
      `);
      
      if (!result.rows.length) return null;

      const row = result.rows[0] as any;
      return {
        id: row.id,
        name: row.name,
        tamilName: row.tamilName,
        phone: Array.isArray(row.phone) ? row.phone.join(', ') : row.phone,
        address: row.address,
        email: row.email
      };
    } catch (error) {
      console.error('Error getting default shop:', error);
      return null;
    }
  }
}

export const shopService = new ShopService();