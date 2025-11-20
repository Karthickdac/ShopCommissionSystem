import { db } from "./db";
import { whatsappSettings, shops } from "../shared/schema";
import { eq } from "drizzle-orm";
import { EncryptionService } from "./encryption";
import { MTechWhatsAppService } from "./mtech-whatsapp-service";
import { GupshupWhatsAppService } from "./gupshup-whatsapp-service";

export interface WhatsAppProvider {
  sendMessage(to: string, message: string): Promise<boolean>;
  sendBillNotification(to: string, billData: any, language: string): Promise<boolean>;
  sendCollectionConfirmation(to: string, collectionData: any, language: string): Promise<boolean>;
  sendPaymentReminder(to: string, customerName: string, outstandingAmount: number, language: string): Promise<boolean>;
  testConnection(): Promise<{ success: boolean; message: string }>;
}

export interface WhatsAppConfig {
  provider: 'mtech' | 'gupshup';
  // MTech config
  mtechInstanceId?: string;
  mtechAccessToken?: string;
  mtechApiUrl?: string;
  // Gupshup config  
  gupshupApiKey?: string;
  gupshupAppName?: string;
  gupshupSource?: string;
  gupshupWabaId?: string;
  gupshupBmId?: string;
  // Common settings
  isEnabled: boolean;
  isTestMode: boolean;
  defaultLanguage: 'tamil' | 'english';
}

export class WhatsAppManager {
  private encryption = EncryptionService.getInstance();
  private providerInstances = new Map<number, WhatsAppProvider>();

  async getWhatsAppConfig(shopId: number): Promise<WhatsAppConfig | null> {
    try {
      // First try to get from database
      const settings = await db
        .select()
        .from(whatsappSettings)
        .where(eq(whatsappSettings.shopId, shopId))
        .limit(1);

      if (settings.length > 0) {
        const setting = settings[0];
        const config: WhatsAppConfig = {
          provider: setting.provider,
          isEnabled: setting.isEnabled,
          isTestMode: setting.isTestMode,
          defaultLanguage: setting.defaultLanguage,
          // MTech config
          mtechInstanceId: setting.mtechInstanceId || undefined,
          mtechAccessToken: setting.mtechAccessToken ? this.encryption.decrypt(setting.mtechAccessToken) : undefined,
          mtechApiUrl: setting.mtechApiUrl || undefined,
          // Gupshup config
          gupshupApiKey: setting.gupshupApiKey ? this.encryption.decrypt(setting.gupshupApiKey) : undefined,
          gupshupAppName: setting.gupshupAppName || undefined,
          gupshupSource: setting.gupshupSource || undefined,
          gupshupWabaId: setting.gupshupWabaId || undefined,
          gupshupBmId: setting.gupshupBmId || undefined,
        };
        return config;
      }

      // Fallback to environment variables (for backward compatibility)
      return this.getEnvironmentConfig();
    } catch (error) {
      console.error('Error getting WhatsApp config:', error);
      // Fallback to environment variables
      return this.getEnvironmentConfig();
    }
  }

  private getEnvironmentConfig(): WhatsAppConfig {
    const mtechInstanceId = process.env.MTECH_INSTANCE_ID;
    const mtechAccessToken = process.env.MTECH_ACCESS_TOKEN;
    const gupshupApiKey = process.env.GUPSHUP_API_KEY;

    // Determine provider based on available env vars
    let provider: 'mtech' | 'gupshup' = 'mtech';
    if (gupshupApiKey && !mtechInstanceId) {
      provider = 'gupshup';
    }

    return {
      provider,
      isEnabled: !!(provider === 'mtech' ? mtechInstanceId && mtechAccessToken : gupshupApiKey),
      isTestMode: process.env.NODE_ENV !== 'production',
      defaultLanguage: 'tamil',
      // MTech config (no hardcoded defaults - must be configured)
      mtechInstanceId,
      mtechAccessToken,
      mtechApiUrl: process.env.MTECH_API_URL || 'https://wa.mtechlivedemo.com/api/send',
      // Gupshup config
      gupshupApiKey,
      gupshupAppName: process.env.GUPSHUP_APP_NAME,
      gupshupSource: process.env.GUPSHUP_SOURCE,
      gupshupWabaId: process.env.GUPSHUP_WABA_ID,
      gupshupBmId: process.env.GUPSHUP_BM_ID,
    };
  }

  async getWhatsAppProvider(shopId: number): Promise<WhatsAppProvider | null> {
    // Check cache first
    if (this.providerInstances.has(shopId)) {
      return this.providerInstances.get(shopId)!;
    }

    const config = await this.getWhatsAppConfig(shopId);
    if (!config || !config.isEnabled) {
      return null;
    }

    let provider: WhatsAppProvider;

    if (config.provider === 'mtech') {
      provider = new MTechWhatsAppService(
        config.mtechInstanceId!,
        config.mtechAccessToken!,
        config.mtechApiUrl!
      );
    } else if (config.provider === 'gupshup') {
      provider = new GupshupWhatsAppService(
        config.gupshupApiKey!,
        config.gupshupAppName!,
        config.gupshupSource!,
        config.gupshupWabaId,
        config.gupshupBmId
      );
    } else {
      return null;
    }

    // Cache the provider
    this.providerInstances.set(shopId, provider);
    return provider;
  }

