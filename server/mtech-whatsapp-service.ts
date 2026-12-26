// MTech WhatsApp API transport (advanced alternative to WhatsApp Web QR
// pairing). Message text is built by server/whatsapp/messages.ts so both
// providers send identical EN/Tamil templates; pacing/queueing/daily-cap
// are handled by WhatsAppManager, not here.
import axios from "axios";
import type { Customer } from "@shared/schema";
import { normalizePhone } from "./whatsapp/phone";
import {
  buildBillMessage,
  buildCollectionMessage,
  buildPaymentReminderMessage,
  type WhatsAppLanguage,
} from "./whatsapp/messages";

export class MTechWhatsAppService {
  constructor(
    private instanceId: string,
    private accessToken: string,
    private apiUrl: string = "https://wa.mtechlivedemo.com/api/send",
  ) {}

  private isConfigured(): boolean {
    return Boolean(this.instanceId && this.accessToken);
  }

  private async sendWhatsApp(
    to: string,
    message: string,
    mediaUrl?: string,
    filename?: string,
  ): Promise<boolean> {
    if (!this.isConfigured()) return false;
    const phone = normalizePhone(to);
    if (!phone) return false;
    try {
      const payload: Record<string, unknown> = {
        number: phone.digits,
        type: mediaUrl ? "media" : "text",
        message,
        instance_id: this.instanceId,
        access_token: this.accessToken,
      };
      if (mediaUrl) {
        payload.media_url = mediaUrl;
        if (filename) payload.filename = filename;
      }
      const response = await axios.post(this.apiUrl, payload, {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          Accept: "application/json; charset=utf-8",
        },
        timeout: 25000,
        maxRedirects: 0,
      });
      if (response.data && response.data.status === "error") {
        console.error(`[whatsapp] MTech API error: ${response.data.message}`);
        return false;
      }
      if (response.status === 200) {
        if (response.data && typeof response.data === "object" && response.data.error) {
          console.error("[whatsapp] MTech API returned error");
          return false;
        }
        return true;
      }
      console.error(`[whatsapp] MTech unexpected status: ${response.status}`);
      return false;
    } catch (error: any) {
      // A timeout is NOT proof of delivery — report failure so the queue
      // retries honestly instead of fake-succeeding.
      console.error("[whatsapp] MTech send error:", error?.response?.status || error?.message);
      return false;
    }
  }

  async sendMessage(mobile: string, message: string): Promise<boolean> {
    return this.sendWhatsApp(mobile, message);
  }

  async sendMediaMessage(
    mobile: string,
    message: string,
    mediaUrl: string,
    filename?: string,
  ): Promise<boolean> {
    return this.sendWhatsApp(mobile, message, mediaUrl, filename);
  }

  async sendBillNotification(to: string, billData: any, language: string = "tamil"): Promise<boolean> {
    if (!to) return false;
    return this.sendWhatsApp(to, buildBillMessage(billData, language as WhatsAppLanguage));
  }

  async sendCollectionConfirmation(
    to: string,
    collectionData: any,
    language: string = "tamil",
  ): Promise<boolean> {
    if (!to) return false;
    return this.sendWhatsApp(to, buildCollectionMessage(collectionData, language as WhatsAppLanguage));
  }

  async sendPaymentReminder(
    to: string,
    customerName: string,
    customerEnglishName: string,
    placeEnglishName: string,
    outstandingAmount: number,
    language: string = "tamil",
  ): Promise<boolean> {
    if (!to) return false;
    return this.sendWhatsApp(
      to,
      buildPaymentReminderMessage(
        { customerName, customerEnglishName, placeEnglishName, outstandingAmount },
        language as WhatsAppLanguage,
      ),
    );
  }

  async sendBillConfirmation(
    customer: Customer,
    billItems: { product: any; quantity: number; price: number; total: number }[],
    total: number,
    billNo: string,
    language: WhatsAppLanguage = "english",
    previousBalance = 0,
    todayCollections = 0,
    shop?: any,
  ): Promise<boolean> {
    if (!customer.mobile) return false;
    const message = buildBillMessage(
      { customer, billItems, total, billNo, previousBalance, totalCollected: todayCollections },
      language,
      shop,
    );
    return this.sendWhatsApp(customer.mobile, message);
  }

  async testConnection(): Promise<{ success: boolean; message: string }> {
    if (!this.isConfigured()) {
      return { success: false, message: "MTech WhatsApp not configured (instance ID / access token missing)" };
    }
    return { success: true, message: "MTech credentials configured (no test message sent)" };
  }
}

// Legacy export (environment variables only, no hardcoded defaults).
// New code should use whatsAppManager, which queues and paces sends.
export const mtechWhatsAppService = new MTechWhatsAppService(
  process.env.MTECH_INSTANCE_ID || "",
  process.env.MTECH_ACCESS_TOKEN || "",
  process.env.MTECH_API_URL || "https://wa.mtechlivedemo.com/api/send",
);
