// Utility function to generate dynamic shop headers for reports and bills
import type { ShopInfo } from '@/hooks/use-shop';

export interface ShopHeaderOptions {
  includeProprietor?: boolean;
  includeBusinessType?: boolean;
  headerFontSize?: number;
  subHeaderFontSize?: number;
}

export function generateShopHeader(
  doc: any, 
  shop: ShopInfo | null, 
  options: ShopHeaderOptions = {}
) {
  const {
    includeProprietor = true,
    includeBusinessType = true,
    headerFontSize = 16,
    subHeaderFontSize = 10
  } = options;

  // Fallback to default values if shop is not available
  const shopData = shop || {
    proprietorName: "Sri Raja Karuppannasamy Tunai",
    name: "K.M.M. FISH TRADERS",
    address: "No. 11, Solai Hall Theatre (Opp), Fish Market, Dindigul - 624001",
    phone: ["9994646156", "7358337470"]
  };

  let yPosition = 15;

  // Proprietor name (if included)
  if (includeProprietor && shopData.proprietorName) {
    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    doc.text(shopData.proprietorName, 105, yPosition, { align: 'center' });
    yPosition += 10;
  }

  // Shop name
  doc.setFontSize(headerFontSize);
  doc.setFont("helvetica", "bold");
  doc.text(shopData.name, 105, yPosition, { align: 'center' });
  yPosition += 10;

  // Business type (if included)
  if (includeBusinessType) {
    doc.setFontSize(subHeaderFontSize);
    doc.setFont("helvetica", "normal");
    doc.text("Fresh Fish Commission Agent", 105, yPosition, { align: 'center' });
    yPosition += 7;
  }

  // Address
  doc.setFontSize(8);
  doc.text(shopData.address, 105, yPosition, { align: 'center' });
  yPosition += 7;

  // Phone numbers
  const phoneText = shopData.phone && shopData.phone.length > 0 
    ? `Ph: ${shopData.phone.map(p => `+91 ${p}`).join(' / ')}`
    : "Ph: +91 9994646156 / +91 7358337470";
  doc.text(phoneText, 105, yPosition, { align: 'center' });
  yPosition += 7;

  return yPosition; // Return the next available Y position
}

export function generateTamilShopHeader(
  doc: any,
  shop: ShopInfo | null,
  options: ShopHeaderOptions = {}
) {
  const shopData = shop || {
    tamilName: "கே.எம்.எம் மீன் வியாபாரம்",
    name: "K.M.M. FISH TRADERS",
    address: "No. 11, Solai Hall Theatre (Opp), Fish Market, Dindigul - 624001",
    phone: ["9994646156", "7358337470"]
  };

  const {
    headerFontSize = 16,
    subHeaderFontSize = 10
  } = options;

  let yPosition = 25;

  // Tamil shop name
  doc.setFontSize(headerFontSize);
  doc.setFont("helvetica", "bold");
  doc.text(shopData.tamilName || shopData.name, 105, yPosition, { align: 'center' });
  yPosition += 10;

  // English shop name (smaller)
  doc.setFontSize(subHeaderFontSize);
  doc.setFont("helvetica", "normal");
  doc.text(shopData.name, 105, yPosition, { align: 'center' });
  yPosition += 7;

  // Address
  doc.setFontSize(8);
  doc.text(shopData.address, 105, yPosition, { align: 'center' });
  yPosition += 7;

  // Phone numbers
  const phoneText = shopData.phone && shopData.phone.length > 0 
    ? `Ph: ${shopData.phone.map(p => `+91 ${p}`).join(' / ')}`
    : "Ph: +91 9994646156 / +91 7358337470";
  doc.text(phoneText, 105, yPosition, { align: 'center' });
  yPosition += 7;

  return yPosition;
}