  async saveWhatsAppSettings(shopId: number, settings: Partial<WhatsAppConfig>): Promise<void> {
    try {
      // Encrypt sensitive data
      const encryptedSettings = {
        shopId,
        provider: settings.provider || 'mtech',
        isEnabled: settings.isEnabled ?? false,
        isTestMode: settings.isTestMode ?? true,
        defaultLanguage: settings.defaultLanguage || 'tamil',
        // MTech config
        mtechInstanceId: settings.mtechInstanceId || null,
        mtechAccessToken: settings.mtechAccessToken ? this.encryption.encrypt(settings.mtechAccessToken) : null,
        mtechApiUrl: settings.mtechApiUrl || 'https://wa.mtechlivedemo.com/api/send',
        // Gupshup config
        gupshupApiKey: settings.gupshupApiKey ? this.encryption.encrypt(settings.gupshupApiKey) : null,
        gupshupAppName: settings.gupshupAppName || null,
        gupshupSource: settings.gupshupSource || null,
        gupshupWabaId: settings.gupshupWabaId || null,
        gupshupBmId: settings.gupshupBmId || null,
        billNotificationEnabled: true,
        collectionConfirmationEnabled: true,
        updatedAt: new Date(),
      };

      // Check if settings exist
      const existing = await db
        .select()
        .from(whatsappSettings)
        .where(eq(whatsappSettings.shopId, shopId))
        .limit(1);

      if (existing.length > 0) {
        // Update existing
        await db
          .update(whatsappSettings)
          .set(encryptedSettings)
          .where(eq(whatsappSettings.shopId, shopId));
      } else {
        // Insert new
        await db.insert(whatsappSettings).values(encryptedSettings);
      }

      // Clear cache to force reload
      this.providerInstances.delete(shopId);
    } catch (error) {
      console.error('Error saving WhatsApp settings:', error);
      throw new Error('Failed to save WhatsApp settings');
    }
  }

  async testConnection(shopId: number): Promise<{ success: boolean; message: string }> {
    try {
      const provider = await this.getWhatsAppProvider(shopId);
      if (!provider) {
        return { success: false, message: 'WhatsApp not configured or disabled' };
      }

      const result = await provider.testConnection();
      
      // Update connection status in database
      await db
        .update(whatsappSettings)
        .set({
          connectionStatus: result.success ? 'connected' : 'failed',
          lastConnectionTest: new Date(),
          lastError: result.success ? null : result.message,
        })
        .where(eq(whatsappSettings.shopId, shopId));

      return result;
    } catch (error) {
      console.error('Connection test error:', error);
      const errorMessage = error instanceof Error ? error.message : 'Connection test failed';
      
      // Update error status
      await db
        .update(whatsappSettings)
        .set({
          connectionStatus: 'failed',
          lastConnectionTest: new Date(),
          lastError: errorMessage,
        })
        .where(eq(whatsappSettings.shopId, shopId));

      return { success: false, message: errorMessage };
    }
  }

  async sendBillNotification(shopId: number, mobile: string, billData: any): Promise<boolean> {
    try {
      const provider = await this.getWhatsAppProvider(shopId);
      const config = await this.getWhatsAppConfig(shopId);
      
      if (!provider || !config) {
        console.log('WhatsApp provider not available for shop:', shopId);
        return false;
      }

      return await provider.sendBillNotification(mobile, billData, config.defaultLanguage);
    } catch (error) {
      console.error('Error sending bill notification:', error);
      return false;
    }
  }

  async sendCollectionConfirmation(shopId: number, mobile: string, collectionData: any): Promise<boolean> {
    try {
      const provider = await this.getWhatsAppProvider(shopId);
      const config = await this.getWhatsAppConfig(shopId);
      
      if (!provider || !config) {
        console.log('WhatsApp provider not available for shop:', shopId);
        return false;
      }

      return await provider.sendCollectionConfirmation(mobile, collectionData, config.defaultLanguage);
    } catch (error) {
      console.error('Error sending collection confirmation:', error);
      return false;
    }
  }

  async sendPaymentReminder(shopId: number, mobile: string, customerName: string, outstandingAmount: number, language: string = 'tamil'): Promise<boolean> {
    try {
      const provider = await this.getWhatsAppProvider(shopId);
      const config = await this.getWhatsAppConfig(shopId);
      
      if (!provider || !config) {
        console.log('WhatsApp provider not available for shop:', shopId);
        return false;
      }

      return await provider.sendPaymentReminder(mobile, customerName, outstandingAmount, language);
    } catch (error) {
      console.error('Error sending payment reminder:', error);
      return false;
    }
  }

  async sendCustomMessage(shopId: number, mobile: string, message: string): Promise<boolean> {
    try {
      const provider = await this.getWhatsAppProvider(shopId);
      if (!provider) {
        console.log('WhatsApp provider not available for shop:', shopId);
        return false;
      }

      return await provider.sendMessage(mobile, message);
    } catch (error) {
      console.error('Error sending custom message:', error);
      return false;
    }
  }

  // Clear cache (useful for testing and updates)
  clearCache(shopId?: number) {
    if (shopId) {
      this.providerInstances.delete(shopId);
    } else {
      this.providerInstances.clear();
    }
  }
}

// Singleton instance
export const whatsAppManager = new WhatsAppManager();